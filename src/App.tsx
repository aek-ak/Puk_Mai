import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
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
  ChevronRight,
} from "lucide-react";
import {
  api,
  ApiError,
  roleNames,
  User,
  Workspace,
  Entity,
  viewForRole,
} from "./client";
import { clearPrivateLocal, loadLocal } from "./offline";
import Login from "./Login";
const Farmer = lazy(() => import("./Farmer"));
const Staff = lazy(() => import("./Staff"));
const WorkDetail = lazy(() => import("./WorkDetail"));
const LegacyApp = lazy(() => import("./LegacyApp"));
const SystemStatus = lazy(() => import("./SystemStatus"));
const Admin = lazy(() => import("./Admin"));
const AccountSecurity = lazy(() =>
  import("./Admin").then((m) => ({ default: m.AccountSecurity })),
);
import "./styles.css";
import "./ics.css";
import "@fontsource/noto-sans-thai/thai-400.css";
import "@fontsource/noto-sans-thai/thai-500.css";
import "@fontsource/noto-sans-thai/thai-600.css";
import "@fontsource/noto-sans-thai/latin-400.css";
import "@fontsource/noto-sans-thai/latin-500.css";
import "@fontsource/noto-sans-thai/latin-600.css";
import "./auth.css";

const demoRoles = [
  { id: "farmer", icon: Sprout, description: "บันทึกกิจกรรมและดูงานของตัวเอง" },
  { id: "extension", icon: Users, description: "ช่วยสมาชิกและตรวจความครบถ้วน" },
  {
    id: "inspector",
    icon: ClipboardList,
    description: "ตรวจงานและติดตามข้อบกพร่อง",
  },
  {
    id: "manager",
    icon: ShieldCheck,
    description: "พิจารณาและอนุมัติงานภายใน",
  },
  { id: "warehouse", icon: Package, description: "ชั่งรับผลผลิตและจัดการล็อต" },
  { id: "auditor", icon: FileDown, description: "ดูหลักฐานและรายงานการตรวจ" },
];

