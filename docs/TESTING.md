# การทดสอบและผลตรวจจริง

## สรุปรอบตรวจ 15 ตุลาคม 2569

| ส่วน | ผล |
|---|---|
| TypeScript + Vite build | ผ่าน |
| Backend pytest | 31 กรณีผ่าน รวม monitor lifecycle และ API telemetry |
| Browser workflow/error/upload | 6 กรณีผ่านบน desktop และมือถือจำลอง |
| MediaRecorder | 1 กรณีผ่าน; ข้ามการทดสอบ timer ซ้ำบน mobile |
| ASR Isan Whisper | ถอดเสียงจริงผ่าน ทั้ง WAV และ WebM จาก MediaRecorder |
| Text API | เรียกรุ่น `typhoon-v2.5-30b-a3b-instruct` จริงผ่าน 3 กรณี |
| Runtime monitor | 5 browser tests ผ่านบน desktop/mobile; ข้ามการเรียกโมเดลซ้ำบน mobile 1 กรณี |

รายงานนี้แยกผลที่เรียกโมเดลจริงจาก fixture ใน automated tests ไม่มีการนำข้อความตัวอย่างสำเร็จรูปไปแสดงเป็นผล ASR

Monitor ตรวจงานจริงหลัง restart แล้ว: เห็น active ระหว่างถอดเสียงและตัวนับสำเร็จเพิ่มขึ้นหลังจบงาน พร้อมเวลา ASR ประมาณ 7.99 วินาทีและ Text probe 1.83 วินาที ทดสอบแจ้งข้อมูลเก่าเมื่ออ่านสถานะใหม่ไม่ได้ด้วย ตัวนับไม่รวมงานก่อน restart และตัวนับ Text วัดการเรียก API ไม่ใช่จำนวนประวัติที่เกษตรกรยืนยัน

![Monitor หลังเรียกบริการจริง](../artifacts/monitor-real-requests.png)

## ASR จริง

