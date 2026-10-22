import React, { useEffect, useState } from "react";
import { RefreshCw, ShieldCheck, Activity } from "lucide-react";
import { api } from "./client";

export default function SystemStatus() {
  const [health, setHealth] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      setHealth(await api("/health"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  const labels: Record<string, string> = {
    ready: "พร้อมใช้งาน",
    unverified: "ตั้งค่าแล้ว รอยืนยันเมื่อมีคำขอ",
    unconfigured: "ยังไม่ได้ตั้งค่า",
    error: "เชื่อมต่อไม่สำเร็จ",
    loading: "กำลังเตรียมระบบ",
  };
  return (
    <main className="system-status">
      <div className="intro">
        <h1>
          <Activity aria-hidden="true" size={30} />
          สถานะระบบ
        </h1>
        <p>
          ตรวจบริการเสียงและบริการจัดข้อมูล โดยไม่เข้าถึงข้อมูลส่วนตัวของสมาชิก
        </p>
      </div>
      <button
        className="secondary"
        disabled={busy}
        onClick={() => void refresh()}
      >
        <RefreshCw size={19} />
        {busy ? "กำลังตรวจ…" : "ตรวจสถานะอีกครั้ง"}
      </button>
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      {health && (
        <div className="system-grid">
          {[
            ["asr", "ถอดเสียง"],
            ["text", "จัดข้อมูลจากข้อความ"],
          ].map(([id, name]) => {
            const service = health[id] || {};
            return (
              <section className="panel" key={id}>
                <h2>{name}</h2>
                <p className="system-state">
                  {labels[service.status] || "ยังไม่ทราบสถานะ"}
                </p>
                <dl>
                  <dt>ผู้ให้บริการ</dt>
                  <dd>{service.provider || "Typhoon API"}</dd>
                  <dt>โมเดล</dt>
                  <dd>{service.model_id || "—"}</dd>
                  <dt>คำขอในรอบการทำงานนี้</dt>
                  <dd>{service.runtime?.requests_total || 0}</dd>
                  <dt>กำลังประมวลผล</dt>
                  <dd>{service.runtime?.active_requests || 0}</dd>
                  <dt>คำขอสำเร็จ</dt>
                  <dd>{service.runtime?.successes_total || 0}</dd>
                </dl>
              </section>
            );
          })}
        </div>
      )}
      <section className="panel">
        <h2>
          <ShieldCheck size={22} />
          ขอบเขตข้อมูลสถานะ
        </h2>
        <p>
          จำนวนคำขอเป็นของ server instance ที่ตอบครั้งนี้
          อาจเริ่มนับใหม่เมื่อระบบเปิด instance ใหม่
          จึงไม่ใช่ยอดรวมทุกคำขอขององค์กร
        </p>
        <p>สถิตินี้ไม่เก็บข้อความ เสียง รหัสผ่าน หรือคีย์ API</p>
      </section>
    </main>
  );
}
