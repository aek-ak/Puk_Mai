# API สำหรับผู้พัฒนา

เว็บ backend: `http://127.0.0.1:8000` — Swagger: `/docs`, schema: `/openapi.json`

ASR worker: `http://127.0.0.1:8001` — Swagger: `/docs`

ระบบนี้ยังไม่มี authentication ให้ใช้เฉพาะเครื่องทดสอบ/เครือข่ายส่วนตัวที่ควบคุมได้ การนำไปใช้ร่วมกันหลายคนต้องเพิ่มการยืนยันตัวตนและสิทธิ์ข้อมูลก่อน

## Endpoint ของเว็บ

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| GET | `/api/bootstrap` | สมาชิก แปลง รอบผลิต รายการสาธิต วันนี้/เมื่อวานเวลาไทย |
| GET | `/api/health` | สถานะ worker และสถานะการเรียก Text API ล่าสุด |
| POST | `/api/check-text` | เรียก completion สั้นจริงเพื่อตรวจสิทธิ์ของรุ่นข้อความ |
| POST | `/api/transcribe` | รับ multipart field `file` และส่งกลับ receipt ของผล ASR จริง |
| POST | `/api/drafts` | เรียก Text API สร้างร่างจากข้อความหรือ transcript ID |
| POST | `/api/drafts/manual` | สร้างร่างว่างสำหรับกรอกเอง ไม่อ้างว่าเป็นผล AI |
| POST | `/api/records` | ตรวจและยืนยัน draft เป็นประวัติ |
| GET | `/api/records` | ประวัติเรียงจากรายการบันทึกล่าสุด |

### อัปโหลดเสียง

```bash
curl -F "file=@recording.wav" http://127.0.0.1:8000/api/transcribe
```

คำตอบมี `transcript_id`, `text`, `provider`, `model_id`, `processing_ms`, `duration_seconds` ชื่อโมเดลที่ยอมรับคือ Isan Whisper หรือ Isan Real-time ตาม adapter นี้ ไม่มี hosted ASR ทั่วไปสวมชื่อ Isan

รองรับเสียงไม่เกิน 12 MB และประมาณ 30 วินาที ตรวจทั้ง MIME และการถอดรหัสเนื้อหาไฟล์ ใช้ FFmpeg แปลงเป็น WAV mono PCM16 16 kHz เสียงที่เงียบมากหรือแปลงไม่ได้จะไม่ส่งเข้าโมเดล

### สร้างร่างจากข้อความ

ตัวอย่าง payload ต่อไปนี้เป็นข้อมูลสาธิต ไม่ใช่ผลเรียก API:

```json
{
  "context": {
    "plot_id": "plot-01",
    "activity": "input",
    "activity_date": "2026-10-15"
  },
  "text": "ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร",
  "transcript_id": null
}
```

เปลี่ยนวันที่ให้ตรงกับวันที่ทำงาน หากใช้เสียง ให้ส่ง `transcript_id` ที่ได้รับจาก `/api/transcribe` โดย server จะอ่านข้อความจาก receipt แทนการเชื่อถือ `text` ที่ client ส่งมา

`activity`: `plant` = ปลูก, `input` = ปัจจัย, `harvest` = เก็บเกี่ยว, `deliver` = ส่งผลผลิต

คำตอบ draft มี:

- `id`, `context`, `fields` (`item`, `quantity`, `unit`, `sacks`, `destination`)
- `source`: ข้อความต้นฉบับและข้อมูลผู้ถอดเสียง
- `missing`: ช่องที่ยังต้องเติม รวม `weight_unit` เมื่อหน่วยไม่ใช่น้ำหนัก
- `conflicts`: ข้อความแจ้งความแตกต่างที่ต้องยืนยัน
- `item_candidates`, `sacks_mentioned`, `text_meta`

กรอกเองใช้ payload แบบเดียวกันกับ `/api/drafts/manual` โดยไม่เรียก Typhoon Text API

### ยืนยันบันทึก

