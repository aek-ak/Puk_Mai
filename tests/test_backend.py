import io
import json
from datetime import datetime, timedelta
import numpy as np
import pytest
import soundfile as sf
import httpx
from fastapi.testclient import TestClient
from backend import main
from backend.monitoring import RuntimeMonitor
from backend.domain import BKK, Context, Fields, Extraction, conflict_checks

@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv('DEMO_MODE','true')
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.setattr(main, 'DB_PATH', tmp_path / 'test.sqlite3')
    monkeypatch.delenv('TYPHOON_API_KEY', raising=False)
    monkeypatch.setenv('ASR_PROVIDER', 'local')
    monkeypatch.setattr(main, 'text_monitor', RuntimeMonitor())
    with TestClient(main.app) as c:
        c.post('/api/auth/demo-login',json={'user_id':'farmer-1'})
        yield c

def context(activity='input'):
    return {'plot_id': 'plot-01', 'cycle_id':None, 'activity': activity, 'activity_date': datetime.now(BKK).date().isoformat()}

def draft(client, activity='input', text='ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร'):
    r = client.post('/api/drafts/manual', json={'context': context(activity), 'text': text})
    assert r.status_code == 200
    return r.json()

def save_payload(d):
    return {'draft_id': d['id'], 'context': d['context'], 'fields': {'item': 'น้ำหมักหอยเชอรี่', 'quantity': 20, 'unit': 'ลิตร'}, 'farmer_confirmed': True}

def test_sqlite_persistence_idempotency_and_status(client):
    d = draft(client)
    payload = save_payload(d)
    r = client.post('/api/records', json=payload)
    assert r.status_code == 200
    saved = r.json()
    assert saved['asr_model_id'] is None
    assert saved['original_transcript'] == 'ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร'
    assert saved['farmer_status'] == 'confirmed'
    assert saved['officer_status'] == 'not_reviewed'
    assert client.post('/api/records', json=payload).json()['id'] == saved['id']
    # New application connection reads the on-disk DB, not a memory list.
    with TestClient(main.app) as other:
        other.post('/api/auth/demo-login',json={'user_id':'farmer-1'})
        assert other.get('/api/records').json()[0]['id'] == saved['id']

@pytest.mark.parametrize('quantity', [0, -1, True, 'ยี่สิบ'])
def test_invalid_quantity(client, quantity):
    payload = save_payload(draft(client))
    payload['fields']['quantity'] = quantity
    assert client.post('/api/records', json=payload).status_code == 422

def test_unknown_input_is_pending_not_approved(client):
    payload = save_payload(draft(client))
    payload['fields']['item'] = 'ปัจจัยนอกบัญชี'
    r = client.post('/api/records', json=payload).json()
    assert r['officer_status'] == 'pending_review'
    assert r['farmer_status'] == 'confirmed'

@pytest.mark.parametrize('activity,fields', [('plant', {'item':'ถั่วเหลือง','quantity':10,'unit':'ลิตร'}), ('harvest', {'item':'ถั่วเหลือง','quantity':100,'unit':'ลิตร'}), ('deliver', {'item':'ถั่วเหลือง','quantity':100,'unit':'กิโลกรัม'}), ('input', {'item':'ปุ๋ยคอก','unit':'กิโลกรัม'})])
def test_missing_and_incompatible_units(client, activity, fields):
    d = draft(client, activity, '')
    p = save_payload(d); p['fields'] = fields
    assert client.post('/api/records', json=p).status_code == 422

def test_sacks_required_only_when_relevant(client):
    d = draft(client, 'deliver', 'ส่งผลผลิตหลายกระสอบ')
    p = save_payload(d); p['fields'] = {'item':'ถั่วเหลือง','quantity':100,'unit':'กิโลกรัม','destination':'จุดรับผักไหม'}
    assert client.post('/api/records', json=p).status_code == 422
    p['fields']['sacks'] = 3
    assert client.post('/api/records', json=p).status_code == 200

def test_conflicts_require_confirmation_and_never_switch_context(client):
    d = draft(client, 'input', 'เมื่อวานเก็บถั่วที่แปลงหนองน้ำ')
    assert len(d['conflicts']) >= 3
    assert d['context'] == context()
    p = save_payload(d)
    assert client.post('/api/records', json=p).status_code == 409
    p['conflict_confirmed'] = True
    assert client.post('/api/records', json=p).status_code == 200

