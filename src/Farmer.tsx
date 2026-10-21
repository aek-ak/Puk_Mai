import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Leaf,
  Star,
  Mic,
  Plus,
  Send,
  Volume2,
  CalendarDays,
  History,
  Upload,
  WifiOff,
  RotateCcw,
  BookOpen,
  Check,
  AlertCircle,
  ChevronRight,
  Trash2,
} from "lucide-react";
import {
  api,
  ApiError,
  activityNames,
  dayLabel,
  statuses,
  Entity,
  Workspace,
} from "./client";
import { loadLocal, saveLocal, removeLocal } from "./offline";
import VoiceInput from "./VoiceInput";
import WorkDetail from "./WorkDetail";

type Props = {
  workspace: Workspace;
  view: string;
  navigate: (view: string) => void;
  refresh: () => void;
};
type LocalDraft = {
  id: string;
  step: number;
  context: any;
  fields: any;
  registry: Entity | null;
  proposal: any;
  proposals?: any[];
  voiceText?: { raw: string; typed: string };
  blob: Blob | null;
  alreadyUsed: boolean;
  confirmed: boolean;
  touched: Record<string, number>;
  evidence: string[];
  note: string;
  editing?: Entity;
};
const empty = (today: string): LocalDraft => ({
  id: crypto.randomUUID(),
  step: 1,
  context: {
    plot_id: "",
    cycle_id: null,
    activity: "input",
    activity_date: today,
  },
  fields: {
    item: null,
    quantity: null,
    unit: null,
    sacks: null,
    destination: null,
  },
  registry: null,
  proposal: null,
  blob: null,
  alreadyUsed: false,
  confirmed: false,
  touched: {},
  evidence: [],
  note: "",
});

