import React, { useEffect, useState } from "react";
import {
  Sprout,
  Home,
  ClipboardList,
  Users,
  Leaf,
  Package,
  FileDown,
  Star,
  History,
  RotateCcw,
  LogOut,
  Bell,
  FlaskConical,
  Settings,
  ShieldCheck,
  Plus,
  ArrowLeft,
} from "lucide-react";
import { api, ApiError, roleNames, User, Workspace, Entity } from "./client";
import { loadLocal, saveLocal } from "./offline";
import Farmer from "./Farmer";
import Staff from "./Staff";
import WorkDetail from "./WorkDetail";
import LegacyApp from "./LegacyApp";
import "./ics.css";

function DemoLogin({ onLogin }: { onLogin: (user: User) => void }) {
  const [accounts, setAccounts] = useState<User[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api("/auth/demo-accounts")
      .then((r) => setAccounts(r.accounts))
      .catch(() =>
        setMessage(
          "โหมดใช้งานจริงยังไม่ได้ตั้งค่าผู้ให้บริการเข้าสู่ระบบ หรือ backend ยังไม่พร้อม",
        ),
      );
  }, []);
  const choose = async (u: User) => {
    setBusy(true);
    try {
      const r = await api("/auth/demo-login", { user_id: u.id });
      onLogin(r.user);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="demo-login">
      <header>
        <span className="brand-mark">
          <Sprout size={30} />
        </span>
        <div>
          <h1>ผักไหมบันทึก</h1>
          <p>สมุดของคนปลูก เชื่อมถึงคนดูแล</p>
        </div>
      </header>
      <section className="demo-intro">
        <span className="demo-badge">โหมดสาธิต · ข้อมูลสมมุติ</span>
        <h2>วันนี้เข้ามาในบทบาทไหน</h2>
        <p>เลือกบัญชีเพื่อทดลอง สิทธิ์ของแต่ละบทบาทตรวจที่เซิร์ฟเวอร์</p>
      </section>
      {message && (
        <div className="notice" role="alert">
          {message}
        </div>
      )}
      <div className="demo-accounts">
        {accounts.map((u) => (
          <button
            className={"demo-account role-" + u.role}
            key={u.id}
            disabled={busy}
            onClick={() => void choose(u)}
          >
            <span className="avatar">
              {u.role === "farmer" ? "ก" : u.role === "manager" ? "ผ" : "จ"}
            </span>
            <div>
              <strong>{u.name}</strong>
              <span>
                {roleNames[u.role]}{" "}
                {u.areas.length ? "· " + u.areas.join(", ") : ""}
              </span>
            </div>
            <ShieldCheck size={20} />
          </button>
        ))}
      </div>
      <p className="demo-footnote">
        ไม่มีการสมัครสมาชิกจริง การอนุมัติในต้นแบบนี้เป็นการอนุมัติภายใน
        ไม่ใช่การรับรองภายนอก
      </p>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null),
    [workspace, setWorkspace] = useState<Workspace | null>(null),
    [loading, setLoading] = useState(true),
    [switching, setSwitching] = useState(location.pathname === "/demo"),
    [view, setView] = useState(location.pathname.slice(1) || "home"),
    [notifications, setNotifications] = useState<Entity[]>([]),
    [selected, setSelected] = useState<Entity | null>(null),
    [message, setMessage] = useState("");
  const refresh = async (u = user) => {
    if (!u) return;
    try {
      const [w, n] = await Promise.all([
        api<Workspace>("/workspace"),
        api<Entity[]>("/notifications"),
      ]);
      setWorkspace(w);
      setNotifications(n);
      await saveLocal("workspace:" + u.id, w);
      await saveLocal("last-user", u);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUser(null);
        setWorkspace(null);
      } else {
        const cached = await loadLocal<Workspace>("workspace:" + u.id);
        if (cached) {
          setWorkspace(cached);
          setMessage(
            "ออฟไลน์ · แสดงข้อมูลที่เก็บไว้ล่าสุด ต้องตรวจสถานะจริงเมื่อส่งงาน",
          );
        }
      }
    }
  };
  useEffect(() => {
    api("/me")
      .then(async (r) => {
        setUser(r.user);
        await refresh(r.user);
        if (!["farmer", "technical"].includes(r.user.role) && view === "home")
          setView("tasks");
      })
      .catch(async () => {
        if (!navigator.onLine) {
          const old = await loadLocal<User>("last-user");
          if (old) {
            setUser(old);
            const w = await loadLocal<Workspace>("workspace:" + old.id);
            if (w) setWorkspace(w);
          }
        }
      })
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => void refresh(), 15000);
    return () => clearInterval(timer);
  }, [user?.id]);
  const login = async (u: User) => {
    setUser(u);
    setSwitching(false);
    setLoading(true);
    await refresh(u);
    setView(
      u.role === "farmer" ? "home" : u.role === "technical" ? "dev" : "tasks",
    );
    history.replaceState({}, "", "/");
    setLoading(false);
  };
  const navigate = (v: string) => {
    setSelected(null);
    setView(v);
    history.replaceState(
      {},
      "",
      v === "dev" ? "/dev" : v === "home" ? "/" : "/" + v,
    );
    void refresh();
  };
  if (loading)
    return (
      <div className="initial-loading">
        <Sprout size={45} />
        <p>กำลังเปิดพื้นที่ทำงาน…</p>
      </div>
    );
  if (!user || switching) return <DemoLogin onLogin={(u) => void login(u)} />;
  if (!workspace)
    return (
      <section className="panel">
        <p>ยังเปิดข้อมูลพื้นที่ทำงานไม่ได้</p>
        <button onClick={() => void refresh()}>ลองอีกครั้ง</button>
        <button onClick={() => setSwitching(true)}>เลือกบัญชีใหม่</button>
      </section>
    );
  const farm = user.role === "farmer",
    technical = user.role === "technical";
  const farmerMenu = [
    ["home", "หน้าแรก", Home],
    ["record", "บันทึกกิจกรรม", Plus],
    ["corrections", "งานที่ต้องแก้ไข", RotateCcw],
    ["history", "ประวัติของฉัน", History],
    ["favorites", "รายการโปรด", Star],
  ] as const;
  const staffMenu: (readonly [string, string, any])[] = [
    ["tasks", "งานของฉัน", ClipboardList],
    ["members", "สมาชิกและแปลง", Users],
    ["requests", "คำขอปัจจัย", Leaf],
    ["inspections", "การตรวจและข้อบกพร่อง", ShieldCheck],
    ...(["warehouse", "manager", "auditor"].includes(user.role)
      ? [["receiving", "รับผลผลิตและล็อต", Package] as const]
      : []),
    ["reports", "รายงาน", FileDown],
    ...(user.role === "manager"
      ? ([
          ["registry", "ทะเบียนกลาง", Leaf],
          ["amendments", "คำขอแก้ไข", RotateCcw],
          ["settings", "เกณฑ์สาธิต", Settings],
        ] as [string, string, any][])
      : []),
  ];
  const menu = technical
    ? ([["dev", "ห้องทดลองเสียง", FlaskConical]] as const)
    : farm
      ? farmerMenu
      : staffMenu;
  const allowedView = technical ? "dev" : view;
  return (
    <div className="ics-shell">
      <div className="demo-mode-bar">
        <span>
          <FlaskConical size={15} />
          โหมดสาธิต · {roleNames[user.role]} · {user.name}
        </span>
        <button
          onClick={() => {
            setSwitching(true);
            history.replaceState({}, "", "/demo");
          }}
        >
          สลับบัญชีสาธิต
        </button>
      </div>
      {allowedView === "dev" ? (
        <>
          <div className="dev-return">
            <button
              className="text-button"
              onClick={() =>
                technical
                  ? setSwitching(true)
                  : navigate(farm ? "home" : "tasks")
              }
            >
              <ArrowLeft size={18} />
              กลับพื้นที่ทำงาน
            </button>
          </div>
          <LegacyApp />
        </>
      ) : (
        <>
          <header className="site-header">
            <div className="header-inner">
              <button
                className="brand"
                onClick={() => navigate(farm ? "home" : "tasks")}
              >
                <span className="brand-mark">
                  <Sprout size={28} />
                </span>
                <span>
                  ผักไหม<span className="brand-light">บันทึก</span>
                  <small>{farm ? "สมุดของคนปลูก" : "พื้นที่ทำงาน ICS"}</small>
                </span>
              </button>
              <div className="user-tools">
                <button
                  className="secondary notifications-button"
                  onClick={() => navigate("notifications")}
                >
                  <Bell size={19} />
                  แจ้งเตือน{" "}
                  {notifications.filter((n) => !n.read).length > 0 && (
                    <span className="notification-count">
                      {notifications.filter((n) => !n.read).length}
                    </span>
                  )}
                </button>
                <span className="user-caption">
                  {user.name}
                  <small>{roleNames[user.role]}</small>
                </span>
              </div>
            </div>
          </header>
          <div
            className={
              "ics-layout " + (farm ? "farmer-layout" : "officer-layout")
            }
          >
            <nav className="ics-nav" aria-label="เมนูงาน">
              {menu.map(([id, label, Icon]) => (
                <button
                  className={view === id ? "active" : ""}
                  key={id}
                  onClick={() => navigate(id)}
                >
                  <Icon size={20} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <main className="ics-main">
              {message && <div className="notice">{message}</div>}
              {view === "notifications" ? (
                <>
                  <div className="intro">
                    <h1>กล่องแจ้งเตือน</h1>
                    <Bell size={35} />
                  </div>
                  {selected ? (
                    <WorkDetail
                      workspace={workspace}
                      item={selected}
                      kind={selected.kind}
                      onBack={() => setSelected(null)}
                      onChange={(r) =>
                        setSelected({ ...r, kind: selected.kind })
                      }
                    />
                  ) : (
                    <div className="history-list">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          className="staff-work-card"
                          onClick={async () => {
                            await api("/notifications/" + n.id + "/read", {});
                            await refresh();
                            if (n.kind === "activity") {
                              const a = (
                                await api<Entity[]>("/activities")
                              ).find((a) => a.id === n.entity_id);
                              if (a) setSelected({ ...a, kind: "activity" });
                            } else {
                              const work = await api<Entity[]>(
                                "/work/" + n.kind,
                              );
                              const item = work.find(
                                (a) => a.id === n.entity_id,
                              );
                              if (item) setSelected({ ...item, kind: n.kind });
                            }
                          }}
                        >
                          <Bell size={23} />
                          <div>
                            <strong>{n.message}</strong>
                            <p>
                              {new Date(n.created_at).toLocaleString("th-TH", {
                                timeZone: "Asia/Bangkok",
                              })}
                            </p>
                          </div>
                          {!n.read && <span className="status-pill">ใหม่</span>}
                        </button>
                      ))}
                      {!notifications.length && (
                        <section className="panel empty-state">
                          ยังไม่มีการแจ้งเตือน
                        </section>
                      )}
                    </div>
                  )}
                </>
              ) : farm || view === "record" ? (
                <Farmer
                  key={user.id}
                  workspace={workspace}
                  view={view}
                  navigate={navigate}
                  refresh={() => void refresh()}
                />
              ) : (
                <Staff
                  key={user.id}
                  workspace={workspace}
                  view={view === "home" ? "tasks" : view}
                  navigate={navigate}
                  refresh={() => void refresh()}
                />
              )}
            </main>
          </div>
          <footer>
            <span>
              <Sprout size={17} />
              ผักไหมบันทึก · เชื่อมงานจากแปลงถึงล็อต
            </span>
            <button className="text-button" onClick={() => navigate("dev")}>
              <FlaskConical size={16} />
              ห้องทดลองเสียง
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
