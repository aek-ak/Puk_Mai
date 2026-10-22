import json
import uuid
from datetime import datetime, timedelta
import pytest
from fastapi.testclient import TestClient
from backend import main
from backend.domain import BKK

@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.delenv('DATABASE_URL',raising=False)
    monkeypatch.setattr(main,'DB_PATH',tmp_path/'ics.sqlite3')
    monkeypatch.setenv('DEMO_MODE','true')
    monkeypatch.setenv('EVIDENCE_DIR',str(tmp_path/'evidence'))
    with TestClient(main.app) as c:yield c

def login(c,who):
    r=c.post('/api/auth/demo-login',json={'user_id':who});assert r.status_code==200,r.text


def ok(r):
    assert r.status_code==200,r.text
    return r.json()

def command(c,path,obj,action,reason='ตรวจข้อมูลสาธิตครบแล้ว',fields=None):
    return c.post(path,json={'version':obj['version'],'action':action,'reason':reason,'fields':fields or {}})

def create(c,activity='input',registry_id='liq-01',plot='plot-01',quantity=20,already_used=True,client_id=None):
    payload={'context':{'plot_id':plot,'activity':activity,'activity_date':datetime.now(BKK).date().isoformat()},'fields':{'item':'ถั่วเหลือง' if activity=='harvest' else 'น้ำหมักหอยเชอรี่','quantity':quantity,'unit':'กิโลกรัม' if activity in ('plant','harvest','deliver') else 'ลิตร','destination':'จุดรับผักไหม' if activity=='deliver' else None},'registry_id':registry_id,'client_request_id':client_id or str(uuid.uuid4()),'already_used':already_used}
    return c.post('/api/activities',json=payload)

def submit(c,a):return ok(command(c,f'/api/activities/{a["id"]}/action',a,'submit'))

def approve(c,a):
    for who,action in [('extension-1','complete'),('inspector-1','inspect'),('manager-1','approve')]:
        login(c,who);a=ok(command(c,f'/api/activities/{a["id"]}/action',a,action,fields={'acknowledge_rules':True}))
    return a

def test_demo_roles_auth_scope_and_production_gate(client,monkeypatch):
    assert client.get('/api/activities').status_code==401
    assert len(client.get('/api/auth/demo-accounts').json()['accounts'])>=12
    login(client,'farmer-1')
    w=ok(client.get('/api/workspace'));assert len(w['plots'])==3
    assert create(client,plot='plot-04').status_code==403
    login(client,'extension-1')
    w=ok(client.get('/api/workspace'));assert len(w['members'])==3
    assert create(client,plot='plot-08').status_code==403
    login(client,'auditor-1');assert create(client).status_code==403
    login(client,'technical-1');assert create(client).status_code==403
    monkeypatch.setenv('DEMO_MODE','false')
    assert client.post('/api/auth/demo-login',json={'user_id':'manager-1'},headers={'X-Pukmai-Request':'1'}).status_code==404
    assert client.get('/api/activities').status_code==401


def test_care_kind_filters_registry_and_is_validated_and_preserved(client):
    login(client,'farmer-1')
    for kind, ident in [('fertilizer','fert-03'),('ferment','liq-01')]:
        entries=ok(client.get('/api/registry',params={'activity':'input','input_kind':kind}))
        assert entries and all(e['category']==kind for e in entries)
        ok(client.post('/api/favorites',json={'registry_id':ident}))
        favorites=ok(client.get('/api/favorites',params={'activity':'input','input_kind':kind}))
        assert favorites and all(e['category']==kind for e in favorites)
        payload={'context':{'plot_id':'plot-01','activity':'input','activity_date':datetime.now(BKK).date().isoformat()},'input_kind':kind,'fields':{'item':'ชื่อที่เลือก','quantity':20,'unit':'กิโลกรัม' if kind=='fertilizer' else 'ลิตร'},'registry_id':ident,'client_request_id':str(uuid.uuid4())}
        a=ok(client.post('/api/activities',json=payload))
        assert a['input_kind']==kind
        assert submit(client,a)['input_kind']==kind
        payload.update(registry_id='liq-01' if kind=='fertilizer' else 'fert-03',client_request_id=str(uuid.uuid4()))
        assert client.post('/api/activities',json=payload).status_code==422
    a=ok(create(client))
    edited=client.post(f'/api/activities/{a["id"]}/action',json={'version':a['version'],'action':'edit','fields':{'input_kind':'fertilizer'}})
    assert edited.status_code==422


