"""Same-origin API boundary and shared, database-backed request budgets."""
import hashlib
import os
import time
from contextvars import ContextVar
from urllib.parse import urlsplit

from fastapi import HTTPException
from starlette.responses import JSONResponse

request_cache = ContextVar('pukmai_request_cache', default=None)
request_context = ContextVar('pukmai_request_context', default=None)


def live_mode():
    return os.getenv('DEMO_MODE', 'false').lower() != 'true'


def fingerprint(value):
    return hashlib.sha256(value.encode()).hexdigest()


def request_ip(request):
    # Vercel overwrites this header. Never trust generic X-Forwarded-For locally.
    if os.getenv('VERCEL'):
        return request.headers.get('x-vercel-forwarded-for', 'unknown').split(',')[0].strip()
    return request.client.host if request.client else 'unknown'


def consume_budget(db, key, limit, window=600):
    """Atomic per-key buckets shared by all function instances (no process cache)."""
    stamp = int(time.time())
    bucket = stamp // window
    with db() as c:
        count = c.execute('''INSERT INTO auth_rate_limits (key_hash,bucket,hits,expires_at)
            VALUES (?,?,1,?) ON CONFLICT (key_hash,bucket) DO UPDATE SET hits=auth_rate_limits.hits+1
            RETURNING hits''', (fingerprint(key), bucket, (bucket+2)*window)).fetchone()[0]
        # Bound retention without an extra cleanup request per bucket.
        if stamp % 31 == 0:
            c.execute('DELETE FROM auth_rate_limits WHERE expires_at < ?', (stamp,))
    if count > limit:
        raise HTTPException(429, 'ทำรายการถี่เกินไป กรุณารอสักครู่แล้วลองใหม่', headers={'Retry-After': str(window-stamp % window)})


class SecurityBoundary:
    """Pure ASGI middleware: reject oversized uploads before multipart parsing."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        token = request_cache.set({})
        context_token=request_context.set({'path':scope.get('path',''),'principal':None})
        try:
            await self.dispatch(scope,receive,send)
        finally:
            request_cache.reset(token)
            request_context.reset(context_token)

    async def dispatch(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        headers = {k.decode().lower(): v.decode() for k,v in scope['headers']}
        path = scope['path']
        is_api = path.startswith('/api/')
        production = live_mode()
        unsafe = scope['method'] not in ('GET','HEAD','OPTIONS')

        async def secure_send(message):
            if message['type'] == 'http.response.start':
                extra = [(b'x-content-type-options',b'nosniff'), (b'x-frame-options',b'DENY'),
                         (b'referrer-policy',b'no-referrer'),
                         (b'permissions-policy',b'camera=(), geolocation=(), microphone=(self)')]
                if is_api:
                    extra.append((b'cache-control',b'private, no-store'))
                message['headers'] = [(k,v) for k,v in message.get('headers',[]) if k.lower() not in {x[0] for x in extra}]+extra
            await send(message)

        async def reject(code, message):
            await JSONResponse({'detail': message},status_code=code)(scope, receive, secure_send)

        origin = os.getenv('APP_ORIGIN','').rstrip('/')
        hosts={urlsplit(origin).netloc} if origin else set()
        deployment_host=os.getenv('VERCEL_URL','') if os.getenv('VERCEL') else ''
        if deployment_host.endswith('.vercel.app') and '/' not in deployment_host:
            hosts.add(deployment_host)
        if production and hosts and headers.get('host') not in hosts:
            return await reject(400, 'ไม่อนุญาตให้เข้าถึงผ่านโดเมนนี้')
        if production and is_api and unsafe:
            target = ('https://' if os.getenv('SESSION_SECURE')=='true' else 'http://')+headers.get('host','')
            if (headers.get('x-pukmai-request') != '1' or
                headers.get('sec-fetch-site') == 'cross-site' or
                (headers.get('origin') and headers['origin'] != target)):
                return await reject(403, 'แหล่งที่มาของคำขอไม่ถูกต้อง กรุณาเปิดเว็บแล้วทำรายการอีกครั้ง')

        limit = 4*1024*1024+128*1024 if path in ('/api/evidence','/api/transcribe') else 256*1024
        if is_api and unsafe:
            try:
                if int(headers.get('content-length','0')) > limit:
                    return await reject(413,'ข้อมูลหรือไฟล์มีขนาดใหญ่เกินกำหนด')
            except ValueError:
                return await reject(400,'ขนาดคำขอไม่ถูกต้อง')
            chunks = []
            size = 0
            while True:
                message = await receive()
                if message['type'] == 'http.disconnect':
                    return
                size += len(message.get('body',b''))
                if size > limit:
                    return await reject(413,'ข้อมูลหรือไฟล์มีขนาดใหญ่เกินกำหนด')
                chunks.append(message)
                if not message.get('more_body'):
                    break
            async def buffered_receive():
                return chunks.pop(0) if chunks else await receive()
            return await self.app(scope, buffered_receive, secure_send)
        return await self.app(scope, receive, secure_send)