function DemoLogin({ onLogin }: { onLogin: (user: User) => void }) {
  const [accounts, setAccounts] = useState<User[]>([]),
    [selectedRole, setSelectedRole] = useState<string | null>(null),
    [loadingAccounts, setLoadingAccounts] = useState(true),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api("/auth/demo-accounts")
      .then((r) => setAccounts(r.accounts))
      .catch(() =>
        setMessage(
          "โหมดใช้งานจริงยังไม่ได้ตั้งค่าผู้ให้บริการเข้าสู่ระบบ หรือ backend ยังไม่พร้อม",
        ),
      )
      .finally(() => setLoadingAccounts(false));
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
  const people = accounts.filter((u) => u.role === selectedRole);
  const changeRole = (role: string | null) => {
    setSelectedRole(role);
    setMessage("");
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
        {selectedRole && (
          <button
            className="text-button demo-back"
            disabled={busy}
            onClick={() => changeRole(null)}
          >
            <ArrowLeft size={18} />
            เปลี่ยนบทบาท
          </button>
        )}
        <h2>{selectedRole ? "เลือกผู้ใช้งาน" : "วันนี้เข้ามาในบทบาทไหน"}</h2>
        <p>
          {selectedRole
            ? `${roleNames[selectedRole]} · เลือกชื่อเพื่อเข้าใช้งาน`
            : "เลือกบทบาทก่อน แล้วค่อยเลือกชื่อของคุณ"}
        </p>
      </section>
      {message && (
        <div className="notice" role="alert">
          {message}
        </div>
      )}
      {loadingAccounts ? (
        <p role="status">กำลังโหลดบทบาท…</p>
      ) : selectedRole ? (
        <div
          className="demo-accounts"
          aria-label={"ผู้ใช้งานบทบาท" + roleNames[selectedRole]}
        >
          {people.map((u) => (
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
                  {u.areas.length
                    ? "· " +
                      u.areas
                        .map((area) =>
                          area === "area-1"
                            ? "พื้นที่ 1"
                            : area === "area-2"
                              ? "พื้นที่ 2"
                              : area,
                        )
                        .join(", ")
                    : ""}
                </span>
              </div>
              <ChevronRight size={20} />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="demo-roles" aria-label="เลือกบทบาท">
            {demoRoles
              .filter((role) => accounts.some((u) => u.role === role.id))
              .map(({ id, icon: Icon, description }) => (
                <button
                  className="demo-role"
                  key={id}
                  aria-label={roleNames[id]}
                  onClick={() => changeRole(id)}
                >
                  <span className="demo-role-icon">
                    <Icon size={26} />
                  </span>
                  <small>
                    {accounts.filter((u) => u.role === id).length} คน
                  </small>
                  <strong>{roleNames[id]}</strong>
                  <span>{description}</span>
                </button>
              ))}
          </div>
          {accounts.some((u) => u.role === "technical") && (
            <button
              className="text-button demo-technical"
              onClick={() => changeRole("technical")}
            >
              <FlaskConical size={18} />
              ผู้ดูแลเทคนิค
              <ChevronRight size={16} />
            </button>
          )}
        </>
      )}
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
  const [demoMode, setDemoMode] = useState(false);
  const [activationPending] = useState(location.hash.startsWith("#activate="));
  const refreshBusy = useRef(false);
  const refresh = async (u = user) => {
    if (!u || refreshBusy.current) return;
    refreshBusy.current = true;
    try {
      const [w, n] = await Promise.all([
        api<Workspace>("/workspace"),
        api<Entity[]>("/notifications"),
      ]);
      setWorkspace((old) =>
        JSON.stringify(old) === JSON.stringify(w) ? old : w,
      );
      setNotifications(n);
      setDemoMode(w.demo_mode);
      setUser(w.user);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUser(null);
        setWorkspace(null);
      } else setMessage((e as Error).message);
    } finally {
      refreshBusy.current = false;
    }
  };
  useEffect(() => {
    const start = async () => {
      try {
        const config = await api("/auth/config");
        setDemoMode(config.demo_mode);
        const r = await api("/me");
        setUser(r.user);
        await refresh(r.user);
        if (!["farmer", "technical"].includes(r.user.role) && view === "home")
          setView("tasks");
      } catch {
      } finally {
        setLoading(false);
      }
    };
    void start();
  }, []);
  useEffect(() => {
    try {
      if (!("BroadcastChannel" in window)) return;
      const channel = new BroadcastChannel("pukmai-auth");
      channel.onmessage = () => location.reload();
      return () => channel.close();
    } catch {
      return;
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    const update = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        void refresh();
    };
    const timer = setInterval(update, 60000);
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("online", update);
    };
  }, [user?.id]);
  useEffect(() => {
    if (!user) return;
    const next = viewForRole(user.role, view, user.is_admin);
    if (next !== view) {
      setView(next);
      history.replaceState({}, "", next === "home" ? "/" : "/" + next);
    }
  }, [user?.role, view]);
  const announceIdentityChange = () => {
    try {
      if (!("BroadcastChannel" in window)) return;
      const channel = new BroadcastChannel("pukmai-auth");
      channel.postMessage("identity-changed");
      channel.close();
    } catch {
      /* Optional cross-tab signal must never block authentication. */
    }
  };
  const login = (u: User) => {
    announceIdentityChange();
    const destination =
      u.is_admin && !u.mfa_enabled
        ? "/account"
        : u.role === "farmer"
          ? "/"
          : u.role === "technical"
            ? "/dev"
            : "/tasks";
    // Start a fresh document after identity changes so old forms cannot survive.
    location.replace(destination);
  };
  const navigate = (requested: string) => {
    const v = user
      ? viewForRole(user.role, requested, user.is_admin)
      : requested;
    setSelected(null);
    setView(v);
    history.replaceState(
      {},
      "",
      v === "dev" ? "/dev" : v === "home" ? "/" : "/" + v,
    );
    void refresh();
  };
  const logout = async () => {
    try {
      const draft = user ? await loadLocal<any>("draft:" + user.id) : null;
      const queue = user ? await loadLocal<any[]>("outbox:" + user.id) : null;
      if (
        (queue?.length || draft?.fields?.item || draft?.blob) &&
        !window.confirm(
          "ยังมีร่างหรือรายการรอส่งในเครื่อง ออกจากระบบจะล้างข้อมูลเหล่านี้ ต้องการออกจากระบบหรือไม่?",
        )
      )
        return;
      await api("/auth/logout", {});
      setUser(null);
      setWorkspace(null);
      announceIdentityChange();
      history.replaceState({}, "", "/login");
      try {
        await clearPrivateLocal();
      } finally {
        location.replace("/login");
      }
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  if (loading)
    return (
      <div className="initial-loading">
        <Sprout size={45} />
        <p>กำลังเปิดพื้นที่ทำงาน…</p>
      </div>
    );
  if (activationPending || !user || (switching && demoMode))
    return demoMode && !activationPending ? (
      <DemoLogin onLogin={(u) => void login(u)} />
    ) : (
      <Login onLogin={(u) => void login(u)} />
    );
  if (!workspace)
    return (
      <section className="panel">
        <p>ยังเปิดข้อมูลพื้นที่ทำงานไม่ได้</p>
        <button onClick={() => void refresh()}>ลองอีกครั้ง</button>
        <button onClick={() => void logout()}>ออกจากระบบ</button>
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
          ["settings", "เกณฑ์ตรวจ", Settings],
          ["setup", "ตั้งค่าข้อมูล", Users],
        ] as [string, string, any][])
      : []),
  ];
  const menu = technical
    ? ([["dev", "ห้องทดลองเสียง", FlaskConical]] as const)
    : farm
      ? farmerMenu
      : staffMenu;
  const allowedView = viewForRole(user.role, view, user.is_admin);
  return (
    <Suspense
      fallback={
        <div className="initial-loading" role="status">
          กำลังเปิดหน้างาน…
        </div>
      }
    >
      <div className="ics-shell">
        <a className="skip-link" href="#workspace-main">
          ข้ามไปเนื้อหาหลัก
        </a>
        {demoMode ? (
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
        ) : (
          <div className="live-account-bar">
            <span>
              <ShieldCheck size={18} aria-hidden="true" />
              {user.name} · {roleNames[user.role]}
            </span>
            <div>
              <button onClick={() => navigate("account")}>บัญชีของฉัน</button>
              <button onClick={() => void logout()}>
                <LogOut size={18} aria-hidden="true" />
                ออกจากระบบ
              </button>
            </div>
          </div>
        )}
        {allowedView === "dev" ? (
          <>
            {(demoMode || !technical) && (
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
            )}
            {demoMode ? <LegacyApp /> : <SystemStatus />}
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
                  {!farm && (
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
                  )}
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
                {menu
                  .filter(([id]) => !farm || ["home", "history"].includes(id))
                  .map(([id, label, Icon]) => (
                    <button
                      className={allowedView === id ? "active" : ""}
                      key={id}
                      onClick={() => navigate(id)}
                    >
                      <Icon size={20} />
                      <span>{label}</span>
                    </button>
                  ))}
                {farm && (
                  <details className="nav-more">
                    <summary>เมนูอื่น</summary>
                    {farmerMenu
                      .filter(([id]) => !["home", "history"].includes(id))
                      .map(([id, label, Icon]) => (
                        <button
                          key={id}
                          className={allowedView === id ? "active" : ""}
                          onClick={(e) => {
                            navigate(id);
                            e.currentTarget
                              .closest("details")
                              ?.removeAttribute("open");
                          }}
                        >
                          <Icon size={22} />
                          {label}
                        </button>
                      ))}
                    <button onClick={() => navigate("notifications")}>
                      <Bell size={22} /> แจ้งเตือน{" "}
                      {notifications.filter((n) => !n.read).length || ""}
                    </button>
                  </details>
                )}
              </nav>
              <main className="ics-main" id="workspace-main">
                {message && <div className="notice">{message}</div>}
                {allowedView === "setup" ? (
                  <Admin workspace={workspace} refresh={() => void refresh()} />
                ) : allowedView === "account" ? (
                  <AccountSecurity user={user} />
                ) : allowedView === "notifications" ? (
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
                                if (item)
                                  setSelected({ ...item, kind: n.kind });
                              }
                            }}
                          >
                            <Bell size={23} />
                            <div>
                              <strong>{n.message}</strong>
                              <p>
                                {new Date(n.created_at).toLocaleString(
                                  "th-TH",
                                  {
                                    timeZone: "Asia/Bangkok",
                                  },
                                )}
                              </p>
                            </div>
                            {!n.read && (
                              <span className="status-pill">ใหม่</span>
                            )}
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
                ) : farm || allowedView === "record" ? (
                  <Farmer
                    key={user.id}
                    workspace={workspace}
                    view={allowedView}
                    navigate={navigate}
                    refresh={() => void refresh()}
                  />
                ) : (
                  <Staff
                    key={user.id}
                    workspace={workspace}
                    view={allowedView}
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
              {viewForRole(user.role, "dev") === "dev" && (
                <button className="text-button" onClick={() => navigate("dev")}>
                  <FlaskConical size={16} />
                  ห้องทดลองเสียง
                </button>
              )}
            </footer>
          </>
        )}
      </div>
    </Suspense>
  );
}