def test_all_role_write_permissions_remain_enforced_by_server(client):
    login(client,'farmer-1')
    harvest=approve(client,submit(client,ok(create(client,'harvest',None,quantity=100))))
    for who in ('farmer-1','extension-1','inspector-1','manager-1','warehouse-1','auditor-1','technical-1'):
        login(client,who)
        activity=create(client)
        assert activity.status_code == (200 if who in ('farmer-1','extension-1') else 403)
        entry=next(e for e in ok(client.get('/api/registry?activity=all&include_unapproved=true')) if e['id']=='liq-01')
        registry=client.post('/api/registry/liq-01/decision',json={'version':entry['version'],'action':'edit','reason':'ทดสอบสิทธิ์บทบาท','fields':{}})
        assert registry.status_code == (200 if who=='manager-1' else 403)
        receipt=client.post('/api/receiving',json={'harvest_id':harvest['id'],'warehouse':'คลังทดสอบสิทธิ์','bags':[{'code':'','weight_kg':1}],'client_request_id':str(uuid.uuid4())})
        assert receipt.status_code == (200 if who=='warehouse-1' else 403)
        report=client.get('/api/reports/activities.xlsx')
        assert report.status_code == (403 if who=='technical-1' else 200)


def test_receipt_list_shows_current_hold_created_after_receiving(client):
    login(client,'farmer-1')
    harvest=approve(client,submit(client,ok(create(client,'harvest',None,quantity=100))))
    login(client,'warehouse-1')
    receipt=ok(client.post('/api/receiving',json={'harvest_id':harvest['id'],'warehouse':'คลังทดสอบ','bags':[{'code':'','weight_kg':10}],'client_request_id':str(uuid.uuid4())}))
    assert receipt['status']=='received'
    login(client,'manager-1')
    ok(client.post('/api/nonconformities',json={'plot_id':'plot-01','cycle_id':'cycle-01','description':'พบปัญหาหลังรับผลผลิต','assignee_id':'farmer-1','due_date':datetime.now(BKK).date().isoformat(),'hold_produce':True}))
    current=next(r for r in ok(client.get('/api/work/receipt')) if r['id']==receipt['id'])
    assert current['status']=='held' and current['current_hold_reasons']
    login(client,'warehouse-1')
    assert all(b['status']=='held' for b in ok(client.get('/api/inventory')))

def test_favorite_flow_approval_return_versions_and_audit(client):
    login(client,'farmer-1')
    ok(client.post('/api/favorites',json={'registry_id':'liq-01'}))
    assert ok(client.get('/api/favorites'))[0]['id']=='liq-01'
    a=submit(client,ok(create(client)))
    # Forging role through a header does not grant approval.
    assert client.post(f'/api/activities/{a["id"]}/action',headers={'X-Role':'manager'},json={'version':a['version'],'action':'approve','reason':'forged'}).status_code==403
    login(client,'extension-1')
    a=ok(command(client,f'/api/activities/{a["id"]}/action',a,'return','กรุณาตรวจปริมาณ'))
    login(client,'farmer-1')
    a=ok(command(client,f'/api/activities/{a["id"]}/action',a,'edit',fields={'fields':{'item':'น้ำหมักหอยเชอรี่','quantity':25,'unit':'ลิตร'}}))
    a=submit(client,a);a=approve(client,a)
    assert a['status']=='internally_approved'
    events=ok(client.get(f'/api/audit/activity/{a["id"]}'))
    assert [e['event'] for e in events]==['created','submit','return','edit','submit','complete','inspect','approve']
    assert events[3]['before']['fields']['quantity']==20
    assert events[3]['after']['fields']['quantity']==25
    assert command(client,f'/api/activities/{a["id"]}/action',a,'approve').status_code==409
    login(client,'farmer-1');assert command(client,f'/api/activities/{a["id"]}/action',a,'edit').status_code==409

