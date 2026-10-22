"""Real authentication and authorization against clean isolated databases."""
import json
import secrets
import time
import uuid
import os
from pathlib import Path
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import pyotp
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from backend import main
from backend.domain import BKK
from backend.security import fingerprint

PASSWORD='072938'
HEADERS={'X-Pukmai-Request':'1'}


@pytest.fixture
def live(tmp_path,monkeypatch):
    monkeypatch.delenv('DATABASE_URL',raising=False)
    monkeypatch.delenv('VERCEL',raising=False)
    monkeypatch.delenv('APP_ORIGIN',raising=False)
    monkeypatch.setenv('DEMO_MODE','false')
    monkeypatch.setenv('SESSION_SECURE','true')
    monkeypatch.setenv('ACCOUNT_ENCRYPTION_KEY',Fernet.generate_key().decode())
    monkeypatch.setattr(main,'DB_PATH',tmp_path/'live.sqlite3')
    pg_file=os.getenv('PUKMAI_TEST_POSTGRES_URL_FILE')
    schema=None
    if pg_file:
        import psycopg
        from psycopg import sql
        pg_url=Path(pg_file).read_text(encoding='utf-8-sig').strip()
        schema='qa_accounts_'+uuid.uuid4().hex
        with psycopg.connect(pg_url,autocommit=True) as c:c.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)))
        monkeypatch.setenv('DATABASE_URL',pg_url+('&' if '?' in pg_url else '?')+'options='+quote('-csearch_path='+schema))
    try:
        with TestClient(main.app,base_url='https://testserver',headers=HEADERS) as client:yield client
    finally:
        if schema:
            assert schema.startswith('qa_accounts_') and len(schema)==44
            with psycopg.connect(pg_url,autocommit=True) as c:c.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(schema)))


def good(response):
    assert response.status_code==200,response.text
    return response.json()


def new_client():
    return TestClient(main.app,base_url='https://testserver',headers=HEADERS)


def token(result):return result['activation_path'].split('=',1)[1]


def bootstrap(live,mfa=True):
    invitation=main.ics.accounts.bootstrap('owner@example.test','เจ้าของระบบทดสอบ')
    result=good(live.post('/api/auth/activate',json={'token':token(invitation),'password':PASSWORD}))
    if mfa:
        setup=good(live.post('/api/auth/mfa/setup',json={'password':PASSWORD}))
        codes=good(live.post('/api/auth/mfa/confirm',json={'code':pyotp.TOTP(setup['secret']).now()}))['recovery_codes']
        return result['user'],setup['secret'],codes
    return result['user'],None,None


def area(live):return good(live.post('/api/admin/areas',json={'name':'พื้นที่จริงทดสอบ'}))


def invite(live,role,area_id,member_id=None):
    return good(live.post('/api/admin/accounts',json={'email':role+'-'+uuid.uuid4().hex[:8]+'@example.test','name':'ทดสอบ '+role,'role':role,'areas':[area_id] if area_id else [],'member_id':member_id}))


def activate(invitation):
    c=new_client()
    good(c.post('/api/auth/activate',json={'token':token(invitation),'password':PASSWORD}))
    return c


def test_live_starts_empty_and_anonymous_and_demo_sessions_have_no_access(live):
    config=good(live.get('/api/auth/config'))
    assert config['invitation_only'] and config['password_numeric_only']
    assert config['password_min_length']==config['password_max_length']==6
    with main.db() as c:
        assert main.ics.all(c,'user')==[]
        assert main.ics.all(c,'registry')==[]
        assert main.ics.all(c,'member')==[]
    for path in ('/me','/workspace','/activities','/tasks','/inventory','/registry','/notifications','/health','/bootstrap','/admin/accounts','/reports/activities.pdf'):
        assert live.get('/api'+path).status_code==401,path
    assert live.get('/api/auth/demo-accounts').status_code==404
    assert live.post('/api/auth/demo-login',json={'user_id':'manager-1'}).status_code==404
    live.cookies.set('pukmai_session','old-demo-cookie')
    assert live.get('/api/me').status_code==401


