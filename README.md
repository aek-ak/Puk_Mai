# ผักไหมบันทึก · Pukmai Voice ICS

ระบบบันทึกงานเกษตรภาษาไทย ตั้งแต่เกษตรกร → ทีมส่งเสริม → ผู้ตรวจ ICS → ผู้จัดการอนุมัติภายใน → ชั่งรับกระสอบ → จัดล็อตและตรวจย้อนกลับ ใช้ React/TypeScript, FastAPI และ PostgreSQL บน Neon โดย frontend และ API อยู่บน Vercel

**เว็บ:** [pukmai-voice-ics.vercel.app](https://pukmai-voice-ics.vercel.app) — เวอร์ชันใช้งานจริงต้องล็อกอินด้วยบัญชีที่ผู้ดูแลเชิญ ไม่มีการเลือก role หรือสมัครรับสิทธิ์เอง ข้อมูลสาธิตเดิมแยกเก็บไว้ ไม่ย้ายมาเป็นข้อมูลจริง

![หน้าล็อกอิน](artifacts/live-login-desktop.png)

## Tech Stack

**React 19 + TypeScript + Vite → FastAPI / Python 3.12 → Neon PostgreSQL** รัน frontend และ API บน Vercel ใช้ Typhoon API สำหรับ Isan ASR/จัดข้อมูล, Argon2id + session cookie + TOTP MFA สำหรับบัญชี, IndexedDB สำหรับร่าง และ ReportLab/openpyxl สำหรับ PDF/Excel

ดู [Tech Stack ฉบับเต็ม พร้อมเวอร์ชัน แผนภาพ และไฟล์หลัก](docs/TECH_STACK.md)

## เปิดใช้งานครั้งแรก

เจ้าของเปิดลิงก์ส่วนตัว ตั้งรหัสผ่านและ MFA เอง แล้วเพิ่มพื้นที่ สมาชิก แปลง รอบปลูก และทะเบียน ก่อนเชิญบัญชีตามบทบาท บัญชีผู้จัดการทั่วไปไม่มีสิทธิ์จัดการบัญชีโดยอัตโนมัติ ลิงก์เชิญใช้ครั้งเดียว อายุ 72 ชั่วโมง ผู้ดูแลส่งผ่านช่องทางส่วนตัว ระบบยังไม่ได้ส่งอีเมลเอง

- [ขั้นตอนใช้งานจริง การสำรอง และการดูแล](docs/LIVE_OPERATIONS.md)
- [ผลตรวจความปลอดภัย ประสิทธิภาพ และข้อจำกัด](docs/SECURITY_REVIEW.md)
- [การ deploy และตั้งค่า](docs/DEPLOYMENT.md)

การอนุมัติในระบบเป็นการอนุมัติภายใน ICS ไม่ใช่การออกใบรับรองจากหน่วยรับรองภายนอก

## พัฒนาบน Windows

ต้องมี Node.js 20.19+ หรือ 22.12+, Python 3.10–3.13 และ FFmpeg ผ่าน PATH

```powershell
git clone https://github.com/aek-ak/Puk_Mai.git
cd Puk_Mai
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run build
```

อย่าคัดลอกทับ `.env` ที่ตั้งค่าไว้แล้ว ตั้ง `TYPHOON_API_KEY` เฉพาะฝั่ง server ใช้ `ASR_PROVIDER=hosted` เพื่อเรียก Isan ASR API โดยไม่เปิด worker ในเครื่อง ไม่มีการสลับ provider เงียบ ๆ

สำหรับฐานจริงใหม่ ตั้ง `DEMO_MODE=false`, `DATABASE_PATH` เป็นไฟล์ใหม่ หรือใช้ `DATABASE_URL` ของฐานพัฒนาแยก ตั้ง `ACCOUNT_ENCRYPTION_KEY` และ `APP_ORIGIN` ให้ตรง แล้ว bootstrap ผู้ดูแลตาม [คู่มือ](docs/LIVE_OPERATIONS.md) ห้ามใช้ URL production ในการพัฒนาหรือรันชุดทดสอบ

หากต้องการทดลองด้วยข้อมูลตัวอย่าง ให้ตั้ง **`DEMO_MODE=true`** ใน `.env` อย่างชัดเจน ใช้ฐานแยกสำหรับสาธิต จากนั้น:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
# ปิดด้วย Ctrl+C ในหน้าต่างบริการ หรือ:
powershell -ExecutionPolicy Bypass -File .\scripts\stop.ps1
```

เปิด [localhost:8000](http://127.0.0.1:8000) โหมดสาธิตจึงมีตัวเลือกบัญชีตัวอย่าง หากใช้ local ASR worker ต้องติดตั้ง `requirements-whisper.txt` เพิ่ม รุ่น worker นี้ไม่ได้รวมใน Vercel

## การทำงานหลัก

1. เกษตรกรเลือกงาน → พูดหรือกรอก → ตรวจแล้วส่ง แปลง/รอบที่ชัดเจนชุดเดียวเติมให้ เมื่อมีหลายแปลงหรือหลายรอบต้องเลือกเอง ข้อมูลจากคำพูดที่ครบเปิดสรุปทันที และแตะช่องแก้ได้ เก็บเกี่ยว/ส่งผลผลิตเชื่อมกับรายการเดิม
2. ทีมส่งเสริมตรวจความครบ ผู้ตรวจ ICS บันทึกผลตรวจ ผู้จัดการอนุมัติภายใน แต่ละขั้นตรวจผู้รับงานและพื้นที่ฝั่ง server
3. ปัจจัยนอกทะเบียนส่งคำขอพร้อมหลักฐานได้ การอนุมัติภายหลังไม่แก้ snapshot ของกิจกรรมเก่า
4. คลังชั่งกระสอบและแบ่งน้ำหนักเข้าล็อต ห้ามจัดเกินคงเหลือ ห้ามผสมสถานะมาตรฐาน และห้ามปิดล็อตที่ยังมีเหตุพัก
5. ผู้ตรวจภายนอกอ่านและตรวจย้อนจากล็อตถึงกระสอบ กิจกรรม แปลง รอบ และหลักฐานได้เฉพาะพื้นที่ที่ได้รับสิทธิ์

ข้อมูลที่อนุมัติแล้วแก้ผ่านคำขอแก้ไขพร้อมเหตุผลและประวัติ ไม่เขียนทับรายการเดิม รายงาน PDF/Excel ตรวจสิทธิ์ก่อนส่ง หลักฐานดาวน์โหลดผ่าน API ที่ตรวจสมาชิก/พื้นที่

เสียงต้นฉบับและข้อเสนอ AI แสดงแยกกัน ผู้ใช้ตรวจและแก้ก่อนส่ง คีย์โมเดลไม่ส่งให้เบราว์เซอร์ ร่างในเครื่องแยกผู้ใช้ แต่ต้องล็อกอินออนไลน์ก่อนเข้าข้อมูล การออกจากระบบล้างข้อมูลในเครื่องและแจ้งหากมีงานค้าง

## ทดสอบ

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
npm.cmd run build
npm.cmd run test:record
```

ชุด backend ใช้ SQLite ชั่วคราว ชุดบัญชีรองรับ PostgreSQL QA แบบ schema แยกเมื่อกำหนด `PUKMAI_TEST_POSTGRES_URL_FILE` เป็นไฟล์ private ที่มี URL direct ของ QA เท่านั้น ห้ามตั้งเป็น production ชุด browser เดิมสำหรับ demo ไม่ใช่หลักฐานทดสอบระบบบัญชีจริง อ่าน [ผลล่าสุด](docs/SECURITY_REVIEW.md) และ [ประวัติการทดสอบ](docs/TESTING.md)

## เอกสารอื่น

- [สถาปัตยกรรมและข้อมูลเดิม](docs/ARCHITECTURE.md)
- [API และสิทธิ์เดิม](docs/API.md) — ส่วนบัญชีจริงดูคู่มือ LIVE_OPERATIONS
- [ประวัติการตรวจทุกบทบาทของ demo](docs/ROLE_AUDIT.md)

Vercel/Neon แผน Free มีโควตา และ Typhoon API คิดสิทธิ์/โควตาแยก ระบบยังต้องกำหนดงานสำรองอัตโนมัติและทดสอบกู้คืนก่อนใช้งานที่ต้องการ SLA อ่านข้อจำกัดและแผนขยายในคู่มือ ไม่รับรองจำนวนผู้ใช้สูงสุดจากผลทดสอบขนาดเล็ก