def test_registry_ambiguity_and_favorites_follow_suspension(client):
    login(client,'farmer-1')
    entries=ok(client.get('/api/registry',params={'q':'ปุ๋ยหมัก'}));assert {e['id'] for e in entries}=={'fert-01','fert-02'}
    for ident in ('liq-01','fert-01','fert-03'):ok(client.post('/api/favorites',json={'registry_id':ident}))
    assert client.post('/api/favorites',json={'registry_id':'liq-02'}).status_code==409
    ok(client.post('/api/favorites',json={'registry_id':'liq-02','replace_id':'fert-03'}))
    login(client,'manager-1')
    entry=next(e for e in ok(client.get('/api/registry',params={'include_unapproved':'true'})) if e['id']=='liq-01')
    ok(command(client,'/api/registry/liq-01/decision',entry,'suspend','ทบทวนสูตร'))
    login(client,'farmer-1')
    favorite=next(e for e in ok(client.get('/api/favorites')) if e['id']=='liq-01')
    assert not favorite['usable'] and favorite['status']=='suspended'
    assert create(client,already_used=False).status_code==422
    a=submit(client,ok(create(client,already_used=True)));assert any(f['code']=='input_status' for f in a['rule_flags'])

def test_input_request_more_info_approval_and_snapshot_history(client):
    login(client,'farmer-1')
    req=ok(client.post('/api/input-requests',json={'name':'น้ำหมักใบไม้','category':'ferment','purpose':'ดูแลต้นถั่ว','allowed_units':['ลิตร'],'client_request_id':str(uuid.uuid4())}))
    login(client,'inspector-1');assert command(client,f'/api/input-requests/{req["id"]}/action',req,'approve').status_code==403
    login(client,'manager-1');req=ok(command(client,f'/api/input-requests/{req["id"]}/action',req,'needs_info','ขอสูตรและแหล่งที่มา'))
    login(client,'farmer-1');req=ok(command(client,f'/api/input-requests/{req["id"]}/action',req,'reply','เพิ่มข้อมูล',{'formula':'ใบไม้และกากน้ำตาล','source':'ทำเองในกลุ่ม'}))
    login(client,'manager-1');req=ok(command(client,f'/api/input-requests/{req["id"]}/action',req,'approve','ตรวจหลักฐานแล้ว'))
    login(client,'farmer-1');a=submit(client,ok(create(client,registry_id=req['registry_id'])))
    snapshot=a['registry_snapshot']
    login(client,'manager-1');entry=next(e for e in ok(client.get('/api/registry',params={'include_unapproved':'true'})) if e['id']==req['registry_id'])
    ok(command(client,f'/api/registry/{entry["id"]}/decision',entry,'edit','แก้รายละเอียดทะเบียน',{'formula':'สูตรเวอร์ชันใหม่'}))
    login(client,'farmer-1');saved=next(x for x in ok(client.get('/api/activities')) if x['id']==a['id'])
    assert saved['registry_snapshot']==snapshot
    assert any(n['kind']=='input_request' for n in ok(client.get('/api/notifications')))

def test_idempotency_context_units_and_concurrent_version(client):
    login(client,'farmer-1');key=str(uuid.uuid4())
    a=ok(create(client,client_id=key));assert ok(create(client,client_id=key))['id']==a['id']
    assert create(client,client_id=key,quantity=30).status_code==409
    assert client.post('/api/activities',json={'context':{'plot_id':'plot-01','cycle_id':'cycle-02','activity':'input','activity_date':datetime.now(BKK).date().isoformat()},'fields':{'item':'ปุ๋ย','quantity':2,'unit':'กิโลกรัม'},'client_request_id':str(uuid.uuid4())}).status_code==422
    updated=submit(client,a)
    assert command(client,f'/api/activities/{a["id"]}/action',a,'submit').status_code==409
    assert updated['version']==a['version']+1

