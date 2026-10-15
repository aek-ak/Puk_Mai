# ติดตั้งและดูแลระบบ

## เริ่มจากเครื่องใหม่

1. Clone repo แล้วติดตั้ง Node.js 20.19+/22.12+, Python 3.10–3.13 และ FFmpeg
2. สร้าง `.venv` และติดตั้ง `requirements-whisper.txt` สำหรับ Windows
3. รัน `npm ci` และ `npm run build`
4. คัดลอก `.env.example` เป็น `.env` และใส่คีย์ที่ได้รับสิทธิ์ของตนเอง
5. เริ่ม ASR พอร์ต 8001 และเว็บพอร์ต 8000 ตาม README
6. เปิด `/dev` ตรวจว่า ASR เป็น ready และกด “ตรวจการเรียกจริง” ของ Text API

ตัวอย่าง PowerShell:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-whisper.txt
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run build
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

คำสั่ง `Copy-Item` ใช้ตอนติดตั้งครั้งแรก อย่าเขียนทับ `.env` เดิมที่ตั้งค่าไว้แล้ว คำสั่งใน README มีวิธีแยกรันสอง terminal ด้วย

## ตัวแปรตั้งค่า

| ตัวแปร | ค่าเริ่มต้น/ตัวอย่าง | ความหมาย |
|---|---|---|
| `TYPHOON_API_KEY` | ว่างใน repo | secret สำหรับ Text API เท่านั้น |
| `TYPHOON_TEXT_MODEL` | `typhoon-v2.5-30b-a3b-instruct` | รุ่นข้อความที่บัญชีเรียกได้ |
| `ASR_SERVICE_URL` | `http://127.0.0.1:8001` | URL worker จากมุมมอง backend |
| `ASR_MODEL_ID` | Isan Whisper ใน `.env.example` | รุ่นที่ worker โหลด |
| `ASR_DEVICE` | `auto` | `cpu`, `cuda` หรือเลือกตาม PyTorch |
| `HF_HOME` | `.cache/huggingface` | เก็บ checkpoint ที่ดาวน์โหลด |
| `DATABASE_PATH` | `data/pukmai.sqlite3` | ฐานข้อมูลประวัติ |
| `FFMPEG_PATH` | `ffmpeg` | ชื่อใน PATH หรือ path เต็มของ executable |

แก้ `.env` แล้วต้องเริ่มบริการที่เกี่ยวข้องใหม่ อย่าตั้งคีย์ในตัวแปรชื่อขึ้นต้น `VITE_` หรือเขียนลง frontend

## เปิด หยุด และเริ่มใหม่

`scripts/start.ps1` เปิด CLI สองหน้าต่างให้เห็น log และกด **Ctrl+C** หยุดแต่ละบริการได้ หน้าต่างชื่อ `WEB :8000` คือเว็บ และ `ASR :8001` คือโมเดล หากมีบริการเบื้องหลังรันอยู่แล้ว ให้ใช้ `-Restart` เพื่อหยุดเฉพาะ process โครงการนี้แล้วเปิดใน CLI ใหม่ ตัวนับ monitor เริ่มใหม่หลัง restart

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1 -Restart
# หยุดทั้งหมด
powershell -ExecutionPolicy Bypass -File .\scripts\stop.ps1
# หยุดเฉพาะโมเดลเพื่อคืน RAM
powershell -ExecutionPolicy Bypass -File .\scripts\stop.ps1 -Service asr
# ดู PID ของบริการในโครงการนี้
.\.venv\Scripts\python.exe scripts/service_control.py status
```

ตัว stop เลือกเฉพาะ uvicorn module ของ Pukmai ที่ working directory ตรงกับ checkout นี้ จึงไม่ใช้วิธีหยุด Python ทุกตัว เมื่อใช้ stop.ps1 หน้าต่าง CLI อาจยังเปิดอยู่แต่บริการหยุดแล้ว ใช้ `exit` ปิดหน้าต่างได้

หากต้องการโหมดซ่อนหน้าต่าง ใช้ `scripts/start.ps1 -Background` ซึ่งเขียน log ไว้ใน `data/` สคริปต์ตรวจบริการเดิมก่อนเริ่มเพิ่ม และบันทึก PID ที่เริ่มในรอบนั้นใน `data/started-processes.json` โมเดลใช้เวลาดาวน์โหลด/โหลดในครั้งแรก เว็บใช้ส่วนกรอกเองได้ระหว่างรอ

## Monitor บริการที่รันอยู่

เปิด `http://127.0.0.1:8000/dev` แผง monitor อัปเดตทุก 3 วินาที แสดง CPU/RAM ของ process ตัวถอดเสียง, PID, ระยะเวลาตั้งแต่เปิดบริการ, งานที่กำลังทำ, จำนวนครั้งที่เรียก/สำเร็จ/ผิดพลาด และ 8 งานล่าสุดพร้อมระยะเวลาที่วัดจริง

