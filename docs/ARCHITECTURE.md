# สถาปัตยกรรม

> ระบบบัญชีจริงและการตั้งค่าใหม่: [LIVE_API.md](LIVE_API.md), [LIVE_OPERATIONS.md](LIVE_OPERATIONS.md) และ [SECURITY_REVIEW.md](SECURITY_REVIEW.md) ส่วนคำอธิบาย demo ด้านล่างใช้เมื่อ DEMO_MODE=true เท่านั้น


## การไหลของข้อมูล

```mermaid
flowchart LR
 F[เกษตรกร / ทีมส่งเสริม] --> UI[React + IndexedDB outbox]
 UI --> API[FastAPI :8000 / session + สิทธิ์]
 API --> L[Isan worker :8001 หรือ hosted Isan API ตาม config]
 L --> T[ต้นฉบับพร้อม provider/model จริง]
 T --> TXT[Typhoon Text API]
 TXT --> UI
 UI -->|ตรวจและยืนยัน| DB[(SQLite local / PostgreSQL cloud)]
 DB --> EXT[ทีมส่งเสริม]
 EXT --> INS[ผู้ตรวจ ICS]
 INS --> MGR[ผู้จัดการอนุมัติภายใน]
 DB --> WH[ชั่งรับกระสอบ / จัดล็อต]
 WH --> TRACE[ย้อนกลับ + เดินหน้า + รายงาน]
```

Vercel ให้บริการ frontend และ FastAPI function ใน deployment เดียว Neon PostgreSQL เก็บข้อมูลถาวรและหลักฐานขนาดเล็กของต้นแบบ ตรวจสิทธิ์ผ่าน API ก่อนอ่านไฟล์ ไม่มี SQLite fallback บน cloud ดู [deployment](DEPLOYMENT.md) สำหรับรายละเอียดและข้อจำกัด

## ไฟล์หลัก

| ไฟล์ | หน้าที่ |
|---|---|
| src/main.tsx | entry และลงทะเบียน service worker |
| src/App.tsx | demo login, session, เมนูแต่ละบทบาท, การแจ้งเตือน |
| src/client.ts | API client, ชื่อกิจกรรมแยกปุ๋ย/น้ำหมัก และหน้าที่อนุญาตตามบทบาท |
| src/Farmer.tsx | บันทึกสี่ขั้น ประวัติ รายการโปรด ร่างและคิวส่ง คำขอแก้ไข |
| src/VoiceInput.tsx | MediaRecorder 30 วินาที, อัปโหลด, ASR→Text, ยกเลิกผลเก่า |
| src/Staff.tsx | คิว ตัวกรอง สมาชิก รับผลผลิต ล็อต และรายงาน |
| src/WorkDetail.tsx | ตรวจงาน พิจารณาปัจจัย ข้อบกพร่อง ปลดพัก หลักฐานและ trace |
| src/LegacyApp.tsx | ห้องทดลองเสียงและ monitor เดิมที่ยังเชื่อมโมเดลจริง |
| src/offline.ts / public/sw.js | IndexedDB แยกผู้ใช้ / cache เฉพาะ app shell ไม่เก็บ API response ใน Cache API |
| src/ics.css / styles.css | หน้าจอใหม่และส่วนทดลองเสียง |
| backend/main.py | เส้นทาง ASR/Text, server receipt, bootstrap, SPA |
| backend/ics.py | session สิทธิ์ transaction audit กฎ คิว และธุรกรรม ICS |
| backend/demo.py | ข้อมูลสมมุติและชื่อสถานะ |
| backend/reports.py / assets | PDF/Excel แบบพกไปติดตั้งได้ พร้อมฟอนต์ไทย OFL |
| backend/asr_service.py | local Hugging Face worker โหลดโมเดลครั้งเดียว |
| backend/audio.py / monitoring.py | ตรวจไฟล์จริง/FFmpeg และ telemetry ไม่เก็บคำพูดหรือคีย์ใน monitor |

## ความถูกต้องและสิทธิ์

- cookie session สุ่ม เก็บเฉพาะ SHA256 ที่ server อายุ 12 ชั่วโมง HttpOnly/SameSite Strict, เปรียบเทียบ Origin สำหรับการเขียน ตรวจ role และ member/area ทุกครั้ง
- demo switch ทำงานเฉพาะ DEMO_MODE=true ไม่ใช่ระบบล็อกอิน production และไม่รับสิทธิ์จาก X-Role หรือข้อมูลผู้ใช้ที่ browser ส่งมา
- เลือกบริบทจากทะเบียนสมาชิก→แปลง→รอบ ตรวจความสัมพันธ์และวันที่ในรอบ อนาคตไม่ผ่าน
- แยก original_transcript, ai_proposal, proposal_history และ fields ที่ยืนยัน ชุดคำพูดแก้ไขมีแหล่งข้อความและโมเดลจาก server draft ของเจ้าของ session
- หมายเลขแก้ช่องใน client และ sequence/AbortController ป้องกันผล AI เก่าทับ manual edit การอัด/อัปโหลดใหม่ทำให้คำขอเก่าหมดผล
- สถานะกิจกรรม: draft → submitted → extension_reviewed → inspected → internally_approved; returned ย้อนให้เจ้าของแก้แล้วส่งใหม่ การข้ามขั้น/ผู้รับผิดคน/เวอร์ชันเก่าถูกปฏิเสธ
- ทุกการเปลี่ยนข้อมูลและ audit ก่อน/หลังอยู่ transaction เดียว ใช้ BEGIN IMMEDIATE และ version ป้องกันเขียนชนกัน ชุดงานต้องสมาชิก แปลง รอบเดียวกันและสำเร็จทั้งชุดหรือ rollback ทั้งชุด
- idempotency ผูก user + operation + request ID + body hash เนื้อหาเดิมส่งซ้ำได้ เนื้อหาต่างกันใน key เดิมถูกปฏิเสธ รวมการแก้ไข returned จาก outbox
- ทะเบียนต่างสูตรแยก ID แม้ alias เดียวกัน สถานะ/วัน/ขอบเขตคำนวณเมื่ออ่านหรือส่ง snapshot/version ฝังในกิจกรรมเดิมโดยไม่ตามการแก้ทะเบียน
- คำขอปัจจัยและกิจกรรมเป็นคนละรายการ การอนุมัติคำขอไม่อนุมัติกิจกรรมย้อนหลัง กิจกรรมที่เคยใช้ปัจจัยไม่อนุมัติยังต้องตรวจตาม snapshot
- กิจกรรมอนุมัติแล้วไม่แก้ทับ คำขอแก้ไขสร้างกิจกรรมใหม่อ้าง supersedes_id ล้างข้อมูลอนุมัติของเวอร์ชันใหม่ และเข้าคิวส่งเสริมอีกครั้ง

