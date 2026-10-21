"""Run on an actual supplied audio file; never substitute canned transcripts."""
import argparse
import hashlib
import json
import mimetypes
from pathlib import Path
import httpx

parser = argparse.ArgumentParser()
parser.add_argument('audio', type=Path)
parser.add_argument('--url', default='http://127.0.0.1:8000/api/transcribe')
parser.add_argument('--output', type=Path, default=Path('data/asr-smoke-result.json'))
parser.add_argument('--demo-user', default='technical-1')
args = parser.parse_args()
audio = args.audio.read_bytes()
with httpx.Client(timeout=195) as client:
    if '/api/' in args.url:
        base=args.url.split('/api/',1)[0]
        login=client.post(base+'/api/auth/demo-login',json={'user_id':args.demo_user});login.raise_for_status()
    response = client.post(args.url, files={'file': (args.audio.name, audio, mimetypes.guess_type(args.audio.name)[0] or 'application/octet-stream')})
response.raise_for_status()
result = response.json()
result['audio_sha256'] = hashlib.sha256(audio).hexdigest()
result['test_audio_filename'] = args.audio.name
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(result, ensure_ascii=True, indent=2))
