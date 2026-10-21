export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}
export async function api<T = any>(
  path: string,
  body?: unknown,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      headers:
        body === undefined || body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" },
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
      ...options,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw e;
    throw new ApiError("เชื่อมต่อไม่ได้ เก็บข้อมูลไว้รอส่งแล้ว");
  }
  const result = await response
    .json()
    .catch(() => ({ detail: "ระบบตอบกลับไม่ครบ กรุณาลองอีกครั้ง" }));
  if (!response.ok)
    throw new ApiError(
      typeof result.detail === "string"
        ? result.detail
        : "ข้อมูลไม่ถูกต้อง กรุณาตรวจอีกครั้ง",
      response.status,
    );
  return result as T;
}
export const dayLabel = (day: string) =>
  day
    ? new Date(day + "T12:00:00+07:00").toLocaleDateString("th-TH", {
        dateStyle: "long",
        timeZone: "Asia/Bangkok",
      })
    : "ยังไม่ได้เลือกวัน";
export const activityNames: Record<string, string> = {
  plant: "ปลูก",
  input: "ใส่ปุ๋ย / ใช้น้ำหมัก",
  harvest: "เก็บเกี่ยว",
  deliver: "ส่งผลผลิต",
};
export const roleNames: Record<string, string> = {
  farmer: "เกษตรกร",
  extension: "ทีมส่งเสริม",
  inspector: "ผู้ตรวจ ICS",
  manager: "ผู้จัดการ ICS",
  warehouse: "เจ้าหน้าที่รับผลผลิต",
  auditor: "ผู้ตรวจภายนอก",
  technical: "ผู้ดูแลเทคนิค",
};
export const statuses: Record<string, string> = {
  draft: "ร่าง",
  submitted: "ส่งแล้ว รอทีมส่งเสริม",
  extension_reviewed: "รอผู้ตรวจ ICS",
  inspected: "รอผู้จัดการ",
  internally_approved: "อนุมัติภายในแล้ว",
  returned: "ส่งกลับแก้ไข",
  pending: "รอพิจารณา",
  needs_info: "ขอข้อมูลเพิ่ม",
  approved: "อนุมัติ",
  rejected: "ไม่อนุมัติ",
  suspended: "ระงับใช้",
  open: "เปิด",
  closed: "ปิดแล้ว",
  held: "พักรอตรวจ",
  received: "รับแล้ว",
  evidence_submitted: "ส่งหลักฐานแล้ว",
  reviewed: "ผู้ตรวจทบทวนแล้ว",
};
export type Entity = { id: string; version: number; [key: string]: any };
export type User = Entity & {
  name: string;
  role: string;
  member_id: string | null;
  areas: string[];
};
export type Workspace = {
  user: User;
  plots: Entity[];
  cycles: Entity[];
  members: Entity[];
  people: User[];
  today: string;
  settings: Entity;
  demo_mode: boolean;
};