```json
{
  "draft_id": "ใส่-id-ที่ได้รับจริง",
  "context": {
    "plot_id": "plot-01",
    "activity": "input",
    "activity_date": "2026-10-15"
  },
  "fields": {
    "item": "น้ำหมักหอยเชอรี่",
    "quantity": 20,
    "unit": "ลิตร",
    "sacks": null,
    "destination": null
  },
  "farmer_confirmed": true,
  "conflict_confirmed": false
}
```

ตั้ง `conflict_confirmed=true` หลังผู้ใช้ตรวจและยืนยันความแตกต่างจริงเท่านั้น backend ตรวจสถานะ draft เดิมด้วย ไม่เชื่อถือรายการ conflicts จาก client หากยืนยัน draft เดิมซ้ำจะคืน record เดิม

หน่วยที่รองรับ: กิโลกรัม กรัม ตัน ลิตร มิลลิลิตร หน่วย alias บางคำ เช่น “กิโล” และ “กก.” จะปรับเป็น “กิโลกรัม” งานปลูก/เก็บเกี่ยว/ส่งผลผลิตต้องใช้หน่วยน้ำหนัก

## Worker contract

- `GET /health` คืน `status`, `provider`, `model_id`, `device`, `error`
- เพิ่ม `runtime` สำหรับ monitor: CPU/RAM (เฉพาะ worker), PID, uptime, ตัวนับคำขอ, จำนวนงานที่กำลังทำ และระยะเวลา/ผลลัพธ์ 8 งานล่าสุด ไม่รวมเสียง ข้อความ หรือคีย์
- `POST /transcribe` รับ multipart `file`; คืนข้อความและ metadata จริงเหมือนเว็บ แต่ไม่มี `transcript_id` เพราะ receipt อยู่ที่เว็บ backend
- `processing_ms` วัดรอบประมวลผลใน worker รวม normalize และ inference ไม่รวมการโหลดโมเดลหรือเครือข่ายจาก browser
- โหลดโมเดลหนึ่งครั้งต่อ process และอนุญาต inference ทีละงาน งานซ้อนคืน 429
- ใช้ `--workers 1` เพื่อหลีกเลี่ยงโหลด checkpoint หลายชุด

`GET /api/health` ของเว็บส่ง `asr.runtime` จาก worker และ `text.runtime` ที่นับการเรียก Typhoon Text API ใน backend หาก worker รุ่นเดิมยังไม่มี runtime หน้า monitor จะแจ้งว่ายังไม่มีข้อมูล ต้องเริ่ม worker รุ่นใหม่เพื่อใช้ telemetry ตัวนับทั้งหมดเริ่มใหม่หลัง restart และไม่ใช่ประวัติถาวร

## Error

ข้อผิดพลาดระดับ application ตอบเป็น `{"detail":"ข้อความภาษาไทย"}` โดยไม่ส่ง Authorization header หรือ body ของผู้ให้บริการกลับไป

| HTTP | ตัวอย่าง |
|---|---|
| 404 | ไม่พบ draft/receipt หรือหมดอายุ |
| 408 | แปลงเสียงด้วย FFmpeg นานเกินกำหนด |
| 409 | ยังไม่ยืนยันข้อมูลที่ขัดกัน |
| 413 | ไฟล์ใหญ่เกิน 12 MB |
| 415 | MIME ไม่รองรับ |
| 422 | schema ผิด ข้อมูลไม่ครบ ปริมาณผิด เสียงเงียบ หรือไฟล์เสีย |
| 429 | worker กำลังทำอีกงาน |
| 502 | คำตอบ ASR/Text ไม่ครบหรือไม่ผ่าน schema |
| 503 | ยังไม่ตั้งคีย์ โหลดโมเดลไม่พร้อม หรือผู้ให้บริการมีปัญหา |
| 504 | รอ ASR เกิน 180 วินาที |

Text API timeout 45 วินาที browser เผื่อเวลารอประมาณ 55 วินาที ส่วนเสียง browser เผื่อ 195 วินาที ผู้ใช้ยังมี Blob เดิมในหน้าเพื่อส่งใหม่เมื่อผิดพลาด