def test_harvest_receiving_lot_trace_balance_and_mix_blocks(client):
    login(client,'farmer-1');plant=submit(client,ok(create(client,'plant','seed-01',quantity=10)));approve(client,plant)
    login(client,'farmer-1');harvest=submit(client,ok(create(client,'harvest',None,quantity=900)));harvest=approve(client,harvest)
    login(client,'warehouse-1')
    receipt=ok(client.post('/api/receiving',json={'harvest_id':harvest['id'],'warehouse':'คลังสาธิต','bags':[{'code':'COMM-001','weight_kg':100},{'code':'COMM-002','weight_kg':150}],'client_request_id':str(uuid.uuid4())}))
    assert receipt['actual_weight_kg']==250 and receipt['reported_quantity']==900
    bags=sorted(ok(client.get('/api/inventory')),key=lambda b:b['code']);assert len(bags)==2
    key=str(uuid.uuid4());payload={'name':'ล็อตทดสอบ','allocations':[{'bag_id':bags[0]['id'],'weight_kg':60},{'bag_id':bags[1]['id'],'weight_kg':120}],'client_request_id':key}
    lot=ok(client.post('/api/lots',json=payload));assert ok(client.post('/api/lots',json=payload))['id']==lot['id']
    assert client.post('/api/lots',json={**payload,'client_request_id':str(uuid.uuid4())}).status_code==409
    lot=ok(command(client,f'/api/lots/{lot["id"]}/close',lot,'close'))
    trace=ok(client.get(f'/api/lots/{lot["id"]}/trace'));assert trace['total_kg']==180
    assert trace['sources'][0]['plot']['id']=='plot-01'
    forward=ok(client.get(f'/api/activities/{plant["id"]}/trace'));assert lot['id'] in [x['id'] for x in forward['lots']]
    remaining=sum(b['remaining_kg'] for b in ok(client.get('/api/inventory')));assert remaining==70
    # A different demo member has T1; mixed-status lots are never allowed.
    login(client,'farmer-4');h2=submit(client,ok(create(client,'harvest',None,plot='plot-08',quantity=100)))
    login(client,'warehouse-1');ok(client.post('/api/receiving',json={'harvest_id':h2['id'],'warehouse':'คลัง','bags':[{'weight_kg':50}],'client_request_id':str(uuid.uuid4())}))
    all_bags=ok(client.get('/api/inventory'));organic=next(b for b in all_bags if b['standard']=='Organic' and b['remaining_kg']>0);t1=next(b for b in all_bags if b['standard']=='T1')
    assert client.post('/api/lots',json={'name':'ปะปน','allocations':[{'bag_id':organic['id'],'weight_kg':1},{'bag_id':t1['id'],'weight_kg':1}],'client_request_id':str(uuid.uuid4())}).status_code==409

def test_nc_hold_evidence_review_manager_close_and_release(client):
    login(client,'farmer-1');harvest=submit(client,ok(create(client,'harvest',None,quantity=100)));harvest=approve(client,harvest)
    nc=ok(client.post('/api/nonconformities',json={'plot_id':'plot-01','cycle_id':'cycle-01','description':'ตรวจแหล่งที่มาปัจจัย','assignee_id':'farmer-1','due_date':datetime.now(BKK).date().isoformat()}))
    login(client,'warehouse-1');receipt=ok(client.post('/api/receiving',json={'harvest_id':harvest['id'],'warehouse':'คลัง','bags':[{'weight_kg':50}],'client_request_id':str(uuid.uuid4())}));assert receipt['status']=='held'
    bag=ok(client.get('/api/inventory'))[0];lot=ok(client.post('/api/lots',json={'name':'ล็อตพัก','allocations':[{'bag_id':bag['id'],'weight_kg':50}],'client_request_id':str(uuid.uuid4())}))
    assert command(client,f'/api/lots/{lot["id"]}/close',lot,'close').status_code==409
    login(client,'farmer-1');evidence=ok(client.post('/api/evidence',files={'file':('proof.pdf',b'%PDF-1.4\n demo evidence','application/pdf')}))
    nc=ok(command(client,f'/api/nonconformities/{nc["id"]}/action',nc,'submit_evidence','แก้ไขแล้ว',{'evidence':[evidence['id']]}))
    login(client,'manager-1');assert command(client,f'/api/nonconformities/{nc["id"]}/action',nc,'close').status_code==409
    login(client,'inspector-1');nc=ok(command(client,f'/api/nonconformities/{nc["id"]}/action',nc,'review','ตรวจหลักฐานแล้ว'))
    login(client,'manager-1');nc=ok(command(client,f'/api/nonconformities/{nc["id"]}/action',nc,'close','ปิดข้อบกพร่อง'))
    ok(command(client,f'/api/receiving/{receipt["id"]}/release',receipt,'release','ครบเงื่อนไขแล้ว'))
    login(client,'warehouse-1');ok(command(client,f'/api/lots/{lot["id"]}/close',lot,'close'))

def test_approved_amendment_creates_new_version_not_overwrite(client):
    login(client,'farmer-1');a=approve(client,submit(client,ok(create(client))))
    login(client,'farmer-1');am=ok(client.post(f'/api/activities/{a["id"]}/amendments',json={'fields':{'item':'น้ำหมักหอยเชอรี่','quantity':21,'unit':'ลิตร'},'reason':'แจ้งปริมาณคลาดเคลื่อน','client_request_id':str(uuid.uuid4())}))
    login(client,'manager-1');am=ok(command(client,f'/api/amendments/{am["id"]}/action',am,'approve','อนุญาตเปิดเวอร์ชันแก้ไข'))
    all_items=ok(client.get('/api/activities'));old=next(x for x in all_items if x['id']==a['id']);new=next(x for x in all_items if x['id']==am['new_activity_id'])
    assert old['fields']['quantity']==20 and old['status']=='internally_approved'
    assert new['fields']['quantity']==21 and new['supersedes_id']==old['id'] and new['status']=='submitted'

