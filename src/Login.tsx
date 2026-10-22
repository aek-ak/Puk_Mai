import React, { useState } from "react";
import {
  Sprout,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { api, User } from "./client";

export default function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [activation] = useState(() => {
    const token =
      new URLSearchParams(location.hash.slice(1)).get("activate") || "";
    if (token) history.replaceState({}, "", "/login");
    return token;
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (activation && password !== confirmation) {
      setError("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
      return;
    }
    setBusy(true);
    try {
      const result = await api(
        activation ? "/auth/activate" : "/auth/login",
        activation
          ? { token: activation, password }
          : { email, password, code },
      );
      setPassword("");
      setConfirmation("");
      setCode("");
      if (result.requires_login) {
        location.assign("/login");
        return;
      }
      onLogin(result.user);
    } catch (e) {
      setError((e as Error).message);
      if ((e as Error).message.includes("แอปยืนยัน")) setNeedCode(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-page">
      <a className="skip-link" href="#login-form">
        ข้ามไปแบบฟอร์มเข้าสู่ระบบ
      </a>
      <header className="auth-brand">
        <span className="brand-mark">
          <Sprout aria-hidden="true" size={32} />
        </span>
        <div>
          <strong>ผักไหมบันทึก</strong>
          <span>สมุดของคนปลูก เชื่อมถึงคนดูแล</span>
        </div>
      </header>
      <div className="auth-layout">
        <section className="auth-story" aria-labelledby="auth-title">
          <span className="auth-kicker">
            <span className="status-dot" /> พื้นที่ทำงานของชุมชน
          </span>
          <h1 id="auth-title">
            ทุกงานในแปลง
            <br />
            เก็บไว้ในที่เดียว
          </h1>
          <p>
            บันทึกสิ่งที่ทำ ติดตามผลผลิต
            <br />
            เชื่อมงานถึงทีมดูแลของคุณ
          </p>
          <div className="auth-steps" aria-label="ขั้นตอนการใช้งาน">
            <span>
              01 <b>เข้าสู่ระบบ</b>
            </span>
            <span>
              02 <b>บันทึกงานของคุณ</b>
            </span>
            <span>
              03 <b>ส่งให้ทีมดูแล</b>
            </span>
          </div>
          <div className="auth-note">
            <ShieldCheck aria-hidden="true" size={25} />
            <span>
              ข้อมูลแสดงตามสิทธิ์ของบัญชี
              <br />
              คุณจะเห็นเฉพาะงานที่ได้รับอนุญาต
            </span>
          </div>
        </section>
        <section className="auth-card" aria-labelledby="login-heading">
          <span className="auth-lock">
            <LockKeyhole aria-hidden="true" size={25} />
          </span>
          <h2 id="login-heading">
            {activation ? "ตั้งรหัสผ่านของคุณ" : "เข้าสู่ระบบ"}
          </h2>
          <p>
            {activation
              ? "เปิดใช้งานบัญชีที่ผู้ดูแลเชิญไว้ ลิงก์นี้ใช้ได้ครั้งเดียว"
              : "ใช้อีเมลและรหัสตัวเลข 6 หลักที่คุณตั้งไว้"}
          </p>
          <form id="login-form" onSubmit={submit} aria-busy={busy}>
            {!activation && (
              <label htmlFor="login-email">
                อีเมล
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                />
              </label>
            )}
            <label htmlFor="login-password">
              {activation ? "รหัสใหม่ ตัวเลข 6 หลัก" : "รหัสเข้าสู่ระบบ"}
            </label>
            <div className="password-control">
              <input
                id="login-password"
                type={show ? "text" : "password"}
                autoComplete={activation ? "new-password" : "current-password"}
                inputMode="numeric"
                required
                minLength={activation ? 6 : 1}
                maxLength={activation ? 6 : 128}
                pattern={activation ? "[0-9]{6}" : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                aria-describedby={activation ? "password-help" : undefined}
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                aria-pressed={show}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={23} /> : <Eye size={23} />}
              </button>
            </div>
            {activation && (
              <>
                <p className="field-help" id="password-help">
                  ใช้ตัวเลข 0–9 ให้ครบ 6 หลัก สามารถวางรหัสจากแอปจัดการรหัสผ่านได้
                </p>
                <label htmlFor="login-confirm">
                  พิมพ์รหัส 6 หลักอีกครั้ง
                  <input
                    id="login-confirm"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    required
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    disabled={busy}
                  />
                </label>
              </>
            )}
            {!activation && needCode && (
              <label htmlFor="login-code">
                รหัสจากแอปยืนยันตัวตน หรือรหัสกู้คืน
                <input
                  id="login-code"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  maxLength={40}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={busy}
                />
              </label>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            <button
              type="submit"
              className="primary auth-submit"
              disabled={busy}
            >
              {busy
                ? "กำลังตรวจสอบ…"
                : activation
                  ? "เปิดใช้งานบัญชี"
                  : "เข้าสู่ระบบ"}
              <ArrowRight aria-hidden="true" size={21} />
            </button>
          </form>
          <div className="auth-support">
            <strong>ยังไม่มีบัญชี หรือลืมรหัสผ่าน?</strong>
            <p>
              ติดต่อผู้ดูแลกลุ่มเพื่อรับลิงก์เปิดใช้งานบัญชี
              ระบบจะกำหนดบทบาทให้ตามหน้าที่ของคุณ
            </p>
          </div>
        </section>
      </div>
      <footer className="auth-footer">
        ผักไหมบันทึก · จากแปลงของคุณ ถึงทีมที่ดูแล
      </footer>
    </main>
  );
}
