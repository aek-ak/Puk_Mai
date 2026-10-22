"""Portable app report exports; all rows are selected through ICS permissions."""
import io
import json
from pathlib import Path
from xml.sax.saxutils import escape
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from backend.demo import STATUS_NAMES
from backend.security import live_mode

def report_label():
    return "รายงานข้อมูลการปฏิบัติงาน" if live_mode() else "รายงานตัวอย่าง · ข้อมูลสาธิต"
from backend.domain import activity_label
from backend.ics import now

TITLES={'activities':'สมุดกิจกรรมรายแปลง','queue':'รายการรอตรวจ','lots':'รายงานล็อตและต้นทาง','audit':'ประวัติแก้ไข'}

def report_data(service,user,kind,filters):
    if kind not in TITLES:raise HTTPException(404,'ไม่พบรายงานนี้')
    def match(obj):
        values={'member_id':obj.get('member_id'),'plot_id':obj.get('plot',{}).get('id',obj.get('plot_id')),'cycle_id':obj.get('cycle',{}).get('id',obj.get('cycle_id')),'status':obj.get('status'),'assigned_to':obj.get('assigned_to')}
        return service.visible(user,obj) and all(not value or values.get(key)==value for key,value in filters.items())
    with service.db() as c:
        members={m['id']:m['name'] for m in service.all(c,'member')}
        users={u['id']:u['name'] for u in service.all(c,'user')}
        if kind=='activities':
            headers=['รหัสกิจกรรม','สมาชิก','แปลง','รอบผลิต','วันที่ทำ','กิจกรรม','รายการ','ปริมาณ','หน่วย','สถานะ','ผู้บันทึก','ทะเบียนเวอร์ชัน']
            rows=[[a['id'],members[a['member_id']],a['plot']['name'],a['cycle']['name'],a['context']['activity_date'],activity_label(a),a['fields']['item'],a['fields']['quantity'],a['fields']['unit'],STATUS_NAMES[a['status']],users.get(a['recorded_by'],a['recorded_by']),a.get('registry_version')] for a in service.all(c,'activity') if match(a)]
        elif kind=='queue':
            headers=['รหัสงาน','ประเภท','สมาชิก','รายการ','สถานะ','ผู้รับผิดชอบ','เหตุผล/สิ่งที่ต้องตรวจ','ครบกำหนด']
            rows=[]
            for entity_kind in ('activity','input_request','nonconformity','amendment'):
                for obj in service.all(c,entity_kind):
                    if match(obj) and obj['status'] not in ('internally_approved','approved','rejected','closed'):
                        reason=obj.get('return_reason') or obj.get('last_reason') or obj.get('description') or '; '.join(f['message'] for f in obj.get('rule_flags',[]))
                        rows.append([obj['id'],{'activity':'กิจกรรม','input_request':'คำขอปัจจัย','nonconformity':'ข้อบกพร่อง','amendment':'คำขอแก้ไข'}[entity_kind],members.get(obj['member_id'],''),obj.get('name') or obj.get('fields',{}).get('item') or obj.get('description'),STATUS_NAMES[obj['status']],users.get(obj.get('assigned_to') or obj.get('assignee_id'),'ยังไม่มอบหมาย'),reason,obj.get('due_date')])
        elif kind=='lots':
            headers=['รหัสล็อต','ชื่อล็อต','สถานะล็อต','มาตรฐาน','กระสอบ','จัดล็อต (กก.)','ชั่งรับ (กก.)','แจ้งเก็บเกี่ยว','หน่วยแจ้ง','สมาชิก','แปลง','รอบผลิต','กิจกรรมเก็บเกี่ยว','สถานะพัก']
            rows=[]
            for lot in service.all(c,'lot'):
                if not service.visible(user,lot) or filters.get('status') and lot['status']!=filters['status']:continue
                trace=service.lot_trace(c,user,lot['id'])
                for source in trace['sources']:
                    harvest=source['harvest']
                    source_filters={k:v for k,v in filters.items() if k!='status'}
                    if not all(not v or {'member_id':harvest['member_id'],'plot_id':harvest['plot']['id'],'cycle_id':harvest['cycle']['id'],'assigned_to':harvest.get('assigned_to')}.get(k)==v for k,v in source_filters.items()):continue
                    rows.append([lot['code'],lot['name'],STATUS_NAMES[lot['status']],lot['standard'],source['bag']['code'],source['allocated_kg'],source['receipt']['actual_weight_kg'],source['receipt']['reported_quantity'],source['receipt']['reported_unit'],members[harvest['member_id']],source['plot']['name'],source['cycle']['name'],harvest['id'],'; '.join(source['bag']['hold_reasons']) or 'ไม่มีเหตุพัก'])
        else:
            headers=['เวลา','ประเภท','รหัสรายการ','ผู้ดำเนินการ','บทบาท','เหตุการณ์','เหตุผล','ค่าเดิม','ค่าใหม่']
            rows=[]
            for r in c.execute('SELECT kind,entity_id,actor_id,actor_role,event,reason,before_data,after_data,created_at FROM ics_audit ORDER BY created_at'):
                if r[0] not in ('activity','input_request','nonconformity','receipt','lot','amendment','registry','settings'):continue
                obj=json.loads(r[7]) if r[7] else json.loads(r[6] or '{}')
                if r[0] in ('registry','settings'):
                    if user['role'] not in ('manager','auditor') or any(filters.get(k) for k in ('member_id','plot_id','cycle_id','assigned_to')):continue
                    if filters.get('status') and obj.get('status')!=filters['status']:continue
                elif not match(obj):continue
                rows.append([r[8],r[0],r[1],users.get(r[2],r[2]),r[3],r[4],r[5],r[6] or '',r[7] or ''])
    return headers,rows

