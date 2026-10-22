# ติดตั้งและดูแลระบบ

> ระบบบัญชีจริงและการตั้งค่าใหม่: [LIVE_API.md](LIVE_API.md), [LIVE_OPERATIONS.md](LIVE_OPERATIONS.md) และ [SECURITY_REVIEW.md](SECURITY_REVIEW.md) ส่วนคำอธิบาย demo ด้านล่างใช้เมื่อ DEMO_MODE=true เท่านั้น


## เริ่มและหยุด

ทำตาม README สำหรับติดตั้งครั้งแรก เมื่อมี .venv, dependencies, .env และ build แล้ว:

```powershell
npm.cmd run build
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
# เริ่มใหม่ทั้งเว็บและ worker
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1 -Restart
# หยุดทุกบริการของ checkout นี้
powershell -ExecutionPolicy Bypass -File .\scripts\stop.ps1
# หยุดเฉพาะโมเดลเพื่อคืน RAM
powershell -ExecutionPolicy Bypass -File .\scripts\stop.ps1 -Service asr
# ดู process ที่รัน
.\.venv\Scripts\python.exe scripts/service_control.py status
```

ค่าเริ่มต้นเปิด PowerShell CLI ให้เห็น log กด Ctrl+C ในแต่ละหน้าต่างได้ เมื่อ stop จากอีกหน้าต่าง console เดิมอาจยังเปิดอยู่ ใช้ exit ปิดได้ ตัวหยุดเลือกเฉพาะ uvicorn module ของโครงการนี้ที่ working directory ตรงกัน ไม่หยุด Python ของงานอื่น

