import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  RotateCcw,
  Send,
  Upload,
  ClipboardCheck,
  Link as LinkIcon,
  ShieldCheck,
  UserRound,
  Search,
} from "lucide-react";
import {
  api,
  activityLabel,
  dayLabel,
  Entity,
  statuses,
  Workspace,
} from "./client";

export function TraceView({ trace }: { trace: any }) {
  if (!trace) return null;
  return (
    <section className="trace-view">
      <h3>
        <Search size={20} />
        ตรวจสอบย้อนกลับ
      </h3>
      {trace.lot && (
        <div className="context-strip">
          {trace.lot.code} · {trace.lot.name} · {trace.lot.standard} ·{" "}
          {trace.total_kg} กิโลกรัม
        </div>
      )}
      {trace.sources?.map((s: any) => (
        <div className="trace-source" key={s.bag.id}>
          <strong>
            {s.bag.code} → {s.allocated_kg} กิโลกรัม
          </strong>
          <p>
            {s.plot.name} · {s.cycle.name} · {s.cycle.standard}
          </p>
          <p>
            แจ้งเก็บเกี่ยว {s.receipt.reported_quantity}{" "}
            {s.receipt.reported_unit} / ชั่งรับ {s.receipt.actual_weight_kg}{" "}
            กิโลกรัม
          </p>
          <ol>
            {s.activities.map((a: Entity) => (
              <li key={a.id}>
                {dayLabel(a.context.activity_date)} ·{" "}
                {activityLabel(
                  a.context.activity,
                  a.input_kind || a.registry_snapshot?.category,
                )}{" "}
                · {a.fields.item} {a.fields.quantity} {a.fields.unit} ·{" "}
                {statuses[a.status]}
                <div>
                  {a.evidence?.map((id: string) => (
                    <a
                      key={id}
                      href={"/api/evidence/" + id}
                      target="_blank"
                      rel="noreferrer"
                    >
                      เปิดหลักฐาน{" "}
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {trace.activity && (
        <>
          <p>
            ต้นทาง: {trace.activity.plot.name} · {trace.activity.fields.item}
          </p>
          <div className="summary-grid">
            <span>
              รับผลผลิต<strong>{trace.receipts.length} รายการ</strong>
            </span>
            <span>
              กระสอบ<strong>{trace.bags.length} กระสอบ</strong>
            </span>
          </div>
          <ul>
            {trace.lots.map((l: Entity) => (
              <li key={l.id}>
                {l.code} · {l.name} · {l.total_kg} กิโลกรัม ·{" "}
                {statuses[l.status]}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function WorkDetail({
  item,
  kind,
  workspace,
  onBack,
  onChange,
}: {
  item: Entity;
  kind: string;
  workspace: Workspace;
  onBack: () => void;
  onChange: (item: Entity) => void;
}) {
  const [reason, setReason] = useState(""),
    [fields, setFields] = useState<any>({}),
    [evidence, setEvidence] = useState<string[]>(item.evidence || []),
    [audit, setAudit] = useState<any[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [ack, setAck] = useState(false),
    [trace, setTrace] = useState<any>(null),
    [registry, setRegistry] = useState<Entity[]>([]),
    [assigned, setAssigned] = useState("");
  const role = workspace.user.role,
    owner = workspace.people.find(
      (p) =>
        p.id === item.recorded_by ||
        p.id === item.requested_by ||
        p.id === item.opened_by ||
        p.id === item.received_by,
    ),
    recipient = workspace.people.find(
      (p) => p.id === item.assigned_to || p.id === item.assignee_id,
    );
  useEffect(() => {
    setReason("");
    setFields({});
    setAck(false);
    setTrace(null);
    setAssigned("");
    setMessage("");
    setAudit([]);
    setEvidence(item.evidence || []);
    api<any[]>(`/audit/${kind}/${item.id}`)
      .then(setAudit)
      .catch(() => setAudit([]));
    if (kind === "input_request" || kind === "registry")
      api<Entity[]>("/registry?activity=all&include_unapproved=true")
        .then(setRegistry)
        .catch(() => {});
  }, [item.id, kind]);
  const scope = fields.scope ||
    item.scope || { crops: ["ถั่วเหลือง"], standards: ["Organic", "T1", "T2"] };
  const canReviewActivity =
    kind === "activity" &&
    item.assigned_to === workspace.user.id &&
    (
      {
        extension: "submitted",
        inspector: "extension_reviewed",
        manager: "inspected",
      } as Record<string, string>
    )[role] === item.status;
  const canReviewNC =
    kind === "nonconformity" &&
    role === "inspector" &&
    item.status === "evidence_submitted" &&
    item.assigned_to === workspace.user.id;
  const canReassign =
    kind === "activity" &&
    role === "manager" &&
    ["submitted", "extension_reviewed", "inspected"].includes(item.status);
  const canWrite =
    canReviewActivity ||
    canReviewNC ||
    canReassign ||
    (kind === "registry" && role === "manager") ||
    (kind === "input_request" &&
      ((role === "manager" && ["submitted", "pending"].includes(item.status)) ||
        (["farmer", "extension"].includes(role) &&
          item.status === "needs_info"))) ||
    (kind === "nonconformity" &&
      ((item.assignee_id === workspace.user.id &&
        ["open", "returned"].includes(item.status)) ||
        (role === "manager" && item.status === "reviewed"))) ||
    (kind === "amendment" &&
      role === "manager" &&
      item.status === "submitted") ||
    (kind === "receipt" &&
      role === "manager" &&
      item.release_required &&
      !item.released_by);
  const action = async (command: string, extra: any = {}) => {
    const paths: Record<string, string> = {
      activity: `/activities/${item.id}/action`,
      input_request: `/input-requests/${item.id}/action`,
      nonconformity: `/nonconformities/${item.id}/action`,
      amendment: `/amendments/${item.id}/action`,
      registry: `/registry/${item.id}/decision`,
      receipt: `/receiving/${item.id}/release`,
      lot: `/lots/${item.id}/close`,
    };
    setBusy(true);
    setMessage("");
    try {
      const result = await api<Entity>(paths[kind], {
        version: item.version,
        action: command,
        reason,
        assignee_id: assigned || null,
        fields: { ...fields, evidence, acknowledge_rules: ack, ...extra },
      });
      onChange(result);
      setReason("");
      setMessage("ทำรายการเรียบร้อย");
      const history = await api<any[]>(`/audit/${kind}/${item.id}`);
      setAudit(history);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const upload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    try {
      const e = await api("/evidence?member_id=" + item.member_id, form);
      setEvidence((v) => [...v, e.id]);
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  const input = (name: string, label: string, value?: string) => (
    <label key={name}>
      {label}
      <input
        value={fields[name] ?? item[name] ?? value ?? ""}
        onChange={(e) =>
          setFields((f: any) => ({ ...f, [name]: e.target.value }))
        }
      />
    </label>
  );
  const button = (
    command: string,
    label: string,
    Icon = Check,
    extra: any = {},
  ) => (
    <button
      className={
        command === "return" || command === "reject" || command === "suspend"
          ? "secondary"
          : "primary"
      }
      disabled={busy}
      onClick={() => void action(command, extra)}
    >
      <Icon size={19} />
      {label}
    </button>
  );
  return (
    <section className="panel work-detail">
      <button className="text-button" onClick={onBack}>
        <ArrowLeft size={18} />
        กลับรายการงาน
      </button>
      <div className="detail-title">
        <div>
          <span className="eyebrow">
            {
              (
                {
                  activity: "กิจกรรมการผลิต",
                  input_request: "คำขอปัจจัย",
                  nonconformity: "ข้อบกพร่อง",
                  amendment: "คำขอแก้ไข",
                  registry: "ทะเบียนกลาง",
                  receipt: "รับผลผลิต",
                  lot: "ล็อตผลผลิต",
                } as any
              )[kind]
            }
          </span>
          <h2>
            {item.name ||
              item.fields?.item ||
              item.description ||
              item.code ||
              "รายละเอียดงาน"}
          </h2>
        </div>
        <span className="status-pill">
          {statuses[item.status] || item.status}
        </span>
      </div>
      <div className="detail-meta">
        <span>
          <UserRound size={16} />
          เจ้าของ:{" "}
          {workspace.members.find((m) => m.id === item.member_id)?.name ||
            "ทะเบียนส่วนกลาง"}
        </span>
        <span>
          ผู้บันทึก:{" "}
          {owner?.name ||
            item.recorded_by ||
            item.requested_by ||
            item.created_by ||
            "ไม่ได้ระบุผู้บันทึก"}
        </span>
        <span>
          ผู้รับงาน: {recipient?.name || item.assigned_to || "ไม่มีงานค้าง"}
        </span>
        <span>เวอร์ชัน {item.version}</span>
      </div>
      {kind === "activity" && (
        <>
          <div className="summary-grid">
            <span>
              แปลง / รอบ
              <strong>
                {item.plot.name} · {item.cycle.name}
              </strong>
            </span>
            <span>
              วันที่ทำ<strong>{dayLabel(item.context.activity_date)}</strong>
            </span>
            <span>
              กิจกรรม
              <strong>
                {activityLabel(
                  item.context.activity,
                  item.input_kind || item.registry_snapshot?.category,
                )}
              </strong>
            </span>
            <span>
              ปริมาณ
              <strong>
                {item.fields.quantity} {item.fields.unit}
              </strong>
            </span>
          </div>
          {item.registry_snapshot && (
            <details className="transcript">
              <summary>
                <ShieldCheck size={18} />
                ทะเบียนเวอร์ชันที่ใช้ ณ ตอนบันทึก
              </summary>
              <p>
                {item.registry_snapshot.name} · สูตร{" "}
                {item.registry_snapshot.formula} · เวอร์ชัน{" "}
                {item.registry_version}
              </p>
              <p>สถานะตอนบันทึก: {statuses[item.registry_snapshot.status]}</p>
            </details>
          )}
          <details className="transcript">
            <summary>ข้อความต้นฉบับและข้อมูลที่ AI เสนอ</summary>
            <p>{item.original_transcript || "เลือกหรือพิมพ์ข้อมูลเอง"}</p>
            {item.ai_proposal && (
              <p>
                รายการ {item.ai_proposal.item || "ยังไม่ทราบ"} · ปริมาณ{" "}
                {item.ai_proposal.quantity ?? "ยังไม่ทราบ"}{" "}
                {item.ai_proposal.unit || ""}
              </p>
            )}
          </details>
          {item.proposal_history?.length > 1 && (
            <details className="transcript">
              <summary>คำพูดแก้ไขแต่ละครั้ง</summary>
              {item.proposal_history.map((p: any, i: number) => (
                <p key={i}>
                  {i + 1}. {p.source.text} · เสนอ {p.fields.item || ""}{" "}
                  {p.fields.quantity ?? ""} {p.fields.unit || ""}
                </p>
              ))}
            </details>
          )}
          {item.rule_flags?.map((f: any) => (
            <div key={f.code} className="notice">
              {f.severity === "review" ? "ส่งเจ้าหน้าที่ตรวจ" : "ระงับธุรกรรม"}{" "}
              · {f.message}
            </div>
          ))}
          {item.return_reason && (
            <div className="notice">เหตุผลส่งกลับ: {item.return_reason}</div>
          )}
          <button
            className="text-button"
            onClick={async () => {
              try {
                setTrace(await api(`/activities/${item.id}/trace`));
              } catch (e) {
                setMessage((e as Error).message);
              }
            }}
          >
            <LinkIcon size={18} />
            ค้นล็อตที่เกี่ยวข้องกับกิจกรรมนี้
          </button>
        </>
      )}
      {(kind === "input_request" || kind === "registry") && (
        <div className="summary-grid">
          <span>
            สูตร / รายละเอียด
            <strong>{item.formula || "ยังไม่ได้ให้ข้อมูล"}</strong>
          </span>
          <span>
            แหล่งที่มา<strong>{item.source || "ยังไม่ได้ให้ข้อมูล"}</strong>
          </span>
          <span>
            วัตถุประสงค์
            <strong>{item.purpose || item.conditions || "ตามทะเบียน"}</strong>
          </span>
          <span>
            หน่วย<strong>{item.allowed_units.join(", ")}</strong>
          </span>
          <span>
            เริ่มใช้<strong>{item.valid_from || "ยังไม่กำหนด"}</strong>
          </span>
          <span>
            หมดอายุ<strong>{item.valid_until || "ไม่ได้กำหนด"}</strong>
          </span>
        </div>
      )}
      {kind === "nonconformity" && (
        <>
          <div className="notice">{item.description}</div>
          <p>
            ครบกำหนด {dayLabel(item.due_date)} ·{" "}
            {item.hold_produce ? "พักผลผลิตจนแก้ไขและปิดงาน" : "ติดตามการแก้ไข"}
          </p>
        </>
      )}
      {kind === "receipt" && (
        <>
          <p>
            เกษตรกรแจ้ง {item.reported_quantity} {item.reported_unit} ·
            ชั่งรับจริง {item.actual_weight_kg} กิโลกรัม
          </p>
          {(item.current_hold_reasons || item.hold_reasons || []).map(
            (s: string) => (
              <div className="notice" key={s}>
                {s}
              </div>
            ),
          )}
          {item.release_required && !item.released_by && (
            <div className="notice">
              รอผู้จัดการพิจารณาปลดพักหลังครบเงื่อนไข
            </div>
          )}
        </>
      )}
      {kind === "amendment" && (
        <>
          <p>
            ขอแก้เป็น {item.fields.quantity} {item.fields.unit} ·{" "}
            {item.fields.item}
          </p>
          <div className="notice">
            {item.reason} · ข้อมูลอนุมัติเดิมจะไม่ถูกเขียนทับ
          </div>
        </>
      )}
      {!!item.evidence?.length && (
        <div className="evidence-links">
          <h3>หลักฐาน</h3>
          {item.evidence.map((id: string, i: number) => (
            <a
              key={id}
              className="button secondary"
              href={"/api/evidence/" + id}
              target="_blank"
              rel="noreferrer"
            >
              <LinkIcon size={17} />
              หลักฐาน {i + 1}
            </a>
          ))}
        </div>
      )}
      {kind === "input_request" &&
        item.status === "needs_info" &&
        ["farmer", "extension"].includes(role) && (
          <div className="form-grid spaced">
            {input("formula", "สูตรหรือส่วนประกอบ")}
            {input("source", "แหล่งที่มา")}
            {input("purpose", "ใช้เพื่ออะไร")}
          </div>
        )}
      {(kind === "registry" ||
        (kind === "input_request" &&
          ["submitted", "pending"].includes(item.status))) &&
        role === "manager" && (
          <div className="form-grid spaced">
            {kind === "registry" && (
              <>
                {input("formula", "แก้รายละเอียดสูตร")}
                {input("source", "แก้แหล่งที่มา")}
              </>
            )}
            {input("valid_from", "วันเริ่มอนุมัติ", workspace.today)}
            {input("valid_until", "วันหมดอายุ (ถ้ามี)", "")}
            {input("conditions", "เงื่อนไขการใช้", "")}
            <label>
              ขอบเขตพืช
              <select
                value={scope.crops?.length === 1 ? scope.crops[0] : "all"}
                onChange={(e) =>
                  setFields((f: any) => ({
                    ...f,
                    scope: {
                      ...scope,
                      crops:
                        e.target.value === "all"
                          ? ["ถั่วเหลือง", "ข้าวหอมมะลิ"]
                          : [e.target.value],
                    },
                  }))
                }
              >
                <option value="all">ถั่วเหลือง / ข้าวหอมมะลิ</option>
                <option>ถั่วเหลือง</option>
                <option>ข้าวหอมมะลิ</option>
              </select>
            </label>
            <label>
              ขอบเขตสถานะ
              <select
                value={
                  scope.standards?.length === 1 ? scope.standards[0] : "all"
                }
                onChange={(e) =>
                  setFields((f: any) => ({
                    ...f,
                    scope: {
                      ...scope,
                      standards:
                        e.target.value === "all"
                          ? ["Organic", "T1", "T2"]
                          : [e.target.value],
                    },
                  }))
                }
              >
                <option value="all">Organic / T1 / T2</option>
                <option>Organic</option>
                <option>T1</option>
                <option>T2</option>
              </select>
            </label>
            {kind === "input_request" && (
              <label className="wide">
                เชื่อมกับรายการเดิม หากเป็นรายการซ้ำ
                <select
                  value={fields.registry_id || ""}
                  onChange={(e) =>
                    setFields((f: any) => ({
                      ...f,
                      registry_id: e.target.value || null,
                    }))
                  }
                >
                  <option value="">สร้างรายการใหม่จากคำขอนี้</option>
                  {registry
                    .filter(
                      (r) =>
                        r.category === item.category && r.status === "approved",
                    )
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} · {r.name} · {r.formula}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
        )}
      {kind === "activity" &&
        role === "manager" &&
        canReviewActivity &&
        item.rule_flags?.length > 0 &&
        item.status === "inspected" && (
          <label className="checkbox">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />
            ตรวจข้อแจ้งเตือนทั้งหมดแล้ว และจะบันทึกเหตุผลประกอบ
          </label>
        )}
      {((kind === "nonconformity" &&
        item.assignee_id === workspace.user.id &&
        ["open", "returned"].includes(item.status)) ||
        (kind === "input_request" &&
          item.status === "needs_info" &&
          ["farmer", "extension"].includes(role))) && (
        <>
          <label className="button secondary upload spaced">
            <Upload size={18} />
            แนบหลักฐานเพิ่มเติม
            <input
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              onChange={(e) => {
                if (e.target.files?.[0]) void upload(e.target.files[0]);
              }}
            />
          </label>
          <small>เลือกไว้ {evidence.length} ไฟล์</small>
        </>
      )}
      {canWrite && (
        <label className="spaced">
          เหตุผล / ผลตรวจ / รายละเอียด
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="ระบุเหตุผลที่ตรวจย้อนหลังได้"
            maxLength={2000}
          />
        </label>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <div className="action-row">
        {canReviewActivity && (
          <>
            {button(
              role === "extension"
                ? "complete"
                : role === "inspector"
                  ? "inspect"
                  : "approve",
              role === "extension"
                ? "ตรวจความครบและส่งผู้ตรวจ"
                : role === "inspector"
                  ? "ยืนยันผลตรวจและส่งผู้จัดการ"
                  : "อนุมัติภายใน",
              ClipboardCheck,
            )}
            {button("return", "ส่งกลับแก้ไข", RotateCcw)}
          </>
        )}
        {kind === "input_request" &&
          role === "manager" &&
          ["submitted", "pending"].includes(item.status) && (
            <>
              {button("needs_info", "ขอข้อมูลเพิ่ม", RotateCcw)}
              {button("review", "อยู่ระหว่างพิจารณา", ClipboardCheck)}
              {button("approve", "อนุมัติและเชื่อมทะเบียน", Check)}
              {button("reject", "ไม่อนุมัติ", RotateCcw)}
            </>
          )}
        {kind === "input_request" &&
          item.status === "needs_info" &&
          ["farmer", "extension"].includes(role) &&
          button("reply", "ส่งข้อมูลเพิ่มเติม", Send)}
        {kind === "nonconformity" &&
          item.assignee_id === workspace.user.id &&
          ["open", "returned"].includes(item.status) &&
          button("submit_evidence", "ส่งหลักฐานแก้ไข", Send)}
        {canReviewNC && (
          <>
            {button("review", "ทบทวนหลักฐานและส่งผู้จัดการ", ClipboardCheck)}
            {button("return", "ส่งกลับแก้ไข", RotateCcw)}
          </>
        )}
        {kind === "nonconformity" &&
          role === "manager" &&
          item.status === "reviewed" && (
            <>
              {button("close", "ปิดข้อบกพร่อง", Check)}
              {button("return", "ส่งกลับแก้ไข", RotateCcw)}
            </>
          )}
        {kind === "amendment" &&
          role === "manager" &&
          item.status === "submitted" && (
            <>
              {button("approve", "อนุญาตเปิดเวอร์ชันแก้ไข", Check)}
              {button("reject", "ไม่อนุญาต", RotateCcw)}
            </>
          )}
        {kind === "receipt" &&
          role === "manager" &&
          item.release_required &&
          !item.released_by &&
          button("release", "ตรวจเงื่อนไขและปลดพัก", ShieldCheck)}
        {kind === "registry" && role === "manager" && (
          <>
            {button("edit", "บันทึกเวอร์ชันทะเบียน", Check)}
            {button("approve", "อนุมัติ", Check)}
            {button("needs_info", "ขอข้อมูลเพิ่ม", RotateCcw)}
            {button("reject", "ไม่อนุมัติ", RotateCcw)}
            {button("suspend", "ระงับใช้", RotateCcw)}
          </>
        )}
      </div>
      {canReassign && (
        <div className="reassign">
          <label>
            เปลี่ยนผู้รับผิดชอบ
            <select
              value={assigned}
              onChange={(e) => setAssigned(e.target.value)}
            >
              <option value="">เลือกผู้รับงาน</option>
              {workspace.people
                .filter(
                  (u) =>
                    u.role ===
                      (
                        {
                          submitted: "extension",
                          extension_reviewed: "inspector",
                          inspected: "manager",
                        } as any
                      )[item.status] && u.areas.includes(item.area_id),
                )
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </label>
          <button
            className="secondary"
            disabled={!assigned || busy}
            onClick={() => void action("reassign")}
          >
            <UserRound size={18} />
            มอบหมายใหม่
          </button>
        </div>
      )}
      {trace && <TraceView trace={trace} />}
      <h3 className="spaced">ประวัติการดำเนินการ</h3>
      <ol className="timeline">
        {audit.map((e) => (
          <li key={e.id}>
            <strong>
              {workspace.people.find((u) => u.id === e.actor_id)?.name ||
                e.actor_id}{" "}
              · {e.event}
            </strong>
            <span>
              {e.reason || "เปลี่ยนสถานะงาน"} ·{" "}
              {new Date(e.created_at).toLocaleString("th-TH", {
                timeZone: "Asia/Bangkok",
              })}
            </span>
            <details>
              <summary>ดูค่าเดิมและค่าใหม่</summary>
              <pre>
                {JSON.stringify({ เดิม: e.before, ใหม่: e.after }, null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}
