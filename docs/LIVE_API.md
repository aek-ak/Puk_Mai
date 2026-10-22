# API ระบบบัญชีจริง

API ข้อมูลใช้ session cookie HttpOnly ที่ server กำหนด role/พื้นที่จากบัญชี ไม่มี role จาก request header คำขอ POST ต้องส่ง X-Pukmai-Request: 1 และเป็น same-origin ต้องส่ง cookie ด้วย การไม่ส่ง cookie ได้ 401; ข้ามสิทธิ์ได้ 403; version ขัดกันหรือยอดไม่พอได้ 409; request ถี่ได้ 429 พร้อม Retry-After; lock/โหลดเกินอาจได้ 503 ให้โหลดใหม่ก่อน retry

## บัญชี

| Method / path | หน้าที่ |
|---|---|
| GET /api/auth/config | public: demo_mode, invitation_only, password_min_length/password_max_length=6, password_numeric_only |
| POST /api/auth/login | email, password, code (เมื่อเปิด MFA) |
| POST /api/auth/activate | token จาก fragment ของ invitation และ password ใหม่ |
| GET /api/me | ผู้ใช้และ capability ของ session ปัจจุบัน |
| POST /api/auth/logout | เพิกถอน session ปัจจุบันและล้าง cookie |
| POST /api/auth/change-password | current_password, password ใหม่; เพิกถอน session อื่น |
| POST /api/auth/mfa/setup | ยืนยัน password ปัจจุบัน รับ QR/secret ชั่วคราว |
| POST /api/auth/mfa/confirm | code; คืน recovery codes ครั้งเดียว |

รหัสใหม่ต้องเป็น string ตัวเลข ASCII 6 หลัก เก็บ 0 นำหน้าได้ Login ยังยอมรับรหัสยาวเดิมเพื่อไม่ล็อกผู้ใช้เดิมออก; activation/change-password ปฏิเสธความยาวอื่น ตัวอักษร เลขไทย และเลข full-width

Payload ใช้ Pydantic extra=forbid ห้ามเติม role/is_admin เพื่อยกระดับสิทธิ์ ลิงก์หมดอายุ/ใช้แล้วไม่ได้เปิดบัญชีซ้ำ และการตั้งรหัสผ่านใหม่ไม่ข้าม MFA เดิม รายละเอียดชื่อ field ที่ต้องการแน่นอนให้ดู StrictModel ใน backend/accounts.py

## จัดการข้อมูล

| Method / path | สิทธิ์ |
|---|---|
| GET /api/admin/accounts | capability is_admin + MFA + เข้าสู่ระบบภายใน 15 นาที |
| POST /api/admin/accounts | เช่นเดียวกัน: เชิญ email/name/role/areas/member_id |
| POST /api/admin/accounts/{id}/activation | ออกลิงก์ใหม่ ยกเลิกลิงก์เดิม |
| POST /api/admin/accounts/{id}/status | active true/false; ปิดแล้วเพิกถอน session |
| POST /api/admin/areas | admin + MFA + session ล่าสุด; เพิ่มพื้นที่ |
| POST /api/admin/members | manager ในพื้นที่; name/code/area_id |
| POST /api/admin/plots | manager ในพื้นที่; สมาชิก แปลง รอบ วันเริ่ม/สิ้นสุดและผลผลิตคาดการณ์ |
| POST /api/admin/registry | manager; เพิ่มรายการ pending ให้พิจารณาก่อนใช้ |

GET /api/workspace ให้สมาชิก/แปลง/รอบ/พื้นที่ตามบัญชี ส่วนกิจกรรม คิว คลัง ล็อต trace และรายงานใช้ API เดิมใน API.md โดยยังตรวจ role/พื้นที่/ผู้รับงาน/version/idempotency ฝั่ง server ทุกครั้ง

GET /api/health ต้องเข้าสู่ระบบและมีสิทธิ์ที่ endpoint กำหนด; สถิติของ function instance ไม่ใช่จำนวนรวมทั้งองค์กร Demo account/list และ demo login ปิดใน live ไม่มี public signup, bootstrap HTTP หรือ endpoint สาธารณะสำหรับข้าม MFA
