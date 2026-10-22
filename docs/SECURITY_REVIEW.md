# ตรวจความปลอดภัยและประสิทธิภาพ — 22 ตุลาคม 2026

## สิ่งที่เปลี่ยน

- โหมดจริงไม่มี demo login/public signup เซิร์ฟเวอร์กำหนด role/พื้นที่/สมาชิกจากบัญชีที่เชิญไว้ ไม่รับ role จาก header หรือฟอร์มล็อกอิน
- Argon2id: memory 19,456 KiB, iterations 2, parallelism 1; รหัสใหม่เป็นตัวเลข ASCII 6 หลักตามคำขอเจ้าของระบบ รองรับ paste/password manager ไม่มีการใส่ password hash ใน user entity หรือ audit
- random session 256 บิต เก็บเฉพาะ SHA-256 ในฐาน cookie แบบ `__Host-`, Secure, HttpOnly, SameSite=Strict, Path=/ และไม่มี Domain ใน HTTPS
- ลิงก์เปิดบัญชีใช้ fragment จึงไม่ส่ง token ไปใน URL request/referrer เก็บ hash ฝั่งฐาน หมดอายุ 72 ชั่วโมง และแลกใช้ได้ครั้งเดียว แม้มีคำขอพร้อมกัน
- ผู้ดูแลบัญชีต้องเปิด TOTP MFA; secret เข้ารหัสด้วย Fernet key ฝั่ง server ป้องกัน OTP replay มี recovery codes ใช้ครั้งเดียว และไม่ให้การ reset password ข้าม MFA
- ตรวจ same-origin, custom request header และ Fetch Metadata สำหรับคำขอเปลี่ยนข้อมูล ไม่มี permissive CORS; ตรวจ host ของโดเมนจริงและ deployment ที่ Vercel ระบุ
- API private/no-store, CSP, HSTS, nosniff, frame denial, no-referrer และปิด OpenAPI UI ในโหมดจริง ไมค์อนุญาตเฉพาะ origin เดียวกัน
- จำกัด request body ก่อน parse, มี shared database rate limit และ quota หลักฐาน ตรวจประเภทไฟล์/ลายเซ็น และตรวจสมาชิกก่อนให้ดาวน์โหลด FFmpeg จำกัด protocol และ demuxer ไม่ให้ใช้ playlist/network sources
- เก็บประวัติผู้ดำเนินการ ฝั่ง runtime DB ไม่มี CREATE/CREATEROLE/CREATEDB/BYPASSRLS และไม่มี UPDATE/DELETE บน audit/auth_events แยก URL migrator ออกจาก URL runtime
- ไม่กู้ user/role จาก IndexedDB เพื่อข้ามล็อกอิน โหลดเอกสารใหม่เมื่อเปลี่ยนบัญชี ล้างร่างในเครื่องหลัง logout และแจ้งก่อนหากมีงานค้าง

ใช้แนวทางจาก [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) และ [CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) ผลทดสอบเป็นการตรวจ implementation นี้ ไม่ใช่การรับรองหรือ penetration test โดยบุคคลภายนอก

## ผลทดสอบ

- Backend ทั้งหมด 72 กรณีผ่านบน SQLite (11.00 วินาที) รวม auth 9 กรณีและ quota/private evidence
- ชุด auth/role/workflow 9 กรณีผ่าน PostgreSQL บน Neon QA (162.99 วินาที) ใช้ schema ชั่วคราวแยกแต่ละกรณีและล้างหลังจบ
- ทดสอบ runtime role บน QA และ production ว่าไม่มี superuser, CREATEDB, CREATEROLE, BYPASSRLS, CREATE schema หรือ DELETE audit
- ส่งคำขอสร้างกิจกรรม key เดียวกันพร้อมกัน 2 คำขอ ได้ ID เดียวกัน
- จัดล็อต 60 กก. พร้อมกันสองคำขอจากยอด 100 กก.: ได้ HTTP 200 หนึ่งคำขอและ 409 หนึ่งคำขอ จัดจริง 60 กก. เหลือ 40 กก. ผู้ตรวจภายนอกตรวจย้อนกลับได้
- ทดสอบด้วย UI บน QA: ล็อกอินเกษตรกร บันทึกเมล็ดถั่วเขียวในแปลงขึ้นทะเบียนใหม่ ส่งเข้าคิว ล็อกอินทีมส่งเสริม/ผู้ตรวจแยกกัน จนผู้จัดการอนุมัติครบสามลำดับ ตรวจ login ที่ viewport มือถือ 375 พิกเซลแล้วไม่มี horizontal overflow
- `npm audit` ไม่พบ known vulnerability; `pip-audit` พบ advisory ใน cryptography 49 จึงอัปเดตเป็น 50.0.2 ตรวจซ้ำไม่พบ known vulnerability ใน runtime dependency ที่ล็อกไว้ รายการเวอร์ชันอยู่ `requirements.txt`; ข้อกำหนดตั้งต้นอยู่ `requirements.in`

