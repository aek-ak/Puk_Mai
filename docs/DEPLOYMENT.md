# Deploy บน Vercel แผนฟรี

ออนไลน์แล้วเมื่อ 22 ต.ค. 2026 ที่ **https://pukmai-voice-ics.vercel.app** ใช้ Vercel สำหรับ frontend/FastAPI พร้อม Neon PostgreSQL แผน Free ใน region Singapore (sin1) โปรเจกต์ pukmai-voice-ics เชื่อม GitHub aek-ak/Puk_Mai แล้ว เจ้าของบัญชียืนยันการเก็บคีย์ฝั่ง server และเปิดโหมดสาธิตแล้ว

## ข้อมูลและไฟล์

- ในเครื่องใช้ SQLite ตามเดิมเมื่อไม่มี DATABASE_URL
- บน Vercel ต้องมี PostgreSQL DATABASE_URL และจะปฏิเสธการเริ่มถ้าไม่มี ห้าม fallback ไป SQLite ใน /tmp เพราะข้อมูลไม่คงอยู่
- กิจกรรม ล็อต session และ audit เก็บใน PostgreSQL
- หลักฐานขนาดเล็กของต้นแบบเก็บเป็น BYTEA ในตาราง ics_evidence_content และตรวจสิทธิ์ผ่าน API ก่อนดาวน์โหลด ไม่เผยแพร่ public URL
- ไฟล์ที่อัปโหลดผ่านเว็บจำกัด 4 MB ต่อไฟล์ตามข้อจำกัด request ของ Vercel หลักฐานจะใช้โควตาฐานข้อมูลร่วมกับข้อมูลอื่น หากขยายใช้งานควรย้ายไฟล์ไป private object storage
- ฐานข้อมูล cloud เริ่มจากข้อมูลสมมุติ ไม่อัปโหลด SQLite, หลักฐาน หรือ .env ในเครื่องขึ้นไปพร้อม repo

## การตั้งค่า Vercel

1. เชื่อม repo และสร้าง Neon integration โดยเลือก Free (free_v3), region sin1 และไม่เปิดบริการ Auth เพิ่ม
2. เจ้าของบัญชียืนยันเงื่อนไข Neon ผ่านหน้าของ Vercel ก่อนสร้าง resource
3. เชื่อม DATABASE_URL ของ integration เข้ากับ project environment
4. ตั้ง ASR_PROVIDER=hosted และ SESSION_SECURE=true
5. เก็บ TYPHOON_API_KEY เป็น Secret ฝั่ง server หลังได้รับอนุญาตจากเจ้าของคีย์ ไม่ใช้ชื่อ VITE_ และไม่ใส่คีย์ใน Git
6. โหมด cloud ปิด DEMO_MODE เป็นค่าเริ่มต้น การเปิด DEMO_MODE=true ต้องตกลงว่าจะเป็นเว็บสาธิตที่ผู้เข้าชมเลือกบัญชีตัวอย่างและแก้ข้อมูลสาธิตได้ ไม่ใช่ login production
7. deploy และตรวจ /api/health, /demo, /record และ refresh เส้นทางโดยตรง

vercel.json รวม Vite frontend และ Python function api/index.py ใน deployment เดียว FFmpeg ใช้ binary ที่มากับ imageio-ffmpeg ข้อมูลชั่วคราวระหว่างแปลงเสียงอยู่ใน temporary directory เท่านั้น อ่าน PCM ด้วย standard library เพื่อลด bundle; numpy/soundfile และเครื่องมือทดสอบอยู่ใน requirements-dev.txt ไม่รวมใน cloud runtime

PostgreSQL ใช้ transaction advisory lock รักษาการเขียนแบบเรียงลำดับสำหรับ idempotency/version/ยอดน้ำหนักเช่นเดียวกับ SQLite รุ่นเดิม ไม่ใช้ session-level prepared statements เพื่อรองรับ transaction pooler การ seed ครั้งแรกทำภายใต้ transaction และมี schema marker ป้องกันการเขียน seed ซ้ำทุก cold start

## ตรวจหลัง deploy

- ทดสอบ PostgreSQL จริง รวม rollback, version conflict และห้ามจัดน้ำหนักเกินคงเหลือ
- เลือกบัญชีทุก role และตรวจสิทธิ์ทั้งการอ่าน/เขียน
- ทดสอบถอดเสียงจริงผ่าน hosted Isan ASR และตรวจชื่อที่ไม่ตรงทะเบียน
- อัปโหลด/ดาวน์โหลดหลักฐาน ตรวจสิทธิ์ข้ามสมาชิก และตรวจไฟล์ยังอยู่หลัง deploy ใหม่
- ดาวน์โหลด PDF/Excel ภาษาไทย และตรวจ cookie Secure
- มี Free plan ไม่ได้หมายถึงไม่มีโควตา การใช้ Typhoon API เป็นสิทธิ์/โควตาอีกส่วนหนึ่ง ไม่รวมในแผน hosting/database

## ผลตรวจ

- backend 63 tests ผ่าน และ frontend build ผ่าน
- PostgreSQL จริง: idempotency/version/context, planting→approval→receiving→lot→trace/balance/mixed-standard blocks ผ่านใน schema ทดสอบแยก ใช้ direct URL สำหรับ search_path ส่วน production ใช้ pooled URL
- หลักฐาน BYTEA ตรวจดาวน์โหลดตรงทุก byte และปฏิเสธสมาชิกอื่น ผ่านใน schema แยก; ลบเฉพาะ schema ทดสอบที่สร้างเองหลังจบ
- Production: หน้า / และ /record, API health, login/workspace ทั้ง 7 บทบาท และ cookie Secure ผ่าน
- Production: PDF/XLSX รายงานภาษาไทยผ่าน, Text API กับประโยคหอยแครงคงชื่อและจำนวน 30 ลิตรตามที่พูด
- Production: เสียงตัวอย่างสาธารณะจาก Typhoon ยาว 6.91 วินาที ผ่าน hosted typhoon-isan-asr-realtime ใช้เวลาประมวลผล upstream ประมาณ 500 ms ในครั้งที่ตรวจ (ไม่ใช่ค่ารับประกันและไม่รวมทุกช่วงของ request) SHA256 ตรวจตรงกับไฟล์ต้นทางก่อนส่ง ผลอยู่ data/cloud-asr-smoke.json ที่ไม่เข้า Git
- ยังไม่ได้สร้างและส่งกิจกรรมทดสอบค้างไว้ผ่าน production; workflow การเขียนตรวจใน PostgreSQL schema แยกแทน

การมีคีย์และบัญชีตัวอย่างไม่ใช่ authentication สำหรับข้อมูลจริง เว็บนี้เปิดสลับบัญชีสาธิตตามที่อนุญาต

อ้างอิง: [Neon บน Vercel](https://vercel.com/marketplace/neon), [Python runtime](https://vercel.com/docs/functions/runtimes/python), [SQLite บน Vercel](https://vercel.com/kb/guide/is-sqlite-supported-in-vercel)
