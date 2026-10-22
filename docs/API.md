# API และสิทธิ์

> ระบบบัญชีจริงและการตั้งค่าใหม่: [LIVE_API.md](LIVE_API.md), [LIVE_OPERATIONS.md](LIVE_OPERATIONS.md) และ [SECURITY_REVIEW.md](SECURITY_REVIEW.md) ส่วนคำอธิบาย demo ด้านล่างใช้เมื่อ DEMO_MODE=true เท่านั้น


เอกสาร schema ปัจจุบันเปิดที่ `/docs` (FastAPI OpenAPI) ทุก protected API ต้องมี cookie `pukmai_session` จาก server ไม่ใช้ user/role header เพื่อให้สิทธิ์

## Session สาธิต

```powershell
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/auth/demo-login -ContentType application/json -Body '{"user_id":"farmer-1"}' -WebSession $session
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/workspace -WebSession $session
```

| Method/path | หน้าที่ / สิทธิ์ |
|---|---|
| GET /api/auth/demo-accounts | บัญชีสมมุติ เฉพาะ demo mode |
| POST /api/auth/demo-login | user_id → cookie session สาธิต |
| POST /api/auth/logout / GET /api/me | ออกจากระบบ / session ปัจจุบัน |
| GET /api/workspace | สมาชิก แปลง รอบ คนในพื้นที่ และเกณฑ์ ตามสิทธิ์ |
| GET /api/bootstrap | บริบทสำหรับตัวทดลองเสียง |
| GET /api/health | สถานะ/telemetry บริการ ไม่มีข้อมูลเกษตรกรหรือคีย์ |

## ASR และข้อเสนอ AI

| Method/path | ข้อมูล |
|---|---|
| POST /api/transcribe | multipart file; farmer/extension/technical; ตรวจเสียงจริง ไม่เกิน 30 วินาทีและ 12 MB |
| POST /api/drafts | context + text หรือ transcript_id → Typhoon Text จริง |
| POST /api/drafts/manual | context + text → ร่างที่ไม่ได้อ้าง AI |
| POST /api/check-text | เรียก Text จริง ตรวจสถานะหลังสำเร็จ |

transcript_id และ draft_id เป็นของ session user เท่านั้น เมื่อส่ง receipt ID ไม่เชื่อข้อความ/model ID ที่ client ส่งมาแทน ตอบ fields, source, conflicts, suggested_context, item_candidates, registry_candidates และ missing ค่าที่ไม่ทราบเป็น null

`item_notice` เป็นข้อความให้ตรวจชื่อ หรือ null เมื่อจับคู่ได้ ชื่อทะเบียนต้องมีหลักฐานจากต้นฉบับ ไม่ยอมใช้ชื่อ/ตัวเลือกที่ AI เดาเพียงอย่างเดียว ชื่อที่ระบุวัตถุดิบใหม่จะไม่จับคู่ด้วย alias ที่เป็นเพียงส่วนต้น เช่น “น้ำหมักหอยแครง” ไม่ใช่ “น้ำหมักหอยเชอรี่” ชื่อที่ไม่ตรงทะเบียนคงตามคำพูดและไม่มี registry candidate; ถ้าระบุชื่อไม่ได้ให้ item null และแจ้งให้ระบุใหม่

กิจกรรม `input` ส่ง `input_kind` เพิ่มได้เป็น `fertilizer` (ใส่ปุ๋ย) หรือ `ferment` (ใช้น้ำหมัก) ทั้ง `/api/drafts` และ `/api/drafts/manual` เพื่อจับคู่เฉพาะทะเบียนชนิดนั้น หากคำพูดระบุอีกชนิดจะมี conflict ให้ตรวจ

## ทะเบียนและรายการโปรด