ไฟล์ต้นทาง: [cv_test.wav ของโครงการ Typhoon](https://github.com/scb-10x/typhoon-asr/blob/main/examples/cv_test.wav)

- โมเดล: `typhoon-ai/typhoon-isan-asr-whisper`
- Revision: `e85580d4824d69cab069ec88008ded9e19ae06cd`
- Provider: `local-huggingface`, device: `cpu`
- เสียงยาว 6.91 วินาที ใช้เวลาใน worker ครั้งแรก 7,579 ms (ไม่รวมโหลดโมเดล/เครือข่าย)
- ข้อความที่ได้: “และหลังจากนั้นเป็นเวลานาน เธอจึงสั่งซื้อผลิตภัณฑ์อีกอัน”
- SHA-256 ของไฟล์: `8ce34bc3782ab62d712af903a1c0bc5872745ae860b1281b669a7d39e39a8d8e`

นี่เป็นเสียงภาษาไทยสาธารณะ ไม่ใช่เสียงเกษตรกรอีสานภาคสนาม ยังไม่ได้วัด WER/CER หรือประเมินความแม่นยำบนชุดเสียงเกษตรจริง ไฟล์เสียงและ receipt ในเครื่องไม่ถูกอัปโหลดเข้า repo

## Text API จริง

| ข้อความ | สิ่งที่ตรวจได้ |
|---|---|
| ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร | รายการถูกต้อง ปริมาณ 20 หน่วยลิตร ไม่มีช่องขาด |
| ใส่น้ำหมักหอยเชอรี่ | quantity/unit เป็น null และแจ้งช่องขาด |
| เมื่อวานใส่น้ำหมักหอยเชอรี่ยี่สิบลิตรที่แปลงหนองน้ำ | แจ้งความขัดแย้งกับแปลงหน้าบ้าน/วันนี้ โดยไม่เปลี่ยนบริบทเอง |

ใช้เวลาประมาณ 1.5–2.3 วินาทีต่อรายการในรอบตรวจจริง คำตอบบางครั้งส่ง optional collection เป็น null จึงรองรับเฉพาะการแปลง null → [] สำหรับ `conflicts` และ `item_candidates` พร้อม regression test ไม่มีการเติมปริมาณหรือข้อมูลที่หายไป

## รัน automated tests

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_backend.py tests/test_monitoring.py -q
npm.cmd run build
```

Backend tests ใช้ SQLite ชั่วคราวและ fixture ของ upstream เพื่อทดสอบ error/validation โดยไม่ต้องมีคีย์จริงและไม่โหลดโมเดล ต้องมี FFmpeg สำหรับกรณีตรวจเสียง

Browser tests ต้องมี backend และ Microsoft Edge ที่ติดตั้งไว้ แนะนำเริ่ม backend ทดสอบแยกจากข้อมูลใช้งานจริง:

```powershell
# รันใน terminal ใหม่ และหยุด backend เดิมบนพอร์ต 8000 ก่อน
$env:DATABASE_PATH = 'data/e2e.sqlite3'
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

จากอีก terminal:

```powershell
npm.cmd run test:e2e
```

กรณี fallback จำลองเฉพาะสถานะไม่มีคีย์และข้อผิดพลาดการตรวจ Text จึงรันได้ทั้งเครื่องที่มี/ไม่มีคีย์จริง ส่วนกรณี ASR ส่งเสียงเข้าโมเดลจริง ถ้าไม่มี fixture เสียงจะ skip อย่างชัดเจน ดาวน์โหลดจาก upstream ก่อนทดสอบ:

```powershell
New-Item -ItemType Directory -Path data/test-audio -Force
Invoke-WebRequest https://raw.githubusercontent.com/scb-10x/typhoon-asr/main/examples/cv_test.wav -OutFile data/test-audio/cv_test.wav
```

MediaRecorder ใช้อุปกรณ์จำลองของ Chromium ป้อนไฟล์เสียงจริง จึงทดสอบ MIME/Blob/เริ่ม/หยุด/อัดใหม่/30 วินาทีได้ แต่ไม่ยืนยันว่าไมโครโฟนฮาร์ดแวร์ทุกเครื่องหรือ Safari ทำงานเหมือนกัน

## Smoke tests ของโมเดลจริง

```powershell
.\.venv\Scripts\python.exe scripts/asr_smoke.py data/test-audio/cv_test.wav
.\.venv\Scripts\python.exe scripts/text_smoke.py
```

ASR ต้องมี worker พร้อมใช้งาน Text ต้องมีคีย์ใน server และอาจใช้โควตาของบัญชี โปรแกรม Text ทดสอบสร้าง draft เท่านั้น ไม่กดยืนยันสร้างประวัติ ผลบันทึกใน `data/` ซึ่งไม่เข้า Git

## ประโยคให้ผู้ใช้ทดลอง

เลือกแปลงหน้าบ้าน วันที่วันนี้ แล้วเปลี่ยนกิจกรรมให้ตรงกับแต่ละข้อ:

1. **ปลูก:** “มื้อนี้ปลูกถั่วเหลือง ใช้เมล็ดสิบกิโล”
2. **ใส่ปุ๋ย/น้ำหมัก:** “ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร”
3. **เก็บเกี่ยว:** “เก็บถั่วเหลืองได้ห้าร้อยกิโล”
4. **ส่งผลผลิต:** “ส่งถั่วเหลืองสิบกระสอบ รวมสามร้อยกิโล ไปจุดรับผักไหม”
5. **ข้อมูลขาดและขัดกัน:** เลือกใส่ปุ๋ย แล้วพูด “เมื่อวานใส่ปุ๋ยคอกที่แปลงหนองน้ำ” ต้องถามปริมาณ/หน่วยและให้ยืนยันบริบท

เพิ่มกรณีเสียงเงียบ ไม่อนุญาตไมค์ ไฟล์เสีย เสียงเกิน 30 วินาที ใส่ปริมาณศูนย์ หน่วยลิตรในงานเก็บเกี่ยว และชื่อปัจจัยนอกบัญชี ตรวจว่าระบบแจ้งให้แก้หรือรอเจ้าหน้าที่ตามกติกา

## ยังไม่ได้ตรวจจริง

Isan Real-time/NeMo บน Linux, Docker build, CUDA inference, ไมโครโฟนฮาร์ดแวร์, Safari/iOS จริง, การใช้งานหลายคนพร้อมกัน และความแม่นยำภาษาอีสานในไร่ ไม่มีผลทดสอบที่รองรับการอ้างว่าใช้ production ได้ทันที