## Static analysis

Bandit รอบตรวจพบ 9 findings ที่ต้องพิจารณาบริบท: SQL string construction 3 จุดเป็นชื่อตาราง/JSON path ภายในที่ตรวจรูปแบบและผูกค่าด้วย parameters; XML module ใช้เฉพาะ escape ไม่ parse XML; subprocess ใช้ argv list และ FFmpeg ที่กำหนดฝั่ง server ไม่มี shell; ข้อสงสัย hardcoded password เป็นชื่อ cookie ไม่ใช่รหัสผ่านจริง

อีก 2 findings เป็นการโหลด Hugging Face โดยไม่ pin revision ใน `backend/asr_service.py` ซึ่งเป็น optional local worker และถูก exclude จาก Vercel ต้อง pin revision ที่ตรวจสอบก่อนใช้ worker นั้นใน production ผลสแกนจึงไม่ได้เป็น “ศูนย์ findings” และไม่ได้ปิด warning เพื่อให้ผลดูผ่าน

## การวัดประสิทธิภาพ

สภาพทดสอบ: Windows local API → Neon Singapore QA, runtime role ที่จำกัดสิทธิ์, pooled connection, ข้อมูลทดสอบขนาดเล็ก

| รายการ | ผล |
|---|---|
| อ่าน workspace ต่อเนื่อง 5 ครั้ง | ประมาณ 496–600 ms |
| อ่านพร้อมกัน 10 ราย รวม 30 คำขอ | HTTP 200 ทั้ง 30 คำขอ |
| median / p95 ของชุดพร้อมกัน | ประมาณ 1,639 / 1,806 ms |
| JavaScript เริ่มต้นหลังแยกโหลดหน้า | ประมาณ 80.6 kB gzip; ไม่รวม chunk ของงานแต่ละบทบาท |

ผลนี้ไม่ใช่ capacity test ของ Vercel production และใช้ประมาณจำนวนผู้ใช้สูงสุดไม่ได้ ปรับ lazy loading, โหลด workspace เฉพาะหน้าที่เห็น/ทุก 60 วินาทีแทน 15, ไม่อัปเดต workspace object หากข้อมูลเหมือนเดิม, ใช้ request-local cache, SQL scope filters และ expression indexes ที่ตรงกับ query, ดัชนี allocations/audit/expiry และจำกัด pool/timeouts แล้ว

## สิ่งที่ยังต้องทำในงานปฏิบัติการ

เจ้าของต้องตั้งรหัสผ่านและ MFA ด้วยตัวเองก่อนจัดการบัญชีจริง ต้องกำหนดรายชื่อผู้รับผิดชอบ/พื้นที่และนำเข้าข้อมูลที่ตรวจสอบแล้ว ไม่มีการนำข้อมูลตัวอย่างเดิมมาอ้างว่าเป็นข้อมูลจริง

ยังไม่ได้ทดสอบไมค์บนโทรศัพท์จริง, recovery drill ของ production, โหลดระยะยาว, audit ภายนอก, การสำรองอัตโนมัตินอกบริการ หรือ centralized alerting คิว/รายงานบางส่วนยังโหลดทั้งชุดใน scope ต้องเพิ่ม pagination/background export เมื่อข้อมูลโต ดูแผนและขั้นตอนใน [LIVE_OPERATIONS.md](LIVE_OPERATIONS.md)

