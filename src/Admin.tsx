import React, { useEffect, useState } from "react";
import {
  Users,
  MapPin,
  Leaf,
  Copy,
  Plus,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { api, Entity, roleNames, Workspace, User } from "./client";

export default function Admin({
  workspace,
  refresh,
}: {
  workspace: Workspace;
  refresh: () => void;
}) {
  const [tab, setTab] = useState(workspace.user.is_admin ? "areas" : "members");
  const [accounts, setAccounts] = useState<Entity[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [activation, setActivation] = useState("");
  const [form, setForm] = useState<Record<string, string>>({
    standard: "T1",
    starts_on: workspace.today,
    ends_on: workspace.today.slice(0, 4) + "-12-31",
    role: "farmer",
    category: "seed",
    unit: "กิโลกรัม",
  });
  const admin = workspace.user.is_admin;
  const load = () => {
    if (admin)
      void api<Entity[]>("/admin/accounts")
        .then(setAccounts)
        .catch((e) => setError(e.message));
  };
  useEffect(load, []);
  const tabs: [string, string, LucideIcon][] = [
    ["areas", "พื้นที่", MapPin],
    ["members", "สมาชิก", Users],
    ["plots", "แปลงและรอบปลูก", Leaf],
    ["registry", "ปัจจัยและจุดรับ", Leaf],
    ...(admin
      ? [
          ["accounts", "บัญชีผู้ใช้", ShieldCheck] as [
            string,
            string,
            LucideIcon,
          ],
        ]
      : []),
  ];
  const field = (
    key: string,
    label: string,
    type = "text",
    required = true,
  ) => (
    <label>
      {label}
      <input
        name={key}
        type={type}
        required={required}
        value={form[key] || ""}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        maxLength={type === "text" ? 150 : undefined}
        min={type === "number" ? 0 : undefined}
        step={type === "number" ? "any" : undefined}
      />
    </label>
  );
  const select = (
    key: string,
    label: string,
    options: { id: string; name?: string }[],
  ) => (
    <label>
      {label}
      <select
        required
        value={form[key] || ""}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      >
        <option value="">เลือก{label}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setActivation("");
    try {
      let body: Record<string, unknown> = {};
      if (tab === "areas") body = { name: form.name };
      if (tab === "members")
        body = { name: form.name, code: form.code, area_id: form.area_id };
      if (tab === "plots")
        body = {
          member_id: form.member_id,
          name: form.name,
          area: Number(form.area),
          crop: form.crop,
          standard: form.standard,
          cycle_name: form.cycle_name,
          starts_on: form.starts_on,
          ends_on: form.ends_on,
          expected_yield_kg: Number(form.expected_yield_kg || 0),
          standard_reason: form.standard_reason || "",
        };
      if (tab === "registry")
        body = {
          name: form.name,
          code: form.code,
          category: form.category,
          formula: form.formula || "",
          source: form.source,
          allowed_units: [form.unit],
        };
      if (tab === "accounts")
        body = {
          email: form.email,
          name: form.name,
          role: form.role,
          areas: form.role === "technical" ? [] : [form.area_id],
          member_id: form.role === "farmer" ? form.member_id : null,
        };
      const result = await api("/admin/" + tab, body);
      if (result.activation_path)
        setActivation(location.origin + result.activation_path);
      setNotice(
        tab === "registry"
          ? "เพิ่มแล้ว กรุณาพิจารณาอนุมัติในทะเบียนกลางก่อนเลือกใช้"
          : "บันทึกเรียบร้อย",
      );
      refresh();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const reissue = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await api("/admin/accounts/" + id + "/activation", {});
      setActivation(location.origin + r.activation_path);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="intro">
        <h1>ตั้งค่าข้อมูลจริง</h1>
        <p>เริ่มจากพื้นที่ สมาชิก และแปลง แล้วเปิดบัญชีให้ทีมใช้งาน</p>
      </div>
      <nav className="setup-tabs" aria-label="ประเภทข้อมูล">
        {tabs
          .filter(([id]) => admin || id !== "areas")
          .map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              className={tab === id ? "primary" : "secondary"}
              onClick={() => {
                setTab(id);
                setError("");
                setNotice("");
                setActivation("");
                setForm((f) => ({ ...f, name: "", code: "" }));
              }}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
      </nav>
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {activation && (
        <section className="panel invitation-panel">
          <h2>ลิงก์เปิดใช้งานบัญชี</h2>
          <p>
            ส่งให้เจ้าของบัญชีผ่านช่องทางส่วนตัว ใช้ได้ครั้งเดียวภายใน 72
            ชั่วโมง ผู้ดูแลจะไม่เห็นรหัสผ่านที่ผู้ใช้ตั้ง
          </p>
          <label>
            ลิงก์ส่วนตัว
            <input readOnly value={activation} />
          </label>
          <button
            className="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(activation)
                .then(() => setNotice("คัดลอกลิงก์แล้ว"))
                .catch(() =>
                  setNotice("เลือกและคัดลอกข้อความในช่องลิงก์ได้เลย"),
                )
            }
          >
            <Copy size={18} />
            คัดลอกลิงก์
          </button>
        </section>
      )}
      <section className="panel">
        <h2>
          <Plus size={22} />
          เพิ่ม{tabs.find(([id]) => id === tab)?.[1]}
        </h2>
        <form className="setup-form" onSubmit={submit} aria-busy={busy}>
          {field("name", tab === "accounts" ? "ชื่อที่แสดง" : "ชื่อ")}
          {tab === "members" && (
            <>
              {field("code", "รหัสสมาชิก (ตัวอักษรอังกฤษหรือตัวเลข)")}
              {select("area_id", "พื้นที่", workspace.areas || [])}
            </>
          )}
          {tab === "plots" && (
            <>
              {select("member_id", "สมาชิก", workspace.members)}
              {field("area", "พื้นที่แปลง (ไร่)", "number")}
              {field("crop", "พืชที่ปลูก")}
              {field("cycle_name", "ชื่อรอบปลูก")}
              {field("starts_on", "วันเริ่มรอบ", "date")}
              {field("ends_on", "วันสิ้นสุดรอบ", "date")}
              {field(
                "expected_yield_kg",
                "ผลผลิตประมาณการ (กิโลกรัม)",
                "number",
                false,
              )}
              {select("standard", "สถานะแปลง", [
                { id: "T1", name: "T1 ระยะปรับเปลี่ยนปีที่ 1" },
                { id: "T2", name: "T2 ระยะปรับเปลี่ยนปีที่ 2" },
                { id: "Organic", name: "Organic มีหลักฐานสถานะแปลง" },
              ])}
              {form.standard === "Organic" &&
                field("standard_reason", "อ้างอิงหลักฐานสถานะแปลง")}
            </>
          )}
          {tab === "registry" && (
            <>
              {field("code", "รหัสทะเบียน")}
              {select("category", "ประเภท", [
                { id: "seed", name: "เมล็ดพันธุ์" },
                { id: "fertilizer", name: "ปุ๋ย" },
                { id: "ferment", name: "น้ำหมัก" },
                { id: "other", name: "ปัจจัยอื่น" },
                { id: "receiving_point", name: "จุดรับผลผลิต" },
              ])}
              {field("source", "แหล่งที่มา")}
              {field("formula", "ส่วนประกอบ / รายละเอียด", "text", false)}
              {select(
                "unit",
                "หน่วย",
                ["กิโลกรัม", "กรัม", "ตัน", "ลิตร", "มิลลิลิตร"].map((v) => ({
                  id: v,
                  name: v,
                })),
              )}
            </>
          )}
          {tab === "accounts" && (
            <>
              {field("email", "อีเมล", "email")}
              {select(
                "role",
                "บทบาท",
                Object.entries(roleNames).map(([id, name]) => ({ id, name })),
              )}
              {form.role !== "technical" &&
                select("area_id", "พื้นที่รับผิดชอบ", workspace.areas || [])}
              {form.role === "farmer" &&
                select(
                  "member_id",
                  "สมาชิก",
                  workspace.members.filter(
                    (m) => !form.area_id || m.area_id === form.area_id,
                  ),
                )}
              <p className="field-help">
                กำหนดบทบาทตามหน้าที่จริง
                บัญชีใหม่จะใช้งานได้หลังเจ้าของตั้งรหัสผ่าน
              </p>
            </>
          )}
          <div className="setup-submit">
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "กำลังบันทึก…" : "บันทึก"}
            </button>
          </div>
        </form>
      </section>
      {tab === "areas" && (
        <section className="panel">
          <h2>พื้นที่ที่มีอยู่</h2>
          {workspace.areas?.map((a) => (
            <p key={a.id}>{a.name}</p>
          ))}
        </section>
      )}
      {tab === "accounts" && (
        <section className="panel">
          <h2>บัญชีผู้ใช้</h2>
          <div className="account-list">
            {accounts.map((a) => (
              <article key={a.id}>
                <div>
                  <strong>{a.name}</strong>
                  <p>
                    {a.email} · {roleNames[a.role]}
                  </p>
                  <span>
                    {a.active
                      ? a.activated
                        ? "เปิดใช้งานแล้ว"
                        : "รอตั้งรหัสผ่าน"
                      : "ปิดใช้งาน"}
                  </span>
                </div>
                {a.id !== workspace.user.id && (
                  <div className="action-row">
                    <button
                      className="secondary"
                      disabled={busy || !a.active}
                      onClick={() => void reissue(a.id)}
                    >
                      ออกลิงก์ตั้งรหัสผ่าน
                    </button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await api("/admin/accounts/" + a.id + "/status", {
                            active: !a.active,
                          });
                          load();
                        } catch (e) {
                          setError((e as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {a.active ? "ปิดใช้งานบัญชี" : "เปิดใช้งานบัญชี"}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export function AccountSecurity({ user }: { user: User }) {
  const [proof, setProof] = useState("");
  const [mfa, setMfa] = useState<{
    secret: string;
    qr_data_url: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState<string[]>([]);
  const [mfaMessage, setMfaMessage] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [old, setOld] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <section className="panel auth-card account-security mfa-panel">
        <h1>ความปลอดภัยของบัญชี</h1>
        <h2>ยืนยันตัวตนสองขั้นตอน</h2>
        {user.mfa_enabled ? (
          <p>เปิดใช้งานแล้ว ใช้รหัสจากแอปยืนยันตัวตนเมื่อเข้าสู่ระบบ</p>
        ) : (
          <>
            <p>
              {user.is_admin
                ? "ผู้ดูแลต้องตั้งค่าส่วนนี้ก่อนเพิ่มบัญชีหรือพื้นที่"
                : "เพิ่มการป้องกันด้วยแอปยืนยันตัวตน เช่น Google Authenticator หรือ Microsoft Authenticator"}
            </p>
            {!mfa && !recovery.length && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setMfaBusy(true);
                  setMfaMessage("");
                  try {
                    setMfa(await api("/auth/mfa/setup", { password: proof }));
                    setProof("");
                  } catch (e) {
                    setMfaMessage((e as Error).message);
                  } finally {
                    setMfaBusy(false);
                  }
                }}
              >
                <label>
                  ยืนยันรหัสผ่านปัจจุบัน
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                    value={proof}
                    onChange={(e) => setProof(e.target.value)}
                  />
                </label>
                <button type="submit" className="primary" disabled={mfaBusy}>
                  {mfaBusy ? "กำลังเตรียม…" : "เริ่มตั้งค่าสองขั้นตอน"}
                </button>
              </form>
            )}
            {mfa && (
              <>
                <p>
                  เปิดแอปยืนยันตัวตน แล้วสแกน QR นี้ หรือเพิ่มกุญแจด้วยตัวเอง
                  เก็บกุญแจนี้เป็นความลับ
                </p>
                <img
                  className="mfa-qr"
                  src={mfa.qr_data_url}
                  alt="QR สำหรับเพิ่มบัญชีในแอปยืนยันตัวตน"
                  width={240}
                  height={240}
                />
                <label>
                  กุญแจสำหรับเพิ่มด้วยตัวเอง
                  <input readOnly value={mfa.secret} />
                </label>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setMfaBusy(true);
                    try {
                      const r = await api("/auth/mfa/confirm", { code });
                      setRecovery(r.recovery_codes);
                      setMfa(null);
                      setCode("");
                      setMfaMessage("");
                    } catch (e) {
                      setMfaMessage((e as Error).message);
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                >
                  <label>
                    รหัส 6 หลักจากแอป
                    <input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                  <button className="primary" disabled={mfaBusy}>
                    ยืนยันเปิดใช้งาน
                  </button>
                </form>
              </>
            )}
          </>
        )}
        {!!recovery.length && (
          <>
            <h2>เก็บรหัสกู้คืนของคุณ</h2>
            <p>
              แสดงครั้งเดียว
              แต่ละรหัสใช้ได้หนึ่งครั้งเมื่อเข้าแอปยืนยันตัวตนไม่ได้
              เก็บไว้ในที่ปลอดภัยก่อนออกจากหน้านี้
            </p>
            <pre className="recovery-codes">{recovery.join("\n")}</pre>
            <button className="primary" onClick={() => location.reload()}>
              เก็บรหัสแล้ว ไปพื้นที่ทำงาน
            </button>
          </>
        )}
        {mfaMessage && <p role="alert">{mfaMessage}</p>}
      </section>
      <section className="panel auth-card account-security">
        <h2>เปลี่ยนรหัสผ่าน</h2>
        <p>เปลี่ยนแล้วระบบจะออกจากบัญชีนี้บนอุปกรณ์อื่นทั้งหมด</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (password !== confirm) {
              setMessage("รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน");
              return;
            }
            setBusy(true);
            try {
              await api("/auth/change-password", {
                current_password: old,
                password,
              });
              setOld("");
              setPassword("");
              setConfirm("");
              setMessage("เปลี่ยนรหัสผ่านแล้ว");
            } catch (e) {
              setMessage((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            รหัสผ่านปัจจุบัน
            <input
              type="password"
              autoComplete="current-password"
              required
              value={old}
              onChange={(e) => setOld(e.target.value)}
              maxLength={128}
            />
          </label>
          <label>
            รหัสใหม่ ตัวเลข 6 หลัก
            <input
              type="password"
              autoComplete="new-password"
              required
              inputMode="numeric"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            พิมพ์รหัส 6 หลักอีกครั้ง
            <input
              type="password"
              autoComplete="new-password"
              required
              inputMode="numeric"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          {message && <p role="status">{message}</p>}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "กำลังบันทึก…" : "เปลี่ยนรหัสผ่าน"}
          </button>
        </form>
      </section>
    </>
  );
}
