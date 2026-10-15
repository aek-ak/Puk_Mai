import os
import subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
from fastapi import HTTPException, UploadFile

MAX_BYTES = 12 * 1024 * 1024
MIMES = {'audio/webm', 'video/webm', 'audio/ogg', 'application/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'video/mp4', 'audio/x-m4a', 'audio/flac', 'audio/aac', 'application/octet-stream'}

async def read_upload(file: UploadFile):
    try:
        if (file.content_type or '').split(';')[0] not in MIMES:
            raise HTTPException(415, 'เลือกไฟล์เสียง WAV, MP3, M4A, OGG หรือ WebM')
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, 'ไฟล์เสียงต้องไม่เกิน 12 เมกะไบต์')
        if not data:
            raise HTTPException(422, 'ไฟล์เสียงว่าง กรุณาอัดใหม่')
        return data
    finally:
        await file.close()

def normalize(data: bytes, folder: str):
    source, target = Path(folder) / 'source', Path(folder) / 'audio.wav'
    source.write_bytes(data)
    try:
        result = subprocess.run([os.getenv('FFMPEG_PATH', 'ffmpeg'), '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-i', str(source), '-t', '31', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-y', str(target)], capture_output=True, timeout=30)
    except FileNotFoundError:
        raise HTTPException(503, 'ระบบเสียงยังไม่พร้อม: ไม่พบโปรแกรมแปลงเสียง')
    except OSError:
        raise HTTPException(503, 'เปิดโปรแกรมแปลงเสียงไม่ได้ กรุณาตรวจสิทธิ์ของระบบเสียง')
    except subprocess.TimeoutExpired:
        raise HTTPException(408, 'อ่านไฟล์เสียงนานเกินไป กรุณาลองไฟล์ใหม่')
    if result.returncode:
        raise HTTPException(422, 'อ่านเสียงในไฟล์นี้ไม่ได้ กรุณาลองไฟล์อื่น')
    try:
        samples, rate = sf.read(target, dtype='float32')
    except (RuntimeError, OSError):
        raise HTTPException(422, 'อ่านข้อมูลเสียงไม่ได้ กรุณาลองไฟล์อื่น')
    duration = len(samples) / rate
    if duration < .2 or duration > 30.25:
        raise HTTPException(422, 'กรุณาใช้เสียงยาว 1–30 วินาที')
    if float(np.sqrt(np.mean(samples ** 2))) < .0004:
        raise HTTPException(422, 'เสียงเบาหรือเงียบเกินไป กรุณาพูดใกล้ไมโครโฟนแล้วลองใหม่')
    return target, samples, duration