def test_changed_context_also_needs_confirmation(client):
    d = draft(client); p = save_payload(d); p['context']['plot_id'] = 'plot-02'
    assert client.post('/api/records', json=p).status_code == 409

def test_isan_relative_date_uses_bangkok(client):
    ctx = Context(**{**context(), 'activity_date': (datetime.now(BKK).date()-timedelta(days=1)).isoformat()})
    assert conflict_checks('มื้อนี้ใส่ปุ๋ย', ctx, Extraction())

def test_hosted_optional_null_collections_are_empty_not_invented():
    result = Extraction.model_validate({'item': 'น้ำหมักหอยเชอรี่', 'quantity': 20, 'unit': 'ลิตร', 'conflicts': None, 'item_candidates': None})
    assert result.item_candidates == []
    assert result.conflicts == []
    assert result.destination is None
    assert result.quantity == 20

def test_no_key_never_returns_fake_extraction(client):
    r = client.post('/api/drafts', json={'context': context(), 'text':'ใส่น้ำหมักยี่สิบลิตร'})
    assert r.status_code == 503

def test_extraction_schema_original_and_ambiguity(client, monkeypatch):
    async def completion(messages, max_tokens=1200):
        assert 'transcript' in messages[1]['content']
        assert 'Schema:' in messages[0]['content']
        return json.dumps({'quantity':20,'unit':'ลิตร','item_candidates':['น้ำหมักหอยเชอรี่','น้ำหมักปลา']}), 123
    monkeypatch.setattr(main, 'text_completion', completion)
    raw = 'ใส่น้ำหมักยี่สิบลิตร'
    r = client.post('/api/drafts', json={'context':context(),'text':raw}).json()
    assert r['fields']['quantity'] == 20
    assert r['fields']['item'] is None
    assert {'น้ำหมักหอยเชอรี่','น้ำหมักปลา'} <= set(r['item_candidates'])
    assert all(e['category']=='ferment' for e in r['registry_candidates'])
    assert r['source']['text'] == raw
    assert 'confidence' not in r

def test_malformed_model_result_not_saved(client, monkeypatch):
    async def completion(*args): return '{"quantity":-20,"unit":"ลิตร"}', 4
    monkeypatch.setattr(main, 'text_completion', completion)
    assert client.post('/api/drafts', json={'context':context(),'text':'ทดสอบ'}).status_code == 502

def test_server_receipt_prevents_forged_transcript_and_model(client):
    ident = main.store('receipts', {'text':'ข้อความต้นฉบับ','model_id':'typhoon-ai/typhoon-isan-asr-whisper','provider':'local-huggingface'})
    d = client.post('/api/drafts/manual', json={'context': context(), 'text':'ข้อความเปลี่ยนแล้ว','transcript_id':ident}).json()
    assert d['source']['text'] == 'ข้อความต้นฉบับ'
    assert client.post('/api/drafts/manual', json={'context':context(),'model_id':'fake'}).status_code == 422

@pytest.mark.parametrize('kind', ['silent', 'long', 'invalid', 'wrong_mime'])
def test_audio_rejection(client, kind):
    content_type = 'audio/wav'
    if kind in ('silent', 'long'):
        f = io.BytesIO()
        samples = np.zeros(16000) if kind == 'silent' else np.sin(np.arange(16000*32)*.1).astype(np.float32)*.2
        sf.write(f, samples, 16000, format='WAV'); audio = f.getvalue()
    else:
        audio = b'not audio'
        if kind == 'wrong_mime': content_type = 'text/plain'
    response = client.post('/api/transcribe', files={'file': ('bad.wav',audio,content_type)})
    assert response.status_code in (415,422)

def test_future_date_invalid(client):
    ctx = {**context(), 'activity_date': (datetime.now(BKK).date()+timedelta(days=1)).isoformat()}
    assert client.post('/api/drafts/manual', json={'context':ctx}).status_code == 422

def test_text_upstream_error_redacts_key(client, monkeypatch):
    secret = 'unit-test-secret-never-display'
    monkeypatch.setenv('TYPHOON_API_KEY', secret)
    original = httpx.AsyncClient
    def handler(request):
        assert request.url.host == 'api.opentyphoon.ai'
        assert request.headers['Authorization'] == 'Bearer ' + secret
        return httpx.Response(401, json={'error': secret})
    monkeypatch.setattr(main.httpx, 'AsyncClient', lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs))
    r = client.post('/api/drafts', json={'context':context(),'text':'ใส่ปุ๋ยคอกสิบกิโล'})
    assert r.status_code == 503
    assert secret not in r.text

