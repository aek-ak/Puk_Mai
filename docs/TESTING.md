# ผลทดสอบและข้อจำกัด

ล่าสุด 23 ต.ค. 2026: [หน้าบันทึกแบบลดขั้นตอนและผลตรวจ](SIMPLE_RECORD_FLOW.md) — backend เดิม 73 + record-flow ปัจจุบัน 5 ผ่าน พร้อม UI บน PostgreSQL QA

> ระบบบัญชีจริง: ชุดเดิม 63 กรณีและ auth 9 กรณีผ่านบน SQLite; auth 9 กรณีผ่าน PostgreSQL QA รวม workflow/สิทธิ์/หลักฐาน ดู [ผลตรวจล่าสุด](SECURITY_REVIEW.md) เนื้อหาด้านล่างเป็นประวัติรุ่นสาธิต

ผลทดสอบผ่านหน้าเว็บ Production วันที่ 22 ตุลาคม 2026: [PRODUCTION_E2E.md](PRODUCTION_E2E.md) ครอบคลุมบันทึกปลูก → ตรวจสามบทบาท → เก็บเกี่ยว → ส่งผลผลิต → ชั่งรับ → แบ่งและปิดล็อต → ตรวจย้อนกลับ รวมการปฏิเสธจัดล็อตเกินยอด

ตรวจรอบขยาย ICS วันที่ 22 ตุลาคม 2026 บน Windows / Python 3.13 / Edge Chromium บริการเว็บ localhost:8000 และ local Isan worker :8001 ผลด้านล่างแยกทดสอบโมเดลจริงออกจากการจำลอง transport สำหรับทดสอบ UX

## ตรวจรายบทบาทรอบล่าสุด

ตรวจซ้ำครบ 7 บทบาททั้งการเปิดหน้าผ่านเมนูและ URL ตรง รวมสิทธิ์เขียนที่เซิร์ฟเวอร์ แก้บั๊กและรายการที่ยังต้องพัฒนาสรุปไว้ใน [ROLE_AUDIT.md](ROLE_AUDIT.md)

- Backend ทุกชุด **52 ผ่าน**
- ชุด browser รอบนี้รวม flow, simple-farmer, role-audit และ monitor ที่ไม่เรียกโมเดลจริง **46 ผ่าน** บน desktop และ mobile
- รอบนี้ไม่ได้วัดความแม่นยำ ASR/Text หรือทดสอบไมโครโฟนภาคสนามใหม่

## ผลรอบขยาย ICS ก่อนปรับหน้าล่าสุด