- `GET /api/registry?q=&plot_id=&activity=input&include_unapproved=false&day=YYYY-MM-DD` activity รองรับ plant/input/deliver/all; ตอบ usable และ reasons ตามสถานะ วัน และขอบเขต
- `POST /api/registry/{id}/decision` ผู้จัดการเท่านั้น รับ Command: version, action (edit/approve/needs_info/reject/suspend), reason, fields ที่อนุญาต
- `GET /api/favorites?activity=all&plot_id=`; `POST /api/favorites {registry_id,replace_id?}`; `DELETE /api/favorites/{id}` farmer/extension ปักหมุดได้สูงสุด 3 รวมทุกหมวด
- `GET /api/recent-inputs` ปัจจัยล่าสุดของผู้บันทึก ไม่เปลี่ยน favorites

## กิจกรรม

```json
{
  "context": {"plot_id":"plot-01","cycle_id":"cycle-01","activity":"input","activity_date":"2026-10-22"},
  "input_kind":"ferment",
  "fields": {"item":"น้ำหมักหอยเชอรี่","quantity":20,"unit":"ลิตร"},
  "registry_id":"liq-01",
  "registry_version":1,
  "client_request_id":"generate-a-new-uuid",
  "already_used":false,
  "conflicts_confirmed":false,
  "evidence":[]
}
```

`POST /api/activities` สร้าง draft โดย farmer/extension ยังไม่ส่งหรืออนุมัติ หากเป็นเสียงส่ง draft_id และ draft_ids ของคำพูดแก้ไขด้วย เมื่อมี registry_id ใช้ชื่อจากทะเบียน ไม่เชื่อชื่อ client ที่ต่างกัน

`input_kind` ไม่บังคับเพื่อรองรับข้อมูลเดิม ใช้กับกิจกรรม `input` เท่านั้น และต้องตรงกับหมวดของ registry_id ค่านี้เก็บในกิจกรรมและส่งใน `fields.input_kind` เมื่อแก้ไขได้ ส่วน `GET /api/registry` และ `/api/favorites` รับ query `input_kind` เพื่อกรองรายการ

`GET /api/activities` กรอง member_id/plot_id/cycle_id/status/assigned_to ภายในสิทธิ์เท่านั้น

`POST /api/activities/{id}/action` รับ:

```json
{"version":2,"action":"submit","reason":"","fields":{}}
```

| action | ผู้ทำ / เงื่อนไข |
|---|---|
| edit | farmer/extension เมื่อ draft หรือ returned; fields ซ้อน fields/context/registry_id/evidence/note; edit_request_id ใช้ retry อย่างปลอดภัย |
| submit | farmer/extension เมื่อ draft/returned ตรวจความครบและทะเบียนล่าสุด |
| complete | ทีมส่งเสริมผู้รับงาน เมื่อ submitted |
| inspect | ผู้ตรวจผู้รับงาน เมื่อ extension_reviewed ต้องมีผลตรวจ |
| approve | ผู้จัดการผู้รับงาน เมื่อ inspected มีเหตุผล และ fields.acknowledge_rules เมื่อมีข้อแจ้งเตือน |
| return | เจ้าหน้าที่ผู้รับขั้นปัจจุบัน ต้องมีเหตุผล |
| reassign | ผู้จัดการ มอบหมาย assignee_id ที่บทบาท/พื้นที่ตรงกับขั้น |

`POST /api/activity-batches` entries:[{id,version}], action, reason, acknowledge_rules; สมาชิก แปลง รอบเดียวกันเท่านั้น transaction ทั้งชุด

`POST /api/activities/{id}/amendments` fields, context (ไม่บังคับ), reason, client_request_id; ข้อมูลอนุมัติแล้วเท่านั้น → ผู้จัดการใช้ `POST /api/amendments/{id}/action` approve/reject หากอนุญาตสร้าง new_activity_id และ supersedes_id โดยไม่เขียนทับรายการเดิม

## คำขอ ข้อบกพร่อง และหลักฐาน