## กฎและล็อต

กฎมีสามชั้น: ข้อมูลขาด (422 และกรอกต่อ), แจ้งให้เจ้าหน้าที่ตรวจ (rule_flags), ระงับธุรกรรม (403/409/422 เช่น สิทธิ์ผิด ปะปนมาตรฐาน เกินยอด หรือปิดล็อตที่พัก) AI ไม่มีอำนาจรับรองหรืออนุมัติ

ค่า backdate_days และ yield_deviation_percent เป็นตัวอย่าง ปรับได้เฉพาะผู้จัดการพร้อมเหตุผล เก็บ audit คำนวณเก็บเกี่ยวไม่มีปลูกและผลผลิตต่างประมาณการ รวมสถานะ/หน่วย/ขอบเขตปัจจัย ณ เวลาส่ง

น้ำหนักรับจริงแยกจากน้ำหนักที่เกษตรกรแจ้ง เก็บ integer กรัมสำหรับการรับและจัดล็อต ไม่คำนวณยอดคงเหลือจาก floating point การจัดล็อตอ้าง bag_id และน้ำหนักส่วนร่วม แต่ละกระสอบแยกเข้าหลายล็อตได้ แต่ยอดรวมต้องไม่เกินรับจริง กระสอบหลายใบ/หลายแปลงรวมล็อตได้เมื่อมาตรฐานและพื้นที่ตรงกัน ต้นแบบไม่รวมข้ามพื้นที่ในล็อตเดียว

รหัสชุมชนใช้ตามกรอกและ unique หากไม่มีสร้าง DEMO-BAG…/DEMO-LOT… ซึ่งไม่อ้างว่าเป็นรหัสมาตรฐานจริง การปิดล็อตอ่านใบรับ กระสอบ กิจกรรมทั้งรอบ และข้อบกพร่องล่าสุดใน transaction อีกครั้ง การปิดข้อบกพร่องอย่างเดียวไม่ปลดพักใบรับที่ถูกพักไว้ ผู้จัดการต้องระบุเหตุผลปลดพัก

Trace ย้อนจากล็อต→น้ำหนักส่วนร่วมของกระสอบ→ใบชั่ง/เก็บเกี่ยว→แปลง/รอบ→กิจกรรมและหลักฐาน และจากกิจกรรม→ใบรับ/กระสอบ→ล็อตทั้งหมดในรอบ แสดงทุกเวอร์ชันเพื่อให้ตรวจการแก้ไขได้

## SQLite และไฟล์

| ตาราง/ที่เก็บ | เนื้อหา |
|---|---|
| ics_entities | kind+id, JSON payload, version, updated_at |
| ics_sessions | hash session + user + expiry |
| ics_audit | ผู้ทำ บทบาท เหตุการณ์ เหตุผล ก่อน/หลัง และเวลา |
| ics_idempotency | user/request/operation/body hash/entity |
| ics_favorites | user+registry สูงสุด 3 ตรวจใน transaction |
| ics_allocations / ics_bag_codes | กรัมจัดเข้าล็อต / รหัสกระสอบไม่ซ้ำ |
| receipts / drafts | ผล ASR และ AI ก่อนยืนยัน อายุ 7 วัน |
| records | ข้อมูลเวอร์ชันเดิมก่อนขยาย ICS เก็บไว้อ่าน ไม่ลบหรือแปลงเงียบ ๆ |
| data/evidence | หลักฐาน PNG/JPEG/PDF ผ่าน signature+ขนาด เก็บ SHA256 ตรวจสิทธิ์ก่อนดาวน์โหลด |
| IndexedDB | draft, Blob เสียง, choices, outbox และ workspace แยก user ID |

PDF ฝัง Noto Sans Thai ด้วย ReportLab/HarfBuzz; XLSX สร้างด้วย openpyxl ซึ่งติดตั้งเป็น dependency ของแอป ไม่พึ่ง private runtime ของ Codex รายงาน audit มี before/after ฉบับเต็มและแผ่นรายละเอียดแยกส่วน อ่าน PDF หลายหน้าได้