def test_asr_timeout_and_never_forwards_typhoon_key(client, monkeypatch):
    monkeypatch.setenv('TYPHOON_API_KEY', 'must-not-go-to-asr')
    original = httpx.AsyncClient
    def handler(request):
        assert 'authorization' not in request.headers
        assert b'RIFF' in request.content
        raise httpx.ReadTimeout('timeout', request=request)
    monkeypatch.setattr(main.httpx, 'AsyncClient', lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs))
    wav = io.BytesIO()
    sf.write(wav, np.sin(np.arange(16000)*.1)*.2, 16000, format='WAV')
    r = client.post('/api/transcribe', files={'file':('test.wav',wav.getvalue(),'audio/wav')})
    assert r.status_code == 504
    assert 'must-not-go-to-asr' not in r.text

def test_health_forwards_worker_telemetry_and_counts_text_calls(client, monkeypatch):
    monkeypatch.setenv('TYPHOON_API_KEY', 'unit-test-monitoring-key')
    original = httpx.AsyncClient
    def handler(request):
        if request.url.path == '/health':
            return httpx.Response(200, json={'status': 'ready', 'model_id': 'typhoon-ai/typhoon-isan-asr-whisper', 'runtime': {'active_requests': 1, 'requests_total': 4, 'ram_mb': 3000}})
        return httpx.Response(200, json={'choices': [{'message': {'content': 'พร้อม'}}]})
    monkeypatch.setattr(main.httpx, 'AsyncClient', lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs))
    assert client.post('/api/check-text').status_code == 200
    status = client.get('/api/health').json()
    assert status['asr']['runtime']['active_requests'] == 1
    assert status['asr']['runtime']['ram_mb'] == 3000
    assert status['text']['runtime']['requests_total'] == 1
    assert status['text']['runtime']['successes_total'] == 1
    assert status['text']['runtime']['active_requests'] == 0
    assert 'unit-test-monitoring-key' not in str(status)


def test_hosted_isan_uses_exact_model_and_server_key(client,monkeypatch):
    monkeypatch.setenv('ASR_PROVIDER','hosted');monkeypatch.setenv('TYPHOON_API_KEY','hosted-test-key')
    monkeypatch.setattr(main,'hosted_asr_monitor',RuntimeMonitor())
    original=httpx.AsyncClient
    def handler(request):
        assert request.url.path=='/v1/audio/transcriptions'
        assert request.headers['Authorization']=='Bearer hosted-test-key'
        assert b'typhoon-isan-asr-realtime' in request.content
        return httpx.Response(200,json={'text':'มื้อนี้ใส่ปุ๋ย'})
    monkeypatch.setattr(main.httpx,'AsyncClient',lambda **kwargs:original(transport=httpx.MockTransport(handler),**kwargs))
    wav=io.BytesIO();sf.write(wav,np.sin(np.arange(16000)*.1)*.2,16000,format='WAV')
    r=client.post('/api/transcribe',files={'file':('test.wav',wav.getvalue(),'audio/wav')})
    assert r.status_code==200 and r.json()['model_id']=='typhoon-isan-asr-realtime'
    assert r.json()['provider']=='Typhoon hosted API' and 'hosted-test-key' not in r.text
    assert client.get('/api/health').json()['asr']['status']=='ready'


def test_shared_alias_cannot_be_resolved_by_llm_guess(client,monkeypatch):
    async def completion(*args,**kwargs):return json.dumps({'item':'ปุ๋ยหมักสูตรมูลสัตว์','quantity':20,'unit':'กิโลกรัม'}),10
    monkeypatch.setattr(main,'text_completion',completion)
    r=client.post('/api/drafts',json={'context':context(),'text':'มื้อนี้ใส่ปุ๋ยหมักยี่สิบโล'}).json()
    assert r['fields']['item'] is None and len(r['registry_candidates'])==2
    r=client.post('/api/drafts',json={'context':context(),'text':'ใส่ปุ๋ยหมักสูตรพืชยี่สิบโล'}).json()
    assert r['fields']['item']=='ปุ๋ยหมักสูตรพืช' and len(r['registry_candidates'])==1


