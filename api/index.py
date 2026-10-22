"""Vercel ASGI entrypoint. Uploaded files and reports use temporary space only."""
import os

os.environ.setdefault('ASR_PROVIDER', 'hosted')
os.environ.setdefault('SESSION_SECURE', 'true')
os.environ.setdefault('DEMO_MODE', 'false')

from backend.main import app, init_db

# Vercel's ASGI adapter need not send lifespan startup events.
init_db()