def test_batch_atomic_scoped_and_no_approval_shortcut(client):
    login(client,'farmer-1');a=ok(create(client));b=ok(create(client,quantity=10))
    entries=[{'id':x['id'],'version':x['version']} for x in (a,b)]
    assert client.post('/api/activity-batches',json={'entries':entries,'action':'approve','reason':'forged'}).status_code==403
    result=ok(client.post('/api/activity-batches',json={'entries':entries,'action':'submit'}));assert all(x['status']=='submitted' for x in result)
    login(client,'extension-2');assert command(client,f'/api/activities/{a["id"]}/action',result[0],'complete').status_code==403


def test_edit_retry_and_amendment_context_do_not_overwrite_approved(client):
    login(client,'farmer-1');a=submit(client,ok(create(client)))
    login(client,'extension-1');a=ok(command(client,f'/api/activities/{a["id"]}/action',a,'return','ตรวจจำนวนใหม่'))
    login(client,'farmer-1')
    body={'version':a['version'],'action':'edit','fields':{'edit_request_id':str(uuid.uuid4()),'fields':{**a['fields'],'quantity':26}}}
    edited=ok(client.post(f'/api/activities/{a["id"]}/action',json=body))
    assert ok(client.post(f'/api/activities/{a["id"]}/action',json=body))['version']==edited['version']
    a=approve(client,submit(client,edited));login(client,'farmer-1')
    ctx={**a['context'],'plot_id':'plot-03','cycle_id':'cycle-03'}
    am=ok(client.post(f'/api/activities/{a["id"]}/amendments',json={'context':ctx,'fields':a['fields'],'reason':'ระบุแปลงเดิมผิด','client_request_id':str(uuid.uuid4())}))
    login(client,'manager-1');am=ok(command(client,f'/api/amendments/{am["id"]}/action',am,'approve'))
    all_items=ok(client.get('/api/activities'));new=next(x for x in all_items if x['id']==am['new_activity_id']);old=next(x for x in all_items if x['id']==a['id'])
    assert old['context']['plot_id']=='plot-01' and new['context']['plot_id']=='plot-03'
    assert 'approved_at' not in new and new['status']=='submitted'


def test_current_registry_version_expiry_scope_and_batch_ack(client):
    login(client,'farmer-1')
    registry=next(r for r in ok(client.get('/api/registry')) if r['id']=='liq-01')
    login(client,'manager-1')
    ok(command(client,'/api/registry/liq-01/decision',registry,'edit','จำกัดพืช',{'scope':{'crops':['ข้าวหอมมะลิ'],'standards':['Organic']}}))
    login(client,'farmer-1');assert create(client,already_used=False).status_code==422
    a=submit(client,ok(create(client)))
    for who,act in [('extension-1','complete'),('inspector-1','inspect')]:login(client,who);a=ok(command(client,f'/api/activities/{a["id"]}/action',a,act))
    login(client,'manager-1')
    payload={'entries':[{'id':a['id'],'version':a['version']}],'action':'approve','reason':'พิจารณาเป็นชุด'}
    assert client.post('/api/activity-batches',json=payload).status_code==422
    payload['acknowledge_rules']=True;assert client.post('/api/activity-batches',json=payload).status_code==200


def test_original_and_correction_sources_preserved(client):
    login(client,'farmer-1')
    ctx={'plot_id':'plot-01','activity':'input','activity_date':datetime.now(BKK).date().isoformat()}
    first=ok(client.post('/api/drafts/manual',json={'context':ctx,'text':'ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร'}))
    correction=ok(client.post('/api/drafts/manual',json={'context':ctx,'text':'แก้เป็นยี่สิบห้าลิตร'}))
    a=ok(client.post('/api/activities',json={'context':ctx,'fields':{'item':'น้ำหมักหอยเชอรี่','quantity':25,'unit':'ลิตร'},'draft_id':correction['id'],'draft_ids':[first['id'],correction['id']],'client_request_id':str(uuid.uuid4())}))
    assert a['original_transcript']==first['source']['text'] and len(a['proposal_history'])==2
    assert a['proposal_history'][1]['source']['text']==correction['source']['text']
