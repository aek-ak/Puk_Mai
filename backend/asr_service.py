"""Single-process Isan model worker. No Typhoon API key is used here."""
import asyncio
import os
import platform
import threading
import time
from contextlib import asynccontextmanager
from tempfile import TemporaryDirectory
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File
from backend.audio import read_upload, normalize
from backend.monitoring import RuntimeMonitor

load_dotenv(Path(__file__).resolve().parents[1] / '.env')
os.environ.setdefault('HF_HOME', str(Path(__file__).resolve().parents[1] / '.cache' / 'huggingface'))
MODEL_ID = os.getenv('ASR_MODEL_ID', 'typhoon-ai/typhoon-isan-asr-realtime')
ALLOWED = {'typhoon-ai/typhoon-isan-asr-realtime', 'typhoon-ai/typhoon-isan-asr-whisper'}
state = {'status': 'loading', 'provider': 'local-huggingface', 'model_id': MODEL_ID, 'device': None, 'error': None}
model = processor = None
inference_lock = threading.Lock()
monitor = RuntimeMonitor(resources=True)

def load_model():
    global model, processor
    try:
        if MODEL_ID not in ALLOWED:
            raise ValueError('unsupported model')
        if MODEL_ID.endswith('realtime') and platform.system() == 'Windows':
            state.update(status='error', error='Isan Real-time ต้องรันผ่าน Linux/WSL/Docker หรือกำหนด Isan Whisper บน Windows แล้วเริ่มใหม่')
            return
        import torch
        device = os.getenv('ASR_DEVICE', 'auto')
        device = ('cuda' if torch.cuda.is_available() else 'cpu') if device == 'auto' else device
        state['device'] = device
        if MODEL_ID.endswith('realtime'):
            import nemo.collections.asr as nemo_asr
            model = nemo_asr.models.ASRModel.from_pretrained(model_name=MODEL_ID, map_location=device)
            model.eval()
        else:
            from transformers import AutoProcessor, AutoModelForSpeechSeq2Seq
            processor = AutoProcessor.from_pretrained(MODEL_ID)
            model = AutoModelForSpeechSeq2Seq.from_pretrained(MODEL_ID, torch_dtype=torch.float16 if device == 'cuda' else torch.float32).to(device).eval()
        state.update(status='ready', error=None)
    except Exception as exc:
        # Exception type only: upstream messages may contain URLs or credentials.
        state.update(status='error', error=f'โหลดโมเดลไม่สำเร็จ ({type(exc).__name__}) ตรวจ dependencies และการเชื่อมต่อ Hugging Face แล้วเริ่มบริการใหม่')

@asynccontextmanager
async def lifespan(app):
    threading.Thread(target=load_model, daemon=True).start()
    yield

app = FastAPI(title='Pukmai Isan ASR', lifespan=lifespan)

@app.get('/health')
def health():
    return {**state, 'runtime': monitor.snapshot()}

def infer(data):
    if state['status'] != 'ready':
        raise HTTPException(503, state['error'] or 'กำลังเตรียมระบบเสียง กรุณารอสักครู่แล้วลองอีกครั้ง')
    if not inference_lock.acquire(blocking=False):
        raise HTTPException(429, 'ระบบกำลังแปลงเสียงอีกรายการ กรุณาลองอีกครั้ง')
    try:
        with monitor.track('transcribe'):
            return infer_audio(data)
    finally:
        inference_lock.release()

def infer_audio(data):
    try:
        started = time.perf_counter()
        with TemporaryDirectory(prefix='pukmai-asr-') as folder:
            path, samples, duration = normalize(data, folder)
            import torch
            with torch.inference_mode():
                if MODEL_ID.endswith('realtime'):
                    results = model.transcribe([str(path)])
                    if isinstance(results, tuple):
                        results = results[0]
                    result = results[0]
                    text = result if isinstance(result, str) else result.text
                else:
                    features = processor(samples, sampling_rate=16000, return_tensors='pt').input_features.to(device=state['device'], dtype=model.dtype)
                    ids = model.generate(features, language='th', task='transcribe', max_new_tokens=256)
                    text = processor.batch_decode(ids, skip_special_tokens=True)[0]
            if not text.strip():
                raise HTTPException(422, 'ยังไม่ได้ยินคำพูด กรุณาอัดใหม่')
            return {'text': text, 'provider': state['provider'], 'model_id': MODEL_ID, 'duration_seconds': round(duration, 2), 'processing_ms': round((time.perf_counter()-started)*1000)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, f'แปลงเสียงไม่สำเร็จ ({type(exc).__name__}) ลองส่งเสียงเดิมอีกครั้ง')

@app.post('/transcribe')
async def transcribe(file: UploadFile = File(...)):
    data = await read_upload(file)
    return await asyncio.to_thread(infer, data)