def workbook_bytes(title,headers,rows):
    # This library is part of the standalone application's dependencies, not a
    # dependency on the Codex authoring runtime on users' machines.
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    wb=Workbook();ws=wb.active;ws.title='รายงาน'
    ws.append([title]);ws.merge_cells(start_row=1,start_column=1,end_row=1,end_column=len(headers))
    ws['A1'].font=Font(name='Noto Sans Thai',size=18,bold=True,color='245744');ws.row_dimensions[1].height=33
    ws.append([report_label()+' · ส่งออก '+now()]);ws.merge_cells(start_row=2,start_column=1,end_row=2,end_column=len(headers));ws.row_dimensions[2].height=28
    ws.append(headers)
    for row in rows:
        ws.append(["'"+value if isinstance(value,str) and value.startswith(('=','+','-','@')) else value for value in row])
    for row in ws.iter_rows():
        for cell in row:
            if cell.row>2:cell.font=Font(name='Noto Sans Thai',size=11,bold=cell.row==3,color='FFFFFF' if cell.row==3 else '253C32')
            cell.alignment=Alignment(vertical='top',wrap_text=True)
            if cell.row==3:cell.fill=PatternFill('solid',fgColor='275B45')
            elif cell.row>3 and cell.row%2==0:cell.fill=PatternFill('solid',fgColor='F1F5EB')
            if isinstance(cell.value,(int,float)):cell.number_format='#,##0.###'
        if row[0].row>=3:ws.row_dimensions[row[0].row].height=44 if row[0].row==3 else 62
    for i,header in enumerate(headers,1):ws.column_dimensions[get_column_letter(i)].width=38 if header in ('ค่าเดิม','ค่าใหม่','เหตุผล/สิ่งที่ต้องตรวจ') else 24 if 'รหัส' in header else 23
    ws.freeze_panes='A4';ws.auto_filter.ref=f'A3:{get_column_letter(len(headers))}{max(3,ws.max_row)}';ws.sheet_view.showGridLines=False
    ws.sheet_properties.pageSetUpPr.fitToPage=True;ws.page_setup.orientation='landscape';ws.page_setup.paperSize=ws.PAPERSIZE_A4;ws.page_setup.fitToWidth=1;ws.page_setup.fitToHeight=0;ws.print_title_rows='1:3'
    if 'ค่าเดิม' in headers:
        ws['A2']=report_label()+' · ค่าเดิม/ใหม่ฉบับเต็มแยกส่วนอ่านได้ที่แผ่นรายละเอียด'
        detail=wb.create_sheet('รายละเอียด');detail.append(['ลำดับเหตุการณ์','รหัสรายการ','ส่วน','ค่าเดิม','ค่าใหม่'])
        for number,row in enumerate(rows,1):
            before=str(row[headers.index('ค่าเดิม')] or '');after=str(row[headers.index('ค่าใหม่')] or '')
            for offset in range(0,max(len(before),len(after),1),800):detail.append([number,row[2],offset//800+1,before[offset:offset+800],after[offset:offset+800]])
        for row in detail.iter_rows():
            for cell in row:
                cell.font=Font(name='Noto Sans Thai',size=10,bold=cell.row==1,color='FFFFFF' if cell.row==1 else '253C32')
                cell.alignment=Alignment(vertical='top',wrap_text=True)
                if cell.row==1:cell.fill=PatternFill('solid',fgColor='275B45')
            detail.row_dimensions[row[0].row].height=35 if row[0].row==1 else max(45,20+15*((max(len(str(row[3].value or '')),len(str(row[4].value or '')))+69)//70))
        for col,width in [('A',15),('B',42),('C',12),('D',95),('E',95)]:detail.column_dimensions[col].width=width
        detail.freeze_panes='D2';detail.auto_filter.ref=detail.dimensions;detail.sheet_view.showGridLines=False
    out=io.BytesIO();wb.save(out);return out.getvalue()

def pdf_bytes(title,headers,rows):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_LEFT
    from reportlab.lib.pagesizes import A4,landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,LongTable,TableStyle,KeepTogether
    assets=Path(__file__).parent/'assets'
    if not (assets/'NotoSansThai-Regular.ttf').exists():raise HTTPException(503,'ไม่พบฟอนต์รายงานภาษาไทย กรุณาติดตั้งฟอนต์ตามคู่มือ')
    for font,file in [('PukmaiThai','NotoSansThai-Regular.ttf'),('PukmaiThaiBold','NotoSansThai-SemiBold.ttf')]:
        if font not in pdfmetrics.getRegisteredFontNames():pdfmetrics.registerFont(TTFont(font,str(assets/file),shapable=True))
    regular=ParagraphStyle('Thai',fontName='PukmaiThai',fontSize=10,leading=16,shaping=True,wordWrap='CJK',spaceAfter=4)
    heading=ParagraphStyle('Heading',parent=regular,fontName='PukmaiThaiBold',fontSize=20,leading=29,textColor=colors.HexColor('#275B45'))
    small=ParagraphStyle('Small',parent=regular,fontSize=8,leading=13)
    header_style=ParagraphStyle('Header',parent=small,fontName='PukmaiThaiBold',textColor=colors.white)
    out=io.BytesIO();pagesize=landscape(A4);width,height=pagesize
    doc=SimpleDocTemplate(out,pagesize=pagesize,leftMargin=30,rightMargin=30,topMargin=30,bottomMargin=33,title=title,author='Pukmai Voice ICS')
    story=[Paragraph(escape(title),heading),Paragraph(report_label()+' · ไม่ใช่ใบรับรองจากหน่วยรับรองภายนอก',regular),Paragraph('ส่งออก '+escape(now())+' · '+str(len(rows))+' แถวข้อมูล',small),Spacer(1,14)]
    # A compact primary table and readable detail blocks avoid tiny type or
    # a 14-column table that cannot fit Thai labels on A4.
    if len(headers)>8:
        for n,row in enumerate(rows):
            data=[[Paragraph(f'รายการ {n+1}',ParagraphStyle('RowHead',parent=regular,fontName='PukmaiThaiBold',textColor=colors.HexColor('#275B45'))),'']]
            for h,value in zip(headers,row):
                text=str(value) if value is not None else '-'
                chunks=[text[i:i+1000] for i in range(0,len(text),1000)] or ['-']
                for part,chunk in enumerate(chunks,1):
                    label=h+(f' (ส่วน {part}/{len(chunks)})' if len(chunks)>1 else '')
                    data.append([Paragraph(escape(label),regular),Paragraph(escape(chunk).replace('\n','<br/>'),regular)])
            table=LongTable(data,colWidths=[125,width-185],hAlign='LEFT',splitByRow=1,repeatRows=1)
            table.setStyle(TableStyle([('SPAN',(0,0),(-1,0)),('VALIGN',(0,0),(-1,-1),'TOP'),('BACKGROUND',(0,0),(0,-1),colors.HexColor('#EDF3E6')),('BACKGROUND',(0,0),(-1,0),colors.HexColor('#E0EBD7')),('BOX',(0,0),(-1,-1),.4,colors.HexColor('#DDE6D3')),('INNERGRID',(0,0),(-1,-1),.3,colors.HexColor('#E3EADB')),('TOPPADDING',(0,0),(-1,-1),4),('BOTTOMPADDING',(0,0),(-1,-1),4)]))
            _,table_height=table.wrap(width-60,height)
            story.extend([KeepTogether([table]) if n>0 and table_height<height-70 else table,Spacer(1,17)])
    else:
        # Wide cells with wrapped Thai text and repeated column headers.
        data=[[Paragraph(escape(h),header_style) for h in headers]]
        for row in rows:data.append([Paragraph(escape(str(v) if v is not None else '-'),small) for v in row])
        table=LongTable(data,colWidths=[(width-60)/len(headers)]*len(headers),repeatRows=1,hAlign='LEFT')
        table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#275B45')),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#F2F6EC')]),('VALIGN',(0,0),(-1,-1),'TOP'),('GRID',(0,0),(-1,-1),.3,colors.HexColor('#DEE6D5')),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8)]));story.append(table)
    if not rows:story.append(Paragraph('ไม่มีข้อมูลตรงกับตัวกรองในขอบเขตสิทธิ์ของบัญชีนี้',regular))
    def footer(canvas,document):
        canvas.setFont('PukmaiThai',8);canvas.setFillColor(colors.HexColor('#7B8B70'));canvas.drawString(30,16,'Pukmai Voice ICS');canvas.drawRightString(width-30,16,'หน้า '+str(document.page))
    doc.build(story,onFirstPage=footer,onLaterPages=footer)
    return out.getvalue()

def report_router(service):
    router=APIRouter(prefix='/api/reports')
    @router.get('/{kind}.{format}')
    def export(kind:str,format:str,member_id:str='',plot_id:str='',cycle_id:str='',status:str='',assigned_to:str='',user=Depends(service.current_user)):
        service.role(user,'farmer','extension','inspector','manager','warehouse','auditor')
        if format not in ('pdf','xlsx'):raise HTTPException(404,'ไม่รองรับรูปแบบนี้')
        headers,rows=report_data(service,user,kind,{'member_id':member_id,'plot_id':plot_id,'cycle_id':cycle_id,'status':status,'assigned_to':assigned_to})
        content=pdf_bytes(TITLES[kind],headers,rows) if format=='pdf' else workbook_bytes(TITLES[kind],headers,rows)
        return Response(content,media_type='application/pdf' if format=='pdf' else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',headers={'Content-Disposition':f'attachment; filename="pukmai-{kind}.{format}"','Cache-Control':'no-store'})
    return router