def test_activation_password_storage_secure_cookie_and_replay(live):
    invitation=main.ics.accounts.bootstrap('owner@example.test','เจ้าของระบบ')
    t=token(invitation)
    for invalid in ('12345','1234567','12a456','๑๒๓๔๕๖','12345\n'):
        assert live.post('/api/auth/activate',json={'token':t,'password':invalid}).status_code==422
    result=live.post('/api/auth/activate',json={'token':t,'password':PASSWORD})
    assert result.status_code==200
    cookie=result.headers['set-cookie']
    assert '__Host-pukmai_session=' in cookie and 'HttpOnly' in cookie and 'Secure' in cookie and 'SameSite=strict' in cookie and 'Path=/' in cookie and 'Domain=' not in cookie
    assert live.post('/api/auth/activate',json={'token':t,'password':PASSWORD}).status_code==400
    with main.db() as c:
        encoded=c.execute('SELECT password_hash FROM auth_accounts').fetchone()[0]
        assert encoded.startswith('$argon2id$') and PASSWORD not in encoded
        assert c.execute('SELECT token_hash FROM auth_invitations').fetchone()[0]==fingerprint(t)
        assert PASSWORD not in json.dumps(main.ics.all(c,'user'))
        assert PASSWORD not in str(c.execute('SELECT before_data,after_data FROM ics_audit').fetchall())
    assert good(live.get('/api/me'))['user']['is_admin']
    good(live.post('/api/auth/logout',json={}))
    assert live.get('/api/me').status_code==401
    good(live.post('/api/auth/login',json={'email':'OWNER@example.test','password':PASSWORD}))
    assert live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD,'role':'manager'}).status_code==422


def test_csrf_host_body_limit_and_security_headers(live,monkeypatch):
    no_header=new_client();no_header.headers.pop('X-Pukmai-Request')
    assert no_header.post('/api/auth/logout',json={}).status_code==403
    assert live.post('/api/auth/logout',json={},headers={'Origin':'https://evil.test'}).status_code==403
    assert live.post('/api/auth/logout',json={},headers={'Sec-Fetch-Site':'cross-site'}).status_code==403
    assert live.post('/api/auth/login',content=b'x'*(256*1024+1)).status_code==413
    r=live.get('/api/me');assert r.headers['cache-control']=='private, no-store'
    assert r.headers['x-frame-options']=='DENY' and r.headers['x-content-type-options']=='nosniff'
    monkeypatch.setenv('APP_ORIGIN','https://official.example')
    assert live.get('/api/me').status_code==400


def test_mfa_admin_required_encrypted_secret_replay_and_recovery(live):
    user,_,_=bootstrap(live,mfa=False)
    assert live.post('/api/admin/areas',json={'name':'ทดสอบ'}).status_code==403
    setup=good(live.post('/api/auth/mfa/setup',json={'password':PASSWORD}))
    with main.db() as c:
        assert setup['secret'] not in c.execute('SELECT secret FROM auth_mfa').fetchone()[0]
    assert live.post('/api/auth/mfa/confirm',json={'code':'invalid'}).status_code==422
    otp=pyotp.TOTP(setup['secret']).now()
    recovery=good(live.post('/api/auth/mfa/confirm',json={'code':otp}))['recovery_codes']
    area(live)
    good(live.post('/api/auth/logout',json={}))
    assert live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD}).status_code==401
    assert live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD,'code':otp}).status_code==401
    assert live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD,'code':'กกกกกก'}).status_code==401
    good(live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD,'code':recovery[0]}))
    good(live.post('/api/auth/logout',json={}))
    assert live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD,'code':recovery[0]}).status_code==401


