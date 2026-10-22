"""Invitation-only accounts. Passwords never appear in entities or audit payloads."""
import os
import json
import base64
import io
import re
import secrets
import time
from datetime import datetime, timedelta

from argon2 import PasswordHasher, Type
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import APIRouter, Depends, Request, Response
from pydantic import Field, field_validator

from backend.domain import StrictModel, BKK
from backend.security import consume_budget, fingerprint, request_ip
import pyotp
from cryptography.fernet import Fernet

HASHER = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1, type=Type.ID)
DUMMY_HASH = HASHER.hash(secrets.token_urlsafe(32))
SESSION_HOURS = 8
IDLE_SECONDS = 1800


def email_address(value):
    value = value.strip().casefold()
    if len(value)>254 or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',value):
        raise ValueError('กรุณาระบุอีเมลให้ถูกต้อง')
    return value


class Credentials(StrictModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1,max_length=128)
    code: str = Field(default='',max_length=40)
    _email = field_validator('email')(email_address)


class Activation(StrictModel):
    token: str = Field(min_length=32,max_length=128)
    password: str = Field(min_length=6,max_length=6,pattern=r'^[0-9]{6}$')


class PasswordChange(StrictModel):
    current_password: str = Field(min_length=1,max_length=128)
    password: str = Field(min_length=6,max_length=6,pattern=r'^[0-9]{6}$')


class Invitation(StrictModel):
    email: str = Field(max_length=254)
    name: str = Field(min_length=2,max_length=120)
    role: str
    areas: list[str] = Field(default_factory=list,max_length=30)
    member_id: str | None = None
    _email = field_validator('email')(email_address)


class AccountCommand(StrictModel):
    active: bool


class PasswordProof(StrictModel):
    password: str = Field(min_length=1,max_length=128)


class MFAProof(StrictModel):
    code: str = Field(min_length=6,max_length=40)