export function InputRequestForm({
  workspace,
  initialName = "",
  onDone,
}: {
  workspace: Workspace;
  initialName?: string;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    name: initialName,
    category: "fertilizer",
    formula: "",
    source: "",
    purpose: "",
    allowed_units: ["กิโลกรัม"],
    member_id: workspace.user.member_id || workspace.members[0]?.id,
    evidence: [] as string[],
    client_request_id: crypto.randomUUID(),
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const upload = async (file: File) => {
    const body = new FormData();
    body.append("file", file);
    try {
      const e = await api("/evidence?member_id=" + form.member_id, body);
      setForm((f) => ({ ...f, evidence: [...f.evidence, e.id] }));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  return (
    <section className="panel request-form">
      <h2>
        <Plus size={21} />
        ขอเพิ่มปัจจัยในทะเบียน
      </h2>
      <p className="muted">ผู้จัดการจะตรวจรายละเอียดและแจ้งผลในแอป</p>
      <div className="form-grid">
        {workspace.user.role === "extension" && (
          <label className="wide">
            สมาชิกเจ้าของคำขอ
            <select
              value={form.member_id}
              onChange={(e) =>
                setForm((f) => ({ ...f, member_id: e.target.value }))
              }
            >
              {workspace.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="wide">
          ชื่อปัจจัย
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </label>
        <label>
          ประเภท
          <select
            value={form.category}
            onChange={(e) =>
              setForm((f) => ({ ...f, category: e.target.value }))
            }
          >
            <option value="fertilizer">ปุ๋ย</option>
            <option value="ferment">น้ำหมัก</option>
            <option value="seed">เมล็ดพันธุ์</option>
            <option value="other">ปัจจัยอื่น</option>
          </select>
        </label>
        <label>
          หน่วย
          <select
            value={form.allowed_units[0]}
            onChange={(e) =>
              setForm((f) => ({ ...f, allowed_units: [e.target.value] }))
            }
          >
            {["กิโลกรัม", "กรัม", "ลิตร", "มิลลิลิตร", "ตัน"].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        <label className="wide">
          สูตรหรือส่วนประกอบ
          <textarea
            value={form.formula}
            onChange={(e) =>
              setForm((f) => ({ ...f, formula: e.target.value }))
            }
          />
        </label>
        <label>
          แหล่งที่มา
          <input
            value={form.source}
            onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
          />
        </label>
        <label>
          ใช้เพื่ออะไร
          <input
            value={form.purpose}
            onChange={(e) =>
              setForm((f) => ({ ...f, purpose: e.target.value }))
            }
          />
        </label>
      </div>
      <label className="button secondary upload">
        <Upload size={18} />
        แนบหลักฐาน
        <input
          type="file"
          accept="image/png,image/jpeg,application/pdf"
          onChange={(e) => {
            if (e.target.files?.[0]) void upload(e.target.files[0]);
          }}
        />
      </label>
      <small>แนบแล้ว {form.evidence.length} ไฟล์</small>
      {message && (
        <div className="notice" role="alert">
          {message}
        </div>
      )}
      <div className="panel-actions">
        <button className="secondary" onClick={onDone}>
          <ArrowLeft size={18} />
          กลับ
        </button>
        <button
          className="primary"
          disabled={busy || !form.name.trim() || !form.purpose.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              await api("/input-requests", form);
              onDone();
            } catch (e) {
              setMessage((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Send size={18} />
          ส่งคำขอ
        </button>
      </div>
    </section>
  );
}

function AmendmentForm({
  activity,
  workspace,
  onDone,
}: {
  activity: Entity;
  workspace: Workspace;
  onDone: () => void;
}) {
  const [fields, setFields] = useState<any>({ ...activity.fields }),
    [context, setContext] = useState({ ...activity.context }),
    [reason, setReason] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <button className="text-button" onClick={onDone}>
        <ArrowLeft />
        กลับประวัติ
      </button>
      <h2>ขอแก้ไขเวอร์ชันใหม่</h2>
      <p>
        ระบุข้อมูลที่ถูกต้องและเหตุผล
        ผู้จัดการจะพิจารณาเปิดเวอร์ชันใหม่เพื่อตรวจอีกครั้ง
      </p>
      <div className="form-grid spaced">
        <label>
          แปลง
          <select
            value={context.plot_id}
            onChange={(e) => {
              const p = workspace.plots.find((p) => p.id === e.target.value)!;
              setContext({ ...context, plot_id: p.id, cycle_id: p.cycle_id });
            }}
          >
            {workspace.plots
              .filter((p) => p.member_id === activity.member_id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          กิจกรรม
          <select
            value={context.activity}
            onChange={(e) =>
              setContext({ ...context, activity: e.target.value })
            }
          >
            {Object.entries(activityNames).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          วันที่
          <input
            type="date"
            max={workspace.today}
            value={context.activity_date}
            onChange={(e) =>
              setContext({ ...context, activity_date: e.target.value })
            }
          />
        </label>
        <label>
          รายการ
          <input
            value={fields.item || ""}
            onChange={(e) => setFields({ ...fields, item: e.target.value })}
          />
        </label>
        <label>
          ปริมาณ
          <input
            type="number"
            min="0.001"
            value={fields.quantity ?? ""}
            onChange={(e) =>
              setFields({
                ...fields,
                quantity: e.target.value === "" ? null : Number(e.target.value),
              })
            }
          />
        </label>
        <label>
          หน่วย
          <select
            value={fields.unit || ""}
            onChange={(e) => setFields({ ...fields, unit: e.target.value })}
          >
            {["กิโลกรัม", "กรัม", "ตัน", "ลิตร", "มิลลิลิตร"].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        {context.activity === "deliver" && (
          <>
            <label>
              จุดรับ
              <input
                value={fields.destination || ""}
                onChange={(e) =>
                  setFields({ ...fields, destination: e.target.value })
                }
              />
            </label>
            <label>
              จำนวนกระสอบ
              <input
                type="number"
                min="1"
                value={fields.sacks ?? ""}
                onChange={(e) =>
                  setFields({
                    ...fields,
                    sacks:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </label>
          </>
        )}
        <label className="wide">
          เหตุผลขอแก้ไข
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      </div>
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <button
        className="primary"
        disabled={busy || reason.trim().length < 3}
        onClick={async () => {
          setBusy(true);
          try {
            await api(`/activities/${activity.id}/amendments`, {
              fields,
              context,
              reason,
              client_request_id: crypto.randomUUID(),
            });
            setMessage("ส่งคำขอแก้ไขแล้ว ข้อมูลอนุมัติเดิมยังคงอยู่");
          } catch (e) {
            setMessage((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Send size={18} />
        ส่งคำขอแก้ไข
      </button>
    </section>
  );
}

export default function Farmer({ workspace, view, navigate, refresh }: Props) {
  const user = workspace.user,
    key = "draft:" + user.id,
    outboxKey = "outbox:" + user.id;
  const [draft, setDraft] = useState<LocalDraft>(empty(workspace.today)),
    [loaded, setLoaded] = useState(false),
    [outbox, setOutbox] = useState<any[]>([]),
    [online, setOnline] = useState(navigator.onLine),
    [sending, setSending] = useState(false),
    [message, setMessage] = useState(""),
    [entries, setEntries] = useState<Entity[]>([]),
    [activities, setActivities] = useState<Entity[]>([]),
    [otherTasks, setOtherTasks] = useState<Entity[]>([]),
    [workDetail, setWorkDetail] = useState<Entity | null>(null),
    [allFavorites, setAllFavorites] = useState<Entity[]>([]),
    [favorites, setFavorites] = useState<Entity[]>([]),
    [recent, setRecent] = useState<Entity[]>([]),
    [query, setQuery] = useState(""),
    [target, setTarget] = useState<string | null>(null),
    [requestNew, setRequestNew] = useState(false),
    [saved, setSaved] = useState<Entity | null>(null),
    [detail, setDetail] = useState<Entity | null>(null),
    [amendment, setAmendment] = useState<Entity | null>(null),
    [history, setHistory] = useState<any[]>([]),
    [readMessage, setReadMessage] = useState(""),
    [replaceFor, setReplaceFor] = useState<Entity | null>(null);
  const dirty = useRef<Record<string, number>>({}),
    syncing = useRef(false),
    draftRef = useRef(draft);
  draftRef.current = draft;
  const set = (patch: Partial<LocalDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const field = (name: string, value: any) => {
    dirty.current[name] = (dirty.current[name] || 0) + 1;
    setDraft((d) => ({
      ...d,
      fields: { ...d.fields, [name]: value },
      touched: { ...dirty.current },
    }));
  };
  const ctx = (name: string, value: any) => {
    dirty.current[name] = (dirty.current[name] || 0) + 1;
    setDraft((d) => ({
      ...d,
      context: { ...d.context, [name]: value },
      touched: { ...dirty.current },
      confirmed: false,
    }));
  };
  useEffect(() => {
    let active = true;
    Promise.all([loadLocal<LocalDraft>(key), loadLocal<any[]>(outboxKey)])
      .then(([d, o]) => {
        if (active) {
          if (d) {
            setDraft(d);
            dirty.current = d.touched || {};
          }
          setOutbox(o || []);
          setLoaded(true);
        }
      })
      .catch(() => {
        setMessage(
          "เก็บข้อมูลในเครื่องไม่ได้ กรุณาเปิดสิทธิ์พื้นที่เก็บข้อมูล",
        );
        setLoaded(true);
      });
    return () => {
      active = false;
      window.speechSynthesis?.cancel();
    };
  }, [key]);
  useEffect(() => {
    if (!loaded) return;
    void saveLocal(key, draft).catch(() =>
      setMessage("เก็บร่างในเครื่องไม่สำเร็จ กรุณาอย่าปิดหน้าต่าง"),
    );
  }, [draft, loaded, key]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const loadChoices = async () => {
    try {
      const params = new URLSearchParams({
        activity: view === "favorites" ? "all" : draft.context.activity,
        include_unapproved: String(draft.alreadyUsed),
        q: query,
      });
      if (draft.context.plot_id) params.set("plot_id", draft.context.plot_id);
      if (draft.context.activity_date)
        params.set("day", draft.context.activity_date);
      const [e, f, r] = await Promise.all([
        api<Entity[]>("/registry?" + params),
        api<Entity[]>(
          "/favorites?activity=" +
            (view === "favorites" ? "all" : draft.context.activity) +
            "&plot_id=" +
            draft.context.plot_id,
        ),
        api<Entity[]>("/recent-inputs"),
      ]);
      setEntries(
        view === "favorites"
          ? e.filter((x) => x.category !== "receiving_point")
          : e,
      );
      setFavorites(f);
      setRecent(
        r.filter((e) =>
          draft.context.activity === "plant"
            ? e.category === "seed"
            : ["fertilizer", "ferment", "other"].includes(e.category),
        ),
      );
      await saveLocal("choices:" + user.id, {
        entries: e,
        favorites: f,
        recent: r,
      });
    } catch {
      const cached = await loadLocal<any>("choices:" + user.id);
      if (cached) {
        setEntries(cached.entries);
        setFavorites(cached.favorites);
        setRecent(cached.recent);
      }
    }
  };
  useEffect(() => {
    if (loaded) void loadChoices();
  }, [
    draft.context.plot_id,
    draft.context.activity,
    draft.context.activity_date,
    draft.alreadyUsed,
    query,
    loaded,
    view,
    workspace,
  ]);
  useEffect(() => {
    if (view === "history" || view === "corrections" || view === "home")
      api<Entity[]>("/activities")
        .then(setActivities)
        .catch(() => {});
    if (view === "corrections" || view === "home")
      api("/tasks")
        .then((result) =>
          setOtherTasks(
            result.tasks.filter((x: Entity) => x.kind !== "activity"),
          ),
        )
        .catch(() => {});
  }, [view]);
  const flush = async (items?: any[]) => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    setSending(true);
    let list = items || (await loadLocal<any[]>(outboxKey)) || [];
    try {
      for (const item of [...list]) {
        let created = item.editing
          ? await api<Entity>(`/activities/${item.editing.id}/action`, {
              version: item.editing.version,
              action: "edit",
              fields: {
                edit_request_id: item.id,
                context: item.body.context,
                fields: item.body.fields,
                registry_id: item.body.registry_id,
                evidence: item.body.evidence,
                note: item.body.note,
              },
            })
          : await api<Entity>("/activities", item.body);
        if (["draft", "returned"].includes(created.status)) {
          try {
            created = await api<Entity>(`/activities/${created.id}/action`, {
              version: created.version,
              action: "submit",
            });
          } catch (e) {
            if (e instanceof ApiError && e.status === 409) {
              const latest = await api<Entity[]>("/activities");
              const current = latest.find((a) => a.id === created.id);
              if (!current || current.status === "draft") throw e;
              created = current;
            } else throw e;
          }
        }
        list = list.filter((x) => x.id !== item.id);
        await saveLocal(outboxKey, list);
        setOutbox(list);
        if (draftRef.current.id === item.id) {
          setSaved(created);
          dirty.current = {};
          const next = empty(workspace.today);
          setDraft(next);
          await saveLocal(key, next);
        }
        setActivities((old) => [
          created,
          ...old.filter((a) => a.id !== created.id),
        ]);
        setMessage("ส่งสำเร็จ งานเข้าคิวทีมส่งเสริมแล้ว");
      }
      refresh();
    } catch (e) {
      setMessage("ส่งไม่สำเร็จ: " + (e as Error).message);
      setOutbox(list);
    } finally {
      syncing.current = false;
      setSending(false);
    }
  };
  useEffect(() => {
    if (loaded && online && outbox.length) void flush();
  }, [online, loaded]);
  const select = (entry: Entity) => {
    if (!entry.usable && !draft.alreadyUsed) {
      setMessage(
        "รายการนี้ยังใช้เป็นรายการอนุมัติไม่ได้: " +
          (entry.reasons || []).join(", "),
      );
      return;
    }
    dirty.current.item = (dirty.current.item || 0) + 1;
    dirty.current.unit = (dirty.current.unit || 0) + 1;
    setDraft((d) => ({
      ...d,
      registry: entry,
      fields: { ...d.fields, item: entry.name, unit: entry.allowed_units[0] },
      touched: { ...dirty.current },
    }));
    setMessage("");
  };
  const pin = async (entry: Entity, replaceId?: string) => {
    try {
      await api("/favorites", { registry_id: entry.id, replace_id: replaceId });
      setReplaceFor(null);
      await loadChoices();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setAllFavorites(await api<Entity[]>("/favorites?activity=all"));
        setReplaceFor(entry);
      } else setMessage((e as Error).message);
    }
  };
  const proposal = (
    result: any,
    baseline: Record<string, number>,
    fieldTarget: string | null,
  ) => {
    setDraft((d) => {
      const fields = { ...d.fields };
      for (const [name, value] of Object.entries(result.fields)) {
        const untouched =
          (dirty.current[name] || 0) === (baseline[name] || 0) &&
          (fieldTarget === name || (baseline[name] || 0) === 0);
        if (
          value !== null &&
          (!fieldTarget || fieldTarget === name) &&
          untouched
        )
          fields[name] = value;
      }
      let context = { ...d.context };
      if (
        fieldTarget === "activity_date" &&
        (dirty.current.activity_date || 0) === (baseline.activity_date || 0) &&
        result.suggested_context?.activity_date
      )
        context.activity_date = result.suggested_context.activity_date;
      return {
        ...d,
        fields,
        context,
        proposal: {
          ...result,
          conflicts: fieldTarget
            ? [
                ...new Set([
                  ...(d.proposal?.conflicts || []),
                  ...result.conflicts,
                ]),
              ]
            : result.conflicts,
        },
        proposals: fieldTarget
          ? [
              ...(d.proposals || (d.proposal ? [d.proposal] : [])),
              result,
            ].slice(-20)
          : [result],
        registry: fields.item !== d.fields.item ? null : d.registry,
        confirmed: false,
      };
    });
    setMessage("เสนอข้อมูลแล้ว ช่องที่คุณแก้เองยังเก็บไว้ตามเดิม");
  };
  const valid =
    !!draft.context.plot_id &&
    !!draft.context.cycle_id &&
    !!draft.context.activity_date &&
    !!draft.fields.item?.trim() &&
    Number(draft.fields.quantity) > 0 &&
    !!draft.fields.unit &&
    (draft.context.activity !== "deliver" ||
      !!draft.fields.destination?.trim()) &&
    (!["plant", "harvest", "deliver"].includes(draft.context.activity) ||
      ["กิโลกรัม", "กรัม", "ตัน"].includes(draft.fields.unit));
  const needsConfirm =
    !!draft.proposal &&
    (draft.proposal.conflicts.length > 0 ||
      ["plot_id", "activity", "activity_date"].some(
        (k) => draft.proposal.context[k] !== draft.context[k],
      ));
  const send = async () => {
    if (!valid) return;
    try {
      await saveLocal(key, draft);
      const body = {
        context: draft.context,
        fields: draft.fields,
        client_request_id: draft.id,
        registry_id: draft.registry?.id || null,
        registry_version: draft.registry?.version || null,
        draft_id: draft.proposal?.id || null,
        draft_ids: (draft.proposals || []).map((p) => p.id),
        member_id: workspace.plots.find((p) => p.id === draft.context.plot_id)
          ?.member_id,
        already_used: draft.alreadyUsed,
        evidence: draft.evidence,
        conflicts_confirmed: draft.confirmed,
        note: draft.note,
      };
      const list = (await loadLocal<any[]>(outboxKey)) || [];
      if (!list.some((x) => x.id === draft.id))
        list.push({
          id: draft.id,
          body,
          editing: draft.editing,
          created_at: new Date().toISOString(),
        });
      await saveLocal(outboxKey, list);
      setOutbox(list);
      setMessage(
        online
          ? "กำลังส่ง…"
          : "รอส่ง · เก็บในเครื่องแล้ว จะส่งเมื่อเชื่อมต่อได้",
      );
      if (online) await flush(list);
    } catch (e) {
      setMessage("เก็บคิวส่งไม่สำเร็จ: " + (e as Error).message);
    }
  };
  const fresh = async () => {
    await removeLocal(key);
    dirty.current = {};
    setDraft(empty(workspace.today));
    setSaved(null);
    setDetail(null);
    setMessage("");
    navigate("record");
  };
  const read = () => {
    const voices = window.speechSynthesis?.getVoices() || [];
    const voice = voices.find((v) => v.lang.toLowerCase().startsWith("th"));
    if (!voice) {
      setReadMessage(
        "อุปกรณ์นี้ยังไม่มีเสียงภาษาไทย ตรวจด้วยข้อความบนหน้าจอได้",
      );
      return;
    }
    const p = workspace.plots.find((p) => p.id === draft.context.plot_id);
    const summary = `${p?.name || ""} วันที่ ${dayLabel(draft.context.activity_date)} ${activityNames[draft.context.activity]} ${draft.fields.item || ""} จำนวน ${draft.fields.quantity || ""} ${draft.fields.unit || ""} ${draft.fields.destination ? "ส่งที่ " + draft.fields.destination : ""}`;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(summary);
    u.voice = voice;
    u.lang = "th-TH";
    window.speechSynthesis.speak(u);
    setReadMessage("กำลังอ่านข้อมูลล่าสุดที่คุณตรวจแก้");
  };
  const uploadEvidence = async (file: File) => {
    try {
      const member = workspace.plots.find(
        (p) => p.id === draft.context.plot_id,
      )?.member_id;
      const form = new FormData();
      form.append("file", file);
      const e = await api("/evidence?member_id=" + member, form);
      setDraft((d) => ({ ...d, evidence: [...d.evidence, e.id] }));
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  const editReturned = async (a: Entity) => {
    dirty.current = {};
    setDraft({
      ...empty(workspace.today),
      step: 3,
      context: a.context,
      fields: a.fields,
      registry: a.registry_snapshot,
      alreadyUsed: a.already_used,
      evidence: a.evidence,
      note: a.note || "",
      editing: a,
    });
    setSaved(null);
    setDetail(null);
    navigate("record");
  };
  if (!loaded)
    return (
      <section className="panel">
        <p>กำลังเปิดร่างที่เก็บไว้…</p>
      </section>
    );
  if (amendment)
    return (
      <AmendmentForm
        activity={amendment}
        workspace={workspace}
        onDone={() => {
          setAmendment(null);
          refresh();
        }}
      />
    );
  if (requestNew)
    return (
      <InputRequestForm
        workspace={workspace}
        initialName={query || draft.fields.item || ""}
        onDone={() => {
          setRequestNew(false);
          refresh();
          setMessage("กลับจากคำขอปัจจัยแล้ว ตรวจผลได้ในกล่องแจ้งเตือน");
        }}
      />
    );
  const plot = workspace.plots.find((p) => p.id === draft.context.plot_id);
  const tasks = activities.filter((a) => a.status === "returned");
  const renderOutbox = () =>
    outbox.length > 0 && (
      <div className="outbox panel">
        <WifiOff size={23} />
        <div>
          <strong>
            {sending ? "กำลังส่ง" : `รอส่ง ${outbox.length} รายการ`}
          </strong>
          <p>เก็บข้อมูลในเครื่องแล้ว ส่งซ้ำไม่สร้างรายการซ้ำ</p>
        </div>
        <button
          className="secondary"
          disabled={sending || !online}
          onClick={() => void flush()}
        >
          <RotateCcw size={18} />
          ลองส่งอีกครั้ง
        </button>
      </div>
    );
  const renderRecord = (a: Entity) => (
    <button
      key={a.id}
      className="history-card"
      onClick={async () => {
        setDetail(a);
        try {
          setHistory(await api(`/audit/activity/${a.id}`));
        } catch (e) {
          setMessage((e as Error).message);
        }
      }}
    >
      <span className="small-icon">
        <Leaf />
      </span>
      <div>
        <small>
          {dayLabel(a.context.activity_date)} · {a.plot.name}
        </small>
        <h3>
          {activityNames[a.context.activity]} · {a.fields.item}
        </h3>
        <p>
          {a.fields.quantity} {a.fields.unit}
        </p>
        <span className="status-pill">{statuses[a.status]}</span>
      </div>
      <ChevronRight />
    </button>
  );
  return (
    <>
      {message && (
        <div className="notice" role="status">
          <AlertCircle size={19} />
          {message}
        </div>
      )}
      {!online && (
        <div className="notice">
          <WifiOff size={19} />
          ออฟไลน์ · ร่างและเสียงเก็บในเครื่อง
        </div>
      )}
      {renderOutbox()}
      {view === "home" && (
        <>
          <div className="intro">
            <div>
              <span className="eyebrow">วันนี้ในแปลงของเรา</span>
              <h1>สวัสดี {user.name.split(" ")[0]}</h1>
              <p>เลือกสิ่งที่อยากทำ แล้วค่อย ๆ บันทึกไปด้วยกัน</p>
            </div>
            <Leaf size={58} strokeWidth={1} />
          </div>
          <div className="home-grid">
            <button
              className="home-tile primary-tile"
              onClick={() => {
                setSaved(null);
                navigate("record");
              }}
            >
              <Mic size={32} />
              <strong>บันทึกกิจกรรม</strong>
              <span>เลือกแปลง แล้วเล่าให้ฟัง</span>
            </button>
            <button
              className="home-tile"
              onClick={() => navigate("corrections")}
            >
              <RotateCcw size={30} />
              <strong>งานที่ต้องแก้ไข</strong>
              <span>{tasks.length + otherTasks.length} งานรอคุณตรวจ</span>
            </button>
            <button className="home-tile" onClick={() => navigate("history")}>
              <History size={30} />
              <strong>ประวัติของฉัน</strong>
              <span>ดูสิ่งที่ส่งและผลการตรวจ</span>
            </button>
            <button className="home-tile" onClick={() => navigate("favorites")}>
              <Star size={30} />
              <strong>รายการโปรด</strong>
              <span>ปัจจัยที่ใช้ประจำ สูงสุด 3 รายการ</span>
            </button>
          </div>
          <section className="home-tip">
            <Leaf size={24} />
            <p>
              ข้อมูลสมาชิกและทะเบียนในพื้นที่นี้เป็นข้อมูลสาธิต
              <br />
              การส่งกิจกรรมยังต้องให้เจ้าหน้าที่ตรวจและผู้จัดการอนุมัติภายใน
            </p>
          </section>
        </>
      )}
      {(view === "history" || view === "corrections") && (
        <>
          <div className="intro">
            <div>
              <span className="eyebrow">งานของคุณ</span>
              <h1>
                {view === "history" ? "ประวัติของฉัน" : "งานที่ต้องแก้ไข"}
              </h1>
            </div>
            <button className="primary" onClick={() => navigate("record")}>
              <Plus size={19} />
              บันทึกงาน
            </button>
          </div>
          {detail ? (
            <section className="panel">
              <button className="text-button" onClick={() => setDetail(null)}>
                <ArrowLeft size={19} />
                กลับประวัติ
              </button>
              <h2>
                {detail.fields.item} · {detail.plot.name}
              </h2>
              <p>
                {detail.fields.quantity} {detail.fields.unit} ·{" "}
                {statuses[detail.status]}
              </p>
              {detail.return_reason && (
                <div className="notice">
                  เหตุผลส่งกลับ: {detail.return_reason}
                </div>
              )}
              <details className="transcript">
                <summary>ข้อความต้นฉบับและข้อเสนอ AI</summary>
                <p>{detail.original_transcript || "กรอกโดยเลือกหรือพิมพ์"}</p>
                <p>
                  {detail.ai_proposal
                    ? `${detail.ai_proposal.item || "ยังไม่ระบุชื่อ"} · ${detail.ai_proposal.quantity ?? "ยังไม่ระบุปริมาณ"} ${detail.ai_proposal.unit || ""}`
                    : "ไม่มีข้อเสนอ AI"}
                </p>
              </details>
              {detail.proposal_history?.length > 1 && (
                <details className="transcript">
                  <summary>คำพูดแก้ไขแต่ละครั้ง</summary>
                  {detail.proposal_history.map((p: any, i: number) => (
                    <p key={i}>
                      {i + 1}. {p.source.text}
                    </p>
                  ))}
                </details>
              )}
              {detail.rule_flags.map((f: any) => (
                <div key={f.code} className="notice">
                  {f.message}
                </div>
              ))}
              {detail.status === "returned" && (
                <button
                  className="primary"
                  onClick={() => void editReturned(detail)}
                >
                  <RotateCcw size={18} />
                  แก้ไขข้อมูลและส่งใหม่
                </button>
              )}
              {detail.status === "internally_approved" && (
                <button
                  className="secondary"
                  onClick={() => setAmendment(detail)}
                >
                  <Plus size={18} />
                  ขอแก้ไขเวอร์ชันใหม่
                </button>
              )}
              <h3 className="spaced">ประวัติการดำเนินการ</h3>
              <ol className="timeline">
                {history.map((e) => (
                  <li key={e.id}>
                    <strong>
                      {e.actor_id} · {e.event}
                    </strong>
                    <span>
                      {e.reason || "บันทึกการเปลี่ยนสถานะ"} ·{" "}
                      {new Date(e.created_at).toLocaleString("th-TH")}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : (
            <div className="history-list">
              {view === "corrections" &&
                otherTasks.map((t) => (
                  <button
                    className="history-card"
                    key={t.id}
                    onClick={() => setWorkDetail(t)}
                  >
                    <div>
                      <h3>
                        {t.name || t.description || "คำขอที่ต้องให้ข้อมูล"}
                      </h3>
                      <p>
                        {statuses[t.status]} ·{" "}
                        {t.last_reason || t.due_date || ""}
                      </p>
                    </div>
                    <ChevronRight />
                  </button>
                ))}
              {view === "corrections" && workDetail && (
                <WorkDetail
                  workspace={workspace}
                  item={workDetail}
                  kind={workDetail.kind}
                  onBack={() => setWorkDetail(null)}
                  onChange={() => {
                    setWorkDetail(null);
                    void api("/tasks").then((result) =>
                      setOtherTasks(
                        result.tasks.filter(
                          (x: Entity) => x.kind !== "activity",
                        ),
                      ),
                    );
                    refresh();
                  }}
                />
              )}
              {(view === "corrections" ? tasks : activities).map(renderRecord)}
              {!(view === "corrections" ? tasks : activities).length &&
                !otherTasks.length && (
                  <section className="panel empty-state">
                    <CheckCircle2 size={40} />
                    <h2>ยังไม่มีรายการในหน้านี้</h2>
                    <p>งานที่คุณส่งจะแสดงพร้อมสถานะจริง</p>
                  </section>
                )}
            </div>
          )}
        </>
      )}
      {view === "favorites" && (
        <>
          <div className="intro">
            <div>
              <span className="eyebrow">เลือกครั้งเดียว ใช้ง่ายขึ้นทุกวัน</span>
              <h1>รายการโปรด</h1>
              <p>ปักหมุดได้ไม่เกิน 3 รายการ ไม่คัดลอกปริมาณหรือวันที่เดิม</p>
            </div>
            <Star size={42} />
          </div>
          <section className="panel">
            <div className="favorite-list">
              {favorites.map((e) => (
                <div className="favorite-row" key={e.id}>
                  <Star size={22} />
                  <div>
                    <strong>{e.name}</strong>
                    <p>
                      {statuses[e.status]} {e.reasons?.join(", ")}
                    </p>
                  </div>
                  <button
                    className="text-button"
                    onClick={async () => {
                      await api("/favorites/" + e.id, undefined, {
                        method: "DELETE",
                      });
                      await loadChoices();
                    }}
                  >
                    <Trash2 size={18} />
                    นำออก
                  </button>
                </div>
              ))}
            </div>
            <label>
              ค้นหาปัจจัยเพื่อปักหมุด
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ชื่อปุ๋ย น้ำหมัก หรือชื่อเรียกอื่น"
              />
            </label>
            <div className="registry-results">
              {entries
                .filter((e) => e.name)
                .map((e) => (
                  <div className="registry-row" key={e.id}>
                    <div>
                      <strong>{e.name}</strong>
                      <small>
                        {e.formula} · {statuses[e.status]}
                      </small>
                    </div>
                    <button className="secondary" onClick={() => void pin(e)}>
                      <Star size={18} />
                      ปักหมุด
                    </button>
                  </div>
                ))}
            </div>
          </section>
        </>
      )}
      {replaceFor && (
        <section className="panel replacement">
          <h2>ครบ 3 รายการแล้ว นำรายการไหนออก</h2>
          <p>เพื่อปักหมุด {replaceFor.name}</p>
          {allFavorites.map((f) => (
            <button
              className="secondary"
              key={f.id}
              onClick={() => void pin(replaceFor, f.id)}
            >
              <RotateCcw size={18} />
              แทนที่ {f.name}
            </button>
          ))}
          <button className="text-button" onClick={() => setReplaceFor(null)}>
            ยกเลิก
          </button>
        </section>
      )}
      {view === "record" &&
        (saved ? (
          <section className="panel success-panel">
            <div className="success-icon">
              <CheckCircle2 size={45} />
            </div>
            <span className="eyebrow">งานของคุณมีผู้รับแล้ว</span>
            <h1>ส่งกิจกรรมเรียบร้อย</h1>
            <p>
              {saved.plot.name} · {saved.fields.item} {saved.fields.quantity}{" "}
              {saved.fields.unit}
            </p>
            <div className="notice success-note">
              <Send size={20} />
              เข้าคิวทีมส่งเสริมแล้ว ยังไม่ใช่การอนุมัติภายใน
            </div>
            <div className="panel-actions">
              <button className="secondary" onClick={() => navigate("history")}>
                <History size={19} />
                ดูประวัติ
              </button>
              <button className="primary" onClick={() => void fresh()}>
                <Plus size={19} />
                บันทึกอีกงาน
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="intro">
              <div>
                <span className="eyebrow">บันทึกง่าย เก็บได้ทั้งฤดู</span>
                <h1>
                  {
                    [
                      "",
                      "วันนี้ทำแปลงไหน",
                      "วันนี้ทำอะไร",
                      "ใส่รายละเอียด",
                      "ตรวจแล้วส่ง",
                    ][draft.step]
                  }
                </h1>
                <p>
                  {draft.step === 3
                    ? "เลือกหรือพิมพ์ได้ จะพูดเสริมก็ได้"
                    : draft.step === 4
                      ? "ตรวจข้อมูลล่าสุดก่อนส่งให้ทีมส่งเสริม"
                      : "ข้อมูลที่เลือกจะใช้ในขั้นต่อไป"}
                </p>
              </div>
            </div>
            <ol className="stepper">
              {["เลือกแปลง", "เลือกกิจกรรม", "ใส่รายละเอียด", "ตรวจและส่ง"].map(
                (s, i) => (
                  <li
                    key={s}
                    className={
                      draft.step === i + 1
                        ? "current"
                        : draft.step > i + 1
                          ? "done"
                          : ""
                    }
                  >
                    <span className="step-number">
                      {draft.step > i + 1 ? <Check size={16} /> : i + 1}
                    </span>
                    {s}
                  </li>
                ),
              )}
            </ol>
            <section className="panel farmer-form">
              {draft.step === 1 && (
                <>
                  <div className="farm-plots">
                    {workspace.plots.map((p) => (
                      <button
                        className={
                          "farm-plot " +
                          (p.id === draft.context.plot_id ? "chosen" : "")
                        }
                        key={p.id}
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            context: {
                              ...d.context,
                              plot_id: p.id,
                              cycle_id: p.cycle_id,
                            },
                            confirmed: false,
                          }))
                        }
                      >
                        <span className="plot-pictogram">
                          <Leaf size={33} />
                        </span>
                        <div>
                          <h3>{p.name}</h3>
                          <p>
                            {p.crop} · {p.area} ไร่
                          </p>
                          <small>
                            {
                              workspace.members.find(
                                (m) => m.id === p.member_id,
                              )?.name
                            }{" "}
                            · {p.cycle}
                          </small>
                        </div>
                        <span className="radio-check">
                          {p.id === draft.context.plot_id && (
                            <Check size={16} />
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                  {draft.context.plot_id && (
                    <label className="spaced">
                      รอบการผลิต
                      <select
                        value={draft.context.cycle_id || ""}
                        onChange={(e) => ctx("cycle_id", e.target.value)}
                      >
                        {workspace.cycles
                          .filter((c) => c.plot_id === draft.context.plot_id)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} · {c.standard}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </>
              )}
              {draft.step === 2 && (
                <>
                  <div className="context-strip">
                    <MapPin size={17} />
                    {plot?.name}
                  </div>
                  <div className="activity-grid">
                    {Object.entries(activityNames).map(([id, name]) => (
                      <button
                        className={
                          "activity-card " +
                          (draft.context.activity === id ? "chosen" : "")
                        }
                        key={id}
                        onClick={() => {
                          if (draft.context.activity === id) return;
                          dirty.current = {};
                          setDraft((d) => ({
                            ...d,
                            context: { ...d.context, activity: id },
                            registry: null,
                            proposal: null,
                            proposals: [],
                            fields: {
                              item:
                                id === "harvest" || id === "deliver"
                                  ? workspace.cycles.find(
                                      (c) => c.id === d.context.cycle_id,
                                    )?.crop
                                  : null,
                              quantity: null,
                              unit: null,
                              sacks: null,
                              destination: null,
                            },
                            touched: {},
                            confirmed: false,
                          }));
                        }}
                      >
                        <Leaf size={24} />
                        <strong>{name}</strong>
                      </button>
                    ))}
                  </div>
                  <label className="spaced">
                    วันที่ทำกิจกรรม
                    <input
                      type="date"
                      max={workspace.today}
                      value={draft.context.activity_date}
                      onChange={(e) => ctx("activity_date", e.target.value)}
                    />
                  </label>
                  <div className="chips spaced">
                    <button
                      className="secondary"
                      onClick={() => ctx("activity_date", workspace.today)}
                    >
                      <CalendarDays size={17} />
                      วันนี้
                    </button>
                    <button
                      className="secondary"
                      onClick={() => {
                        const d = new Date(workspace.today + "T12:00:00+07:00");
                        d.setDate(d.getDate() - 1);
                        ctx(
                          "activity_date",
                          new Intl.DateTimeFormat("sv-SE", {
                            timeZone: "Asia/Bangkok",
                          }).format(d),
                        );
                      }}
                    >
                      <History size={17} />
                      เมื่อวาน
                    </button>
                  </div>
                  <p className="date-caption">
                    {dayLabel(draft.context.activity_date)} · เวลาไทย
                  </p>
                </>
              )}
              {draft.step === 3 && (
                <>
                  <div className="context-strip">
                    <MapPin size={17} />
                    {plot?.name}
                    <Leaf size={17} />
                    {activityNames[draft.context.activity]}
                    <CalendarDays size={17} />
                    {dayLabel(draft.context.activity_date)}
                  </div>
                  {["input", "plant"].includes(draft.context.activity) && (
                    <>
                      <h2>
                        <Star size={20} />
                        รายการโปรด
                      </h2>
                      <div className="favorite-buttons">
                        {favorites.map((f) => (
                          <button
                            key={f.id}
                            className={
                              "secondary " + (!f.usable ? "unavailable" : "")
                            }
                            disabled={!f.usable && !draft.alreadyUsed}
                            onClick={() => select(f)}
                          >
                            <Star size={18} />
                            <span>
                              {f.name}
                              <small>
                                {f.usable ? "พร้อมใช้" : f.reasons?.join(", ")}
                              </small>
                            </span>
                          </button>
                        ))}
                      </div>
                      {recent.length > 0 && (
                        <details className="recent-list">
                          <summary>
                            <History size={18} />
                            ใช้ล่าสุด (แยกจากรายการโปรด)
                          </summary>
                          {recent
                            .filter((r) => r.category !== "receiving_point")
                            .map((r) => (
                              <button
                                key={r.id}
                                className="text-button"
                                onClick={() => select(r)}
                              >
                                <Leaf size={16} />
                                {r.name}
                              </button>
                            ))}
                        </details>
                      )}
                      <label className="spaced">
                        ค้นหารายการจากทะเบียน
                        <input
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="ชื่อ รหัส หรือชื่อเรียกอื่น"
                        />
                      </label>
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={draft.alreadyUsed}
                          onChange={(e) =>
                            set({ alreadyUsed: e.target.checked })
                          }
                        />
                        แจ้งสิ่งที่ใช้ไปแล้ว รวมรายการที่ยังไม่อนุมัติ
                      </label>
                      <div className="registry-results">
                        {entries.map((e) => (
                          <div
                            className={
                              "registry-row " +
                              (draft.registry?.id === e.id ? "chosen" : "")
                            }
                            key={e.id}
                          >
                            <button
                              className="registry-select"
                              onClick={() => select(e)}
                            >
                              <Leaf size={20} />
                              <span>
                                <strong>{e.name}</strong>
                                <small>
                                  {e.formula} ·{" "}
                                  {e.usable
                                    ? "พร้อมใช้"
                                    : e.reasons?.join(", ")}
                                </small>
                              </span>
                              {draft.registry?.id === e.id && (
                                <Check size={18} />
                              )}
                            </button>
                            <button
                              className="text-button"
                              aria-label={"ปักหมุด " + e.name}
                              onClick={() => void pin(e)}
                            >
                              <Star size={18} />
                              <span>ปักหมุด</span>
                            </button>
                          </div>
                        ))}
                      </div>
                      <button
                        className="text-button"
                        onClick={() => {
                          set({ registry: null });
                          field("item", query || draft.fields.item);
                          setMessage(
                            "ระบุชื่อที่ใช้จริงได้ รายการนอกทะเบียนจะส่งให้เจ้าหน้าที่ตรวจ",
                          );
                        }}
                      >
                        <Plus size={17} />
                        ไม่ใช่รายการเหล่านี้ / ระบุชื่อที่ใช้จริง
                      </button>
                      <button
                        className="text-button"
                        onClick={() => setRequestNew(true)}
                      >
                        <Plus size={17} />
                        ขอเพิ่มรายการในทะเบียน
                      </button>
                    </>
                  )}
                  <div className="form-grid spaced">
                    <label className="wide">
                      รายการ / ชื่อปัจจัย
                      <div className="field-with-voice">
                        <input
                          aria-label="รายการ"
                          value={draft.fields.item || ""}
                          onChange={(e) => {
                            set({ registry: null });
                            field("item", e.target.value);
                          }}
                        />
                        <button
                          className="secondary"
                          onClick={() => setTarget("item")}
                        >
                          <Mic size={17} />
                          พูดแก้
                        </button>
                      </div>
                    </label>
                    <label>
                      ปริมาณ
                      <div className="field-with-voice">
                        <input
                          type="number"
                          aria-label="ปริมาณ"
                          min="0.001"
                          step="any"
                          inputMode="decimal"
                          value={draft.fields.quantity ?? ""}
                          onChange={(e) =>
                            field(
                              "quantity",
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                            )
                          }
                        />
                        <button
                          className="text-button"
                          onClick={() => setTarget("quantity")}
                        >
                          <Mic size={17} />
                          พูดแก้
                        </button>
                      </div>
                    </label>
                    <label>
                      หน่วย
                      <div className="field-with-voice">
                        <select
                          aria-label="หน่วย"
                          value={draft.fields.unit || ""}
                          onChange={(e) =>
                            field("unit", e.target.value || null)
                          }
                        >
                          <option value="">เลือกหน่วย</option>
                          {(["plant", "harvest", "deliver"].includes(
                            draft.context.activity,
                          )
                            ? ["กิโลกรัม", "กรัม", "ตัน"]
                            : ["กิโลกรัม", "กรัม", "ตัน", "ลิตร", "มิลลิลิตร"]
                          ).map((u) => (
                            <option key={u}>{u}</option>
                          ))}
                        </select>
                        <button
                          className="text-button"
                          onClick={() => setTarget("unit")}
                        >
                          <Mic size={17} />
                          พูดแก้
                        </button>
                      </div>
                    </label>
                    {draft.context.activity === "deliver" && (
                      <>
                        <label>
                          จำนวนกระสอบ (ถ้ามี)
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={draft.fields.sacks ?? ""}
                            onChange={(e) =>
                              field(
                                "sacks",
                                e.target.value === ""
                                  ? null
                                  : Number(e.target.value),
                              )
                            }
                          />
                        </label>
                        <label>
                          จุดรับผลผลิต
                          <input
                            list="point-list"
                            value={draft.fields.destination || ""}
                            onChange={(e) =>
                              field("destination", e.target.value)
                            }
                          />
                          <datalist id="point-list">
                            {entries.map((p) => (
                              <option key={p.id}>{p.name}</option>
                            ))}
                          </datalist>
                        </label>
                      </>
                    )}
                  </div>
                  <VoiceInput
                    context={draft.context}
                    blob={draft.blob}
                    onBlob={(b) =>
                      set({
                        blob: b,
                        ...(!target
                          ? { proposal: null, proposals: [], confirmed: false }
                          : {}),
                      })
                    }
                    textState={draft.voiceText}
                    onTextState={(patch) =>
                      setDraft((d) => ({
                        ...d,
                        voiceText: {
                          raw: d.voiceText?.raw || "",
                          typed: d.voiceText?.typed || "",
                          ...patch,
                        },
                      }))
                    }
                    onStarted={() => ({ ...dirty.current })}
                    onResult={proposal}
                    target={target}
                    onDone={() => setTarget(null)}
                  />
                  {draft.proposal && (
                    <details className="transcript" open>
                      <summary>
                        <Leaf size={18} />
                        ข้อมูลที่ระบบเสนอ
                      </summary>
                      <div className="proposal-grid">
                        {Object.entries(draft.proposal.fields)
                          .filter(([, v]) => v !== null)
                          .map(([k, v]) => (
                            <span key={k}>
                              {
                                (
                                  {
                                    item: "รายการ",
                                    quantity: "ปริมาณ",
                                    unit: "หน่วย",
                                    sacks: "กระสอบ",
                                    destination: "จุดรับ",
                                  } as any
                                )[k]
                              }
                              : {String(v)}
                            </span>
                          ))}
                      </div>
                      {draft.proposal.item_candidates?.length > 1 && (
                        <div className="notice">
                          <AlertCircle size={19} />
                          <div>
                            ชื่อใกล้กันหลายสูตร กรุณาเลือกให้ตรง
                            <div className="chips">
                              {draft.proposal.item_candidates.map(
                                (name: string) => (
                                  <button
                                    className="secondary"
                                    key={name}
                                    onClick={() => {
                                      const e = entries.find(
                                        (x) => x.name === name,
                                      );
                                      if (e) select(e);
                                      else field("item", name);
                                    }}
                                  >
                                    {name}
                                  </button>
                                ),
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </details>
                  )}
                  <label className="button secondary upload spaced">
                    <Upload size={18} />
                    แนบหลักฐาน
                    <input
                      type="file"
                      accept="image/png,image/jpeg,application/pdf"
                      onChange={(e) => {
                        if (e.target.files?.[0])
                          void uploadEvidence(e.target.files[0]);
                      }}
                    />
                  </label>
                  <small>แนบแล้ว {draft.evidence.length} ไฟล์</small>
                </>
              )}
              {draft.step === 4 && (
                <>
                  <div className="review-heading">
                    <CheckCircle2 size={35} />
                    <div>
                      <h2>งานนี้ ตรงตามที่ทำไหม</h2>
                      <p>ข้อมูลที่ส่งเป็นข้อมูลล่าสุดหลังคุณแก้ไข</p>
                    </div>
                  </div>
                  <div className="summary-grid">
                    <span>
                      แปลง<strong>{plot?.name}</strong>
                    </span>
                    <span>
                      วันที่
                      <strong>{dayLabel(draft.context.activity_date)}</strong>
                    </span>
                    <span>
                      กิจกรรม
                      <strong>{activityNames[draft.context.activity]}</strong>
                    </span>
                    <span>
                      รายการ<strong>{draft.fields.item}</strong>
                    </span>
                    <span>
                      ปริมาณ
                      <strong>
                        {draft.fields.quantity} {draft.fields.unit}
                      </strong>
                    </span>
                    {draft.fields.destination && (
                      <span>
                        จุดรับ<strong>{draft.fields.destination}</strong>
                      </span>
                    )}
                  </div>
                  <label className="spaced">
                    วันที่ทำกิจกรรม
                    <div className="field-with-voice">
                      <input
                        type="date"
                        max={workspace.today}
                        value={draft.context.activity_date}
                        onChange={(e) => ctx("activity_date", e.target.value)}
                      />
                      <button
                        className="secondary"
                        onClick={() => {
                          setTarget("activity_date");
                          set({ step: 3 });
                        }}
                      >
                        <Mic size={17} />
                        พูดแก้
                      </button>
                    </div>
                  </label>
                  {needsConfirm && (
                    <div className="conflict-box">
                      <strong>
                        <AlertCircle size={20} />
                        ตรวจข้อมูลที่ต่างจากคำพูด
                      </strong>
                      {draft.proposal.conflicts.map((c: string) => (
                        <p key={c}>{c}</p>
                      ))}
                      {draft.proposal.suggested_context?.activity_date && (
                        <button
                          className="secondary"
                          onClick={() =>
                            ctx(
                              "activity_date",
                              draft.proposal.suggested_context.activity_date,
                            )
                          }
                        >
                          ใช้วันที่ในคำพูด{" "}
                          {dayLabel(
                            draft.proposal.suggested_context.activity_date,
                          )}
                        </button>
                      )}
                      {draft.proposal.suggested_context?.plot_id &&
                        draft.proposal.suggested_context.plot_id !==
                          draft.context.plot_id && (
                          <button
                            className="secondary"
                            onClick={() => {
                              const p = workspace.plots.find(
                                (p) =>
                                  p.id ===
                                  draft.proposal.suggested_context.plot_id,
                              );
                              if (p) {
                                ctx("plot_id", p.id);
                                ctx("cycle_id", p.cycle_id);
                              }
                            }}
                          >
                            ใช้แปลงในคำพูด{" "}
                            {
                              workspace.plots.find(
                                (p) =>
                                  p.id ===
                                  draft.proposal.suggested_context.plot_id,
                              )?.name
                            }
                          </button>
                        )}
                      {draft.proposal.suggested_context?.activity &&
                        draft.proposal.suggested_context.activity !==
                          draft.context.activity && (
                          <button
                            className="secondary"
                            onClick={() => {
                              ctx(
                                "activity",
                                draft.proposal.suggested_context.activity,
                              );
                              set({ registry: null, step: 3 });
                            }}
                          >
                            ใช้กิจกรรมในคำพูด{" "}
                            {
                              activityNames[
                                draft.proposal.suggested_context.activity
                              ]
                            }
                          </button>
                        )}
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={draft.confirmed}
                          onChange={(e) => set({ confirmed: e.target.checked })}
                        />
                        ยืนยันใช้แปลง วันที่ และกิจกรรมตามแบบฟอร์มนี้
                      </label>
                    </div>
                  )}
                  <button className="secondary spaced" onClick={read}>
                    <Volume2 size={19} />
                    อ่านสรุปข้อมูลล่าสุด
                  </button>
                  {readMessage && <p className="muted">{readMessage}</p>}
                  <div className="notice">
                    <Send size={19} />
                    ส่งให้ทีมส่งเสริมตรวจความครบ
                    ก่อนผู้ตรวจและผู้จัดการพิจารณาต่อ
                  </div>
                </>
              )}
              <div className="panel-actions">
                <button
                  className="secondary"
                  onClick={() =>
                    draft.step === 1
                      ? navigate("home")
                      : set({ step: draft.step - 1 })
                  }
                >
                  <ArrowLeft size={18} />
                  ย้อนกลับ
                </button>
                {draft.step < 4 ? (
                  <button
                    className="primary"
                    disabled={
                      !draft.context.plot_id ||
                      !draft.context.cycle_id ||
                      !draft.context.activity_date ||
                      (draft.step === 3 && !valid)
                    }
                    onClick={() => set({ step: draft.step + 1 })}
                  >
                    ไปต่อ
                    <ArrowRight size={18} />
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={
                      !valid || sending || (needsConfirm && !draft.confirmed)
                    }
                    onClick={() => void send()}
                  >
                    <Send size={19} />
                    {sending ? "กำลังส่ง" : "ยืนยันและส่ง"}
                  </button>
                )}
              </div>
            </section>
          </>
        ))}
    </>
  );
}
