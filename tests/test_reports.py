"""Actual exports checked against committed database values, with scoped sessions."""
import io
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET
from pypdf import PdfReader
from test_ics import client, login, ok, create, submit, approve

def workbook_cells(content):
    with zipfile.ZipFile(io.BytesIO(content)) as z:
        root=ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
        ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        return {c.attrib['r']:''.join(c.itertext()) for c in root.findall('.//m:sheetData/m:row/m:c',ns)}

def test_all_report_formats_database_values_and_permissions(client):
    login(client,'farmer-1')
    activity=submit(client,ok(create(client,quantity=23.5)))
    approve(client,activity)
    login(client,'farmer-1')
    harvest=approve(client,submit(client,ok(create(client,'harvest',None,quantity=100))))
    login(client,'warehouse-1')
    import uuid
    receipt=ok(client.post('/api/receiving',json={'harvest_id':harvest['id'],'warehouse':'คลังทดสอบ','bags':[{'code':'COMM-REPORT-01','weight_kg':75}],'client_request_id':str(uuid.uuid4())}))
    bag=ok(client.get('/api/inventory'))[0]
    lot=ok(client.post('/api/lots',json={'name':'ล็อตทดสอบรายงาน','allocations':[{'bag_id':bag['id'],'weight_kg':50}],'client_request_id':str(uuid.uuid4())}))
    login(client,'farmer-1');pending=submit(client,ok(create(client,quantity=15)))
    login(client,'manager-1')
    output=Path('data/report-qa');output.mkdir(parents=True,exist_ok=True)
    for kind in ('activities','queue','lots','audit'):
        for fmt in ('pdf','xlsx'):
            r=client.get(f'/api/reports/{kind}.{fmt}')
            assert r.status_code==200,r.text[:200] if r.status_code!=200 else ''
            assert len(r.content)>1000
            (output/f'{kind}.{fmt}').write_bytes(r.content)
            if fmt=='pdf':
                reader=PdfReader(io.BytesIO(r.content))
                text=''.join(p.extract_text() for p in reader.pages)
                assert 'รายงานตัวอย่าง' in text
                if kind in ('activities','lots','audit'):assert 'รายการ 1' in reader.pages[0].extract_text()
                if kind=='activities': assert '23.5' in text and 'น้ำหมักหอยเชอรี่' in text
                if kind=='lots': assert 'COMM-REPORT-01' in text and '50' in text
                if kind=='queue': assert 'น้ำหมักหอยเชอรี่' in text
            else:
                cells=workbook_cells(r.content);values=list(cells.values())
                if kind=='activities':assert '23.5' in values and activity['id'] in values
                if kind=='lots':assert 'COMM-REPORT-01' in values and '50' in values
                if kind=='audit':assert any('"quantity": 23.5' in v for v in values)
    login(client,'farmer-2')
    assert activity['id'] not in str(workbook_cells(client.get('/api/reports/activities.xlsx').content))
    login(client,'technical-1');assert client.get('/api/reports/activities.pdf').status_code==403

def test_export_formula_injection_stays_text():
    from backend.reports import workbook_bytes
    cells=workbook_cells(workbook_bytes('ทดสอบ',['ชื่อ','ปริมาณ'],[['=1+1',12.25]]))
    assert cells['A4']=="'=1+1" and cells['B4']=='12.25'


def test_auditor_can_export_shared_registry_audit_and_precise_care_labels(client):
    login(client,'farmer-1')
    a=submit(client,ok(create(client,registry_id='liq-01')))
    login(client,'manager-1')
    registry=next(r for r in ok(client.get('/api/registry?activity=all&include_unapproved=true')) if r['id']=='liq-01')
    ok(client.post('/api/registry/liq-01/decision',json={'version':registry['version'],'action':'edit','reason':'ตรวจทะเบียนกลางสำหรับผู้ตรวจภายนอก','fields':{}}))
    login(client,'auditor-1')
    assert client.get('/api/audit/registry/liq-01').status_code==200
    audit=str(workbook_cells(client.get('/api/reports/audit.xlsx').content))
    assert 'ตรวจทะเบียนกลางสำหรับผู้ตรวจภายนอก' in audit
    approved=str(workbook_cells(client.get('/api/reports/audit.xlsx?status=approved').content))
    assert 'ตรวจทะเบียนกลางสำหรับผู้ตรวจภายนอก' in approved
    scoped=str(workbook_cells(client.get('/api/reports/audit.xlsx?member_id=member-demo-01').content))
    assert 'ตรวจทะเบียนกลางสำหรับผู้ตรวจภายนอก' not in scoped
    report=list(workbook_cells(client.get('/api/reports/activities.xlsx').content).values())
    assert a['id'] in report and 'ใช้น้ำหมัก' in report
