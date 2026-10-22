# แผน deploy บน Vercel

สถานะ 22 ต.ค. 2026: ผู้ใช้เลือกให้ frontend และ FastAPI รันบน Vercel และยอมปรับฐานข้อมูล ขณะนี้พัก deployment เพื่อเลือกที่เก็บข้อมูล โค้ดปัจจุบันยังใช้ SQLite และไฟล์หลักฐานในเครื่อง ยังไม่ได้ย้ายข้อมูลหรือ deploy cloud

GitHub repository: https://github.com/aek-ak/Puk_Mai

Vercel สามารถเชื่อม repo แล้ว deploy จาก commit ได้ แต่ต้องปรับ database, file storage, Python function entrypoint, FFmpeg และ routing ก่อน จึงจะใช้งานครบทั้งระบบได้ การ import frontend อย่างเดียวไม่ใช่ deployment ที่สมบูรณ์

## ทางเลือกที่เสนอ

| ทางเลือก | ข้อมูลกิจกรรม/สิทธิ์/ล็อต/audit | ไฟล์หลักฐาน | เหมาะกับ |
|---|---|---|---|
| Supabase | PostgreSQL | Supabase Storage private bucket | ระบบนี้ที่ต้องพัฒนาทั้งข้อมูล ไฟล์ และ login จริงต่อ |
| Neon + Vercel Blob | Neon PostgreSQL | Vercel Blob แบบ private | ผู้ที่ต้องการจัดการ integrations ผ่าน Vercel เป็นหลัก |

ข้อเสนอสำหรับโครงการนี้: Supabase PostgreSQL + Storage โดยให้ frontend/API รันบน Vercel ช่วยรวมฐานข้อมูล ไฟล์ และบริการ Auth ที่จะเชื่อมภายหลังไว้ในผู้ให้บริการเดียว การย้ายฐานข้อมูลไม่ได้ทำให้ระบบมี login production โดยอัตโนมัติ ต้องแทน demo session อย่างเป็นขั้นตอน

Neon + private Blob เป็นอีกทางที่เหมาะและเชื่อมผ่าน Vercel Marketplace ได้ ค่าใช้จ่าย/โควตาต้องตรวจตอนเลือกแผน ไม่สร้างบริการหรือสมัครแผนโดยยังไม่ตกลงทางเลือก

## งานที่ต้องทำหลังเลือก

1. รองรับ PostgreSQL แทน SQLite บน cloud และตรวจ transaction, optimistic version, idempotency และการจัดน้ำหนักที่ห้ามเกินยอด
2. ย้ายหลักฐานจาก local path เป็น private storage และตรวจสิทธิ์ก่อนดาวน์โหลด
3. เพิ่ม Python function entrypoint, frontend routing และ FFmpeg ที่ใช้ได้ใน runtime ของ Vercel
4. ตั้งคีย์ Typhoon/ฐานข้อมูลฝั่ง server, hosted ASR และ Secure cookie; ห้ามใส่ service secret ใน VITE_ หรือ Git
5. ใช้ข้อมูลสาธิตตั้งต้นสำหรับ cloud ก่อน การย้ายประวัติในเครื่องต้องเป็นขั้นตอนแยก ไม่อัปโหลด SQLite, .env หรือหลักฐานด้วยการ push repo
6. ตรวจ login ทุก role, อัดเสียง/ถอดเสียง, ส่งกิจกรรม, หลักฐาน, รายงานและความคงอยู่ของข้อมูลหลัง deploy ใหม่

เอกสารอ้างอิง:

- [SQLite บน Vercel](https://vercel.com/kb/guide/is-sqlite-supported-in-vercel)
- [Supabase integration](https://vercel.com/marketplace/supabase/supabase)
- [Storage integrations](https://vercel.com/docs/marketplace-storage)
- [Private Blob](https://vercel.com/docs/vercel-blob/private-storage)
