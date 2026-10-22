"""SQLite-backed ICS workflows with server-side demo sessions and role checks."""
import hashlib
import json
import os
import secrets
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile, File
from fastapi.responses import FileResponse
from pydantic import Field, field_validator
from backend.demo import demo_data, ROLE_NAMES, STATUS_NAMES
from backend.domain import BKK, Context, Fields, StrictModel, missing_fields, input_categories
from backend.database import PostgresConnection
from backend.security import request_cache, request_context, consume_budget

def now(): return datetime.now(BKK).isoformat()
def uid(): return str(uuid.uuid4())
def pack(value): return json.dumps(value, ensure_ascii=False, sort_keys=True)
def fail(code, message): raise HTTPException(code, message)

class Login(StrictModel):
    user_id: str

class ActivityInput(StrictModel):
    context: Context
    input_kind: Literal['fertilizer','ferment'] | None = None
    fields: Fields
    client_request_id: str = Field(min_length=8, max_length=120)
    registry_id: str | None = None
    registry_version: int | None = Field(default=None,ge=1)
    draft_id: str | None = None
    draft_ids: list[str] = Field(default_factory=list,max_length=20)
    member_id: str | None = None
    already_used: bool = True
    evidence: list[str] = Field(default_factory=list, max_length=20)
    conflicts_confirmed: bool = False
    note: str = Field(default='', max_length=1500)

class Command(StrictModel):
    version: int = Field(ge=1)
    action: str = Field(max_length=40)
    reason: str = Field(default='', max_length=2000)
    assignee_id: str | None = None
    fields: dict = Field(default_factory=dict)

class Batch(StrictModel):
    entries: list[dict] = Field(min_length=1, max_length=100)
    action: str
    reason: str = ''
    acknowledge_rules: bool = False

class FavoriteInput(StrictModel):
    registry_id: str
    replace_id: str | None = None

class InputRequest(StrictModel):
    name: str = Field(min_length=2, max_length=150)
    category: Literal['seed','fertilizer','ferment','other']
    formula: str = Field(default='', max_length=2000)
    source: str = Field(default='', max_length=300)
    purpose: str = Field(min_length=2, max_length=500)
    allowed_units: list[str] = Field(default_factory=lambda:['กิโลกรัม'])
    member_id: str | None = None
    evidence: list[str] = Field(default_factory=list, max_length=20)
    client_request_id: str = Field(min_length=8, max_length=120)

class NCInput(StrictModel):
    plot_id: str
    cycle_id: str
    activity_id: str | None = None
    description: str = Field(min_length=3, max_length=2000)
    assignee_id: str
    due_date: date
    hold_produce: bool = True

class ReceiveInput(StrictModel):
    harvest_id: str
    warehouse: str = Field(min_length=1, max_length=120)
    bags: list[dict] = Field(min_length=1, max_length=100)
    client_request_id: str = Field(min_length=8, max_length=120)

class LotInput(StrictModel):
    name: str = Field(min_length=2, max_length=150)
    allocations: list[dict] = Field(min_length=1, max_length=100)
    client_request_id: str = Field(min_length=8, max_length=120)

class AmendmentInput(StrictModel):
    fields: Fields
    context: Context | None = None
    reason: str = Field(min_length=3, max_length=2000)
    client_request_id: str = Field(min_length=8, max_length=120)

def grams(value):
    if isinstance(value, bool): fail(422,'น้ำหนักต้องเป็นตัวเลขมากกว่าศูนย์')
    try:
        amount=Decimal(str(value))*1000
        if not amount.is_finite() or amount <= 0 or amount != amount.to_integral_value(): raise ValueError()
        return int(amount)
    except (InvalidOperation, ValueError, TypeError): fail(422,'น้ำหนักต้องมากกว่าศูนย์และละเอียดไม่เกินหนึ่งกรัม')