หากต้องการโหมดซ่อนหน้าต่างใช้ scripts/start.ps1 -Background log อยู่ data/*.out.log และ *.err.log ตัวนับ monitor เริ่มใหม่ทุกครั้งที่ restart ไม่ใช่ตัวนับสะสมถาวร

แก้ frontend ให้ build ใหม่; แก้ Python หรือ .env ให้ restart เว็บ ถ้าไม่ต้องการโหลดโมเดลใหม่ให้หยุดเฉพาะเว็บแล้วรัน start.ps1 ซึ่งจะข้าม worker ที่พร้อมอยู่

## ตั้งค่า

| ตัวแปร | ความหมาย |
|---|---|
| TYPHOON_API_KEY | คีย์ฝั่งเซิร์ฟเวอร์สำหรับ Text และ hosted ASR ถ้าเลือก hosted ห้ามใส่ใน VITE_ หรือ Git |
| TYPHOON_TEXT_MODEL | ค่าเริ่มต้น typhoon-v2.5-30b-a3b-instruct |
| ASR_PROVIDER | local (ค่าเริ่มต้น) หรือ hosted ไม่มี fallback เงียบ |
| ASR_SERVICE_URL | local worker เช่น http://127.0.0.1:8001 |
| ASR_MODEL_ID | local model; Windows ใช้ typhoon-ai/typhoon-isan-asr-whisper |
| ASR_DEVICE | auto/cpu/cuda ตาม PyTorch ของ worker |
| HF_HOME | cache โมเดล local |
| DATABASE_PATH | ค่าเริ่มต้น data/pukmai.sqlite3 |
| EVIDENCE_DIR | ค่าเริ่มต้น data/evidence |
| DEMO_MODE | true สำหรับบัญชีสมมุติ; false ปิด demo login และ protected API จนเชื่อม identity provider จริง |
| SESSION_SECURE | false เฉพาะ localhost HTTP; HTTPS ตั้ง true |
| FFMPEG_PATH | ffmpeg หรือ absolute path ที่ติดตั้ง |

ตั้ง hosted: ASR_PROVIDER=hosted ใช้ model ID typhoon-isan-asr-realtime ผ่าน https://api.opentyphoon.ai/v1/audio/transcriptions ตรวจรายการโมเดลของบัญชีและเรียกจริงผ่านเมื่อ 22 ต.ค. 2026 สิทธิ์และโควตาบัญชีอาจเปลี่ยนได้ หากเดิมมี worker local ให้หยุดแยกด้วย stop.ps1 -Service asr; start แบบ hosted จะไม่เปิด worker ใหม่

สถานะเครื่องพัฒนาเมื่อ 22 ต.ค. 2026: เปลี่ยน `.env` เป็น hosted และ restart เว็บแล้ว หยุด local worker แล้ว ทดสอบผ่านเว็บด้วย `data/test-audio/cv_test.wav` (6.91 วินาที) สำเร็จประมาณ 1.2 วินาที ผลอยู่ `data/hosted-switch-smoke.json`; `/api/health` รายงาน `ready`, `Typhoon hosted API`, `typhoon-isan-asr-realtime` การใช้งานโหมดนี้ต้องมีอินเทอร์เน็ตและส่งไฟล์เสียงไปประมวลผลที่ Typhoon

เอกสารผู้ให้บริการ: [ASR API](https://docs.opentyphoon.ai/en/asr/), [Models](https://docs.opentyphoon.ai/en/models/), [Isan Whisper checkpoint](https://huggingface.co/typhoon-ai/typhoon-isan-asr-whisper) รายการรุ่นในเอกสารทั่วไปอาจไม่ตรงสิทธิ์บัญชี จึงต้องทดสอบรุ่นที่ร้องขอจริง ไม่ใช้รุ่นทั่วไปแล้วติดป้าย Isan

## Monitor

เปิด /dev โดยบัญชี technical-1 หรือปุ่มห้องทดลองของบัญชีที่บันทึกได้ สถานะดึงทุก 3 วินาที และเตือนข้อมูลเก่าเมื่อ backend ติดต่อไม่ได้

local: CPU เป็นสัดส่วน process worker เทียบ logical cores ทั้งเครื่อง ช่วงวัดอย่างน้อย 2 วินาที RAM คือ RSS ไม่ใช่ VRAM; มี PID จำนวนคำขอ active/success/error และเวลา 8 งานล่าสุด โมเดลโหลดไว้รอใน RAM แต่ inference ทำเฉพาะเมื่อส่งเสียง

hosted: แสดง provider/model และจำนวน/เวลาคำขอที่ backend วัด ไม่มี CPU/RAM ฝั่งผู้ให้บริการ Text API ก็เช่นกัน ready ต้องเกิดหลังคำขอจริงสำเร็จ การมีคีย์หรือพบ model ID อย่างเดียวไม่พอ

หน้าเกษตรกรหยุดอัดแล้วส่งถอดเสียงทันที จากนั้นเรียก Text; ห้องทดลองมีปุ่ม ASR แยกและตรวจ Text แยก ไม่สร้างข้อความชั่วคราวแบบ streaming

## ฐานข้อมูลและหลักฐาน

เริ่ม server ครั้งแรกเพิ่มตาราง ICS และ seed ที่ยังไม่มี ไม่ลบตาราง/ประวัติเดิม seed ไม่เขียนทับการแก้ทะเบียนของผู้จัดการ ทดสอบ browser จะเพิ่มข้อมูลสาธิตในฐานปัจจุบัน ส่วน pytest backend ใช้ฐานชั่วคราว

สำรอง SQLite ผ่าน backup API หากยังเปิดระบบอยู่ หรือปิดเว็บก่อนสำรอง data/ ทั้งฐานข้อมูลและหลักฐาน Git ไม่ใช่ backup ของข้อมูลจริง:

```powershell
.\.venv\Scripts\python.exe scripts/backup.py
```

สคริปต์อ่าน DATABASE_PATH ตาม .env แล้วใช้ SQLite backup API ให้รวมข้อมูลที่ยังอยู่ใน WAL เก็บสำเนาชื่อใหม่ใน data/backups ไม่เขียนทับของเดิม **สำรอง data/evidence แยกตอนหยุดเว็บ** หรือสำรอง EVIDENCE_DIR ที่ตั้งไว้ การ restore ทำตอนปิดเว็บและเก็บสำเนาของเดิมไว้ก่อน

## ร่างและไฟล์ออฟไลน์

IndexedDB ใน browser profile เก็บข้อมูลตาม user ID รวม Blob เสียง หากล้าง site data หรือเปลี่ยนเครื่อง/โปรไฟล์ ร่างในเครื่องจะไม่ตามไป service worker เก็บเฉพาะ app shell/assets ไม่ cache API ที่มีข้อมูลส่วนตัว ต้องเคยเปิดออนไลน์สำเร็จก่อนเปิดซ้ำออฟไลน์

คิวส่งเก็บ payload และ request ID ก่อนเรียก server เมื่อ online event กลับมาจะ retry ใช้ idempotency ของ server การ submit/approve/close ตรวจข้อมูลล่าสุดและ version ซ้ำเสมอ ถ้าทะเบียนถูกเปลี่ยนจะได้รับ conflict และต้องเลือกใหม่ ไม่ข้ามข้อผิดพลาดเพื่ออนุมัติเอง

ร่าง AI/receipt ฝั่ง serverเก็บ 7 วัน เมื่อหมดอายุให้ส่งเสียงที่ยังเก็บในเครื่องหรือวิเคราะห์ข้อความใหม่ก่อนส่ง ข้อมูลที่ยืนยันแล้วเก็บ source/model/proposal ในกิจกรรมถาวร

## รายงาน

ฟอนต์ Noto Sans Thai พร้อม OFL รวมใน repo ถ้าไฟล์หายให้ติดตั้ง fonttools แล้วใช้ scripts/install_report_font.py ดึงจาก Google Fonts ทางการ เส้นทางนี้ไม่จำเป็นสำหรับการติดตั้งตามปกติ PDF ใช้ ReportLab+HarfBuzz; Excel ใช้ openpyxl

รายงานทุกแบบมีป้ายตัวอย่างและกรองสิทธิ์ การดาวน์โหลดไม่แปลว่าอนุมัติหรือออกใบรับรองแล้ว ประวัติแก้ไขยาวจะเป็นหลายหน้า PDF และมีแผ่นรายละเอียดแยกส่วนใน Excel

## ขอบเขตการรัน

Windows/CPU/local Whisper และ hosted Isan API ทดสอบจริงแล้ว ส่วน compose.yaml/Dockerfile.asr สำหรับ Linux NeMo realtime มีไว้เป็นทางเลือก **ยังไม่ได้รันตรวจ Docker, WSL หรือ GPU** ไม่จำเป็นต้องใช้ Docker สำหรับเครื่อง Windows ที่เปิดอยู่ตอนนี้

โหมด demo สำหรับเครื่องทดลอง ยังไม่มี production identity provider, HTTPS deployment, durable server job queue, การเก็บหลักฐานเข้าที่เก็บภายนอก, การรับรองจากหน่วยงานจริง หรือทดสอบโหลดจำนวนมาก คลังรองรับรับ/จัดสรร/ปิดล็อตและ trace แต่ยังไม่มีส่งขาย คืนสินค้า ย้ายคลัง หรือตัดสต็อกขาย
