# ผักไหมบันทึก — Pukmai Voice ICS

เว็บต้นแบบภาษาไทยสำหรับบันทึกงานในแปลง: **เลือกแปลง → เลือกงาน → พูด → ตรวจและบันทึก**

React + TypeScript + FastAPI + SQLite แยกบริการถอดเสียงออกจากเว็บ สมาชิก แปลง รอบการผลิต และบัญชีปัจจัยทั้งหมดเป็นข้อมูลสาธิต ไม่มีการสมัครสมาชิกจริง

## เอกสารโครงการ

- [ภาพรวมสถาปัตยกรรมและโครงสร้างข้อมูล](docs/ARCHITECTURE.md)
- [API และตัวอย่างการเรียก](docs/API.md)
- [ติดตั้ง รัน และดูแลระบบ](docs/OPERATIONS.md)
- [แผนทดสอบ ผลจริง และประโยคทดลอง](docs/TESTING.md)

![หน้าบันทึกงานบนเดสก์ท็อป](artifacts/preview-desktop.png)

## ดาวน์โหลดโครงการ

```powershell
git clone https://github.com/aek-ak/Puk_Mai.git
cd Puk_Mai
```

ไฟล์ใน repo ไม่มีคีย์ ข้อมูลบันทึก ไฟล์เสียง dependencies หรือโมเดลที่ดาวน์โหลดไว้ ให้ติดตั้งตามหัวข้อด้านล่างและสร้าง `.env` ของเครื่องเอง

## เปิดใช้งานบนเครื่องนี้

- เว็บ: http://127.0.0.1:8000
- ห้องทดลองเสียง: http://127.0.0.1:8000/dev
- ประวัติ: http://127.0.0.1:8000/history
- สถานะตัวถอดเสียง: http://127.0.0.1:8001/health