- Backend: **47 ผ่าน** ครอบคลุม session/พื้นที่/สิทธิ์ version/idempotency workflow ปัจจัย รายการโปรด ข้อบกพร่อง คลัง ล็อต trace amendments และรายงาน ใช้ SQLite ชั่วคราว
- Browser: **20 ผ่าน, 2 ข้ามโดยตั้งใจ** รวมเดสก์ท็อปและ viewport iPhone 13 Chromium ชุดบันทึกใหม่ 6 กรณี ×2 หน้าจอ และ monitor/MediaRecorder และเปิดบัญชีเทคนิค 8 ผ่าน อีก 2 ข้ามซ้ำ mobile เพราะงาน ASR จริงและ timer 30 วินาทีตรวจหนึ่งครั้งบนเดสก์ท็อป ไม่ใช่ Safari/iPhone จริง
- `npm run build` ผ่าน TypeScript และ Vite
- มี Starlette TestClient deprecation warning เรื่อง httpx แต่ไม่ใช่ test failure

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
npm.cmd run build
npm.cmd run test:e2e
```

Browser tests ใช้บริการที่รันอยู่และเพิ่มข้อมูลสาธิตลงฐานปัจจุบัน บางกรณีเรียก Text/ASR จริง ต้องมีคีย์และไฟล์เสียงสาธารณะ fixture ในเครื่อง:

```powershell
New-Item -ItemType Directory -Force data/test-audio
Invoke-WebRequest https://raw.githubusercontent.com/scb-10x/typhoon-asr/main/examples/cv_test.wav -OutFile data/test-audio/cv_test.wav
```

## ข้อกำหนด 12 เส้นทาง

| เส้นทาง | หลักฐานทดสอบ |
|---|---|
| 1 โปรด→ส่ง→ตรวจจบ | test_ics favorite_flow ตรวจครบสามบทบาท; browser กรอกจริงและพิจารณาผ่านสามหน้าจอ |
| 2 ข้อเสนอ AI มาช้าไม่ทับ manual | browser หน่วง transport ให้แก้เป็น 27 ขณะรอผล 20 แล้วยังเป็น 27; แยกจากการวัดคุณภาพโมเดล |
| 3 ชื่อกำกวมให้เลือก | server มี shared-alias guard แม้ LLM เลือกสูตรเอง; ทดสอบจริงปุ๋ยหมักได้สองตัวเลือก และมี regression test |
| 4 คำขอปัจจัย/ข้อมูลเพิ่ม/อนุมัติ | test_ics input_request_more_info ตรวจคำขอ→reply→ทะเบียนใหม่และ notification |
| 5 โปรดถูกระงับ | test_registry_ambiguity_and_favorites_follow_suspension ตรวจสถานะล่าสุดและบล็อกเลือกใช้ใหม่ |
| 6 บันทึกสิ่งที่ใช้ไม่อนุมัติแล้ว | already_used=true บันทึกตามจริงพร้อม input_status flag ไม่มีการเปลี่ยนชื่อเป็นรายการอนุมัติ |
| 7 ส่งกลับ แก้ ส่งใหม่ ประวัติ | ทดสอบ before/after 20→25 และครบ event chain; edit retry เดิมไม่เพิ่มเวอร์ชันซ้ำ |
| 8 รับผลผลิต/ล็อต/ย้อนแปลง | แจ้ง 900 ชั่งจริงรวม 250 แบ่งกระสอบ จัดล็อต 180 เหลือ 70 ตรวจ trace สองทิศ |
| 9 ปะปน/เกินยอด/พักล็อต | ทดสอบ Organic+T1 และเกินคงเหลือถูกปฏิเสธ ข้อบกพร่องเปิดทำให้ปิดล็อตไม่ได้; หลักฐาน→ผู้ตรวจ→ผู้จัดการ→ปลดพักก่อนปิด |
| 10 API ไม่มีสิทธิ์ | farmer, technical, auditor, extension ข้ามพื้นที่ และ forged X-Role ถูกปฏิเสธ; production demo gate ปิดจริง |
| 11 เน็ตหลุด/ส่งซ้ำ | browser offline→ส่ง→reload→online มีรายการเพิ่มหนึ่งเดียว; Blob เสียง/ข้อความคงอยู่หลัง reload; server key เดิม body ต่างถูกบล็อก |
| 12 PDF/Excel ตรงฐาน | ตรวจ 4 รูปแบบ×2 format จาก test DB ปริมาณ 23.5 รหัสกระสอบ COMM-REPORT-01 และยอดจัด 50; อ่าน pypdf/XML ตรวจสิทธิ์ผู้ใช้ต่างราย และ render ตรวจภาษาไทย |

เพิ่มเติม: backend ตรวจ batch atomic/ack ข้อแจ้งเตือน, registry scope/version, context ผิดรอบ, แก้ approved ไม่ได้ และ amendment ใหม่เปลี่ยนแปลงได้โดยไม่เขียนทับเดิม Browser ตรวจขอแก้ผ่านแบบฟอร์มจริงและการอัปโหลดเสียงรอบใหม่เพิกเฉย ASR เก่าที่ยังไม่เสร็จ

## ASR จริง

ไฟล์ [cv_test.wav จากโครงการ Typhoon](https://github.com/scb-10x/typhoon-asr/blob/main/examples/cv_test.wav) เป็นเสียงคนพูดภาษาไทยสาธารณะ ยาว **6.91 วินาที**

SHA256: `8ce34bc3782ab62d712af903a1c0bc5872745ae860b1281b669a7d39e39a8d8e`

| ทางเรียก | รุ่นที่ร้องขอจริง | ผล |
|---|---|---|
| เว็บ→worker local-huggingface CPU | typhoon-ai/typhoon-isan-asr-whisper | ผ่าน; รอบ smoke ล่าสุด worker 7,905 ms |
| Typhoon hosted API โดยตรง | typhoon-isan-asr-realtime | HTTP 200; 1,025 ms รวม network |
| adapter ของแอป→hosted ผ่าน TestClient และฐานแยก | typhoon-isan-asr-realtime | ผ่าน; 1,192 ms รวมคำขอ API |

ทั้งสองรุ่นได้ข้อความ “และหลังจากนั้นเป็นเวลานาน เธอจึงสั่งซื้อผลิตภัณฑ์อีกอัน” เป็นผลที่ได้รับจริง ไม่ใช่ข้อความ mock เวลาที่วัดต่างเครื่อง/เส้นทางจึงไม่ใช้สรุป benchmark

ตรวจ model discovery ของบัญชี GET /v1/models พบ hosted `typhoon-isan-asr-realtime` และเรียก transcription จริงผ่าน เอกสาร ASR ทั่วไปยังยกตัวอย่าง `typhoon-asr-realtime`; ไม่ใช้ชื่อทั่วไปมาอ้างเป็นรุ่น Isan

```powershell
.\.venv\Scripts\python.exe scripts/asr_smoke.py data/test-audio/cv_test.wav
```

สคริปต์เลือก session technical สาธิตก่อนเรียกเว็บ บันทึกผล/ชื่อรุ่น/hash ใน data/asr-smoke-result.json ไม่ใส่ไฟล์เสียง receipt ฐานข้อมูล หรือคีย์ใน Git

**ยังไม่มีผลประเมินกับเสียงเกษตรกรอีสานภาคสนาม** ไม่ได้วัด WER/CER ไม่ได้ทดสอบ Safari หรือโทรศัพท์จริง การทดสอบ upload ใหม่/late AI ใน browser ใช้ response ควบคุมเพื่อพิสูจน์ race handling เท่านั้น ไม่ใช่หลักฐานคุณภาพของโมเดล ส่วน MediaRecorder ใช้ fake microphone ที่เล่นไฟล์เสียงจริงแล้วส่งเข้า ASR จริง

## Text API จริง

โมเดล `typhoon-v2.5-30b-a3b-instruct` ทดสอบผ่านคีย์ใน server:

| ประโยค | ผลที่ตรวจจริง |
|---|---|
| มื้อนี้ใส่ปุ๋ยหมักยี่สิบโล | quantity 20, unit กิโลกรัม, item=null และมีสองสูตรให้เลือกหลัง guard |
| ใส่น้ำหมักหอยเชอรี่ | quantity/unit เป็น null ไม่เติมค่าที่ไม่ได้พูด |
| เมื่อวานใส่น้ำหมักหอยเชอรี่ยี่สิบลิตรที่แปลงหนองน้ำ | quantity 20 ลิตร แจ้งวันที่/แปลงขัดกับบริบทหน้าบ้านวันนี้ และไม่สลับบริบทเอง |

การทดสอบครั้งแรกพบโมเดลเลือกปุ๋ยหมักสูตรหนึ่งให้เอง จึงเพิ่มการตรวจชื่อ/alias จากคำพูดโดย server และทดสอบจริงซ้ำจน item=null พร้อมสองตัวเลือก มี regression ที่จำลองโมเดลตอบสูตรผิดเพื่อป้องกันปัญหานี้กลับมา

โมเดลอาจยังผิดพลาดในคำอื่นได้ ข้อเสนอเป็นร่าง ต้องตรวจและยืนยันก่อนส่ง คำตอบผิด schema ปฏิเสธ ไม่สร้าง confidence percentage และไม่รับรองมาตรฐานด้วย AI

22 ต.ค. 2026 แก้กรณี “ใช้ปุ๋ยน้ํามักหอยแครงสามสิบลิตร” ถูก AI เปลี่ยนเป็นปุ๋ยหมักสูตรมูลสัตว์: server ตรวจชื่อจากต้นฉบับ คงชื่อใหม่ ไม่ผูกทะเบียนผิด และแจ้งให้ตรวจชื่อ/ชนิดงาน ทดสอบ Text API จริงผ่าน `/api/drafts` ได้ชื่อ “ปุ๋ยน้ํามักหอยแครง”, 30 ลิตร, ไม่มี registry candidate ชุด backend ผ่าน 60 tests; browser เฉพาะการคงชื่อ/ล้างชื่อเดิมที่ AI เติมและการไม่ทับช่องกรอกเองผ่าน 4 tests บน desktop/mobile การทดสอบ browser แยกตัวเลขออกจาก Text API โดยใช้ร่าง manual จาก server กับค่าตัวเลข fixture ไม่ได้อ้างเป็นการทดสอบความแม่นยำไมโครโฟนหรือ ASR ใหม่

## ตรวจรายงาน

ไฟล์ตัวอย่างจาก test database อยู่ data/report-qa หลัง pytest ทดสอบรายงาน สร้าง PDF/Excel จริงทุกชนิด แยกจากข้อมูลที่เปิดในเว็บ

- อ่าน PDF ด้วย pypdf ตรวจชื่อไทยและข้อมูล แล้ว render ด้วย PyMuPDF ดูหน้าเอกสารและการแบ่งหน้า
- ฝัง Noto Sans Thai regular/semi-bold พร้อม HarfBuzz ตรวจสระ/วรรณยุกต์ ไม่ใช้ฟอนต์ระบบที่อาจไม่มีไทย
- นำ XLSX เข้า spreadsheet renderer เพื่อตรวจ header/ตัวเลข/การ wrap; ตัวเลขเก็บเป็น numeric มี freeze/filter และป้องกันข้อความขึ้นต้นเป็น formula
- audit PDF เก็บ before/after เต็ม แบ่งส่วนไม่ตัดข้อความ; Excel มีแผ่นรายละเอียดแบ่งส่วนให้อ่านได้ นอกเหนือจาก JSON ฉบับเต็มในตารางหลัก

## สิ่งที่เป็นการสาธิตและข้อจำกัด

บัญชี/พื้นที่/มาตรฐานแปลง/ทะเบียนตั้งต้นเป็นสมมุติ เกณฑ์ย้อนหลังและผลผลิตเป็นตัวอย่าง เปลี่ยนได้เฉพาะผู้จัดการพร้อม audit ไม่มีการรับรองหรือสร้างรหัสมาตรฐานจริง

Production identity, HTTPS deployment, push notification, durable server job queue, malware scanning หลักฐาน, disaster-recovery drill และ load test ยังไม่ได้ทำ หลักฐานตรวจ signature/ขนาด/สิทธิ์ ไม่ได้อ้างว่าเป็นการตรวจมัลแวร์

การเก็บออฟไลน์ทำหลังเคยเปิดออนไลน์ ข้อมูลในเครื่องไม่ตามไปอีกอุปกรณ์ เสียงไทยอ่านกลับขึ้นกับ voice ที่ติดตั้ง ถ้าไม่มีแจ้งบนหน้าจอ Docker/WSL/GPU เตรียมทางเลือกไว้แต่ยังไม่ยืนยันรันจริง คลังยังไม่รวมการขาย คืน ย้ายคลัง หรือแก้ไขธุรกรรมคลังที่ปิดแล้ว ล็อตรวมได้เฉพาะพื้นที่และมาตรฐานเดียวกัน