def test_care_extraction_uses_selected_input_category(client,monkeypatch):
    async def completion(messages,*args,**kwargs):
        request=json.loads(messages[-1]['content'])
        assert request['registry_demo'] and all(e['category']=='fertilizer' for e in request['registry_demo'])
        return json.dumps({'item':'ปุ๋ยคอก','quantity':20,'unit':'กิโลกรัม'}),10
    monkeypatch.setattr(main,'text_completion',completion)
    r=client.post('/api/drafts',json={'context':context(),'input_kind':'fertilizer','text':'ใส่ปุ๋ยคอกยี่สิบกิโล'})
    assert r.status_code==200
    assert r.json()['input_kind']=='fertilizer' and not r.json()['conflicts']
    wrong=client.post('/api/drafts/manual',json={'context':context(),'input_kind':'fertilizer','text':'ใช้น้ำหมักหอยเชอรี่ยี่สิบลิตร'}).json()
    assert wrong['conflicts'] and not wrong['registry_candidates']


@pytest.mark.parametrize('raw,expected,kind', [
    ('ใช้ปุ๋ยน้ํามักหอยแครงสามสิบลิตร', 'ปุ๋ยน้ํามักหอยแครง', 'fertilizer'),
    ('ใช้น้ำหมักหอยแครงสามสิบลิตร', 'น้ำหมักหอยแครง', 'ferment'),
    ('ใช้น้ำหมักหอยแครง 30 ลิตร', 'น้ำหมักหอยแครง', None),
    ('ใส่ปุ๋ยสูตรใหม่ยี่สิบกิโลกรัม', 'ปุ๋ยสูตรใหม่', 'fertilizer'),
    ('ใส่ปุ๋ยหมักสูตรสาหร่ายสามสิบกิโลกรัม', 'ปุ๋ยหมักสูตรสาหร่าย', 'fertilizer'),
])
def test_unknown_spoken_ingredient_never_becomes_llm_registry_guess(client, monkeypatch, raw, expected, kind):
    async def completion(*args, **kwargs):
        return json.dumps({'item':'ปุ๋ยหมักสูตรมูลสัตว์','quantity':30,'unit':'ลิตร',
                           'item_candidates':['ปุ๋ยหมักสูตรมูลสัตว์']}), 10
    monkeypatch.setattr(main, 'text_completion', completion)
    response = client.post('/api/drafts', json={'context':context(), 'input_kind':kind, 'text':raw})
    assert response.status_code == 200
    result = response.json()
    assert result['fields']['item'] == expected
    assert result['source']['text'] == raw
    assert result['registry_candidates'] == result['item_candidates'] == []
    assert result['item_notice'] and result['fields']['quantity'] == 30
    if kind == 'fertilizer' and 'หอย' in raw:
        assert result['conflicts']
    elif kind == 'ferment':
        assert not result['conflicts']


def test_quantity_only_correction_has_no_invented_ingredient(client, monkeypatch):
    async def completion(*args, **kwargs):
        return json.dumps({'item':'ปุ๋ยหมักสูตรพืช','quantity':30,'unit':'ลิตร'}), 10
    monkeypatch.setattr(main, 'text_completion', completion)
    result = client.post('/api/drafts', json={'context':context(), 'text':'สามสิบลิตร'}).json()
    assert result['fields']['item'] is None
    assert result['registry_candidates'] == [] and result['item_notice']


@pytest.mark.parametrize('raw', ['ใช้น้ำหมักหอยเชอรี่สามสิบลิตร', 'ใช้น้ําหมักหอยเชอรี่สามสิบลิตร'])
def test_explicit_registered_name_overrides_wrong_model_identity(client, monkeypatch, raw):
    async def completion(*args, **kwargs):
        return json.dumps({'item':'น้ำหมักปลา','quantity':30,'unit':'ลิตร'}), 10
    monkeypatch.setattr(main, 'text_completion', completion)
    result = client.post('/api/drafts', json={'context':context(), 'input_kind':'ferment', 'text':raw}).json()
    assert result['fields']['item'] == 'น้ำหมักหอยเชอรี่'
    assert [e['id'] for e in result['registry_candidates']] == ['liq-01']
    assert result['item_notice'] is None