หน้า `/dev` มี monitor ที่อัปเดตทุก 3 วินาที ดู CPU/RAM ของตัวถอดเสียง งานที่กำลังทำ และจำนวน/เวลาของคำขอจริง พร้อมอธิบายจุดที่เว็บเรียกใช้โมเดล ตัวนับเริ่มใหม่หลัง restart อ่านรายละเอียดใน [เอกสารดูแลระบบ](docs/OPERATIONS.md#monitor-บริการที่รันอยู่)

สำหรับเครื่องที่ติดตั้ง dependencies และโมเดล Isan Whisper แล้ว หากปิดบริการไป ให้เปิด PowerShell ในโฟลเดอร์โครงการแล้วรัน (เครื่องใหม่ให้ทำหัวข้อ “ติดตั้งใหม่บน Windows” ก่อน):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

สคริปต์เปิด CLI สองหน้าต่าง (`WEB :8000` และ `ASR :8001`) ให้เห็น log และกด **Ctrl+C** หยุดแต่ละบริการได้ หากมีบริการเบื้องหลังเดิม ให้ใช้ `scripts/start.ps1 -Restart` เพื่อย้ายมารันใน CLI รอบใหม่ ตัวนับ monitor จะเริ่มใหม่หลัง restart

หยุดทั้งสองบริการได้จาก PowerShell ในโฟลเดอร์โครงการ:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\stop.ps1
```

หยุดเฉพาะโมเดลใช้ `scripts/stop.ps1 -Service asr` หรือเฉพาะเว็บใช้ `-Service web` หากต้องการรันแบบซ่อนหน้าต่างจริง ๆ ใช้ `scripts/start.ps1 -Background` ซึ่งจะเขียน log ใน `data/`

## ติดตั้งใหม่บน Windows

ต้องมี Node.js 20.19+ หรือ 22.12+, Python 3.10–3.13 และ FFmpeg ที่เรียกผ่าน PATH ได้ แนะนำ Python จาก python.org หาก Python รุ่น Microsoft Store สร้าง virtual environment ไม่สำเร็จ

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-whisper.txt
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run build
```

หาก `ensurepip` ของ Python Store ใช้ไม่ได้ แต่มี Python อีกตัวที่มี pip:

```powershell
python -m pip --python .\.venv\Scripts\python.exe install pip
python -m pip --python .\.venv\Scripts\python.exe install -r requirements-whisper.txt
```

`requirements-tested.txt` เป็นรายการเวอร์ชันที่ติดตั้งและทดสอบบน Windows/Python 3.13 รอบนี้ ส่วน Docker มี dependencies แยก อย่านำรายการ Windows ไปใช้แทนใน Linux โดยตรง

เปิด terminal ที่ 1:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.asr_service:app --host 127.0.0.1 --port 8001 --workers 1
```

เปิด terminal ที่ 2:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

ถ้าพัฒนาหน้าจอ ใช้ `npm.cmd run dev` เพิ่มอีก terminal แล้วเปิด http://127.0.0.1:5173 ตัว Vite ส่ง `/api` ไป backend บนพอร์ต 8000

## ตั้งค่า Typhoon Text API

ใส่คีย์ใน `.env` **ฝั่งเซิร์ฟเวอร์เท่านั้น**:

```dotenv
TYPHOON_API_KEY=ใส่คีย์จริงที่นี่
TYPHOON_TEXT_MODEL=typhoon-v2.5-30b-a3b-instruct
ASR_SERVICE_URL=http://127.0.0.1:8001
ASR_MODEL_ID=typhoon-ai/typhoon-isan-asr-whisper
ASR_DEVICE=auto
```

Base URL ถูกกำหนดเป็น `https://api.opentyphoon.ai/v1` ใน backend คีย์นี้ใช้เฉพาะ Text API ไม่ส่งให้ Hugging Face หรือบริการ ASR ไม่อยู่ใน frontend/localStorage/log และ `.env` ถูกยกเว้นจาก Git และ Docker build

ชื่อรุ่นข้อความเริ่มต้นมาจาก [เอกสารรุ่นที่เปิดให้บริการ](https://docs.opentyphoon.ai/en/models/) และ **ตรวจเรียกบัญชีจริงสำเร็จแล้ว** ด้วย `typhoon-v2.5-30b-a3b-instruct` หลังได้รับคีย์จากผู้ใช้ คีย์อยู่ใน `.env` ของเครื่องเท่านั้น หากเปลี่ยนคีย์ให้เริ่ม backend ใหม่ เปิดห้องทดลองเสียง และกด “ตรวจการเรียกจริง” ปุ่มนี้เรียก completion สั้น ๆ ของรุ่นที่ตั้งไว้จริง สถานะจะเป็น `ready` เฉพาะหลังเรียกสำเร็จ หากบัญชีใช้รุ่นนี้ไม่ได้ ให้ตั้ง `TYPHOON_TEXT_MODEL` เป็นรุ่นข้อความที่บัญชีได้รับสิทธิ์แล้วทดสอบใหม่

การแยกข้อมูลใช้ system prompt + JSON schema และตรวจผลด้วย Pydantic ไม่ถือว่า API รองรับ structured output โดยไม่ได้ทดสอบ ผลผิด schema จะถูกปฏิเสธ ไม่มีคำตอบสำเร็จรูปสำรอง หากไม่มีคีย์ ผู้ใช้เลือก “กรอกช่องสั้น ๆ เอง” ได้อย่างชัดเจน โดยไม่แสดงว่าผลนั้นมาจาก AI

## การเลือกและรัน Typhoon Isan

ตรวจ [model card ของ Isan Real-time](https://huggingface.co/typhoon-ai/typhoon-isan-asr-realtime) และ [ข้อกำหนดของโครงการทางการ](https://github.com/scb-10x/typhoon-asr) แล้ว: upstream ระบุ Linux/macOS และยังไม่รองรับ Windows อย่างเป็นทางการ เครื่องนี้เป็น Windows, ไม่มี Docker และยังไม่ได้ติดตั้ง WSL จึงเลือก **`typhoon-ai/typhoon-isan-asr-whisper` อย่างชัดเจน** ตาม [model card ของ Isan Whisper](https://huggingface.co/typhoon-ai/typhoon-isan-asr-whisper)

บริการโหลดโมเดลครั้งเดียวเมื่อเริ่มโปรเซส สถานะ `loading / ready / error` ตรวจได้ตลอด รับทีละงานเพื่อไม่แย่งหน่วยความจำ เมื่อกำหนด `ASR_DEVICE=auto` จะใช้ CUDA ถ้า PyTorch ที่ติดตั้งรองรับและพบ GPU มิฉะนั้นใช้ CPU รอบนี้ใช้ PyTorch แบบ CPU และถอดเสียงสำเร็จบน CPU แม้เครื่องมี RTX 3070 หากต้องการ GPU ให้ติดตั้ง PyTorch รุ่น CUDA ที่ตรงกับเครื่องจาก [ตัวเลือกติดตั้ง PyTorch](https://pytorch.org/get-started/locally/) แล้วเริ่ม ASR ใหม่และตรวจ `device` อีกครั้ง เส้นทาง GPU ยังไม่ได้ทดสอบ

ห้ามเปิดหลาย workers เพราะแต่ละ worker จะโหลดโมเดลซ้ำ ไม่มีการสลับไป Web Speech API, hosted `typhoon-asr-realtime` หรือโมเดลอื่นอย่างเงียบ ๆ ทั้ง `model_id` และเวลาที่แสดงมาจากบริการที่ประมวลผลจริง ไม่มี confidence ที่แต่งขึ้น

### Isan Real-time ผ่าน Docker/Linux

เตรียม `Dockerfile.asr` และ `compose.yaml` สำหรับ Python 3.10 + NeMo 2.4 ไว้แล้ว **ยังไม่ได้ build/run บนเครื่องนี้** เพราะไม่มี Docker/WSL

```bash
docker compose up --build -d asr
```

ก่อนรัน ให้หยุด ASR บน Windows ที่ใช้พอร์ต 8001 อยู่ ตั้ง `ASR_SERVICE_URL=http://127.0.0.1:8001` ในเว็บ โดย container กำหนด `typhoon-ai/typhoon-isan-asr-realtime` เองและเก็บโมเดลใน named volume ค่าเริ่มต้นของ Docker นี้ใช้ CPU; หากต้องการ GPU ต้องเตรียม NVIDIA Container Toolkit และตั้ง GPU ให้ container เพิ่ม

ทาง WSL/Linux แบบไม่ใช้ Docker ใช้ Python 3.10, ติดตั้ง FFmpeg/libsndfile และ dependencies ตาม Dockerfile จากนั้นกำหนด `ASR_MODEL_ID=typhoon-ai/typhoon-isan-asr-realtime` แล้วเริ่ม `backend.asr_service:app` ไม่ต้องส่ง `TYPHOON_API_KEY` ไปที่ worker

หากรัน ASR บนเครื่องอื่น ให้ตั้ง `ASR_SERVICE_URL` ไปยังบริการที่มี `GET /health` และ `POST /transcribe` ตาม worker นี้ ใช้เครือข่ายส่วนตัวหรือ HTTPS ที่เชื่อถือได้ พอร์ต ASR ใน compose ผูก localhost ไว้เป็นค่าเริ่มต้น จึงต้องจัด reverse proxy/เครือข่ายเองสำหรับการเข้าจากภายนอก

## ทดลองใช้งาน

1. เลือกแปลง เลือกกิจกรรม และตรวจวันที่จริง (เขตเวลา Asia/Bangkok; วันนี้/เมื่อวานมาจาก backend)
2. กดเริ่มอัด อนุญาตไมโครโฟน แล้วกดหยุด ไม่ต้องกดค้าง ระบบหยุดอัตโนมัติประมาณ 30 วินาที
3. ฟังเสียง อัดใหม่ อัปโหลดไฟล์ หรือพิมพ์แทนได้ ไฟล์ไม่เกิน 12 MB และเสียง 1–30 วินาที
4. กดตรวจข้อมูล หาก Text API ยังไม่พร้อม เลือกกรอกเอง ตรวจช่องที่ขาดและยืนยันความขัดแย้งก่อนบันทึก
5. เปิดประวัติ รีเฟรชแล้วยังเห็นข้อมูลใน SQLite

การอัดต้องใช้ `localhost/127.0.0.1` หรือ HTTPS เบราว์เซอร์อาจไม่ให้ใช้ไมโครโฟนผ่าน HTTP IP ของคอมพิวเตอร์จากมือถือ การทดสอบบนโทรศัพท์จริงให้ใช้ HTTPS ที่เข้าถึงเครื่อง backend ได้

FFmpeg ตรวจเนื้อหาและแปลงไฟล์จริงเป็น WAV mono 16 kHz ไม่เปลี่ยนเพียงนามสกุล รองรับ WebM/Opus, MP4/M4A, OGG, WAV, MP3, FLAC และ AAC โดยใช้ MIME จริงของ MediaRecorder ตรวจเสียงเงียบ ไฟล์เสีย ความยาว และ timeout ก่อนส่งโมเดล

เสียงชั่วคราวบนเซิร์ฟเวอร์ถูกลบทันทีหลังประมวลผล ฝั่งเบราว์เซอร์เก็บ Blob ในหน่วยความจำเพื่อเล่นซ้ำและส่งใหม่ มีปุ่มดาวน์โหลดก่อนปิดหน้า และแจ้งเตือนก่อนรีเฟรชเมื่อยังมีเสียงไม่ได้บันทึก **ยังไม่เก็บเสียง/ร่างฟอร์มข้ามการปิดหรือรีเฟรชหน้า** ข้อมูลที่ยืนยันแล้วคงอยู่ใน SQLite

## ข้อมูลและกติกา

- SQLite: `data/pukmai.sqlite3` เปลี่ยนได้ด้วย `DATABASE_PATH` เก็บข้อมูลสำเร็จแยกจาก draft และใบรับผลถอดเสียง
- ใบรับผลถอดเสียงเก็บข้อความดั้งเดิมและชื่อโมเดลที่เซิร์ฟเวอร์ได้รับจริง หน้าเว็บส่งเพียง receipt ID จึงใช้ค่าที่แก้เองมาอ้างเป็นผล ASR ไม่ได้
- เก็บ member, plot, cycle, วันที่ทำงาน, เวลาบันทึกพร้อม offset, กิจกรรม, รายการ, ปริมาณ/หน่วย, กระสอบ/จุดรับ, transcript, ASR/Text model, สถานะเกษตรกรและเจ้าหน้าที่แยกกัน
- บริบทจากการเลือกเป็นหลัก ไม่เปลี่ยนตามคำพูดอัตโนมัติ ความขัดแย้งต้องยืนยัน ช่องที่ไม่รู้เป็น null ปริมาณต้องเป็นบวก งานปลูก/เก็บเกี่ยว/ส่งผลผลิตต้องใช้หน่วยน้ำหนัก
- งานเก็บเกี่ยว/ส่งผลผลิตที่ไม่ระบุพืช ใช้พืชของแปลงที่เลือกเป็นบริบท งานส่งผลผลิตต้องมีจุดรับ และถามจำนวนกระสอบเมื่อมีการพูดถึงกระสอบ
- หากโมเดลระบุชื่อกำกวมหลายรายการ จะล้างช่องรายการและให้เลือกจากตัวเลือกที่ตรวจแล้ว ไม่สร้างคะแนนความมั่นใจ
- ปัจจัยนอกบัญชีสาธิตแสดง “รอเจ้าหน้าที่ตรวจ” รายการอื่นยังมีสถานะ `not_reviewed` การยืนยันของเกษตรกรไม่ใช่การอนุมัติอินทรีย์ ไม่มี endpoint ให้ AI อนุมัติ
- ยืนยันซ้ำ draft เดิมไม่สร้างรายการซ้ำ Draft และ receipt เก่ากว่า 7 วันล้างเมื่อมี draft/receipt ใหม่ แต่ประวัติที่ยืนยันไม่ถูกลบ
- นี่เป็นระบบทดลองผู้ใช้เดียว ไม่มี authentication, HTTPS termination, backup, audit workflow ของเจ้าหน้าที่ หรือข้อจำกัดอัปโหลดที่ reverse proxy สำหรับ production

## ผลทดสอบรอบนี้ (15 ตุลาคม 2569)

**ASR จริงสำเร็จ** ผ่าน `POST /api/transcribe` ซึ่งตรวจไฟล์ → แปลง WAV → เรียกบริการ Isan → เก็บข้อความต้นฉบับ ไม่ใช้ mock ผลสำเร็จ

| รายการ | ผลจริง |
|---|---|
| โมเดล | `typhoon-ai/typhoon-isan-asr-whisper` |
| Revision ที่ดาวน์โหลดจริง | `e85580d4824d69cab069ec88008ded9e19ae06cd` |
| Provider / อุปกรณ์ | `local-huggingface` / CPU |
| ไฟล์ | [cv_test.wav จาก repository ทางการ](https://github.com/scb-10x/typhoon-asr/blob/main/examples/cv_test.wav) |
| ความยาว | 6.91 วินาที |
| เวลาประมวลผลครั้งแรก | 7,579 ms (รวมแปลงเสียงใน worker; ไม่รวมโหลดโมเดล/อัปโหลด) |
| ข้อความที่โมเดลให้ | และหลังจากนั้นเป็นเวลานาน เธอจึงสั่งซื้อผลิตภัณฑ์อีกอัน |
| SHA-256 ของไฟล์เสียง | `8ce34bc3782ab62d712af903a1c0bc5872745ae860b1281b669a7d39e39a8d8e` |

ไฟล์นี้เป็นเสียงภาษาไทยตัวอย่างสาธารณะ **ไม่ใช่เสียงเกษตรกรที่ผู้ใช้ส่งมา และยังไม่ได้วัดความแม่นยำกับภาษาอีสานภาคสนาม** การทำงานของ ASR จริงและการประเมินความแม่นยำภาคสนามเป็นคนละเรื่อง ผลครั้งแรกอยู่ใน `data/asr-smoke-result.json`

ผ่านการ build TypeScript/Vite, backend 31 กรณี และ browser เดิม 7 กรณี (6 กรณี workflow/upload + 1 กรณี MediaRecorder; ข้ามการทดสอบ timer ซ้ำบน mobile 1 กรณี) พร้อม monitor เพิ่ม 5 กรณีบน desktop/mobile ใช้ Chromium/Edge ที่ขนาด 1440×1000 กับมือถือจำลองตาม iPhone 13 device profile การทดสอบครอบคลุม:

- เดินครบ 4 ขั้น ย้อนกลับไม่เสียข้อความ/ค่าที่แก้ ยืนยันแล้วเปิดประวัติหลังรีเฟรชได้
- ปริมาณศูนย์/ติดลบ/ชนิดไม่ถูกต้อง หน่วยผิด ข้อมูลขาด กระสอบและจุดรับ
- คำพูดขัดกับแปลง วัน กิจกรรม และการยืนยันความแตกต่าง
- ปัจจัยนอกบัญชีต้องรอเจ้าหน้าที่ ไม่อนุมัติอัตโนมัติ
- เสียงเงียบ เสียงเกินเวลา ไฟล์เสีย ชนิดไฟล์ผิด timeout และไม่ส่งคีย์ให้ ASR
- การปฏิเสธไมโครโฟนและทางเลือกพิมพ์เอง
- อัปโหลดเสียงจริงจาก UI แล้วเห็นผลจาก Isan จริงทั้ง desktop/mobile และเก็บเสียงไว้เมื่อการส่งซ้ำล้มเหลว
- MediaRecorder ใช้เสียงตัวอย่างผ่านอุปกรณ์ทดสอบของ Chromium เพื่อตรวจเริ่ม/หยุด/อัดใหม่/จำกัดเวลา และส่ง WebM ที่อัดไปถอดเสียงด้วยโมเดลจริง (ไม่ใช่ไมโครโฟนฮาร์ดแวร์จริง)

**Typhoon Text API จริงผ่านแล้ว 3 กรณี** ด้วยรุ่น `typhoon-v2.5-30b-a3b-instruct`: ข้อมูลครบ (“ยี่สิบลิตร” → 20 ลิตร), ไม่บอกปริมาณ (quantity/unit เป็น null) และคำพูดขัดกับแปลง/วันที่ (แจ้งความขัดแย้งโดยไม่เปลี่ยนบริบทเอง) ใช้เวลาประมาณ 1.5–2.3 วินาทีต่อรายการ ผลอยู่ใน `data/text-smoke-result.json` และรันทดสอบซ้ำได้ด้วย `.\.venv\Scripts\python.exe scripts/text_smoke.py` โดยไม่สร้างรายการประวัติ

คำตอบจริงบางครั้งส่ง `item_candidates: null` จึงปรับตรวจ schema ให้แปลง null เฉพาะรายการตัวเลือก/ความขัดแย้งที่ว่างเป็น [] ไม่สร้างข้อมูลปริมาณหรือค่าอื่น การทดสอบ schema ใน unit tests ยังใช้ fixture แยกจากผลเรียก API จริง สิ่งที่ยังไม่ได้ตรวจจริงคือ Isan Real-time/NeMo บน Linux, CUDA, ไมโครโฟนฮาร์ดแวร์ และ Safari/iOS จริง

## รันทดสอบซ้ำ

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_backend.py tests/test_monitoring.py -q
npm.cmd run build
# เริ่ม backend และ ASR ก่อน แล้วทดสอบใน Edge ที่ติดตั้งไว้
npm.cmd run test:e2e
```

ทดสอบเสียงที่ผู้ใช้เตรียมเอง:

```powershell
.\.venv\Scripts\python.exe scripts/asr_smoke.py C:\path\to\real-recording.wav
```

ดาวน์โหลด fixture สาธารณะสำหรับทดสอบซ้ำ (ไม่ถูกใส่ใน Git):

```powershell
New-Item -ItemType Directory -Path data/test-audio -Force
Invoke-WebRequest https://raw.githubusercontent.com/scb-10x/typhoon-asr/main/examples/cv_test.wav -OutFile data/test-audio/cv_test.wav
```

ชุด browser test จะข้ามกรณีเสียงจริงหากไม่มี fixture และจะไม่สร้าง transcript สำเร็จรูปแทน ภาพหน้าจออยู่ใน `test-results/` ชุด E2E สร้างรายการชื่อ “น้ำหมักทดสอบ desktop/mobile” ในฐานข้อมูลที่บริการกำลังใช้อยู่ ควรใช้ `DATABASE_PATH` แยกสำหรับรอบทดสอบของคุณ

## เมื่อเชื่อมต่อไม่ได้

| อาการ | วิธีตรวจ/แก้ |
|---|---|
| ASR เป็น loading นาน | ครั้งแรกดาวน์โหลดโมเดลราวหลาย GB ตรวจเครือข่าย Hugging Face และพื้นที่ `.cache/huggingface` |
| ASR เป็น error | ดู `/health` ที่ worker ตรวจ dependencies, FFmpeg และ model ID แล้วเริ่ม ASR ใหม่ ไม่มี fallback อัตโนมัติ |
| Real-time บน Windows ไม่โหลด | ใช้ Docker/WSL/Linux หรือกำหนด Isan Whisper โดยชัดเจน |
| Text เป็น unconfigured | ใส่ `TYPHOON_API_KEY` ใน `.env` แล้วเริ่ม backend ใหม่ |
| Text เป็น error | ตรวจสิทธิ์บัญชี รุ่นที่ตั้ง โควตา และเครือข่าย แล้วกดตรวจการเรียกจริง |
| เบราว์เซอร์ไม่ให้ใช้ไมค์ | อนุญาต microphone สำหรับเว็บไซต์ ใช้ localhost หรือ HTTPS; ยังอัปโหลด/พิมพ์ได้ |
| FFmpeg ไม่พบ | ติดตั้ง FFmpeg หรือใส่พาธเต็มใน `FFMPEG_PATH` แล้วเริ่มทั้งสองบริการใหม่ |

อ้างอิงการเชื่อมต่อเพิ่มเติม: [Typhoon ASR](https://docs.opentyphoon.ai/th/asr/) และ [Quick Start Text API](https://docs.opentyphoon.ai/en/quickstart/)
