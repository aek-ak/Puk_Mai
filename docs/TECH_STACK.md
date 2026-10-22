# Tech Stack — ผักไหมบันทึก / Pukmai Voice ICS

อ้างอิงระบบและ dependency lock files วันที่ 22 ตุลาคม 2026 เว็บออนไลน์: [pukmai-voice-ics.vercel.app](https://pukmai-voice-ics.vercel.app)

## ภาพรวม

React SPA และ FastAPI อยู่ในโปรเจกต์ Vercel เดียวกัน ใช้ Neon PostgreSQL เก็บข้อมูลถาวร และเรียก Typhoon API จาก backend เพื่อถอดเสียงอีสานและเสนอข้อมูลกิจกรรม ผู้ใช้ตรวจข้อมูลก่อนส่งเข้าสู่ workflow ICS

```mermaid
flowchart LR
    CDN["Vercel CDN: HTML / CSS / JS / Fonts"] -->|โหลดเว็บ| UI["React SPA ในเบราว์เซอร์"]
    UI -->|"HTTPS /api/* + session cookie"| API["FastAPI บน Vercel Python Function · sin1"]
    API -->|"psycopg + pooled connection"| DB["Neon PostgreSQL"]
    API -->|"HTTPS + server secret"| AI["Typhoon API: Isan ASR / Text"]
    UI --- LOCAL["IndexedDB: ร่างและคิวส่งในเครื่อง"]
```

## Frontend

| เทคโนโลยี | เวอร์ชันใน lock file | หน้าที่ |
|---|---|---|
| React / React DOM | 19.3.1 | หน้าตามบทบาท ฟอร์ม และสถานะการทำงาน |
| TypeScript | 5.7.3 | ตรวจชนิดข้อมูลและสัญญาข้อมูลฝั่งเว็บ |
| Vite | 6.4.4 | พัฒนาและ build static assets พร้อมแยกโหลดหน้าด้วย dynamic imports |
| CSS | ไฟล์ใน `src/` | รูปแบบเว็บ responsive, focus states และ reduced motion |
| Lucide React | 0.468.0 | ไอคอน SVG |
| Noto Sans Thai / Fontsource | 5.3.0 | ฟอนต์ไทยที่ให้บริการพร้อม assets |
| Browser APIs | ตามอุปกรณ์ | MediaRecorder/getUserMedia อัดเสียง, speechSynthesis อ่านข้อความ, IndexedDB เก็บร่าง |
| Service Worker | `public/sw.js` | เก็บ app shell และ public assets สำหรับเปิดซ้ำ; API ข้อมูลส่วนตัวใช้ no-store |

ใช้ `fetch` ติดต่อ API ภายใต้ origin เดียวกัน การเข้าสู่ระบบต้องออนไลน์และตรวจ session กับ server; IndexedDB ไม่ใช่แหล่งยืนยันตัวตนหรือสิทธิ์ Role

ไฟล์หลัก: [App.tsx](../src/App.tsx), [Login.tsx](../src/Login.tsx), [Farmer.tsx](../src/Farmer.tsx), [Staff.tsx](../src/Staff.tsx), [WorkDetail.tsx](../src/WorkDetail.tsx), [Admin.tsx](../src/Admin.tsx), [VoiceInput.tsx](../src/VoiceInput.tsx), [client.ts](../src/client.ts), [offline.ts](../src/offline.ts)

## Backend และข้อมูล

| เทคโนโลยี | เวอร์ชัน | หน้าที่ |
|---|---|---|
| Python | 3.12 บน Vercel | runtime จาก `.python-version` |
| FastAPI | 0.159.1 | HTTP API, dependencies สำหรับผู้ใช้/สิทธิ์ และ upload |
| Pydantic | 2.14.1 | ตรวจ request, ชนิดข้อมูล และ business input |
| Uvicorn | 0.54.0 | ASGI server สำหรับรันบนเครื่อง |
| HTTPX | 0.28.1 | ติดต่อ Typhoon และบริการเสียง |
| Neon PostgreSQL | PostgreSQL 18 | ฐานถาวรบน cloud แยกสาขา production และ QA |
| psycopg / psycopg-pool | 3.3.6 / 3.3.3 | SQL driver และ connection pool |
| SQLite | Python standard library | ฐานสำหรับพัฒนา/ทดสอบในเครื่องเมื่อไม่มี DATABASE_URL |

ใช้ SQL โดยตรงผ่าน [database.py](../backend/database.py) โครงสร้างหลัก `ics_entities` เก็บ entity payload เป็น JSON ในคอลัมน์ TEXT พร้อม kind/id/version และมีตารางแยกสำหรับ audit, allocations, idempotency, บัญชี และ session ดัชนี PostgreSQL บางส่วนใช้ JSON expressions เพื่อกรองพื้นที่และสมาชิก

ข้อมูลกิจกรรมที่อนุมัติแล้วเก็บ snapshot ทะเบียน/บริบท และแก้ผ่าน workflow มีประวัติ ฝั่ง server ตรวจ Role, พื้นที่, สมาชิก, ผู้รับงาน และ version ทุกครั้ง มี transaction locks คุมยอดน้ำหนักและการส่งซ้ำ

หลักฐาน PNG/JPEG/PDF บน cloud เก็บเป็น BYTEA ใน PostgreSQL ดาวน์โหลดผ่าน API ที่ตรวจสิทธิ์ จำกัด 4 MB ต่อไฟล์และมี quota เสียงใช้พื้นที่ชั่วคราวระหว่างแปลง ไม่เก็บไฟล์เสียง upload ในฐานถาวร

ไฟล์หลัก: [main.py](../backend/main.py), [ics.py](../backend/ics.py), [domain.py](../backend/domain.py), [database.py](../backend/database.py), [setup.py](../backend/setup.py)

## Authentication และ Security

| ส่วนประกอบ | เทคโนโลยี / วิธีที่ใช้ |
|---|---|
| ระบบบัญชี | invitation-only ที่เขียนใน Python/FastAPI; ผู้ดูแลกำหนด Role และพื้นที่ |
| เก็บรหัส | Argon2id ผ่าน argon2-cffi 25.1.0 พร้อม salt; รหัสใหม่ตัวเลข ASCII 6 หลักตามนโยบายปัจจุบัน |
| Session | random token เก็บ hash ใน PostgreSQL; cookie Secure, HttpOnly, SameSite=Strict บน HTTPS |
| MFA | TOTP ผ่าน PyOTP 2.10.0; ผู้ดูแลบัญชีต้องเปิดใช้ มีรหัสกู้คืนแบบใช้ครั้งเดียว |
| เข้ารหัส MFA secret | Fernet ผ่าน cryptography 50.0.2; QR ผ่าน qrcode 8.2 |
| ป้องกันคำขอข้ามเว็บ | same-origin validation, Fetch Metadata และ X-Pukmai-Request header |
| ป้องกันการเดารหัส | rate limit ใน PostgreSQL ใช้ร่วมทุก instance พร้อม Retry-After |
| API/เว็บ headers | no-store สำหรับ API, CSP, HSTS, frame denial, nosniff และ referrer policy |
| สิทธิ์ฐานข้อมูล | runtime role แยกจาก migrator; runtime ไม่มี DDL และแก้/ลบ audit ไม่ได้ |
| เก็บคีย์บริการ | Vercel server Secrets; ไม่ใช้ตัวแปร VITE_* สำหรับ secret |

ตัวเลข 6 หลักมีความแข็งแรงต่ำกว่ารหัสยาว แม้มี hashing/rate limit จึงไม่ควรใช้เอกสารนี้อ้างว่าผ่านมาตรฐานรหัสผ่านแข็งแรง อ่านผลตรวจและขอบเขตที่ [SECURITY_REVIEW.md](SECURITY_REVIEW.md)

ไฟล์หลัก: [accounts.py](../backend/accounts.py), [security.py](../backend/security.py) ระบบไม่ได้ใช้ Neon Managed Auth; Neon ทำหน้าที่ฐาน PostgreSQL ในชุดนี้

## เสียงและ AI

| งาน | บริการ / เทคโนโลยี |
|---|---|
| ถอดเสียงอีสานบนเว็บออนไลน์ | Typhoon hosted API, model `typhoon-isan-asr-realtime` |
| เสนอข้อมูลจากข้อความ | Typhoon Text API, ค่าเริ่มต้น `typhoon-v2.5-30b-a3b-instruct` ปรับได้ด้วย TYPHOON_TEXT_MODEL |
| แปลง/ตรวจไฟล์เสียง | FFmpeg ผ่าน imageio-ffmpeg 0.6.0; Python wave สำหรับ PCM |
| ตรวจข้อเสนอ | Pydantic และกฎบริบท/ทะเบียนใน backend พร้อมให้ผู้ใช้ยืนยันก่อนส่ง |
| ติดตามการเรียก | RuntimeMonitor ใน [monitoring.py](../backend/monitoring.py) และหน้าสถานะระบบ |

Browser ส่งเสียงเข้า backend จากนั้น backend เรียก Typhoon ด้วยคีย์ฝั่ง server ข้อความต้นฉบับและข้อมูลที่ AI เสนอแสดงแยกกัน การเลือก provider เป็นค่าที่ตั้งไว้ ไม่มีการ fallback เงียบ ๆ สถิติ monitor เป็นของแต่ละ process/function instance ไม่ใช่ยอดรวมทั้งระบบ

## รายงาน

- ReportLab 4.5.1 สร้าง PDF พร้อมฟอนต์ Noto Sans Thai; uharfbuzz 0.56.3 ช่วยจัดรูปอักษร
- openpyxl 3.1.5 สร้าง Excel `.xlsx`
- [reports.py](../backend/reports.py) ตรวจสิทธิ์ก่อนส่งรายงานกิจกรรม คิว ล็อต/ต้นทาง และประวัติ

## Hosting และทางเลือกบนเครื่อง

Production ใช้ Vercel static frontend และ Python Function ใน region `sin1` กำหนดเส้นทางใน [vercel.json](../vercel.json) และ ASGI entrypoint ใน [api/index.py](../api/index.py) เชื่อม Neon ด้วย pooled URL ฝั่ง runtime และใช้ direct URL เฉพาะงาน migration ภายนอก runtime

Pool ฝั่งแอปสูงสุด 3 connections ต่อ instance พร้อม statement timeout 15 วินาที และ lock timeout 5 วินาที PostgreSQL transactions ใช้ advisory locks ตามพื้นที่/การตั้งค่าร่วมเพื่อรักษาความถูกต้องของ version และยอด

โหมดพัฒนาเลือก local ASR worker ได้ด้วย `ASR_PROVIDER=local` และ [requirements-whisper.txt](../requirements-whisper.txt) มี [Dockerfile.asr](../Dockerfile.asr) และ [compose.yaml](../compose.yaml) สำหรับ worker ทางเลือกบนเครื่อง ส่วน deployment ออนไลน์ใช้ hosted ASR และ exclude worker/เครื่องมือ Docker ออกจาก bundle

ค่า environment ที่ต้องมี เช่น DATABASE_URL, ACCOUNT_ENCRYPTION_KEY, TYPHOON_API_KEY, APP_ORIGIN, DEMO_MODE, SESSION_SECURE และ ASR_PROVIDER ดู [การ deploy](DEPLOYMENT.md) และ [คู่มือดูแล](LIVE_OPERATIONS.md) ห้ามนำค่าคีย์จริงหรือไฟล์สำรองขึ้น Git

## การทดสอบและ dependency management

| เครื่องมือ | ใช้ทำอะไร |
|---|---|
| pytest + FastAPI TestClient | unit/integration, auth, role/scope, workflow, quota และ concurrency |
| PostgreSQL QA schemas | ตรวจ SQL และ transactions บน Neon แยกจาก production |
| Playwright 1.64.1 | ชุด browser automation เดิมสำหรับ demo; ผลตรวจ live แยกบันทึกไว้ในรายงาน |
| TypeScript + Vite build | ตรวจชนิดข้อมูลและสร้าง production assets |
| npm audit / pip-audit / Bandit | ตรวจ dependency advisories และ static analysis พร้อมพิจารณาผลตามบริบท |
| Prettier 3.9.10 | จัดรูปแบบ source |

Frontend ล็อก dependency ใน [package-lock.json](../package-lock.json); Python runtime ล็อกใน [requirements.txt](../requirements.txt) โดยเก็บข้อกำหนดตั้งต้นใน [requirements.in](../requirements.in) และ dependencies ทดสอบใน [requirements-dev.txt](../requirements-dev.txt)

ผลล่าสุดของเวอร์ชันรหัส 6 หลัก: backend 73 กรณีผ่าน, auth/workflow บน PostgreSQL QA 10 กรณีผ่าน และ frontend build ผ่าน รายละเอียดการทดสอบจริงและข้อจำกัดอยู่ใน [SECURITY_REVIEW.md](SECURITY_REVIEW.md) และ [TESTING.md](TESTING.md)

## ขอบเขตการขยายระบบ

ปัจจุบันเป็นรุ่นทดลองใช้งานจริง มี pooling, indexes, lazy loading, idempotency และ transaction controls แล้ว คิว/รายงานบางส่วนยังอ่านข้อมูลทั้งชุดในขอบเขตสิทธิ์ เมื่อข้อมูลโตต้องเพิ่ม pagination, background exports และ private object storage พร้อมวัดโหลดก่อนปรับขนาด

การสำรองอัตโนมัติ การซ้อมกู้คืน production และ centralized alerting ยังต้องจัดการเพิ่มเติม แผน hosting/database มีโควตา และ Typhoon API มีสิทธิ์/โควตาแยก ไม่รับรองจำนวนผู้ใช้สูงสุดจากผลทดสอบขนาดเล็ก
