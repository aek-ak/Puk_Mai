# Deploy ระบบบัญชีจริงบน Vercel

เว็บ [pukmai-voice-ics.vercel.app](https://pukmai-voice-ics.vercel.app) ใช้ Vercel frontend + Python API ใน region Singapore และ Neon PostgreSQL โปรเจกต์ pukmai-db เชื่อม repo aek-ak/Puk_Mai

## แยก environment

- ฐานสาธิตเดิมอยู่ main/neondb เก็บไว้แยก ไม่ลบหรือยกข้อมูลสมมุติเป็นข้อมูลจริง
- production ใช้ production-live / pukmai_live เริ่มด้วยบัญชีเจ้าของที่ยังไม่ได้ตั้งรหัสผ่าน ไม่มีข้อมูลเกษตรสมมุติ
- QA ใช้ qa-live-auth ข้อมูลสังเคราะห์และ schema ทดสอบแยก ห้ามชี้ชุดทดสอบไป production
- runtime ใช้ pukmai_runtime แบบ pooled ไม่มี DDL/CREATEDB/CREATEROLE/BYPASSRLS หรือ UPDATE/DELETE audit; migrator ใช้ owner/direct URL เฉพาะนอก runtime

## ตั้ง Secret ฝั่ง server

| ชื่อ | ค่า/หน้าที่ |
|---|---|
| DATABASE_URL | URL pooled ของ pukmai_runtime เฉพาะฐานจริง |
| ACCOUNT_ENCRYPTION_KEY | Fernet key สำหรับ MFA ต้องสำรองแยกอย่างปลอดภัย |
| DEMO_MODE | false |
| SESSION_SECURE | true |
| APP_ORIGIN | https://pukmai-voice-ics.vercel.app |
| ASR_PROVIDER | hosted |
| TYPHOON_API_KEY | คีย์ที่เจ้าของอนุญาตให้เก็บบน Vercel |

ห้ามใช้ VITE_* กับ secret และห้ามใส่ URL migrator/คีย์เจ้าของฐานสำรองไว้ใน runtime ถอด POSTGRES_URL, POSTGRES_URL_NON_POOLING, POSTGRES_PASSWORD, POSTGRES_URL_NO_SSL, POSTGRES_PRISMA_URL, DATABASE_URL_UNPOOLED และ PGPASSWORD จาก Production หลังเจ้าของอนุญาต การเปลี่ยน environment ไม่เปลี่ยน deployment ที่สร้างไปแล้ว

## ขั้นตอนอัปเดต

1. ตรวจ schema/migration บน QA ด้วย direct URL ก่อน ปัจจุบัน version 3
2. รัน backend.main.init_db() ด้วย migrator บน production ก่อน deploy; runtime ตรวจ marker แล้วข้าม DDL
3. สำหรับฐานว่าง bootstrap ครั้งเดียวตาม [LIVE_OPERATIONS.md](LIVE_OPERATIONS.md) เก็บ invitation เป็นไฟล์ private ที่ gitignore เจ้าของตั้งรหัสผ่าน/MFA เอง
4. รัน backend tests, TypeScript/Vite build และตรวจ dependency
5. ตั้ง environment ของ Production ให้ตรง แล้วสร้าง deployment ด้วย vercel deploy --prod --skip-domain ตรวจ deployment ก่อน promote
6. ตรวจ /api/auth/config เป็น false, API ข้อมูลไม่มี session ต้อง 401, demo login ต้อง 404, CSRF ผิดต้อง 403 และหน้าล็อกอินแสดงผลได้
7. Promote deployment ที่ตรวจแล้วไปโดเมนหลัก ตรวจซ้ำบนโดเมนจริง และเก็บ deployment ID/commit ในบันทึกการปล่อย

หาก rollback ต้องเลือกเวอร์ชันที่รองรับ schema/ระบบบัญชีจริง ห้ามสลับกลับรุ่น demo แล้วชี้ฐานจริง ไม่ restore ฐานทับข้อมูลใหม่โดยไม่มีแผนคืนข้อมูล สำเนาค่าฐาน demo เดิมเก็บส่วนตัวเพื่อการย้อนรุ่นที่จำเป็น

## ไฟล์และข้อจำกัด

vercel.json รวม Vite และ api/index.py ใน deployment เดียว .vercelignore และ excludeFiles กัน .env, .vercel, ฐานในเครื่อง, เสียง, artifacts, tests และ local ASR worker ออกจาก function bundle FFmpeg ใช้ binary ใน imageio-ffmpeg

หลักฐานสูงสุด 4 MB ต่อไฟล์ เก็บ BYTEA ใน PostgreSQL แบบ private มี quota ทั้งกลุ่ม 400 MB/สมาชิก 100 MB เริ่มต้น ต้องปรับตามแผนฐานและพื้นที่ที่เหลือ หากโตควรย้าย private object storage การเก็บไฟล์ใน /tmp ไม่ถาวรและใช้เฉพาะระหว่างแปลงเสียง

Connection pool จำกัด 3 ต่อ instance พร้อม statement/lock timeout ใช้ transaction advisory locks ตามพื้นที่สำหรับยอดและเวอร์ชัน ตั้งค่าแชร์ล็อกส่วนกลางเมื่อเปลี่ยนทะเบียน/เกณฑ์ ไม่มี session-level prepared statements เพื่อรองรับ transaction pooler

แผน Free มีโควตาและ scale-to-zero; ไม่ใช่ SLA หรือคำรับรองรองรับโหลดจำนวนมาก การสำรองอัตโนมัติ/กู้คืน/แจ้งเตือนส่วนกลางยังต้องจัดการก่อนใช้งานที่มีข้อกำหนดต่อเนื่อง ดู [คู่มือปฏิบัติการ](LIVE_OPERATIONS.md) และ [ผลตรวจล่าสุด](SECURITY_REVIEW.md)