def test_invite_disabled_expired_and_only_one_concurrent_redemption(live):
    bootstrap(live);a=area(live)
    invitation=invite(live,'auditor',a['id']);t=token(invitation)
    with main.db() as c:c.execute('UPDATE auth_invitations SET expires_at=0 WHERE token_hash=?',(fingerprint(t),))
    assert live.post('/api/auth/activate',json={'token':t,'password':PASSWORD}).status_code==400
    t=token(good(live.post('/api/admin/accounts/'+invitation['user']['id']+'/activation',json={})))
    def redeem(_):
        with new_client() as c:return c.post('/api/auth/activate',json={'token':t,'password':PASSWORD}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:assert sorted(pool.map(redeem,range(2)))==[200,400]
    invitation2=invite(live,'auditor',a['id'])
    good(live.post('/api/admin/accounts/'+invitation2['user']['id']+'/status',json={'active':False}))
    assert live.post('/api/auth/activate',json={'token':token(invitation2),'password':PASSWORD}).status_code==403


def test_role_scope_disable_revocation_idle_expiry_and_no_self_escalation(live):
    bootstrap(live);a=area(live);invitation=invite(live,'auditor',a['id']);auditor=activate(invitation)
    assert good(auditor.get('/api/me'))['user']['role']=='auditor'
    assert auditor.get('/api/admin/accounts').status_code==403
    assert auditor.post('/api/admin/areas',json={'name':'ไม่อนุญาต'}).status_code==403
    assert auditor.post('/api/admin/members',json={'name':'ไม่อนุญาต','code':'BAD','area_id':a['id']}).status_code==403
    assert auditor.post('/api/settings',json={'version':1,'action':'edit','reason':'ลอง','fields':{}}).status_code==403
    assert live.post('/api/admin/accounts',json={'email':'bad@example.test','name':'ไม่ได้','role':'manager','areas':[a['id']],'is_admin':True}).status_code==422
    good(live.post('/api/admin/accounts/'+invitation['user']['id']+'/status',json={'active':False}))
    assert auditor.get('/api/me').status_code==401
    good(live.post('/api/admin/accounts/'+invitation['user']['id']+'/status',json={'active':True}))
    assert auditor.get('/api/me').status_code==401
    with main.db() as c:c.execute('UPDATE auth_sessions SET last_seen=?',(int(time.time())-1801,))
    assert live.get('/api/me').status_code==401


def test_login_budget_shared_between_clients_and_does_not_enumerate(live):
    for _ in range(5):
        with new_client() as c:
            r=c.post('/api/auth/login',json={'email':'unknown@example.test','password':PASSWORD})
            assert r.status_code==401
    blocked=live.post('/api/auth/login',json={'email':'UNKNOWN@example.test','password':PASSWORD})
    assert blocked.status_code==429 and 0<int(blocked.headers['retry-after'])<=900


def test_six_digit_change_preserves_leading_zero_revokes_sessions_and_accepts_legacy_login(live):
    from backend.accounts import HASHER
    bootstrap(live,mfa=False)
    legacy='Existing private passphrase before PIN change'
    with main.db() as c:c.execute('UPDATE auth_accounts SET password_hash=?',(HASHER.hash(legacy),))
    good(live.post('/api/auth/logout',json={}))
    good(live.post('/api/auth/login',json={'email':'owner@example.test','password':legacy}))
    other=new_client()
    good(other.post('/api/auth/login',json={'email':'owner@example.test','password':legacy}))
    for invalid in ('12345','1234567','12345a','１２３４５６'):
        assert live.post('/api/auth/change-password',json={'current_password':legacy,'password':invalid}).status_code==422
    assert live.post('/api/auth/change-password',json={'current_password':'wrong','password':PASSWORD}).status_code==401
    good(live.post('/api/auth/change-password',json={'current_password':legacy,'password':PASSWORD}))
    assert other.get('/api/me').status_code==401
    assert live.get('/api/me').status_code==200
    good(live.post('/api/auth/logout',json={}))
    assert live.post('/api/auth/login',json={'email':'owner@example.test','password':legacy}).status_code==401
    good(live.post('/api/auth/login',json={'email':'owner@example.test','password':PASSWORD}))


def test_live_evidence_quota_and_private_download(live,monkeypatch,tmp_path):
    bootstrap(live);a=area(live)
    member=good(live.post('/api/admin/members',json={'name':'สมาชิกทดสอบโควตา','code':'QUOTA-01','area_id':a['id']}))
    farmer=activate(invite(live,'farmer',a['id'],member['id']))
    monkeypatch.setenv('EVIDENCE_DIR',str(tmp_path/'evidence'))
    monkeypatch.setenv('EVIDENCE_TOTAL_LIMIT_MB','1')
    content=b'\x89PNG\r\n\x1a\n'+b'x'*(600*1024)
    evidence=good(farmer.post('/api/evidence',files={'file':('proof.png',content,'image/png')}))
    assert farmer.get('/api/evidence/'+evidence['id']).content==content
    refused=farmer.post('/api/evidence',files={'file':('proof2.png',content,'image/png')})
    assert refused.status_code==413
    with main.db() as c:assert len(main.ics.all(c,'evidence'))==1
    anonymous=new_client();assert anonymous.get('/api/evidence/'+evidence['id']).status_code==401


def test_real_registration_and_full_workflow_without_demo_ids(live):
    bootstrap(live);a=area(live)
    member=good(live.post('/api/admin/members',json={'name':'เกษตรกรทดสอบจริง','code':'REAL-001','area_id':a['id']}))
    today=datetime.now(BKK).date().isoformat()
    plot=good(live.post('/api/admin/plots',json={'member_id':member['id'],'name':'แปลงทดสอบจริง','area':4,'crop':'ถั่วเขียว','standard':'T1','cycle_name':'รอบจริง','starts_on':today,'ends_on':today,'expected_yield_kg':100}))
    seed=good(live.post('/api/admin/registry',json={'name':'เมล็ดถั่วเขียวจริง','code':'SEED-REAL','category':'seed','source':'กลุ่มทดสอบ','allowed_units':['กิโลกรัม']}))
    seed=good(live.post('/api/registry/'+seed['id']+'/decision',json={'version':seed['version'],'action':'approve','reason':'ตรวจทะเบียนจริงครบ','fields':{}}))
    staff={role:activate(invite(live,role,a['id'],member['id'] if role=='farmer' else None)) for role in ('farmer','extension','inspector','manager','warehouse','auditor')}
    farmer=staff['farmer']
    w=good(farmer.get('/api/workspace'));assert [p['id'] for p in w['plots']]==[plot['id']]
    assert not w['demo_mode'] and w['plots'][0]['demo'] is False
    def record(activity,item,quantity,registry=None):
        return good(farmer.post('/api/activities',json={'context':{'plot_id':plot['id'],'cycle_id':plot['cycle_id'],'activity':activity,'activity_date':today},'fields':{'item':item,'quantity':quantity,'unit':'กิโลกรัม'},'registry_id':registry,'client_request_id':str(uuid.uuid4())}))
    def approve(activity):
        for client,action in [(farmer,'submit'),(staff['extension'],'complete'),(staff['inspector'],'inspect'),(staff['manager'],'approve')]:
            activity=good(client.post('/api/activities/'+activity['id']+'/action',json={'version':activity['version'],'action':action,'reason':'ตรวจข้อมูลครบ','fields':{'acknowledge_rules':True}}))
        return activity
    planted=approve(record('plant',seed['name'],20,seed['id']))
    harvested=approve(record('harvest','ถั่วเขียว',100))
    assert planted['demo'] is False and harvested['demo'] is False
    warehouse=staff['warehouse']
    receipt=good(warehouse.post('/api/receiving',json={'harvest_id':harvested['id'],'warehouse':'คลังจริง','bags':[{'code':'REAL-BAG-1','weight_kg':100}],'client_request_id':str(uuid.uuid4())}))
    bag=good(warehouse.get('/api/inventory'))[0]
    lot=good(warehouse.post('/api/lots',json={'name':'ล็อตจริง','allocations':[{'bag_id':bag['id'],'weight_kg':80}],'client_request_id':str(uuid.uuid4())}))
    good(warehouse.post('/api/lots/'+lot['id']+'/close',json={'version':lot['version'],'action':'close','reason':'ครบแล้ว'}))
    trace=good(staff['auditor'].get('/api/lots/'+lot['id']+'/trace'))
    assert trace['total_kg']==80 and trace['sources'][0]['plot']['id']==plot['id']
    assert good(warehouse.get('/api/inventory'))[0]['remaining_kg']==20
    other_area=area(live)
    outsider=activate(invite(live,'auditor',other_area['id']))
    assert good(outsider.get('/api/activities'))==[]
    assert outsider.get('/api/lots/'+lot['id']+'/trace').status_code==403
    report=staff['auditor'].get('/api/reports/lots.xlsx');assert report.status_code==200 and len(report.content)>1000