- `POST /api/input-requests`: name/category/formula/source/purpose/allowed_units/member_id/evidence/client_request_id
- `POST /api/input-requests/{id}/action`: needs_info/review/approve/reject โดยผู้จัดการ; reply โดยผู้ขอ/ทีมส่งเสริม fields เติมสูตร แหล่งที่มา วัตถุประสงค์ หลักฐาน อนุมัติเชื่อม registry_id เดิมหรือสร้างใหม่พร้อม scope/valid_from/valid_until/conditions
- `POST /api/nonconformities`: ผู้ตรวจ/ผู้จัดการ plot_id/cycle_id/activity_id?/description/assignee_id/due_date/hold_produce
- `POST /api/nonconformities/{id}/action`: submit_evidence ผู้รับ→review ผู้ตรวจผู้รับ→close ผู้จัดการ; return พร้อมเหตุผลกลับผู้แก้ได้
- `POST /api/evidence?member_id=` multipart file; PNG/JPEG/PDF ≤8 MB; `GET /api/evidence/{id}` ตรวจสิทธิ์ก่อนดาวน์โหลด

## รับผลผลิตและล็อต

- `POST /api/receiving`: warehouse เท่านั้น {harvest_id,warehouse,bags:[{code?,weight_kg}],client_request_id}; ไม่ใช้ยอดแจ้งเป็นยอดชั่งอัตโนมัติ
- `GET /api/inventory`: warehouse/manager/auditor ตามพื้นที่; กระสอบ ยอดจัด/คงเหลือและเหตุพักล่าสุด
- `POST /api/lots`: warehouse {name,allocations:[{bag_id,weight_kg}],client_request_id}; ห้ามยอดเกิน ปะปนมาตรฐาน หรือรวมข้ามพื้นที่
- `POST /api/lots/{id}/close`: warehouse Command version/action=close; อ่านสถานะต้นทางล่าสุดและบล็อกเหตุพัก
- `POST /api/receiving/{id}/release`: manager Command พร้อมเหตุผล หลังข้อแจ้งเตือน/งานค้าง/ข้อบกพร่องครบเงื่อนไข
- `GET /api/lots/{id}/trace` / `GET /api/activities/{id}/trace`: trace ย้อน/เดินหน้า scoped

## งาน ประวัติ และรายงาน

`GET /api/tasks` ตอบ **object {tasks,counts}** งานผู้รับ/ผู้จัดการ/ผู้ตรวจภายนอกตามสิทธิ์ counts incomplete/waiting/returned/overdue/held

`GET /api/work/{kind}` kind=input_request/nonconformity/receipt/lot/amendment; `GET /api/audit/{kind}/{id}`; `GET /api/notifications`; `POST /api/notifications/{id}/read`

`POST /api/settings` manager version/reason/fields backdate_days หรือ yield_deviation_percent 0–1000 เป็นเกณฑ์สาธิต

`GET /api/reports/{kind}.{format}` kind=activities/queue/lots/audit; format=pdf/xlsx; ตัวกรอง member_id/plot_id/cycle_id/status/assigned_to รายงานเป็นข้อมูลตามสิทธิ์ ไม่มีสิทธิ์ของ technical และ auditor เขียนข้อมูลไม่ได้

Legacy `/api/records` เก็บไว้เข้ากันได้กับตัวทดลองเดิม การเขียนเชื่อมเข้าสู่ workflow ใหม่ ส่วน records ตารางเก่าอ่านได้พร้อม legacy=true ไม่ลบประวัติ

## รหัสผิดพลาด

401 session ขาด/หมดอายุ, 403 บทบาท/พื้นที่/ผู้รับผิด, 409 สถานะ/เวอร์ชัน/ยอดหรือ idempotency conflict, 422 ข้อมูลขาด/ผิดเงื่อนไข, 429 ASR busy, 502 ผลโมเดลผิด schema, 503 บริการ/production auth ยังไม่พร้อม, 504 timeout ข้อผิดพลาด upstream ไม่ส่งคีย์หรือ response ดิบถึง client
