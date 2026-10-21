"""Fictional demo registry. Never represents external organic certification."""
from datetime import datetime
from backend.domain import BKK

ROLE_NAMES = {'farmer':'เกษตรกร','extension':'ทีมส่งเสริม','inspector':'ผู้ตรวจ ICS','manager':'ผู้จัดการ ICS','warehouse':'เจ้าหน้าที่รับผลผลิต','auditor':'ผู้ตรวจภายนอก','technical':'ผู้ดูแลเทคนิค'}
STATUS_NAMES = {'draft':'ร่าง','submitted':'ส่งแล้ว รอทีมส่งเสริม','extension_reviewed':'รอผู้ตรวจ ICS','inspected':'รอผู้จัดการ','internally_approved':'อนุมัติภายในแล้ว','returned':'ส่งกลับแก้ไข','pending':'รอพิจารณา','needs_info':'ขอข้อมูลเพิ่ม','approved':'อนุมัติ','rejected':'ไม่อนุมัติ','suspended':'ระงับใช้','open':'เปิด','evidence_submitted':'ส่งหลักฐานแล้ว','reviewed':'ผู้ตรวจทบทวนแล้ว','closed':'ปิดแล้ว','held':'พักรอตรวจ','received':'รับแล้ว'}

def demo_data():
    year = datetime.now(BKK).year
    users, members, plots, cycles = [], [], [], []
    names = ['แม่สมใจ ใจดี','พ่อคำปัน บุญมา','แม่บัวลา แสงทอง','พ่อบุญมี สีใส','แม่มะลิ คำดี','พ่อสมนึก มั่นคง']
    for n, name in enumerate(names, 1):
        member_id, area = f'member-demo-{n:02}', 'area-1' if n <= 3 else 'area-2'
        members.append({'id':member_id,'name':name,'area_id':area,'code':f'DEMO-{n:03}','demo':True})
        users.append({'id':f'farmer-{n}','name':name,'role':'farmer','member_id':member_id,'areas':[area],'demo':True})
        count = 3 if n == 1 else 2
        for i in range(count):
            number = len(plots) + 1
            ident = f'plot-{number:02}'
            standard = 'Organic' if n <= 3 else ('T1' if n <= 5 else 'T2')
            crop = 'ข้าวหอมมะลิ' if number == 2 else 'ถั่วเหลือง'
            title = ['แปลงหน้าบ้าน','แปลงหนองน้ำ','แปลงท้ายหมู่บ้าน'][i] if n == 1 else f'แปลง{["สวนเหนือ","ริมคลอง"][i]} · {name.split()[0]}'
            plot = {'id':ident,'name':title,'member_id':member_id,'area_id':area,'crop':crop,'area':3+i,'cycle_id':f'cycle-{number:02}','cycle':f'ฤดูฝน {year+543}','aliases':[title.replace('แปลง','')],'demo':True}
            plots.append(plot)
            cycles.append({'id':plot['cycle_id'],'plot_id':ident,'member_id':member_id,'area_id':area,'crop':crop,'standard':standard,'name':plot['cycle'],'starts_on':f'{year}-01-01','ends_on':f'{year}-12-31','expected_yield_kg':(3+i)*300,'demo':True})
    for role, ident, name, areas in [
        ('extension','extension-1','พี่อ้อย ทีมส่งเสริม',['area-1']),('extension','extension-2','พี่แก้ว ทีมส่งเสริม',['area-2']),
        ('inspector','inspector-1','คุณวิชัย ผู้ตรวจ ICS',['area-1']),('inspector','inspector-2','คุณสายฝน ผู้ตรวจ ICS',['area-2']),
        ('manager','manager-1','คุณกมล ผู้จัดการ ICS',['area-1','area-2']),('warehouse','warehouse-1','คุณปกรณ์ รับผลผลิต',['area-1','area-2']),
        ('auditor','auditor-1','ผู้ตรวจภายนอก พื้นที่ 1',['area-1']),('technical','technical-1','ผู้ดูแลระบบสาธิต',[])]:
        users.append({'id':ident,'name':name,'role':role,'member_id':None,'areas':areas,'demo':True})
    definitions = [
        ('seed-01','เมล็ดถั่วเหลือง เชียงใหม่ 60','seed',['ถั่วเหลือง','เมล็ดถั่ว'],'พันธุ์เชียงใหม่ 60',['กิโลกรัม','กรัม'],'approved'),
        ('seed-02','เมล็ดข้าวหอมมะลิ','seed',['ข้าวหอมมะลิ'],'พันธุ์ขาวดอกมะลิ',['กิโลกรัม'],'approved'),
        ('fert-01','ปุ๋ยหมักสูตรพืช','fertilizer',['ปุ๋ยหมัก','ปุ๋ยหมักพืช'],'เศษพืชหมัก',['กิโลกรัม','กรัม'],'approved'),
        ('fert-02','ปุ๋ยหมักสูตรมูลสัตว์','fertilizer',['ปุ๋ยหมัก','ปุ๋ยหมักมูลสัตว์'],'มูลสัตว์และเศษพืช',['กิโลกรัม'],'approved'),
        ('fert-03','ปุ๋ยคอก','fertilizer',['ขี้วัว','ปุ๋ยมูลวัว'],'มูลวัวผ่านการหมัก',['กิโลกรัม','ตัน'],'approved'),
        ('fert-04','ปุ๋ยอินทรีย์อัดเม็ดชุมชน','fertilizer',['ปุ๋ยอัดเม็ด'],'ปุ๋ยหมักขึ้นรูป',['กิโลกรัม'],'approved'),
        ('liq-01','น้ำหมักหอยเชอรี่','ferment',['น้ำหมักหอย','หมักหอยเชอรี่'],'หอยเชอรี่และกากน้ำตาล',['ลิตร','มิลลิลิตร'],'approved'),
        ('liq-02','น้ำหมักปลา','ferment',['หมักปลา'],'ปลาและกากน้ำตาล',['ลิตร','มิลลิลิตร'],'approved'),
        ('liq-03','น้ำหมักผลไม้','ferment',['หมักผลไม้'],'ผลไม้สุกหมัก',['ลิตร'],'approved'),
        ('other-01','เชื้อไตรโคเดอร์มาชุมชน','other',['ไตรโคเดอร์มา'],'เชื้อที่ผลิตในชุมชน',['กรัม','กิโลกรัม'],'approved'),
        ('pending-01','ปุ๋ยสูตรทดลอง ก','fertilizer',['ปุ๋ยทดลอง'],'รอรายละเอียดส่วนประกอบ',['กิโลกรัม'],'pending'),
        ('reject-01','ปุ๋ยเคมีสูตร 15-15-15','fertilizer',['ปุ๋ยสิบห้า'],'15-15-15',['กิโลกรัม'],'rejected'),
        ('suspend-01','น้ำหมักสูตรเดิม','ferment',['น้ำหมักเก่า'],'รอทบทวนแหล่งที่มา',['ลิตร'],'suspended'),
        ('point-01','จุดรับผักไหม','receiving_point',['จุดรับหลัก'],'จุดรับชุมชน',['กิโลกรัม'],'approved'),
        ('point-02','สหกรณ์ชุมชน','receiving_point',['สหกรณ์'],'จุดรับสหกรณ์',['กิโลกรัม'],'approved'),
    ]
    registry=[]
    for ident,name,category,aliases,formula,units,status in definitions:
        registry.append({'id':ident,'code':ident.upper(),'name':name,'category':category,'aliases':aliases,'formula':formula,'source':'กลุ่มเกษตรกรสาธิต','allowed_units':units,'evidence':[],'status':status,'reviewer_id':'manager-1' if status != 'pending' else None,'reviewed_at':f'{year}-01-01T09:00:00+07:00' if status != 'pending' else None,'reason':'ข้อมูลตั้งต้นสาธิต' if status == 'approved' else 'ยังใช้เป็นรายการอนุมัติไม่ได้','conditions':'ใช้ตามทะเบียนและบันทึกตามจริง','scope':{'crops':['ถั่วเหลือง','ข้าวหอมมะลิ'],'standards':['Organic','T1','T2']},'valid_from':f'{year}-01-01','valid_until':f'{year}-12-31','version':1,'demo':True})
    return {'users':users,'members':members,'plots':plots,'cycles':cycles,'registry':registry}