CPU เป็นสัดส่วน CPU ของตัวถอดเสียงเมื่อเทียบกับ logical cores ทั้งเครื่อง ช่วงวัดอย่างน้อย 2 วินาที ไม่ใช่ CPU รวมของทุกโปรแกรม RAM คือ RSS ของ process ตัวถอดเสียง ไม่ใช่หน่วยความจำ GPU

Isan โหลดโมเดลไว้ใน RAM เพื่อรอรับเสียง การกดเริ่มอัดเพียงอย่างเดียวยังเก็บเสียงใน browser เมื่อกด “ตรวจข้อมูล” หรือ “ทดสอบเฉพาะ ASR” จึงส่งเสียงไป worker พอร์ต 8001 จากนั้นข้อความจะถูกส่งไป Text API เพื่อจัดช่องแบบฟอร์ม (ปุ่มทดสอบเฉพาะ ASR หยุดที่ข้อความ)

ตัว Text API เป็นบริการภายนอก จึงแสดงจำนวนคำขอและระยะเวลาที่ backend วัดได้ โดยไม่อ้าง CPU/RAM ของเครื่องผู้ให้บริการ การกด “ตรวจการเรียกจริง” ก็นับเป็นคำขอ Text ด้วย สถานะสำเร็จของตัวนับ Text หมายถึงได้รับคำตอบ API สำเร็จ ส่วน schema ยังถูกตรวจต่อก่อนนำไปใช้

ตัวนับและเหตุการณ์เก็บในหน่วยความจำ เริ่มใหม่เมื่อ restart ไม่ได้นับย้อนจากประวัติก่อนติดตั้ง monitor และไม่เก็บเสียง ข้อความ prompt/response คีย์ หรือเนื้อหาข้อผิดพลาด หาก backend ติดต่อไม่ได้ หน้าเว็บเตือนว่าค่าที่เห็นเป็นข้อมูลเก่า

## CPU / GPU / Linux

- รอบที่ตรวจจริงใช้ Windows + PyTorch CPU + Isan Whisper โมเดลโหลดครั้งเดียวแล้วใช้ซ้ำ
- เครื่องที่มี NVIDIA GPU ต้องติดตั้ง PyTorch แบบ CUDA ที่เข้ากับ driver แล้วตรวจ `torch.cuda.is_available()` ก่อนตั้ง `cuda` หรือ `auto`
- `compose.yaml` เตรียม Linux/NeMo สำหรับ Isan Real-time ใช้ `docker compose up --build -d asr` หลังหยุด worker เดิมบนพอร์ต 8001
- Docker/GPU และ WSL ยังไม่ได้ตรวจรันจริงในรอบนี้ อย่าถือว่าสำเร็จจน `/health` เป็น ready และทดสอบไฟล์เสียงจริงผ่าน
- ย้าย ASR ไปเครื่องอื่นได้โดยตั้ง `ASR_SERVICE_URL` ให้ชี้ worker contract เดิม ไม่ต้องคัดลอกคีย์ Typhoon ไปที่เครื่อง ASR

## สำรองและย้ายข้อมูล

ปิดเว็บ backend ก่อนคัดลอกฐานข้อมูล เพื่อหลีกเลี่ยงการคัดลอกไม่ครบขณะ SQLite ใช้ WAL คัดลอก `data/` ไปยังที่สำรองที่เข้าถึงได้เฉพาะผู้ดูแล แล้วเปิด backend ใหม่ ไม่ต้องสำรองโมเดลหากยอมดาวน์โหลดใหม่ได้

หากต้องสำรองขณะระบบเปิดอยู่ ให้ใช้ SQLite backup API แทนการคัดลอกเฉพาะ `.sqlite3` โดยตรง การนำขึ้น repo ไม่ใช่การสำรองข้อมูลเกษตรกร

เมื่อย้ายเครื่อง ให้ตั้ง `DATABASE_PATH` ไปยังฐานข้อมูลที่สำรอง กำหนด `.env` ใหม่แยกต่างหาก แล้วตรวจประวัติและเวลาไทยหลังเริ่มระบบ

## ข้อมูลที่ไม่อยู่ใน Git

`.env`, virtual environment, dependencies, build output, cache โมเดล, `data/` (ฐานข้อมูล เสียง และ log), test artifacts ชั่วคราว และไฟล์ JAR เดิมที่ไม่เกี่ยวข้องถูกยกเว้น มีเพียง `.env.example` ที่คีย์ว่างและภาพ UI สาธิตใน `artifacts/` สำหรับเอกสาร

## ก่อนใช้หลายคนหรือเปิดอินเทอร์เน็ต

ปัจจุบัน bind localhost ไม่มีระบบบัญชีผู้ใช้ อย่าเปิดพอร์ตตรงออกอินเทอร์เน็ต ให้เพิ่ม authentication/authorization, HTTPS, ข้อจำกัด upload ที่ reverse proxy, rate limiting, การแบ่งสิทธิ์ข้อมูลแต่ละสมาชิก และนโยบายสำรอง/เก็บข้อมูลก่อนใช้งานจริง บนมือถือจริง microphone ต้องอยู่ใน secure context เช่น HTTPS