class ICS:
    def __init__(self, connection_factory):
        self.db=connection_factory
        self.proposal_getter=None
        from backend.accounts import Accounts
        self.accounts=Accounts(self)

    @contextmanager
    def transaction(self):
        connection=self.db()
        try:
            connection.execute('BEGIN IMMEDIATE')
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally: connection.close()

    def initialize(self, c):
        c.executescript('''
        CREATE TABLE IF NOT EXISTS ics_entities (kind TEXT NOT NULL,id TEXT PRIMARY KEY,payload TEXT NOT NULL,version INTEGER NOT NULL,updated_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS ics_kind ON ics_entities(kind);
        CREATE TABLE IF NOT EXISTS ics_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS ics_audit (id TEXT PRIMARY KEY,kind TEXT NOT NULL,entity_id TEXT NOT NULL,actor_id TEXT NOT NULL,actor_role TEXT NOT NULL,event TEXT NOT NULL,reason TEXT NOT NULL,before_data TEXT,after_data TEXT,created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS ics_idempotency (user_id TEXT NOT NULL,request_id TEXT NOT NULL,operation TEXT NOT NULL,body_hash TEXT NOT NULL,entity_id TEXT NOT NULL,PRIMARY KEY(user_id,request_id,operation));
        CREATE TABLE IF NOT EXISTS ics_favorites (user_id TEXT NOT NULL,registry_id TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(user_id,registry_id));
        CREATE TABLE IF NOT EXISTS ics_allocations (lot_id TEXT NOT NULL,bag_id TEXT NOT NULL,weight_g INTEGER NOT NULL CHECK(weight_g>0),PRIMARY KEY(lot_id,bag_id));
        CREATE TABLE IF NOT EXISTS ics_bag_codes (code TEXT PRIMARY KEY,bag_id TEXT NOT NULL UNIQUE);
        CREATE INDEX IF NOT EXISTS ics_allocation_bag ON ics_allocations(bag_id);
        CREATE INDEX IF NOT EXISTS ics_audit_entity ON ics_audit(kind,entity_id,created_at,id);
        CREATE INDEX IF NOT EXISTS ics_kind_updated ON ics_entities(kind,updated_at DESC,id);
        ''')
        if isinstance(c,PostgresConnection):
            for label,expr in [('area',"payload::jsonb->>'area_id'"),('member',"payload::jsonb->>'member_id'"),('recipient',"payload::jsonb->>'recipient_id'"),('cycle',"payload::jsonb#>>'{cycle,id}'")]:
                c.execute(f'CREATE INDEX IF NOT EXISTS ics_scope_{label} ON ics_entities(kind,({expr}),updated_at DESC,id)')
        self.accounts.initialize(c)
        if not self.demo_mode() and any(u.get('demo') for u in self.all(c,'user')):
            raise RuntimeError('Live mode requires a clean database; preserve the demo database separately')
        if self.demo_mode():
            seed=demo_data()
            for collection,kind in [('users','user'),('members','member'),('plots','plot'),('cycles','cycle'),('registry','registry')]:
                for obj in seed[collection]:
                    c.execute('INSERT OR IGNORE INTO ics_entities VALUES (?,?,?,?,?)',(kind,obj['id'],pack({**obj,'version':obj.get('version',1)}),obj.get('version',1),now()))
        settings={'id':'rules','backdate_days':7,'yield_deviation_percent':50,'demo':self.demo_mode(),'version':1}
        c.execute('INSERT OR IGNORE INTO ics_entities VALUES (?,?,?,?,?)',('settings','rules',pack(settings),1,now()))

    def get(self,c,kind,ident):
        cache=request_cache.get();key=('entity',kind,ident)
        if cache is not None and key in cache:return cache[key]
        row=c.execute('SELECT payload FROM ics_entities WHERE kind=? AND id=?',(kind,ident)).fetchone()
        if not row: fail(404,'ไม่พบรายการที่ต้องการ')
        result=json.loads(row[0])
        if cache is not None:cache[key]=result
        return result

    def all(self,c,kind):
        return self.find(c,kind)

    def find(self,c,kind,**filters):
        import re
        cache=request_cache.get();key=('find',kind,tuple((k,tuple(v) if isinstance(v,list) else v) for k,v in filters.items()))
        if cache is not None and key in cache:return cache[key]
        where=['kind=?'];params=[kind]
        for path,value in filters.items():
            if not re.fullmatch(r'[a-z_]+(?:\.[a-z_]+)*',path):raise ValueError('Invalid internal JSON path')
            if path=='id':expr='id'
            elif isinstance(c,PostgresConnection):expr=("payload::jsonb->>'"+path+"'") if '.' not in path else ("payload::jsonb#>>'{"+path.replace('.',',')+"}'")
            else:expr="json_extract(payload,'$."+path+"')"
            if isinstance(value,list):
                if not value:return []
                where.append(expr+' IN ('+','.join('?' for _ in value)+')');params.extend(value)
            else:where.append(expr+'=?');params.append(value)
        data=[json.loads(r[0]) for r in c.execute('SELECT payload FROM ics_entities WHERE '+' AND '.join(where)+' ORDER BY updated_at DESC,id',params)]
        if cache is not None:cache[key]=data
        return data

    def scoped(self,c,kind,user,**filters):
        if user['role']=='technical':return []
        if user['role']=='farmer':
            member_key='id' if kind=='member' else 'member_id'
            if member_key in filters and filters[member_key]!=user['member_id']:return []
            filters[member_key]=user['member_id']
        else:filters['area_id']=user['areas']
        return self.find(c,kind,**filters)

    def put(self,c,kind,obj,user,event,reason='',old=None):
        cache=request_cache.get()
        if cache is not None:cache.clear()
        obj={**obj,'version':old['version']+1 if old else 1,'updated_at':now()}
        if old:
            changed=c.execute('UPDATE ics_entities SET payload=?,version=?,updated_at=? WHERE id=? AND kind=? AND version=?',(pack(obj),obj['version'],obj['updated_at'],obj['id'],kind,old['version'])).rowcount
            if changed != 1: fail(409,'ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนทำรายการ')
        else: c.execute('INSERT INTO ics_entities VALUES (?,?,?,?,?)',(kind,obj['id'],pack(obj),obj['version'],obj['updated_at']))
        c.execute('INSERT INTO ics_audit VALUES (?,?,?,?,?,?,?,?,?,?)',(uid(),kind,obj['id'],user['id'],user['role'],event,reason,pack(old) if old else None,pack(obj),now()))
        return obj

    def check_version(self,obj,version):
        if obj['version'] != version: fail(409,'ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนทำรายการ')

    def role(self,user,*roles):
        if user['role'] not in roles: fail(403,'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้')

    def scope(self,user,obj):
        if user['role']=='technical': fail(403,'ผู้ดูแลเทคนิคไม่มีอำนาจเข้าถึงข้อมูล ICS')
        if user['role']=='farmer':
            if obj.get('member_id') != user['member_id']: fail(403,'ดูได้เฉพาะข้อมูลของตนเอง')
        elif obj.get('area_id') not in user['areas']: fail(403,'อยู่นอกพื้นที่ที่ได้รับอนุญาต')

    def visible(self,user,obj):
        try: self.scope(user,obj); return True
        except HTTPException: return False

    def demo_mode(self): return os.getenv('DEMO_MODE','false').lower()=='true'

    def current_user(self,request:Request):
        if not self.demo_mode():
            user=self.accounts.current_user(request)
            context=request_context.get()
            if context is not None:context['principal']=user
            return user
        token=request.cookies.get('pukmai_session','')
        if not token: fail(401,'กรุณาเลือกบัญชีสาธิตก่อน')
        with self.db() as c:
            row=c.execute('SELECT user_id,expires_at FROM ics_sessions WHERE token_hash=?',(hashlib.sha256(token.encode()).hexdigest(),)).fetchone()
            if not row or row[1] < now(): fail(401,'หมดเวลาเข้าสู่ระบบ กรุณาเลือกบัญชีอีกครั้ง')
            user=self.get(c,'user',row[0])
        if request.method not in ('GET','HEAD','OPTIONS'):
            origin=request.headers.get('origin')
            from urllib.parse import urlsplit
            if origin and urlsplit(origin).netloc != request.headers.get('host'): fail(403,'แหล่งที่มาของคำขอไม่ถูกต้อง')
        context=request_context.get()
        if context is not None:context['principal']=user
        return user

    def validate_context(self,c,user,context,member_id=None,write=False):
        plot=self.get(c,'plot',context.plot_id)
        self.scope(user,plot)
        if write: self.role(user,'farmer','extension')
        if member_id and member_id != plot['member_id']: fail(422,'สมาชิกกับแปลงไม่สัมพันธ์กัน')
        cycle=self.get(c,'cycle',context.cycle_id or plot['cycle_id'])
        if cycle['plot_id'] != plot['id'] or cycle['member_id'] != plot['member_id']: fail(422,'รอบการผลิตไม่ตรงกับแปลงและสมาชิก')
        day=context.activity_date.isoformat()
        if not cycle['starts_on'] <= day <= cycle['ends_on']: fail(422,'วันที่กิจกรรมอยู่นอกรอบการผลิต')
        return plot,cycle

    def registry_use(self,entry,cycle,day):
        reasons=[]
        if entry['status']!='approved': reasons.append(STATUS_NAMES.get(entry['status'],entry['status']))
        if entry.get('valid_from') and day < entry['valid_from']: reasons.append('ยังไม่ถึงวันเริ่มอนุมัติ')
        if entry.get('valid_until') and day > entry['valid_until']: reasons.append('หมดอายุการอนุมัติ')
        scope=entry.get('scope',{})
        if cycle and scope.get('crops') and cycle['crop'] not in scope['crops']: reasons.append('ไม่ได้อนุมัติสำหรับพืชนี้')
        if cycle and scope.get('standards') and cycle['standard'] not in scope['standards']: reasons.append('ไม่ตรงขอบเขตสถานะแปลง')
        return {'usable':not reasons,'reasons':reasons}

    def matches(self,entries,text):
        q=text.strip().casefold()
        if not q:return []
        exact=[e for e in entries if q in [e['id'].casefold(),e['code'].casefold(),e['name'].casefold(),*[a.casefold() for a in e.get('aliases',[])]]]
        return exact or [e for e in entries if q in e['name'].casefold() or any(q in a.casefold() for a in e.get('aliases',[]))]

    def mentioned(self,entries,text):
        # An LLM may choose a particular formula from a shared alias. Ground
        # candidate identities in the utterance; longer explicit names supersede
        # their shorter overlapping aliases, while unrelated mentions stay apart.
        raw=''.join(text.casefold().split())
        terms={}
        for entry in entries:
            for name in [entry['name'],entry['code'],*entry.get('aliases',[])]:
                term=''.join(name.casefold().split())
                if term and term in raw:terms.setdefault(term,set()).add(entry['id'])
        specific=[term for term in terms if not any(term!=other and term in other for other in terms)]
        identifiers={ident for term in specific for ident in terms[term]}
        return [entry for entry in entries if entry['id'] in identifiers]

    def evidence_check(self,c,user,ids):
        for ident in ids:
            entry=self.get(c,'evidence',ident)
            if entry['uploaded_by'] != user['id']:
                self.scope(user,entry)

    def idempotent(self,c,user,key,operation,body):
        digest=hashlib.sha256(pack(body).encode()).hexdigest()
        row=c.execute('SELECT body_hash,entity_id FROM ics_idempotency WHERE user_id=? AND request_id=? AND operation=?',(user['id'],key,operation)).fetchone()
        if row:
            if row[0]!=digest: fail(409,'รหัสส่งซ้ำนี้มีข้อมูลต่างจากครั้งแรก กรุณาสร้างรายการใหม่')
            return row[1]
        return None

    def remember(self,c,user,key,operation,body,ident):
        c.execute('INSERT INTO ics_idempotency VALUES (?,?,?,?,?)',(user['id'],key,operation,hashlib.sha256(pack(body).encode()).hexdigest(),ident))

    def notify(self,c,recipient,message,kind,ident):
        payload={'id':uid(),'recipient_id':recipient,'message':message,'kind':kind,'entity_id':ident,'read':False,'created_at':now(),'version':1}
        c.execute('INSERT INTO ics_entities VALUES (?,?,?,?,?)',('notification',payload['id'],pack(payload),1,now()))

    def owner_user(self,c,member_id):

        owner=next((u['id'] for u in self.all(c,'user') if u.get('member_id')==member_id and u.get('active',True)),None)
        if not owner:fail(422,'สมาชิกยังไม่มีบัญชีที่เปิดใช้งาน กรุณาติดต่อผู้ดูแล')
        return owner

    def assignee(self,c,role,area):
        candidate=next((u['id'] for u in self.all(c,'user') if u['role']==role and area in u['areas'] and u.get('active',True)),None)
        if not candidate: fail(422,'ยังไม่มีผู้รับผิดชอบในพื้นที่นี้')
        return candidate

    def flags(self,c,activity):
        fields=activity['fields']; ctx=activity['context']; cycle=activity['cycle']; flags=[]
        def review(code,message): flags.append({'code':code,'severity':'review','message':message})
        settings=self.get(c,'settings','rules')
        if (datetime.now(BKK).date()-date.fromisoformat(ctx['activity_date'])).days > settings['backdate_days']: review('backdated','บันทึกย้อนหลังเกินเกณฑ์ตรวจ')
        if ctx['activity'] in ('plant','input'):
            entry=activity.get('registry_snapshot')
            if not entry: review('unknown_input','ไม่พบปัจจัยในทะเบียน ต้องให้เจ้าหน้าที่ตรวจ')
            else:
                result=self.registry_use(entry,cycle,ctx['activity_date'])
                if not result['usable']: review('input_status','ปัจจัยต้องทบทวน: '+', '.join(result['reasons']))
                if fields['unit'] not in entry['allowed_units']: review('input_unit','หน่วยไม่ตรงกับทะเบียนปัจจัย')
        if ctx['activity']=='harvest':
            plants=[a for a in self.all(c,'activity') if a['context']['activity']=='plant' and a['cycle']['id']==cycle['id'] and a['context']['activity_date']<=ctx['activity_date'] and a['status']!='draft']
            if not plants: review('no_planting','ยังไม่พบข้อมูลปลูกในรอบนี้')
            actual=fields['quantity']*({'กรัม':.001,'กิโลกรัม':1,'ตัน':1000}[fields['unit']])
            expected=cycle.get('expected_yield_kg',0)
            if expected and abs(actual-expected)/expected*100 > settings['yield_deviation_percent']: review('yield_deviation','ผลผลิตต่างจากประมาณการเกินเกณฑ์ตรวจ')
        return flags

    def activity_new(self,c,user,body:ActivityInput):
        self.role(user,'farmer','extension')
        raw=body.model_dump(mode='json')
        if raw.get('input_kind') is None:raw.pop('input_kind',None)
        existing=self.idempotent(c,user,body.client_request_id,'activity',raw)
        if existing:return self.get(c,'activity',existing)
        plot,cycle=self.validate_context(c,user,body.context,body.member_id,write=True)
        fields=body.fields.model_dump(); registry=None
        if body.registry_id:
            registry=self.get(c,'registry',body.registry_id)
            if body.registry_version is not None and body.registry_version!=registry['version']:fail(409,'ทะเบียนเปลี่ยนแล้ว กรุณาเลือกและตรวจรายการอีกครั้ง')
            allowed=input_categories(body.context.activity, body.input_kind)
            if body.context.activity not in ('plant','input') or registry['category'] not in allowed: fail(422,'ประเภทรายการไม่ตรงกับกิจกรรม')
            fields['item']=registry['name']
            if not body.already_used and not self.registry_use(registry,cycle,body.context.activity_date.isoformat())['usable']: fail(422,'ยังเลือกใช้งานใหม่เป็นรายการอนุมัติไม่ได้ ให้เลือกแจ้งสิ่งที่ใช้ไปแล้วหากต้องการบันทึกตามจริง')
        proposals=[self.proposal_getter(i,user) for i in dict.fromkeys([*body.draft_ids,*([body.draft_id] if body.draft_id else [])])]
        proposal=proposals[0] if proposals else None
        for item in proposals:
            changed=any(item['context'].get(k)!=body.context.model_dump(mode='json').get(k) for k in ('plot_id','activity','activity_date'))
            if (item['conflicts'] or changed) and not body.conflicts_confirmed: fail(409,'กรุณายืนยันแปลง วันที่ และกิจกรรมที่ขัดกันก่อน')
        self.evidence_check(c,user,body.evidence)
        context=body.context.model_dump(mode='json'); context['cycle_id']=cycle['id']
        if context['activity'] in ('harvest','deliver') and not fields['item']:fields['item']=cycle['crop']
        obj={'id':uid(),'member_id':plot['member_id'],'area_id':plot['area_id'],'plot':plot,'cycle':cycle,'context':context,'fields':fields,'registry_id':registry['id'] if registry else None,'registry_snapshot':registry,'registry_version':registry['version'] if registry else None,'already_used':body.already_used,'original_transcript':proposal['source']['text'] if proposal else '', 'ai_proposal':proposal['fields'] if proposal else None,'asr_model_id':proposal['source'].get('model_id') if proposal else None,'text_model_id':proposal.get('text_meta',{}).get('model_id') if proposal and proposal.get('text_meta') else None,'recorded_by':user['id'],'submitted_by':None,'status':'draft','assigned_to':user['id'],'evidence':body.evidence,'note':body.note,'created_at':now(),'demo':self.demo_mode(),'rule_flags':[],'review_acknowledged':False}
        obj['proposal_history']=[{'source':p['source'],'fields':p['fields'],'context':p['context'],'text_meta':p.get('text_meta')} for p in proposals]
        if body.input_kind and body.context.activity != 'input':fail(422,'ประเภทปุ๋ยหรือน้ำหมักใช้กับกิจกรรมดูแลแปลงเท่านั้น')
        obj['input_kind']=body.input_kind
        obj=self.put(c,'activity',obj,user,'created')
        self.remember(c,user,body.client_request_id,'activity',raw,obj['id'])
        return obj

    def activity_command(self,c,user,ident,cmd):
        old=self.get(c,'activity',ident); self.scope(user,old)
        edit_key=cmd.fields.get('edit_request_id') if cmd.action=='edit' else None
        edit_raw={'id':ident,**cmd.model_dump(mode='json')}
        if edit_key and self.idempotent(c,user,str(edit_key),'activity_edit',edit_raw):return old
        self.check_version(old,cmd.version)
        obj={**old}; action=cmd.action; status=old['status']
        if action=='edit':
            self.role(user,'farmer','extension')
            if status not in ('draft','returned'):fail(409,'รายการถูกล็อกแล้ว ให้ขอแก้ไขเป็นเวอร์ชันใหม่')
            self.evidence_check(c,user,cmd.fields.get('evidence',old['evidence']))
            obj['fields']=Fields.model_validate(cmd.fields.get('fields',old['fields'])).model_dump()
            if 'context' in cmd.fields:
                ctx=Context.model_validate(cmd.fields['context']); plot,cycle=self.validate_context(c,user,ctx,old['member_id'],True)
                obj.update(context={**ctx.model_dump(mode='json'),'cycle_id':cycle['id']},plot=plot,cycle=cycle)
            if 'registry_id' in cmd.fields:
                rid=cmd.fields['registry_id']; registry=self.get(c,'registry',rid) if rid else None
                if registry:
                    allowed=input_categories(obj['context']['activity'],cmd.fields.get('input_kind',old.get('input_kind')))
                    if obj['context']['activity'] not in ('plant','input') or registry['category'] not in allowed:fail(422,'ประเภทรายการไม่ตรงกับกิจกรรม')
                obj.update(registry_id=rid,registry_snapshot=registry,registry_version=registry['version'] if registry else None)
                if registry:obj['fields']['item']=registry['name']
            elif obj.get('registry_snapshot') and obj['fields']['item']!=obj['registry_snapshot']['name']:
                obj.update(registry_id=None,registry_snapshot=None,registry_version=None)
            obj['evidence']=cmd.fields.get('evidence',old['evidence'])
            obj['note']=str(cmd.fields.get('note',old.get('note','')))[:1500]
            kind=cmd.fields.get('input_kind',old.get('input_kind')) if obj['context']['activity']=='input' else None
            if kind not in (None,'fertilizer','ferment'):fail(422,'ประเภทการดูแลแปลงไม่ถูกต้อง')
            if obj.get('registry_snapshot') and obj['registry_snapshot']['category'] not in input_categories(obj['context']['activity'],kind):fail(422,'ประเภทรายการไม่ตรงกับกิจกรรม')
            obj['input_kind']=kind
        elif action=='submit':
            self.role(user,'farmer','extension')
            if status not in ('draft','returned'):fail(409,'ส่งรายการนี้แล้ว ไม่สามารถส่งซ้ำด้วยเวอร์ชันเดิม')
            self.validate_context(c,user,Context(**obj['context']),old['member_id'],True)
            if obj.get('registry_id') and not obj['already_used']:
                current=self.get(c,'registry',obj['registry_id'])
                if current['version']!=obj['registry_version'] or not self.registry_use(current,obj['cycle'],obj['context']['activity_date'])['usable']:fail(409,'ทะเบียนเปลี่ยนหรือยังใช้ไม่ได้ กรุณาเลือกใหม่ก่อนส่ง')
            missing=missing_fields(Fields(**obj['fields']),obj['context']['activity'],'กระสอบ' in obj['original_transcript'])
            if missing:fail(422,'ต้องเติมข้อมูล: '+', '.join(missing))
            obj.update(status='submitted',assigned_to=self.assignee(c,'extension',obj['area_id']),submitted_by=user['id'],submitted_at=now(),farmer_confirmed=True,rule_flags=self.flags(c,obj))
        elif action=='return':
            expected={'submitted':'extension','extension_reviewed':'inspector','inspected':'manager'}
            if status not in expected:fail(409,'สถานะนี้ส่งกลับแก้ไขไม่ได้')
            self.role(user,expected[status])
            if old['assigned_to'] != user['id']:fail(403,'งานนี้ไม่ได้มอบหมายให้บัญชีนี้')
            if not cmd.reason.strip():fail(422,'กรุณาระบุเหตุผลส่งกลับ')
            obj.update(status='returned',assigned_to=self.owner_user(c,obj['member_id']),return_reason=cmd.reason)
        elif action in ('complete','inspect','approve'):
            expected={'complete':('extension','submitted','extension_reviewed','inspector'),'inspect':('inspector','extension_reviewed','inspected','manager'),'approve':('manager','inspected','internally_approved',None)}
            role,source,target,next_role=expected[action]; self.role(user,role)
            if status!=source:fail(409,'สถานะงานเปลี่ยนแล้วหรือทำขั้นตอนนี้ไปแล้ว')
            if old['assigned_to']!=user['id']:fail(403,'งานนี้ไม่ได้มอบหมายให้บัญชีนี้')
            if action in ('inspect','approve') and not cmd.reason.strip():fail(422,'กรุณาบันทึกผลตรวจหรือเหตุผลอนุมัติภายใน')
            if action=='approve' and obj['rule_flags'] and not cmd.fields.get('acknowledge_rules'):fail(422,'ต้องตรวจและยืนยันข้อแจ้งเตือนทั้งหมดก่อนอนุมัติภายใน')
            obj.update(status=target,assigned_to=self.assignee(c,next_role,obj['area_id']) if next_role else None)
            if action=='approve':obj.update(approved_by=user['id'],approved_at=now(),review_acknowledged=True,approval_reason=cmd.reason)
            if action=='inspect':obj.update(inspected_by=user['id'],inspection_result=cmd.reason)
        elif action=='reassign':
            self.role(user,'manager')
            if status=='internally_approved':fail(409,'งานอนุมัติแล้วไม่มีผู้รับคิว')
            if not cmd.reason.strip():fail(422,'ต้องระบุเหตุผลมอบหมายใหม่')
            recipient=self.get(c,'user',cmd.assignee_id or '')
            target_role={'submitted':'extension','extension_reviewed':'inspector','inspected':'manager'}.get(status)
            if not target_role or recipient['role']!=target_role or obj['area_id'] not in recipient['areas']:fail(422,'ผู้รับไม่ตรงบทบาทหรือพื้นที่ของงาน')
            obj['assigned_to']=recipient['id']
        else:fail(422,'ไม่รู้จักคำสั่งกิจกรรม')
        result=self.put(c,'activity',obj,user,action,cmd.reason,old)
        if edit_key:self.remember(c,user,str(edit_key),'activity_edit',edit_raw,ident)
        if result.get('assigned_to') and result['assigned_to']!=user['id']:self.notify(c,result['assigned_to'],'มีงานกิจกรรมใหม่: '+result['plot']['name'],'activity',ident)
        if action=='approve':self.notify(c,self.owner_user(c,result['member_id']),'กิจกรรมได้รับอนุมัติภายในแล้ว','activity',ident)
        return result

    def request_command(self,c,user,ident,cmd):
        old=self.get(c,'input_request',ident);self.scope(user,old);self.check_version(old,cmd.version);obj={**old}
        if cmd.action=='reply':
            self.role(user,'farmer','extension')
            if old['status'] not in ('draft','needs_info'):fail(409,'คำขอนี้ไม่ได้รอข้อมูลเพิ่ม')
            changes={k:v for k,v in cmd.fields.items() if k in ('formula','source','purpose','evidence')}
            self.evidence_check(c,user,changes.get('evidence',[]))
            obj.update(changes,status='submitted',assigned_to=self.assignee(c,'manager',obj['area_id']))
        else:
            self.role(user,'manager')
            if old['status'] not in ('submitted','pending'):fail(409,'คำขอนี้พิจารณาไปแล้วหรือรอผู้ขอแก้ไข')
            if not cmd.reason.strip():fail(422,'ต้องระบุเหตุผลพิจารณา')
            if cmd.action=='needs_info':obj.update(status='needs_info',assigned_to=old['requested_by'])
            elif cmd.action=='review':obj.update(status='pending',assigned_to=user['id'])
            elif cmd.action in ('approve','reject'):
                obj.update(status='approved' if cmd.action=='approve' else 'rejected',assigned_to=None,decided_by=user['id'],decided_at=now(),decision_reason=cmd.reason)
                if cmd.action=='approve':
                    duplicate=cmd.fields.get('registry_id')
                    if duplicate:
                        entry=self.get(c,'registry',duplicate)
                        if entry['category']!=old['category']:fail(422,'รายการเดิมเป็นคนละประเภท')
                        if entry['status']!='approved':fail(422,'รายการเดิมยังไม่อนุมัติ ให้พิจารณาทะเบียนก่อนเชื่อมคำขอ')
                    else:
                        if not old.get('formula') or not old.get('source'):fail(422,'ต้องมีสูตรหรือรายละเอียดและแหล่งที่มาก่อนอนุมัติ')
                        entry={'id':uid(),'code':'REQ-'+ident[:8].upper(),'name':old['name'],'category':old['category'],'aliases':[],'formula':old['formula'],'source':old['source'],'allowed_units':old['allowed_units'],'evidence':old['evidence'],'status':'approved','scope':cmd.fields.get('scope',{'crops':['ถั่วเหลือง'],'standards':['Organic','T1','T2']}),'valid_from':cmd.fields.get('valid_from',datetime.now(BKK).date().isoformat()),'valid_until':cmd.fields.get('valid_until'),'conditions':str(cmd.fields.get('conditions','ตรวจตามทะเบียน')),'reviewer_id':user['id'],'reviewed_at':now(),'reason':cmd.reason,'request_id':ident,'demo':self.demo_mode()}
                        self.validate_registry(entry)
                        entry=self.put(c,'registry',entry,user,'approved_from_request',cmd.reason)
                    obj['registry_id']=entry['id']
                self.notify(c,old['requested_by'],'คำขอปัจจัย: '+STATUS_NAMES[obj['status']]+' · '+old['name'],'input_request',ident)
            else:fail(422,'ไม่รู้จักคำสั่งคำขอ')
        obj['last_reason']=cmd.reason
        result=self.put(c,'input_request',obj,user,cmd.action,cmd.reason,old)
        if result.get('assigned_to') and result['assigned_to']!=user['id']:self.notify(c,result['assigned_to'],'คำขอปัจจัย: '+STATUS_NAMES[result['status']]+' · '+result['name'],'input_request',ident)
        return result

    def validate_registry(self,entry):
        if entry['status'] not in ('pending','needs_info','approved','rejected','suspended'):fail(422,'สถานะทะเบียนไม่ถูกต้อง')
        if not entry['allowed_units'] or any(x not in ('กิโลกรัม','กรัม','ตัน','ลิตร','มิลลิลิตร') for x in entry['allowed_units']):fail(422,'หน่วยในทะเบียนไม่ถูกต้อง')
        try:
            start=date.fromisoformat(entry['valid_from']) if entry.get('valid_from') else None
            end=date.fromisoformat(entry['valid_until']) if entry.get('valid_until') else None
            if start and end and start>end:raise ValueError()
        except (ValueError,TypeError):fail(422,'ช่วงเวลาอนุมัติไม่ถูกต้อง')
        if not isinstance(entry.get('scope',{}),dict):fail(422,'ขอบเขตต้องเป็นข้อมูลพืชและสถานะแปลง')

    def receipt_holds(self,c,receipt):
        cycle=receipt['cycle_id'];reasons=[]
        acts=[a for a in self.find(c,'activity',**{'cycle.id':cycle}) if a['status']!='draft']
        for a in acts:
            if a['status']!='internally_approved':reasons.append('กิจกรรมยังไม่อนุมัติภายใน: '+a['id'][:8])
            if a.get('rule_flags') and not a.get('review_acknowledged'):reasons.append('มีปัจจัยหรือข้อแจ้งเตือนรอพิจารณา')
        if any(n['cycle_id']==cycle and n['status']!='closed' and n['hold_produce'] for n in self.all(c,'nonconformity')):reasons.append('มีข้อบกพร่องที่ยังไม่ปิด')
        return list(dict.fromkeys(reasons))

    def bag_view(self,c,bag):
        allocated=c.execute('SELECT COALESCE(SUM(weight_g),0) FROM ics_allocations WHERE bag_id=?',(bag['id'],)).fetchone()[0]
        receipt=self.get(c,'receipt',bag['receipt_id']);holds=self.receipt_holds(c,receipt)
        if receipt.get('release_required') and not receipt.get('released_by'):holds.append('รอผู้จัดการพิจารณาปลดพัก')
        return {**bag,'allocated_kg':allocated/1000,'remaining_kg':(bag['weight_g']-allocated)/1000,'hold_reasons':holds,'status':'held' if holds else 'received'}

    def trace_activity(self,c,user,ident):
        activity=self.get(c,'activity',ident);self.scope(user,activity)
        receipts=[r for r in self.all(c,'receipt') if r['cycle_id']==activity['cycle']['id']]
        bags=[b for b in self.all(c,'bag') if b['receipt_id'] in {r['id'] for r in receipts}]
        bag_ids={b['id'] for b in bags}
        lot_ids={r[0] for r in c.execute('SELECT lot_id,bag_id FROM ics_allocations') if r[1] in bag_ids}
        return {'activity':activity,'receipts':receipts,'bags':[self.bag_view(c,b) for b in bags],'lots':[self.get(c,'lot',i) for i in lot_ids]}

    def lot_trace(self,c,user,ident):
        lot=self.get(c,'lot',ident);self.scope(user,lot)
        sources=[]
        for bag_id,weight in c.execute('SELECT bag_id,weight_g FROM ics_allocations WHERE lot_id=?',(ident,)):
            bag=self.get(c,'bag',bag_id);receipt=self.get(c,'receipt',bag['receipt_id']);harvest=self.get(c,'activity',receipt['harvest_id']);self.scope(user,harvest)
            acts=self.find(c,'activity',**{'cycle.id':receipt['cycle_id']})
            sources.append({'bag':self.bag_view(c,bag),'allocated_kg':weight/1000,'receipt':receipt,'harvest':harvest,'plot':harvest['plot'],'cycle':harvest['cycle'],'activities':acts,'evidence_ids':list({i for a in acts for i in a['evidence']})})
        return {'lot':lot,'sources':sources,'total_kg':sum(s['allocated_kg'] for s in sources)}

    def router(self):
        router=APIRouter(prefix='/api');auth=Depends(self.current_user)

        @router.get('/auth/demo-accounts')
        def accounts():
            if not self.demo_mode():fail(404,'ไม่มีการสลับบัญชีในโหมดใช้งานจริง')
            with self.db() as c:return {'demo_mode':True,'accounts':self.all(c,'user'),'roles':ROLE_NAMES}

        @router.post('/auth/demo-login')
        def login(body:Login,response:Response,request:Request):
            if not self.demo_mode():fail(404,'ปิดการเข้าสู่ระบบสาธิตแล้ว')
            origin=request.headers.get('origin')
            from urllib.parse import urlsplit
            if origin and urlsplit(origin).netloc!=request.headers.get('host'):fail(403,'แหล่งที่มาของคำขอไม่ถูกต้อง')
            with self.transaction() as c:
                user=self.get(c,'user',body.user_id);token=secrets.token_urlsafe(32)
                c.execute('DELETE FROM ics_sessions WHERE expires_at < ?',(now(),))
                c.execute('INSERT INTO ics_sessions VALUES (?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),user['id'],(datetime.now(BKK)+timedelta(hours=12)).isoformat()))
            response.set_cookie('pukmai_session',token,httponly=True,samesite='strict',max_age=43200,secure=os.getenv('SESSION_SECURE','false').lower()=='true')
            return {'user':user,'demo_mode':True}

        @router.post('/auth/logout')
        def logout(request:Request,response:Response):
            # Idempotent, including already expired sessions.
            with self.transaction() as c:
                c.execute('DELETE FROM ics_sessions WHERE token_hash=?',(hashlib.sha256(request.cookies.get('pukmai_session','').encode()).hexdigest(),))
                c.execute('DELETE FROM auth_sessions WHERE token_hash=?',(hashlib.sha256(request.cookies.get(self.accounts.cookie_name(),'').encode()).hexdigest(),))
            response.delete_cookie('pukmai_session',path='/')
            response.delete_cookie(self.accounts.cookie_name(),path='/',secure=self.accounts.cookie_name().startswith('__Host-'),httponly=True,samesite='strict')
            return {'ok':True}

        @router.get('/me')
        def me(user=auth):return {'user':user,'demo_mode':self.demo_mode(),'roles':ROLE_NAMES}

        @router.get('/workspace')
        def workspace(user=auth):
            with self.db() as c:
                members=self.scoped(c,'member',user)
                plots=self.scoped(c,'plot',user)
                cycles=self.scoped(c,'cycle',user)
                people=[u for u in self.all(c,'user') if u['role']!='technical' and (set(user['areas'])&set(u['areas']))]
                if user['role']=='farmer':people=[u for u in people if u['role']!='farmer' or u['id']==user['id']]
                areas=self.all(c,'area') if user.get('is_admin') else [a for a in self.all(c,'area') if a['id'] in user['areas']]
                return {'user':user,'members':members,'plots':plots,'cycles':cycles,'people':people,'areas':areas,'settings':self.get(c,'settings','rules'),'status_names':STATUS_NAMES,'today':datetime.now(BKK).date().isoformat(),'demo_mode':self.demo_mode()}

        @router.get('/registry')
        def registry(q:str='',plot_id:str|None=None,activity:str='input',include_unapproved:bool=False,day:str|None=None,input_kind:Literal['fertilizer','ferment']|None=None,user=auth):
            with self.db() as c:
                cycle=None
                if plot_id:
                    plot=self.get(c,'plot',plot_id);self.scope(user,plot);cycle=self.get(c,'cycle',plot['cycle_id'])
                entries=self.all(c,'registry')
                if activity in ('plant','input','deliver'):entries=[e for e in entries if e['category'] in input_categories(activity,input_kind)]
                if q:entries=self.matches(entries,q)
                data=[{**e,**self.registry_use(e,cycle,day or datetime.now(BKK).date().isoformat())} for e in entries]
                if not include_unapproved:data=[e for e in data if e['usable']]
                return data

        @router.post('/registry/{ident}/decision')
        def registry_decide(ident:str,cmd:Command,user=auth):
            self.role(user,'manager')
            if not cmd.reason.strip():fail(422,'กรุณาระบุเหตุผลพิจารณาทะเบียน')
            with self.transaction() as c:
                old=self.get(c,'registry',ident);self.check_version(old,cmd.version)
                status={'approve':'approved','reject':'rejected','suspend':'suspended','needs_info':'needs_info','edit':old['status']}.get(cmd.action)
                if not status:fail(422,'คำสั่งทะเบียนไม่ถูกต้อง')
                allowed=('name','aliases','formula','source','allowed_units','evidence','scope','valid_from','valid_until','conditions')
                obj={**old,**{k:v for k,v in cmd.fields.items() if k in allowed},'status':status,'reviewer_id':user['id'],'reviewed_at':now(),'reason':cmd.reason}
                self.evidence_check(c,user,obj.get('evidence',[]));self.validate_registry(obj)
                return self.put(c,'registry',obj,user,cmd.action,cmd.reason,old)

        @router.get('/favorites')
        def favorites(plot_id:str|None=None,activity:str='input',input_kind:Literal['fertilizer','ferment']|None=None,user=auth):
            with self.db() as c:
                cycle=None
                if plot_id:
                    plot=self.get(c,'plot',plot_id);self.scope(user,plot);cycle=self.get(c,'cycle',plot['cycle_id'])
                entries=[self.get(c,'registry',r[0]) for r in c.execute('SELECT registry_id FROM ics_favorites WHERE user_id=? ORDER BY created_at',(user['id'],))]
                allowed=['seed','fertilizer','ferment','other'] if activity=='all' else input_categories(activity,input_kind)
                return [{**e,**self.registry_use(e,cycle,datetime.now(BKK).date().isoformat())} for e in entries if e['category'] in allowed]

        @router.post('/favorites')
        def favorite_add(body:FavoriteInput,user=auth):
            self.role(user,'farmer','extension')
            with self.transaction() as c:
                entry=self.get(c,'registry',body.registry_id)
                if entry['category']=='receiving_point':fail(422,'รายการโปรดสำหรับปัจจัยและเมล็ดพันธุ์เท่านั้น')
                rows=[r[0] for r in c.execute('SELECT registry_id FROM ics_favorites WHERE user_id=?',(user['id'],))]
                if body.registry_id in rows:return {'ok':True}
                if len(rows)>=3:
                    if body.replace_id not in rows:fail(409,'ครบ 3 รายการแล้ว กรุณาเลือกรายการที่จะนำออก')
                    c.execute('DELETE FROM ics_favorites WHERE user_id=? AND registry_id=?',(user['id'],body.replace_id))
                c.execute('INSERT INTO ics_favorites VALUES (?,?,?)',(user['id'],body.registry_id,now()))
            return {'ok':True}

        @router.delete('/favorites/{ident}')
        def favorite_delete(ident:str,user=auth):
            self.role(user,'farmer','extension')
            with self.transaction() as c:c.execute('DELETE FROM ics_favorites WHERE user_id=? AND registry_id=?',(user['id'],ident))
            return {'ok':True}

        @router.get('/recent-inputs')
        def recent(user=auth):
            with self.db() as c:
                acts=[a for a in self.all(c,'activity') if self.visible(user,a) and a.get('registry_id') and a['recorded_by']==user['id']]
                ids=list(dict.fromkeys(a['registry_id'] for a in acts))[:5]
                return [{**self.get(c,'registry',i),**self.registry_use(self.get(c,'registry',i),None,datetime.now(BKK).date().isoformat())} for i in ids]

        @router.get('/activities')
        def activities(member_id:str|None=None,plot_id:str|None=None,cycle_id:str|None=None,status:str|None=None,assigned_to:str|None=None,user=auth):
            with self.db() as c:
                return self.scoped(c,'activity',user,**{key:value for key,value in {'member_id':member_id,'plot.id':plot_id,'cycle.id':cycle_id,'status':status,'assigned_to':assigned_to}.items() if value})

        @router.post('/activities')
        def activity_create(body:ActivityInput,user=auth):
            with self.transaction() as c:return self.activity_new(c,user,body)

        @router.post('/activities/{ident}/action')
        def activity_action(ident:str,cmd:Command,user=auth):
            with self.transaction() as c:return self.activity_command(c,user,ident,cmd)

        @router.post('/activity-batches')
        def activity_batch(body:Batch,user=auth):
            if body.action not in ('submit','complete','inspect','approve','return'):fail(422,'ไม่รองรับคำสั่งชุดนี้')
            with self.transaction() as c:
                activities=[self.get(c,'activity',str(e.get('id',''))) for e in body.entries]
                if len({a['id'] for a in activities}) != len(activities):fail(422,'มีรายการซ้ำในชุด')
                if len({(a['member_id'],a['plot']['id'],a['cycle']['id']) for a in activities})!=1:fail(422,'ส่งเป็นชุดได้เฉพาะสมาชิก แปลง และรอบเดียวกัน')
                return [self.activity_command(c,user,e['id'],Command(version=e['version'],action=body.action,reason=body.reason,fields={'acknowledge_rules':body.acknowledge_rules})) for e in body.entries]

        @router.get('/activities/{ident}/trace')
        def trace_activity(ident:str,user=auth):
            with self.db() as c:return self.trace_activity(c,user,ident)

        @router.post('/activities/{ident}/amendments')
        def amendment(ident:str,body:AmendmentInput,user=auth):
            self.role(user,'farmer','extension')
            raw=body.model_dump(mode='json')
            with self.transaction() as c:
                old=self.get(c,'activity',ident);self.scope(user,old)
                if old['status']!='internally_approved':fail(409,'ขอแก้ไขเวอร์ชันใหม่ได้เฉพาะข้อมูลที่อนุมัติแล้ว')
                prior=self.idempotent(c,user,body.client_request_id,'amendment',raw)
                if prior:return self.get(c,'amendment',prior)
                if any(a['activity_id']==ident and a['status'] in ('submitted','approved') for a in self.all(c,'amendment')):fail(409,'รายการนี้มีคำขอแก้ไขที่รอพิจารณาหรือมีเวอร์ชันใหม่แล้ว กรุณาตรวจประวัติก่อน')
                ctx=body.context or Context(**old['context']);plot,cycle=self.validate_context(c,user,ctx,old['member_id'],True)
                if missing_fields(body.fields,ctx.activity):fail(422,'ข้อมูลแก้ไขยังไม่ครบ')
                obj={'id':uid(),'activity_id':ident,'member_id':old['member_id'],'area_id':old['area_id'],'plot_id':plot['id'],'cycle_id':cycle['id'],'context':{**ctx.model_dump(mode='json'),'cycle_id':cycle['id']},'fields':body.fields.model_dump(),'reason':body.reason,'requested_by':user['id'],'assigned_to':self.assignee(c,'manager',old['area_id']),'status':'submitted','created_at':now()}
                obj=self.put(c,'amendment',obj,user,'requested',body.reason)
                self.notify(c,obj['assigned_to'],'มีคำขอแก้ไขข้อมูลที่อนุมัติแล้ว','amendment',obj['id'])
                self.remember(c,user,body.client_request_id,'amendment',raw,obj['id']);return obj

        @router.post('/amendments/{ident}/action')
        def amendment_decide(ident:str,cmd:Command,user=auth):
            self.role(user,'manager')
            if not cmd.reason.strip():fail(422,'ต้องระบุเหตุผล')
            with self.transaction() as c:
                old=self.get(c,'amendment',ident);self.scope(user,old);self.check_version(old,cmd.version)
                if old['status']!='submitted' or cmd.action not in ('approve','reject'):fail(409,'คำขอนี้พิจารณาแล้วหรือคำสั่งไม่ถูกต้อง')
                obj={**old,'status':'approved' if cmd.action=='approve' else 'rejected','assigned_to':None,'decision_reason':cmd.reason}
                if cmd.action=='approve':
                    previous=self.get(c,'activity',old['activity_id'])
                    requester=self.get(c,'user',old['requested_by'])
                    ctx=Context(**old.get('context',previous['context']));plot,cycle=self.validate_context(c,requester,ctx,old['member_id'],True)
                    new={k:v for k,v in previous.items() if k not in ('approved_by','approved_at','approval_reason','inspected_by','inspection_result','return_reason','version','updated_at')}
                    new.update(id=uid(),fields=old['fields'],context={**ctx.model_dump(mode='json'),'cycle_id':cycle['id']},plot=plot,cycle=cycle,supersedes_id=previous['id'],status='submitted',assigned_to=self.assignee(c,'extension',old['area_id']),created_at=now(),submitted_at=now(),submitted_by=old['requested_by'],recorded_by=old['requested_by'],review_acknowledged=False)
                    if new['fields']['item']!=previous['fields']['item'] or new['context']['activity']!=previous['context']['activity']:new.update(registry_id=None,registry_snapshot=None,registry_version=None)
                    missing=missing_fields(Fields(**new['fields']),new['context']['activity'])
                    if missing:fail(422,'ข้อมูลแก้ไขยังไม่ครบ')
                    new['rule_flags']=self.flags(c,new);new=self.put(c,'activity',new,user,'amended_version_created',cmd.reason)
                    obj['new_activity_id']=new['id']
                self.notify(c,old['requested_by'],'ผลคำขอแก้ไข: '+STATUS_NAMES[obj['status']],'amendment',ident)
                return self.put(c,'amendment',obj,user,cmd.action,cmd.reason,old)

        @router.post('/input-requests')
        def request_create(body:InputRequest,user=auth):
            self.role(user,'farmer','extension');raw=body.model_dump(mode='json')
            with self.transaction() as c:
                prior=self.idempotent(c,user,body.client_request_id,'input_request',raw)
                if prior:return self.get(c,'input_request',prior)
                member=self.get(c,'member',body.member_id or user.get('member_id') or '')
                self.scope(user,{**member,'member_id':member['id']});self.evidence_check(c,user,body.evidence)
                self.validate_registry({'status':'pending','allowed_units':body.allowed_units,'scope':{}})
                obj={**raw,'id':uid(),'member_id':member['id'],'area_id':member['area_id'],'requested_by':user['id'],'submitted_by':user['id'],'assigned_to':self.assignee(c,'manager',member['area_id']),'status':'submitted','created_at':now(),'demo':self.demo_mode()}
                obj=self.put(c,'input_request',obj,user,'submitted');self.remember(c,user,body.client_request_id,'input_request',raw,obj['id']);self.notify(c,obj['assigned_to'],'มีคำขอปัจจัยใหม่: '+obj['name'],'input_request',obj['id']);return obj

        @router.post('/input-requests/{ident}/action')
        def request_action(ident:str,cmd:Command,user=auth):
            with self.transaction() as c:return self.request_command(c,user,ident,cmd)

        @router.post('/nonconformities')
        def nc_create(body:NCInput,user=auth):
            self.role(user,'inspector','manager')
            with self.transaction() as c:
                plot=self.get(c,'plot',body.plot_id);self.scope(user,plot);cycle=self.get(c,'cycle',body.cycle_id)
                if cycle['plot_id']!=plot['id']:fail(422,'รอบการผลิตไม่ตรงกับแปลง')
                recipient=self.get(c,'user',body.assignee_id)
                if recipient['role'] not in ('farmer','extension') or not self.visible(recipient,plot):fail(422,'ผู้รับผิดชอบไม่ตรงสมาชิกหรือพื้นที่')
                if body.activity_id:
                    a=self.get(c,'activity',body.activity_id)
                    if a['cycle']['id']!=cycle['id']:fail(422,'กิจกรรมไม่ตรงรอบ')
                    if user['role']=='inspector' and a['assigned_to']!=user['id']:fail(403,'รับตรวจได้เฉพาะงานที่มอบหมาย')
                obj={**body.model_dump(mode='json'),'id':uid(),'member_id':plot['member_id'],'area_id':plot['area_id'],'opened_by':user['id'],'submitted_by':user['id'],'status':'open','evidence':[],'created_at':now(),'demo':self.demo_mode()}
                obj=self.put(c,'nonconformity',obj,user,'opened',body.description);self.notify(c,obj['assignee_id'],'มีข้อบกพร่องที่ต้องแก้ไข','nonconformity',obj['id']);return obj

        @router.post('/nonconformities/{ident}/action')
        def nc_action(ident:str,cmd:Command,user=auth):
            with self.transaction() as c:
                old=self.get(c,'nonconformity',ident);self.scope(user,old);self.check_version(old,cmd.version);obj={**old}
                if not cmd.reason.strip():fail(422,'ต้องระบุรายละเอียดการแก้ไขหรือผลทบทวน')
                if cmd.action=='submit_evidence':
                    if old['assignee_id']!=user['id'] or old['status'] not in ('open','returned'):fail(403,'ไม่ได้มอบหมายให้บัญชีนี้หรือไม่ได้รอแก้ไข')
                    evidence=cmd.fields.get('evidence',[])
                    if not evidence:fail(422,'กรุณาแนบหลักฐานแก้ไข')
                    self.evidence_check(c,user,evidence);obj.update(status='evidence_submitted',evidence=evidence,assigned_to=self.assignee(c,'inspector',old['area_id']))
                elif cmd.action=='review':
                    self.role(user,'inspector')
                    if old['status']!='evidence_submitted' or old.get('assigned_to')!=user['id']:fail(409,'ยังไม่ได้รับหลักฐานหรือไม่ได้มอบหมายให้บัญชีนี้')
                    obj.update(status='reviewed',reviewed_by=user['id'],assigned_to=self.assignee(c,'manager',old['area_id']))
                elif cmd.action=='close':
                    self.role(user,'manager')
                    if old['status']!='reviewed':fail(409,'ต้องผ่านการทบทวนจากผู้ตรวจก่อน')
                    obj.update(status='closed',closed_by=user['id'],closed_at=now(),assigned_to=None)
                elif cmd.action=='return':
                    self.role(user,'inspector','manager')
                    if old['status'] not in ('evidence_submitted','reviewed'):fail(409,'สถานะนี้ส่งกลับไม่ได้')
                    if old.get('assigned_to')!=user['id']:fail(403,'ไม่ได้มอบหมายให้บัญชีนี้')
                    obj.update(status='returned',assigned_to=old['assignee_id'])
                else:fail(422,'คำสั่งข้อบกพร่องไม่ถูกต้อง')
                result=self.put(c,'nonconformity',obj,user,cmd.action,cmd.reason,old)
                recipient=result.get('assigned_to') or result['assignee_id']
                if recipient!=user['id']:self.notify(c,recipient,'ข้อบกพร่อง: '+STATUS_NAMES[result['status']],'nonconformity',ident)
                return result

        @router.post('/receiving')
        def receive(body:ReceiveInput,user=auth):
            self.role(user,'warehouse');raw=body.model_dump(mode='json')
            with self.transaction() as c:
                prior=self.idempotent(c,user,body.client_request_id,'receipt',raw)
                if prior:return self.get(c,'receipt',prior)
                harvest=self.get(c,'activity',body.harvest_id);self.scope(user,harvest)
                if harvest['context']['activity']!='harvest' or harvest['status'] in ('draft','returned'):fail(422,'ต้องอ้างอิงกิจกรรมเก็บเกี่ยวที่ส่งแล้ว')
                ident=uid();bags=[]
                for entry in body.bags:
                    weight=grams(entry.get('weight_kg'));code=str(entry.get('code') or f'BAG-{uid()[:10]}').strip()[:120]
                    if c.execute('SELECT 1 FROM ics_bag_codes WHERE code=?',(code,)).fetchone() or code in [b['code'] for b in bags]:fail(409,'รหัสกระสอบซ้ำ')
                    bags.append({'id':uid(),'code':code,'weight_g':weight,'weight_kg':weight/1000,'receipt_id':ident,'member_id':harvest['member_id'],'area_id':harvest['area_id'],'cycle_id':harvest['cycle']['id'],'warehouse':body.warehouse,'standard':harvest['cycle']['standard'],'demo':self.demo_mode()})
                obj={'id':ident,'harvest_id':harvest['id'],'member_id':harvest['member_id'],'area_id':harvest['area_id'],'cycle_id':harvest['cycle']['id'],'plot_id':harvest['plot']['id'],'reported_quantity':harvest['fields']['quantity'],'reported_unit':harvest['fields']['unit'],'actual_weight_kg':sum(b['weight_g'] for b in bags)/1000,'warehouse':body.warehouse,'standard':harvest['cycle']['standard'],'received_by':user['id'],'created_at':now(),'status':'received','demo':self.demo_mode()}
                obj['hold_reasons']=self.receipt_holds(c,obj);obj['release_required']=bool(obj['hold_reasons']);obj['status']='held' if obj['hold_reasons'] else 'received'
                obj=self.put(c,'receipt',obj,user,'received')
                for bag in bags:
                    c.execute('INSERT INTO ics_bag_codes VALUES (?,?)',(bag['code'],bag['id']));self.put(c,'bag',bag,user,'weighed')
                self.remember(c,user,body.client_request_id,'receipt',raw,ident);return obj

        @router.post('/receiving/{ident}/release')
        def release(ident:str,cmd:Command,user=auth):
            self.role(user,'manager')
            if not cmd.reason.strip():fail(422,'ต้องระบุเหตุผลปลดพัก')
            with self.transaction() as c:
                old=self.get(c,'receipt',ident);self.scope(user,old);self.check_version(old,cmd.version)
                reasons=self.receipt_holds(c,old)
                if reasons:fail(409,'ยังปลดพักไม่ได้: '+', '.join(reasons))
                if old.get('released_by'):fail(409,'รายการนี้ปลดพักแล้ว')
                return self.put(c,'receipt',{**old,'released_by':user['id'],'released_at':now(),'status':'received','hold_reasons':[]},user,'released',cmd.reason,old)

        @router.get('/inventory')
        def inventory(user=auth):
            self.role(user,'warehouse','manager','auditor')
            with self.db() as c:return [self.bag_view(c,b) for b in self.all(c,'bag') if self.visible(user,b)]

        @router.post('/lots')
        def lot_create(body:LotInput,user=auth):
            self.role(user,'warehouse');raw=body.model_dump(mode='json')
            with self.transaction() as c:
                prior=self.idempotent(c,user,body.client_request_id,'lot',raw)
                if prior:return self.get(c,'lot',prior)
                allocations=[];standards=set();areas=set()
                for entry in body.allocations:
                    bag=self.get(c,'bag',str(entry.get('bag_id','')));self.scope(user,bag)
                    weight=grams(entry.get('weight_kg'));view=self.bag_view(c,bag)
                    if view['remaining_kg']<=0 or weight>round(view['remaining_kg']*1000):fail(409,'น้ำหนักจัดล็อตเกินยอดคงเหลือ')
                    if bag['id'] in [a[0] for a in allocations]:fail(422,'กระสอบเดียวกันซ้ำในรายการจัดล็อต')
                    allocations.append((bag['id'],weight));standards.add(bag['standard']);areas.add(bag['area_id'])
                if len(standards)>1:fail(409,'ระงับธุรกรรม: ห้ามปะปน Organic / T1 / T2 ในล็อตเดียวกัน')
                if len(areas)>1:fail(422,'ต้นแบบให้จัดล็อตแยกพื้นที่เพื่อควบคุมสิทธิ์ตรวจย้อนหลัง')
                ident=uid();obj={'id':ident,'name':body.name,'code':'LOT-'+ident[:8].upper(),'area_id':next(iter(areas)),'member_id':None,'standard':next(iter(standards)),'total_kg':sum(a[1] for a in allocations)/1000,'status':'open','created_by':user['id'],'created_at':now(),'demo':self.demo_mode()}
                obj=self.put(c,'lot',obj,user,'created')
                for bag_id,weight in allocations:c.execute('INSERT INTO ics_allocations VALUES (?,?,?)',(ident,bag_id,weight))
                self.remember(c,user,body.client_request_id,'lot',raw,ident);return obj

        @router.post('/lots/{ident}/close')
        def lot_close(ident:str,cmd:Command,user=auth):
            self.role(user,'warehouse')
            with self.transaction() as c:
                old=self.get(c,'lot',ident);self.scope(user,old);self.check_version(old,cmd.version)
                if old['status']!='open':fail(409,'ล็อตนี้ปิดแล้ว')
                trace=self.lot_trace(c,user,ident)
                if not trace['sources']:fail(422,'ล็อตไม่มีผลผลิต')
                if len({s['bag']['standard'] for s in trace['sources']})!=1:fail(409,'สถานะมาตรฐานปะปน')
                reasons=list({r for s in trace['sources'] for r in s['bag']['hold_reasons']})
                if reasons:fail(409,'ยังปิดล็อตไม่ได้: '+', '.join(reasons))
                for source in trace['sources']:
                    if source['bag']['remaining_kg']<0:fail(409,'ยอดจัดล็อตเกินยอดรับ')
                return self.put(c,'lot',{**old,'status':'closed','closed_by':user['id'],'closed_at':now()},user,'closed',cmd.reason,old)

        @router.get('/lots/{ident}/trace')
        def lot_trace(ident:str,user=auth):
            with self.db() as c:return self.lot_trace(c,user,ident)

        @router.get('/work/{kind}')
        def work(kind:str,user=auth):
            allowed={'input_request','nonconformity','receipt','lot','amendment'}
            if kind not in allowed:fail(404,'ไม่พบประเภทงาน')
            with self.db() as c:
                data=self.scoped(c,kind,user)
                if kind=='receipt':
                    data=[{**o,'current_hold_reasons':self.receipt_holds(c,o),'status':'held' if self.receipt_holds(c,o) or (o.get('release_required') and not o.get('released_by')) else 'received'} for o in data]
                return data

        @router.get('/tasks')
        def tasks(user=auth):
            with self.db() as c:
                tasks=[]
                for kind in ('activity','input_request','nonconformity','amendment'):
                    for obj in self.scoped(c,kind,user):
                        if not self.visible(user,obj):continue
                        assigned=obj.get('assigned_to') or (obj.get('assignee_id') if obj.get('status') in ('open','returned') else None)
                        if assigned==user['id'] or user['role']=='manager' or user['role']=='auditor':tasks.append({**obj,'kind':kind,'assigned_to':assigned,'overdue':bool(obj.get('due_date') and obj['due_date']<datetime.now(BKK).date().isoformat() and obj['status']!='closed')})
                receipts=[o for o in self.all(c,'receipt') if self.visible(user,o)]
                counts={'incomplete':sum(t['status'] in ('draft','needs_info') for t in tasks),'waiting':sum(t['status'] in ('submitted','extension_reviewed','inspected','pending','evidence_submitted','reviewed') for t in tasks),'returned':sum(t['status']=='returned' for t in tasks),'overdue':sum(t['overdue'] for t in tasks),'held':sum(bool(self.receipt_holds(c,r)) or (r.get('release_required') and not r.get('released_by')) for r in receipts)}
                return {'tasks':tasks,'counts':counts}

        @router.get('/audit/{kind}/{ident}')
        def audit(kind:str,ident:str,user=auth):
            if kind not in ('activity','input_request','nonconformity','receipt','lot','amendment','registry','settings'):fail(404,'ไม่พบข้อมูล')
            with self.db() as c:
                obj=self.get(c,kind,ident)
                if kind in ('registry','settings'):self.role(user,'manager','auditor')
                else:self.scope(user,obj)
                return [{'id':r[0],'actor_id':r[1],'actor_role':r[2],'event':r[3],'reason':r[4],'before':json.loads(r[5]) if r[5] else None,'after':json.loads(r[6]) if r[6] else None,'created_at':r[7]} for r in c.execute('SELECT id,actor_id,actor_role,event,reason,before_data,after_data,created_at FROM ics_audit WHERE kind=? AND entity_id=? ORDER BY created_at,id',(kind,ident))]

        @router.get('/notifications')
        def notifications(user=auth):
            with self.db() as c:return self.find(c,'notification',recipient_id=user['id'])

        @router.post('/notifications/{ident}/read')
        def notification_read(ident:str,user=auth):
            with self.transaction() as c:
                old=self.get(c,'notification',ident)
                if old['recipient_id']!=user['id']:fail(403,'ไม่ใช่การแจ้งเตือนของบัญชีนี้')
                return self.put(c,'notification',{**old,'read':True},user,'read',old=old)

        @router.post('/settings')
        def settings(cmd:Command,user=auth):
            self.role(user,'manager')
            with self.transaction() as c:
                old=self.get(c,'settings','rules');self.check_version(old,cmd.version)
                if not cmd.reason.strip():fail(422,'ต้องระบุเหตุผลเปลี่ยนเกณฑ์ตรวจ')
                obj={**old,**{k:v for k,v in cmd.fields.items() if k in ('backdate_days','yield_deviation_percent')}}
                if any(isinstance(obj[k],bool) or not isinstance(obj[k],(int,float)) or not 0<=obj[k]<=1000 for k in ('backdate_days','yield_deviation_percent')):fail(422,'เกณฑ์ต้องอยู่ในช่วง 0–1000')
                return self.put(c,'settings',obj,user,'changed',cmd.reason,old)

        @router.post('/evidence')
        def upload(file:UploadFile=File(...),member_id:str|None=None,user=auth):
            self.role(user,'farmer','extension','inspector','manager','warehouse')
            try:
                if not self.demo_mode():consume_budget(self.db,'evidence:'+user['id'],20)
                limit_mb=4 if os.getenv('VERCEL') else 8
                data=file.file.read(limit_mb*1024*1024+1)
                if not data or len(data)>limit_mb*1024*1024:fail(422,f'หลักฐานต้องไม่ว่างและไม่เกิน {limit_mb} MB')
                mime=(file.content_type or '').split(';')[0]
                signatures={'image/png':data.startswith(b'\x89PNG\r\n\x1a\n'),'image/jpeg':data.startswith(b'\xff\xd8\xff'),'application/pdf':data.startswith(b'%PDF-')}
                if not signatures.get(mime):fail(415,'รับหลักฐานเป็นภาพ PNG/JPEG หรือ PDF ที่อ่านได้')
                with self.transaction() as c:
                    member=self.get(c,'member',member_id or user.get('member_id') or '')
                    self.scope(user,{**member,'member_id':member['id']})
                    if not self.demo_mode():
                        entries=self.all(c,'evidence')
                        total=sum(e.get('size',0) for e in entries)
                        own=sum(e.get('size',0) for e in entries if e.get('member_id')==member['id'])
                        if total+len(data)>int(os.getenv('EVIDENCE_TOTAL_LIMIT_MB','400'))*1024*1024:
                            fail(413,'พื้นที่เก็บหลักฐานของกลุ่มเต็ม กรุณาติดต่อผู้ดูแลก่อนส่งไฟล์เพิ่ม')
                        if own+len(data)>int(os.getenv('EVIDENCE_MEMBER_LIMIT_MB','100'))*1024*1024:
                            fail(413,'หลักฐานของสมาชิกเกินพื้นที่ที่กำหนด กรุณาติดต่อผู้ดูแล')
                    ident=uid();path=None
                    if isinstance(c,PostgresConnection):
                        # Small prototype evidence stays private and durable in
                        # the same managed database, atomically with its audit.
                        c.execute('INSERT INTO ics_evidence_content VALUES (?,?)',(ident,data))
                    else:
                        folder=Path(os.getenv('EVIDENCE_DIR','data/evidence'));folder.mkdir(parents=True,exist_ok=True);local_path=folder/ident;local_path.write_bytes(data);path=str(local_path.resolve())
                    obj={'id':ident,'name':Path(file.filename or 'หลักฐาน').name[:150],'mime':mime,'size':len(data),'sha256':hashlib.sha256(data).hexdigest(),'path':path,'storage':'postgres' if path is None else 'local','uploaded_by':user['id'],'member_id':member['id'],'area_id':member['area_id'],'created_at':now()}
                    obj=self.put(c,'evidence',obj,user,'uploaded');return {k:v for k,v in obj.items() if k!='path'}
            finally:file.file.close()

        @router.get('/evidence/{ident}')
        def evidence_download(ident:str,user=auth):
            with self.db() as c:
                obj=self.get(c,'evidence',ident);self.scope(user,obj)
                if obj.get('storage')=='postgres':
                    row=c.execute('SELECT content FROM ics_evidence_content WHERE id=?',(ident,)).fetchone()
                    if not row:fail(404,'ไม่พบไฟล์หลักฐาน')
                    from urllib.parse import quote
                    return Response(content=bytes(row[0]),media_type=obj['mime'],headers={'Content-Disposition':"attachment; filename*=UTF-8''"+quote(obj['name']),'Cache-Control':'private, no-store'})
            if not Path(obj['path']).is_file():fail(404,'ไม่พบไฟล์หลักฐาน')
            return FileResponse(obj['path'],media_type=obj['mime'],filename=obj['name'])

        return router