class Accounts:
    def __init__(self,ics):
        self.ics = ics
        self.db = ics.db

    def initialize(self,c):
        c.executescript('''
        CREATE TABLE IF NOT EXISTS auth_accounts (email TEXT PRIMARY KEY,user_id TEXT UNIQUE NOT NULL,password_hash TEXT,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,issued_at BIGINT NOT NULL,expires_at BIGINT NOT NULL,last_seen BIGINT NOT NULL);
        CREATE INDEX IF NOT EXISTS auth_session_user ON auth_sessions(user_id);
        CREATE INDEX IF NOT EXISTS auth_session_expiry ON auth_sessions(expires_at);
        CREATE TABLE IF NOT EXISTS auth_invitations (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at BIGINT NOT NULL,used_at BIGINT);
        CREATE INDEX IF NOT EXISTS auth_invite_user ON auth_invitations(user_id);
        CREATE TABLE IF NOT EXISTS auth_rate_limits (key_hash TEXT NOT NULL,bucket BIGINT NOT NULL,hits INTEGER NOT NULL,expires_at BIGINT NOT NULL,PRIMARY KEY(key_hash,bucket));
        CREATE INDEX IF NOT EXISTS auth_rate_expiry ON auth_rate_limits(expires_at);
        CREATE TABLE IF NOT EXISTS auth_events (id TEXT PRIMARY KEY,user_id TEXT,event TEXT NOT NULL,ip_hash TEXT NOT NULL,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_mfa (user_id TEXT PRIMARY KEY,secret TEXT NOT NULL,enabled INTEGER NOT NULL,last_step BIGINT NOT NULL,expires_at BIGINT NOT NULL,recovery_hashes TEXT NOT NULL);
        ''')

    def cookie_name(self):
        return '__Host-pukmai_session' if os.getenv('SESSION_SECURE','false').lower()=='true' else 'pukmai_live_session'

    def event(self,c,user_id,event,request=None):
        from backend.ics import uid, now
        c.execute('INSERT INTO auth_events VALUES (?,?,?,?,?)', (uid(),user_id,event,fingerprint(request_ip(request)) if request else '',now()))

    def issue_session(self,c,user_id,response,request):
        stamp=int(time.time()); token=secrets.token_urlsafe(32)
        # Rotate any session supplied by the browser (session fixation protection).
        c.execute('DELETE FROM auth_sessions WHERE token_hash=? OR expires_at < ?', (fingerprint(request.cookies.get(self.cookie_name(),'')),stamp))
        c.execute('INSERT INTO auth_sessions VALUES (?,?,?,?,?)',(fingerprint(token),user_id,stamp,stamp+SESSION_HOURS*3600,stamp))
        response.set_cookie(self.cookie_name(),token,httponly=True,secure=self.cookie_name().startswith('__Host-'),samesite='strict',max_age=SESSION_HOURS*3600,path='/')

    def current_user(self,request):
        from backend.ics import fail
        token=request.cookies.get(self.cookie_name(),'')
        if not token or len(token)>128: fail(401,'กรุณาเข้าสู่ระบบก่อน')
        stamp=int(time.time())
        with self.db() as c:
            row=c.execute('''SELECT s.user_id,s.expires_at,s.last_seen,a.active,s.issued_at,e.payload,COALESCE(m.enabled,0)
                FROM auth_sessions s JOIN auth_accounts a ON a.user_id=s.user_id
                JOIN ics_entities e ON e.id=s.user_id AND e.kind='user'
                LEFT JOIN auth_mfa m ON m.user_id=s.user_id WHERE s.token_hash=?''',(fingerprint(token),)).fetchone()
            if not row or not row[3] or row[1]<=stamp or row[2]+IDLE_SECONDS<=stamp:
                fail(401,'หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบอีกครั้ง')
            user={**json.loads(row[5]),'mfa_enabled':bool(row[6])}
            if user.get('demo') is not False:fail(401,'บัญชีสาธิตใช้กับข้อมูลจริงไม่ได้')
            if stamp-row[2]>=120:
                c.execute('UPDATE auth_sessions SET last_seen=? WHERE token_hash=?',(stamp,fingerprint(token)))
        request.state.session_issued_at=row[4]
        return user

    def decorate(self,c,user):
        row=c.execute('SELECT enabled FROM auth_mfa WHERE user_id=?',(user['id'],)).fetchone()
        return {**user,'mfa_enabled':bool(row and row[0])}

    def cipher(self):
        from backend.ics import fail
        key=os.getenv('ACCOUNT_ENCRYPTION_KEY','')
        if not key:fail(503,'ยังไม่ได้ตั้งค่ากุญแจป้องกันบัญชี กรุณาติดต่อผู้ดูแลระบบ')
        return Fernet(key.encode())

    def mfa_verify(self,c,user_id,code):
        row=c.execute('SELECT secret,enabled,last_step,recovery_hashes FROM auth_mfa WHERE user_id=?',(user_id,)).fetchone()
        if not row or not row[1]:return True
        secret=self.cipher().decrypt(row[0].encode()).decode()
        step=int(time.time())//30
        totp=pyotp.TOTP(secret)
        for candidate in (step-1,step,step+1):
            if code.strip().isascii() and candidate>row[2] and secrets.compare_digest(totp.at(candidate*30),code.strip()):
                c.execute('UPDATE auth_mfa SET last_step=? WHERE user_id=?',(candidate,user_id))
                return True
        hashes=json.loads(row[3]);digest=fingerprint(code.strip().upper())
        if digest in hashes:
            hashes.remove(digest)
            c.execute('UPDATE auth_mfa SET recovery_hashes=? WHERE user_id=?',(json.dumps(hashes),user_id))
            return True
        return False

    def admin(self,request:Request,user):
        from backend.ics import fail
        if not user.get('is_admin'):fail(403,'เฉพาะผู้ดูแลบัญชีเท่านั้น')
        if not user.get('mfa_enabled'):fail(403,'ตั้งค่าการยืนยันสองขั้นตอนในบัญชีของฉันก่อนจัดการบัญชี')
        if int(time.time())-getattr(request.state,'session_issued_at',0)>900:
            fail(401,'กรุณาเข้าสู่ระบบใหม่ก่อนจัดการบัญชีเพื่อยืนยันตัวตน')

    def invite(self,c,user,actor):
        from backend.ics import uid, now
        token=secrets.token_urlsafe(32)
        c.execute('DELETE FROM auth_invitations WHERE user_id=?',(user['id'],))
        c.execute('INSERT INTO auth_invitations VALUES (?,?,?,NULL)',(fingerprint(token),user['id'],int(time.time())+72*3600))
        self.event(c,user['id'],'invitation_issued')
        return {'user':user,'activation_path':'/login#activate='+token,'expires_in_hours':72}

    def bootstrap(self,email,name):
        """Operator CLI only; never exposed as a public HTTP endpoint."""
        from backend.ics import uid, now, fail
        email=email_address(email)
        with self.ics.transaction() as c:
            if c.execute('SELECT 1 FROM auth_accounts LIMIT 1').fetchone():
                fail(409,'มีบัญชีแล้ว ไม่อนุญาต bootstrap ซ้ำ')
            actor={'id':'operator','role':'system'}
            user=self.ics.put(c,'user',{'id':uid(),'name':name,'role':'manager','areas':[],'member_id':None,'is_admin':True,'demo':False},actor,'bootstrap')
            c.execute('INSERT INTO auth_accounts VALUES (?,?,NULL,1,?)',(email,user['id'],now()))
            return self.invite(c,user,actor)

    def verify_password(self,encoded,password):
        try:
            return HASHER.verify(encoded or DUMMY_HASH,password) and bool(encoded)
        except (VerificationError,InvalidHashError):
            return False

    def router(self):
        from backend.ics import fail, now, uid
        router=APIRouter(prefix='/api');auth=Depends(self.ics.current_user)

        @router.get('/auth/config')
        def config():
            return {'demo_mode':self.ics.demo_mode(),'password_min_length':6,'password_max_length':6,'password_numeric_only':True,'invitation_only':True}

        @router.post('/auth/login')
        def login(body:Credentials,request:Request,response:Response):
            if self.ics.demo_mode():fail(404,'ใช้ระบบบัญชีสาธิตสำหรับฐานสาธิตเท่านั้น')
            consume_budget(self.db,'login-ip:'+request_ip(request),30)
            consume_budget(self.db,'login-email-pin:'+body.email,5,window=900)
            with self.db() as c:
                row=c.execute('SELECT user_id,password_hash,active FROM auth_accounts WHERE email=?',(body.email,)).fetchone()
            valid=self.verify_password(row[1] if row else None,body.password)
            with self.db() as c:
                self.event(c,row[0] if row else None,'password_verified' if row and row[2] and valid else 'login_failure',request)
            if not row or not row[2] or not valid:fail(401,'อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่พร้อมใช้งาน')
            with self.ics.transaction() as c:
                # Recheck after password hashing so concurrent disabling cannot issue a session.
                current=c.execute('SELECT active,password_hash FROM auth_accounts WHERE user_id=?',(row[0],)).fetchone()
                if not current[0] or current[1]!=row[1]:fail(401,'กรุณาเข้าสู่ระบบอีกครั้ง')
                if not self.mfa_verify(c,row[0],body.code):fail(401,'กรุณาระบุรหัสจากแอปยืนยันตัวตน หรือรหัสกู้คืนที่ยังไม่ใช้')
                if HASHER.check_needs_rehash(row[1]):
                    c.execute('UPDATE auth_accounts SET password_hash=? WHERE user_id=?',(HASHER.hash(body.password),row[0]))
                user=self.decorate(c,self.ics.get(c,'user',row[0]));self.issue_session(c,row[0],response,request)
                self.event(c,row[0],'login_success',request)
            return {'user':user,'demo_mode':False}

        @router.post('/auth/activate')
        def activate(body:Activation,request:Request,response:Response):
            if self.ics.demo_mode():fail(404,'ไม่เปิดใช้ในฐานสาธิต')
            consume_budget(self.db,'activate:'+request_ip(request),15)
            token_hash=fingerprint(body.token);stamp=int(time.time())
            # Invalid tokens never trigger expensive Argon2 work.
            with self.db() as c:
                row=c.execute('SELECT user_id,expires_at,used_at FROM auth_invitations WHERE token_hash=?',(token_hash,)).fetchone()
            if not row or row[1]<=stamp or row[2] is not None:fail(400,'ลิงก์ไม่ถูกต้อง หมดอายุ หรือใช้แล้ว กรุณาติดต่อผู้ดูแล')
            encoded=HASHER.hash(body.password)
            with self.ics.transaction() as c:
                changed=c.execute('UPDATE auth_invitations SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>?',(stamp,token_hash,stamp)).rowcount
                if changed!=1:fail(400,'ลิงก์นี้ใช้ไปแล้ว')
                active=c.execute('SELECT active FROM auth_accounts WHERE user_id=?',(row[0],)).fetchone()
                if not active or not active[0]:fail(403,'บัญชีถูกปิดใช้งาน กรุณาติดต่อผู้ดูแล')
                c.execute('UPDATE auth_accounts SET password_hash=? WHERE user_id=?',(encoded,row[0]))
                c.execute('DELETE FROM auth_sessions WHERE user_id=?',(row[0],))
                self.event(c,row[0],'password_activated',request)
                # A recovery invitation must not bypass an already enrolled second factor.
                mfa=c.execute('SELECT enabled FROM auth_mfa WHERE user_id=?',(row[0],)).fetchone()
                user=self.decorate(c,self.ics.get(c,'user',row[0]))
                if not mfa or not mfa[0]:self.issue_session(c,row[0],response,request)
                else:return {'requires_login':True,'demo_mode':False}
            return {'user':user,'demo_mode':False}

        @router.post('/auth/mfa/setup')
        def setup_mfa(body:PasswordProof,request:Request,user=auth):
            consume_budget(self.db,'mfa-setup:'+user['id'],5)
            with self.db() as c:encoded=c.execute('SELECT password_hash FROM auth_accounts WHERE user_id=?',(user['id'],)).fetchone()[0]
            if not self.verify_password(encoded,body.password):fail(401,'รหัสผ่านปัจจุบันไม่ถูกต้อง')
            secret=pyotp.random_base32();encrypted=self.cipher().encrypt(secret.encode()).decode()
            with self.ics.transaction() as c:
                current=c.execute('SELECT enabled FROM auth_mfa WHERE user_id=?',(user['id'],)).fetchone()
                if current and current[0]:fail(409,'บัญชีนี้เปิดยืนยันสองขั้นตอนแล้ว')
                c.execute('''INSERT INTO auth_mfa VALUES (?,?,0,-1,?,?) ON CONFLICT(user_id) DO UPDATE
                    SET secret=excluded.secret,expires_at=excluded.expires_at''',(user['id'],encrypted,int(time.time())+600,'[]'))
                email=c.execute('SELECT email FROM auth_accounts WHERE user_id=?',(user['id'],)).fetchone()[0]
            uri=pyotp.TOTP(secret).provisioning_uri(email,issuer_name='Pukmai ICS')
            import qrcode
            import qrcode.image.svg
            qr=qrcode.make(uri,image_factory=qrcode.image.svg.SvgPathImage)
            out=io.BytesIO();qr.save(out)
            return {'secret':secret,'qr_data_url':'data:image/svg+xml;base64,'+base64.b64encode(out.getvalue()).decode()}

        @router.post('/auth/mfa/confirm')
        def confirm_mfa(body:MFAProof,request:Request,response:Response,user=auth):
            consume_budget(self.db,'mfa-confirm:'+user['id'],8)
            with self.ics.transaction() as c:
                row=c.execute('SELECT secret,enabled,expires_at FROM auth_mfa WHERE user_id=?',(user['id'],)).fetchone()
                if not row or row[1] or row[2]<int(time.time()):fail(400,'ขั้นตอนตั้งค่าหมดอายุ กรุณาเริ่มใหม่')
                totp=pyotp.TOTP(self.cipher().decrypt(row[0].encode()).decode())
                if not totp.verify(body.code.strip(),valid_window=1):fail(422,'รหัสยืนยันไม่ถูกต้อง กรุณาตรวจเวลาในแอป')
                recovery=[secrets.token_hex(10).upper() for _ in range(8)]
                c.execute('UPDATE auth_mfa SET enabled=1,last_step=?,recovery_hashes=? WHERE user_id=?',(int(time.time())//30,json.dumps([fingerprint(x) for x in recovery]),user['id']))
                c.execute('DELETE FROM auth_sessions WHERE user_id=?',(user['id'],))
                self.issue_session(c,user['id'],response,request);self.event(c,user['id'],'mfa_enabled',request)
            return {'recovery_codes':recovery,'user':{**user,'mfa_enabled':True}}

        @router.post('/auth/change-password')
        def change_password(body:PasswordChange,request:Request,response:Response,user=auth):
            consume_budget(self.db,'password:'+user['id'],8)
            with self.db() as c:encoded=c.execute('SELECT password_hash FROM auth_accounts WHERE user_id=?',(user['id'],)).fetchone()[0]
            if not self.verify_password(encoded,body.current_password):fail(401,'รหัสผ่านปัจจุบันไม่ถูกต้อง')
            new_hash=HASHER.hash(body.password)
            with self.ics.transaction() as c:
                c.execute('UPDATE auth_accounts SET password_hash=? WHERE user_id=?',(new_hash,user['id']))
                c.execute('DELETE FROM auth_sessions WHERE user_id=?',(user['id'],))
                self.issue_session(c,user['id'],response,request);self.event(c,user['id'],'password_changed',request)
            return {'ok':True}

        @router.get('/admin/accounts')
        def accounts(request:Request,user=auth):
            self.admin(request,user)
            with self.db() as c:
                return [{**self.ics.get(c,'user',r[1]),'email':r[0],'active':bool(r[2]),'activated':bool(r[3])} for r in c.execute('SELECT email,user_id,active,password_hash IS NOT NULL FROM auth_accounts ORDER BY created_at')]

        @router.post('/admin/accounts')
        def create_account(body:Invitation,request:Request,user=auth):
            self.admin(request,user)
            if body.role not in ('farmer','extension','inspector','manager','warehouse','auditor','technical'):fail(422,'บทบาทไม่ถูกต้อง')
            with self.ics.transaction() as c:
                if c.execute('SELECT 1 FROM auth_accounts WHERE email=?',(body.email,)).fetchone():fail(409,'อีเมลนี้มีบัญชีแล้ว')
                areas=set(a['id'] for a in self.ics.all(c,'area'))
                if not set(body.areas)<=areas:fail(422,'ไม่พบพื้นที่ที่เลือก')
                if body.role!='technical' and not body.areas:fail(422,'ต้องกำหนดพื้นที่รับผิดชอบ')
                if body.role=='farmer':
                    member=self.ics.get(c,'member',body.member_id or '')
                    if body.areas!=[member['area_id']]:fail(422,'พื้นที่เกษตรกรต้องตรงกับสมาชิก')
                    if any(u.get('member_id')==body.member_id for u in self.ics.all(c,'user')):fail(409,'สมาชิกนี้มีบัญชีแล้ว')
                elif body.member_id:fail(422,'เฉพาะเกษตรกรเท่านั้นที่ผูกสมาชิกได้')
                obj=self.ics.put(c,'user',{'id':uid(),'name':body.name,'role':body.role,'areas':body.areas,'member_id':body.member_id,'is_admin':False,'demo':False},user,'account_created')
                c.execute('INSERT INTO auth_accounts VALUES (?,?,NULL,1,?)',(body.email,obj['id'],now()))
                return self.invite(c,obj,user)

        @router.post('/admin/accounts/{ident}/activation')
        def reissue(ident:str,request:Request,user=auth):
            self.admin(request,user)
            with self.ics.transaction() as c:
                target=self.ics.get(c,'user',ident)
                if target.get('is_admin') and target['id']!=user['id']:fail(403,'ใช้กระบวนการกู้คืนโดยเจ้าของระบบสำหรับผู้ดูแลอื่น')
                result=self.invite(c,target,user)
                self.ics.put(c,'user',target,user,'activation_reissued',old=target)
                return result

        @router.post('/admin/accounts/{ident}/status')
        def account_status(ident:str,body:AccountCommand,request:Request,user=auth):
            self.admin(request,user)
            if ident==user['id']:fail(422,'ไม่อนุญาตปิดบัญชีตัวเอง')
            with self.ics.transaction() as c:
                target=self.ics.get(c,'user',ident)
                if target.get('is_admin'):fail(403,'ไม่อนุญาตเปลี่ยนผู้ดูแลผ่านหน้านี้')
                c.execute('UPDATE auth_accounts SET active=? WHERE user_id=?',(int(body.active),ident))
                c.execute('DELETE FROM auth_sessions WHERE user_id=?',(ident,))
                return self.ics.put(c,'user',{**target,'active':body.active},user,'enabled' if body.active else 'disabled',old=target)

        return router
