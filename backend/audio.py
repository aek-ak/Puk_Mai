import os
import subprocess
import math
import sys
import wave
from array import array
from pathlib import Path
from fastapi import HTTPException, UploadFile

MAX_BYTES = (4 if os.getenv('VERCEL') else 12) * 1024 * 1024
MIMES = {'audio/webm', 'video/webm', 'audio/ogg', 'application/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'video/mp4', 'audio/x-m4a', 'audio/flac', 'audio/aac', 'application/octet-stream'}

async def read_upload(file: UploadFile):
    try:
        if (file.content_type or '').split(';')[0] not in MIMES:
            raise HTTPException(415, 'เลือกไฟล์เสียง WAV, MP3, M4A, OGG หรือ WebM')
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, f'ไฟล์เสียงต้องไม่เกิน {MAX_BYTES // (1024*1024)} เมกะไบต์')
        if not data:
            raise HTTPException(422, 'ไฟล์เสียงว่าง กรุณาอัดใหม่')
        return data
    finally:
        await file.close()

def normalize(data: bytes, folder: str):
    source, target = Path(folder) / 'source', Path(folder) / 'audio.wav'
    source.write_bytes(data)
    executable = os.getenv('FFMPEG_PATH')
    if not executable and os.getenv('VERCEL'):
        import imageio_ffmpeg
        executable = imageio_ffmpeg.get_ffmpeg_exe()
    try:
        result = subprocess.run([executable or 'ffmpeg', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-format_whitelist', 'wav,ogg,matroska,webm,mp3,mov,flac,aac', '-probesize', '1048576', '-analyzeduration', '1000000', '-i', str(source), '-t', '31', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-y', str(target)], capture_output=True, timeout=30)
    except FileNotFoundError:
        raise HTTPException(503, 'ระบบเสียงยังไม่พร้อม: ไม่พบโปรแกรมแปลงเสียง')
    except OSError:
        raise HTTPException(503, 'เปิดโปรแกรมแปลงเสียงไม่ได้ กรุณาตรวจสิทธิ์ของระบบเสียง')
    except subprocess.TimeoutExpired:
        raise HTTPException(408, 'อ่านไฟล์เสียงนานเกินไป กรุณาลองไฟล์ใหม่')
    if result.returncode:
        raise HTTPException(422, 'อ่านเสียงในไฟล์นี้ไม่ได้ กรุณาลองไฟล์อื่น')
    try:
        with wave.open(str(target), 'rb') as audio:
            rate = audio.getframerate()
            if audio.getsampwidth()!=2 or audio.getnchannels()!=1:
                raise ValueError('expected normalized mono PCM16')
            pcm = array('h',audio.readframes(audio.getnframes()))
            if sys.byteorder!='little':pcm.byteswap()
    except (wave.Error, EOFError, ValueError, OSError):
        raise HTTPException(422, 'อ่านข้อมูลเสียงไม่ได้ กรุณาลองไฟล์อื่น')
    duration = len(pcm) / rate
    if duration < .2 or duration > 30.25:
        raise HTTPException(422, 'กรุณาใช้เสียงยาว 1–30 วินาที')
    if math.sqrt(sum(value*value for value in pcm)/len(pcm))/32768 < .0004:
        raise HTTPException(422, 'เสียงเบาหรือเงียบเกินไป กรุณาพูดใกล้ไมโครโฟนแล้วลองใหม่')
    return target, [value/32768 for value in pcm], duration