## การปล่อยเวอร์ชันจริง

- Commit implementation: ae6f2d1; deployment dpl_BDETc9bQGNnkgA7StfCC8JaZicHn
- Build บน Vercel ผ่านและเปลี่ยน alias pukmai-voice-ics.vercel.app ไป deployment นี้วันที่ 22 ต.ค. 2026
- ตรวจ HTTP บนโดเมนหลัก 21 รายการผ่าน: config เป็น live, protected APIs ปฏิเสธ anonymous/role header/demo cookie, demo endpoints จริงทั้งสองปิด, CSRF ผิดปฏิเสธ, หน้าและ assets โหลดได้พร้อม CSP/HSTS/no-store ตามชนิด
- UI production แสดงแบบฟอร์มล็อกอินจริง ไม่มี role picker; ตรวจจอ 375 พิกเซล ไม่มี horizontal overflow และไม่พบ console error ในการเปิดหน้า
- ยังไม่ตั้งรหัสผ่านให้เจ้าของแทน เจ้าของต้องเปิด invitation ส่วนตัว ตั้งรหัสผ่านและ MFA แล้วเพิ่มข้อมูลจริง ไม่มีบัญชีทดสอบ/กิจกรรม QA ถูกนำเข้า production
- ผล security/functional test ที่ใช้บัญชีครบทุกบทบาทเป็น PostgreSQL QA ไม่ใช่การอ้างว่าได้ทดสอบด้วยบัญชีเกษตรกรจริงบน production แล้ว

## นโยบายรหัส 6 หลักตามคำขอเจ้าของระบบ

รหัสใหม่ต้องเป็นตัวเลข 0–9 จำนวน 6 หลักทั้ง activation และเปลี่ยนรหัส ไม่มีการ truncate/แปลงเลข ทำให้เลขศูนย์นำหน้ายังคงอยู่ ฟอร์มรองรับแป้นตัวเลข paste และ password manager รหัสยาวที่ตั้งก่อนหน้านี้ยัง login ได้จนเจ้าของเปลี่ยนเอง

รหัสตัวเลข 6 หลักมีความเป็นไปได้เพียงหนึ่งล้านแบบ จึงอ่อนกว่ารหัสยาวและต่ำกว่าแนวทางความยาวที่ [OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) แนะนำ Rate limit หรือ Argon2id ไม่ทำให้เทียบเท่ารหัสที่มี entropy สูง โดยเฉพาะกรณีฐาน hash รั่ว ไม่ควรอ้างว่า PIN นี้ผ่านมาตรฐานรหัสผ่านแข็งแรง

เพิ่มความเข้มของ account-wide budget เป็น 5 ครั้งต่ออีเมลต่อ 15 นาที ผ่านฐานร่วมทุก instance (รวมการลอง MFA) และยังมี IP budget 30 ครั้งต่อ 10 นาที MFA ของผู้ดูแล, encrypted seed, session cookies และสิทธิ์ตาม role ยังคงอยู่ ผู้ใช้งานทั่วไปควรเปิด MFA ได้ในบัญชีของฉัน

ผลตรวจเวอร์ชัน PIN (commit 08c4dbc): backend 73 ผ่านใน 11.06 วินาที, auth บน PostgreSQL QA 10 ผ่านใน 155.91 วินาที และ frontend build ผ่าน ตรวจ production config เป็น numeric 6 หลัก, activation ปฏิเสธรหัส 5/7 หลักและมีตัวอักษร, ลองบัญชีที่ไม่มีอยู่ 5 ครั้งได้ 401 และครั้งที่ 6 ได้ 429 พร้อม Retry-After ตรวจ UI จริง min/max/pattern/inputMode ตรงกันทั้งสองช่องและไม่พบ console error

Deployment PIN: dpl_7wpSC2jL33GRtySfeP1WnabFBKdv; alias pukmai-voice-ics.vercel.app เปลี่ยนแล้ว ไม่มีการตั้งรหัสให้เจ้าของแทน ผู้ใช้กรอกรหัสและ MFA เองต่อในหน้าที่เปิดไว้ ภาพฟอร์มก่อนกรอกอยู่ artifacts/live-six-digit-activation.png
