import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Leaf,
  Star,
  Mic,
  Droplets,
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
  activityLabel,
  dayLabel,
  statuses,
  Entity,
  Workspace,
} from "./client";
import { loadLocal, saveLocal, saveLocalEntries, removeLocal } from "./offline";
import VoiceInput from "./VoiceInput";
import VoiceFirstEntry, { CapturedSpeech } from "./VoiceFirstEntry";
import {
  cyclesOnDay,
  initialGrowingContext,
  recordComplete,
  uniqueRegistryMatch,
  hasDraftContent,
  unfinishedDrafts,
} from "./recordFlow";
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
  quickStart?: boolean;
  inputKind?: "fertilizer" | "ferment" | null;
  voiceFirst?: boolean;
  capture?: CapturedSpeech | null;
};
const empty = (today: string): LocalDraft => ({
  id: crypto.randomUUID(),
  step: 2,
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
  initialCategory = "fertilizer",
  onDone,
}: {
  workspace: Workspace;
  initialName?: string;
  initialCategory?: "seed" | "fertilizer" | "ferment";
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    name: initialName,
    category: initialCategory as string,
    formula: "",
    source: "",
    purpose: "",
    allowed_units: [initialCategory === "ferment" ? "ลิตร" : "กิโลกรัม"],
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
    storedDraftsKey = "drafts:" + user.id,
    outboxKey = "outbox:" + user.id;
  const [draft, setDraft] = useState<LocalDraft>(empty(workspace.today)),
    [loaded, setLoaded] = useState(false),
    [outbox, setOutbox] = useState<any[]>([]),
    [storedDrafts, setStoredDrafts] = useState<LocalDraft[]>([]),
    [resumeList, setResumeList] = useState(false),
    [switchingDraft, setSwitchingDraft] = useState(false),
    [online, setOnline] = useState(navigator.onLine),
    [sending, setSending] = useState(false),
    [message, setMessage] = useState(""),
    [entries, setEntries] = useState<Entity[]>([]),
    [entriesScope, setEntriesScope] = useState(""),
    [activities, setActivities] = useState<Entity[]>([]),
    [activitiesLoaded, setActivitiesLoaded] = useState(false),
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
    [workList, setWorkList] = useState<"plant" | "harvest" | null>(null),
    [choosingWork, setChoosingWork] = useState(true),
    [manualEntry, setManualEntry] = useState(false),
    [reviewEdit, setReviewEdit] = useState<string | null>(null),
    [reviewAudioUrl, setReviewAudioUrl] = useState(""),
    [replaceFor, setReplaceFor] = useState<Entity | null>(null);
  const dirty = useRef<Record<string, number>>({}),
    syncing = useRef(false),
    choicesRequest = useRef(0),
    draftRef = useRef(draft);
  const storedDraftsRef = useRef(storedDrafts),
    switchingDraftRef = useRef(false);
  storedDraftsRef.current = storedDrafts;
  const recordHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!draft.blob) {
      setReviewAudioUrl("");
      return;
    }
    const url = URL.createObjectURL(draft.blob);
    setReviewAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [draft.blob]);
  draftRef.current = draft;
  useEffect(() => {
    if (view === "record" && loaded && !saved) {
      recordHeading.current?.focus({ preventScroll: true });
      recordHeading.current?.scrollIntoView({ block: "start" });
    }
  }, [view, loaded, draft.step, saved?.id]);
  const set = (patch: Partial<LocalDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const field = (name: string, value: any) => {
    dirty.current[name] = (dirty.current[name] || 0) + 1;
    setDraft((d) => ({
      ...d,
      fields: { ...d.fields, [name]: value },
      touched: { ...dirty.current },
      confirmed: false,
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
  const chooseGrowingContext = (plotId: string, cycleId: string) => {
    const current = draftRef.current;
    if (
      current.context.plot_id === plotId &&
      current.context.cycle_id === cycleId
    )
      return;
    const cycle = workspace.cycles.find(
      (c) => c.id === cycleId && c.plot_id === plotId,
    );
    const product = ["harvest", "deliver"].includes(current.context.activity)
      ? cycle?.crop
      : null;
    for (const name of ["plot_id", "cycle_id", ...(product ? ["item"] : [])]) {
      dirty.current[name] = (dirty.current[name] || 0) + 1;
    }
    setDraft((d) => ({
      ...d,
      context: { ...d.context, plot_id: plotId, cycle_id: cycleId },
      fields: product ? { ...d.fields, item: product } : d.fields,
      registry: product ? null : d.registry,
      touched: { ...dirty.current },
      confirmed: false,
      step:
        d.step <= 2 &&
        cycleId &&
        cycle &&
        cycle.starts_on <= d.context.activity_date &&
        cycle.ends_on >= d.context.activity_date &&
        (d.context.activity === "plant" || d.inputKind)
          ? 3
          : d.step,
    }));
  };
  const chooseCareActivity = (
    activity: string,
    inputKind: LocalDraft["inputKind"],
  ) => {
    const current = draftRef.current;
    const changed =
      current.context.activity !== activity ||
      (!!current.inputKind && current.inputKind !== inputKind);
    if (changed) dirty.current = {};
    setTarget(null);
    setQuery("");
    setDraft((d) => ({
      ...d,
      context: { ...d.context, activity },
      inputKind,
      step: cyclesOnDay(
        workspace.cycles,
        d.context.plot_id,
        d.context.activity_date,
      ).some((c) => c.id === d.context.cycle_id)
        ? 3
        : 2,
      ...(changed
        ? {
            registry: null,
            proposal: null,
            proposals: [],
            voiceText: undefined,
            blob: null,
            fields: {
              item: null,
              quantity: null,
              unit: null,
              sacks: null,
              destination: null,
            },
            touched: {},
          }
        : {}),
      confirmed: false,
    }));
  };
  useEffect(() => {
    let active = true;
    Promise.all([
      loadLocal<LocalDraft>(key),
      loadLocal<any[]>(outboxKey),
      loadLocal<LocalDraft[]>(storedDraftsKey),
    ])
      .then(([d, o, stored]) => {
        if (active) {
          if (d) {
            const hasContent = hasDraftContent(d);
            setDraft({
              ...d,
              step:
                !d.voiceFirst && !d.editing && hasContent
                  ? 4
                  : d.step === 1
                    ? 2
                    : d.step,
            });
            setChoosingWork(!hasContent && !d.voiceFirst);
            dirty.current = d.touched || {};
          }
          setOutbox(o || []);
          setStoredDrafts(stored || []);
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
    if (!loaded || view !== "record" || draft.step > 2 || draft.context.plot_id)
      return;
    const context = initialGrowingContext(
      workspace.plots,
      workspace.cycles,
      draft.context.activity_date,
    );
    if (context.plot_id)
      setDraft((d) => ({ ...d, context: { ...d.context, ...context } }));
  }, [
    loaded,
    view,
    draft.step,
    draft.context.plot_id,
    draft.context.activity_date,
    workspace.plots,
    workspace.cycles,
  ]);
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
    const request = ++choicesRequest.current;
    const scope = JSON.stringify([
      draft.context.plot_id,
      view === "favorites" ? "all" : draft.context.activity,
      draft.inputKind,
      draft.context.activity_date,
    ]);
    const filterKind = (items: Entity[]) =>
      view !== "favorites" &&
      draft.context.activity === "input" &&
      draft.inputKind
        ? items.filter((e) => e.category === draft.inputKind)
        : items;
    try {
      const params = new URLSearchParams({
        activity: view === "favorites" ? "all" : draft.context.activity,
        include_unapproved: String(draft.alreadyUsed),
        q: query,
      });
      if (
        draft.context.activity === "input" &&
        draft.inputKind &&
        view !== "favorites"
      )
        params.set("input_kind", draft.inputKind);
      if (draft.context.plot_id) params.set("plot_id", draft.context.plot_id);
      if (draft.context.activity_date)
        params.set("day", draft.context.activity_date);
      const [e, f, r] = await Promise.all([
        api<Entity[]>("/registry?" + params),
        api<Entity[]>(
          "/favorites?activity=" +
            (view === "favorites" ? "all" : draft.context.activity) +
            "&plot_id=" +
            draft.context.plot_id +
            (view !== "favorites" &&
            draft.context.activity === "input" &&
            draft.inputKind
              ? "&input_kind=" + draft.inputKind
              : ""),
        ),
        api<Entity[]>("/recent-inputs"),
      ]);
      if (request !== choicesRequest.current) return;
      setEntries(
        view === "favorites"
          ? e.filter((x) => x.category !== "receiving_point")
          : filterKind(e),
      );
      setEntriesScope(scope);
      setFavorites(filterKind(f));
      setRecent(
        filterKind(r).filter((e) =>
          draft.context.activity === "plant"
            ? e.category === "seed"
            : ["fertilizer", "ferment", "other"].includes(e.category),
        ),
      );
      await saveLocal("choices:" + user.id, {
        scope,
        entries: e,
        favorites: f,
        recent: r,
      });
    } catch {
      const cached = await loadLocal<any>("choices:" + user.id);
      if (cached && request === choicesRequest.current) {
        setEntries(filterKind(cached.entries));
        setEntriesScope(cached.scope || "");
        setFavorites(filterKind(cached.favorites));
        setRecent(filterKind(cached.recent));
      }
    }
  };
  useEffect(() => {
    if (loaded) void loadChoices();
  }, [
    draft.context.plot_id,
    draft.context.activity,
    draft.inputKind,
    draft.context.activity_date,
    draft.alreadyUsed,
    query,
    loaded,
    view,
    workspace,
  ]);
  useEffect(() => {
    if (
      view === "history" ||
      view === "corrections" ||
      view === "home" ||
      (view === "record" && draft.voiceFirst) ||
      (view === "record" && choosingWork)
    )
      api<Entity[]>("/activities")
        .then((rows) => {
          setActivities(rows);
          setActivitiesLoaded(true);
        })
        .catch(() => {
          setActivitiesLoaded(false);
          setMessage(
            "ยังโหลดรายการเดิมไม่ได้ กรุณาลองเปิดหน้านี้อีกครั้ง คำพูดยังอยู่",
          );
        });
    if (view === "corrections" || view === "home")
      api("/tasks")
        .then((result) =>
          setOtherTasks(
            result.tasks.filter((x: Entity) => x.kind !== "activity"),
          ),
        )
        .catch(() => {});
  }, [view, choosingWork, draft.voiceFirst]);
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
                input_kind: item.body.input_kind,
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
        if (storedDraftsRef.current.some((d) => d.id === item.id)) {
          const remainingDrafts = storedDraftsRef.current.filter(
            (d) => d.id !== item.id,
          );
          await saveLocal(storedDraftsKey, remainingDrafts);
          storedDraftsRef.current = remainingDrafts;
          setStoredDrafts(remainingDrafts);
        }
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
      confirmed: false,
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
          (value !== null || (name === "item" && !!result.item_notice)) &&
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
      const next = {
        ...d,
        fields,
        context,
        proposal: {
          ...result,
          fieldTarget,
          item_notice:
            fieldTarget && fieldTarget !== "item"
              ? !d.proposal?.fieldTarget || d.proposal.fieldTarget === "item"
                ? d.proposal?.item_notice || null
                : null
              : result.item_notice,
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
        registry:
          fields.item !== d.fields.item
            ? entriesScope ===
              JSON.stringify([
                context.plot_id,
                context.activity,
                d.inputKind,
                context.activity_date,
              ])
              ? uniqueRegistryMatch(entries, fields.item)
              : null
            : d.registry,
        confirmed: false,
      };
      if (
        recordComplete(next, workspace.cycles, workspace.today) &&
        (result.item_candidates?.length || 0) <= 1
      )
        next.step = 4;
      return next;
    });
    setReviewEdit(null);
    setMessage("");
  };
  const useSpokenDetails = () => {
    setDraft((d) => {
      if (!d.proposal) return d;
      const fields = { ...d.fields };
      for (const name of ["item", "quantity", "unit", "sacks", "destination"]) {
        const value = d.proposal.fields[name];
        if (
          value == null ||
          (d.proposal.fieldTarget && d.proposal.fieldTarget !== name)
        )
          continue;
        fields[name] = value;
        dirty.current[name] = (dirty.current[name] || 0) + 1;
      }
      return {
        ...d,
        fields,
        touched: { ...dirty.current },
        registry: fields.item !== d.fields.item ? null : d.registry,
        confirmed: false,
      };
    });
    setMessage("ใช้รายละเอียดจากคำพูดแล้ว ตรวจชื่อ ปริมาณ และหน่วยก่อนกดไปต่อ");
  };
  const valid = recordComplete(draft, workspace.cycles, workspace.today);
  useEffect(() => {
    if (
      !draft.voiceFirst ||
      view !== "record" ||
      !["plant", "input"].includes(draft.context.activity) ||
      entriesScope !==
        JSON.stringify([
          draft.context.plot_id,
          draft.context.activity,
          draft.inputKind,
          draft.context.activity_date,
        ]) ||
      draft.registry ||
      !draft.fields.item ||
      !draft.context.plot_id
    )
      return;
    const entry = uniqueRegistryMatch(entries, draft.fields.item);
    if (entry) setDraft((d) => ({ ...d, registry: entry }));
  }, [
    entries,
    entriesScope,
    view,
    draft.voiceFirst,
    draft.registry,
    draft.fields.item,
    draft.context.plot_id,
  ]);
  const validGrowingContext =
    cyclesOnDay(
      workspace.cycles,
      draft.context.plot_id,
      draft.context.activity_date,
    ).some((c) => c.id === draft.context.cycle_id) &&
    draft.context.activity_date <= workspace.today;
  useEffect(() => {
    if (
      view === "record" &&
      draft.context.activity === "deliver" &&
      (!draft.voiceFirst || draft.step === 4) &&
      !draft.fields.destination &&
      !dirty.current.destination &&
      entriesScope ===
        JSON.stringify([
          draft.context.plot_id,
          draft.context.activity,
          draft.inputKind,
          draft.context.activity_date,
        ]) &&
      entries[0]?.usable &&
      entries.length === 1
    ) {
      setDraft((d) => ({
        ...d,
        fields: { ...d.fields, destination: entries[0].name },
      }));
    }
  }, [
    view,
    draft.context.activity,
    draft.fields.destination,
    draft.voiceFirst,
    draft.step,
    entries,
    entriesScope,
  ]);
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
        input_kind:
          draft.context.activity === "input" ? draft.inputKind || null : null,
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
    setChoosingWork(user.role === "extension");
    navigate(user.role === "farmer" ? "home" : "record");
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
    const summary = `${p?.name || ""} วันที่ ${dayLabel(draft.context.activity_date)} ${activityLabel(draft.context.activity, draft.inputKind)} ${draft.fields.item || ""} จำนวน ${draft.fields.quantity || ""} ${draft.fields.unit || ""} ${draft.fields.destination ? "ส่งที่ " + draft.fields.destination : ""}`;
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
      inputKind:
        a.input_kind ||
        (["fertilizer", "ferment"].includes(a.registry_snapshot?.category)
          ? a.registry_snapshot.category
          : null),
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
        initialCategory={
          draft.context.activity === "plant"
            ? "seed"
            : draft.inputKind || "fertilizer"
        }
        onDone={() => {
          setRequestNew(false);
          refresh();
          setMessage("กลับจากคำขอปัจจัยแล้ว ตรวจผลได้ในกล่องแจ้งเตือน");
        }}
      />
    );
  const plot = workspace.plots.find((p) => p.id === draft.context.plot_id);
  const crop =
    workspace.cycles.find((c) => c.id === draft.context.cycle_id)?.crop ||
    plot?.crop ||
    "ผลผลิต";
  const itemLabels: Record<string, string> = {
    plant: "เมล็ดพันธุ์ที่ปลูก",
    input:
      draft.inputKind === "fertilizer"
        ? "ปุ๋ยที่ใส่"
        : draft.inputKind === "ferment"
          ? "น้ำหมักที่ใช้"
          : "ปุ๋ยหรือน้ำหมักที่ใช้",
    harvest: "ผลผลิตที่เก็บเกี่ยว",
    deliver: "ผลผลิตที่นำไปส่ง",
  };
  const itemLabel = itemLabels[draft.context.activity] || "รายการ";
  const speechExamples: Record<string, string> = {
    plant: `ปลูก${crop || "เมล็ดพันธุ์"} 20 กิโลกรัม`,
    input:
      draft.inputKind === "fertilizer"
        ? "ใส่ปุ๋ยคอก 20 กิโลกรัม"
        : "ใช้น้ำหมักหอยเชอรี่ 20 ลิตร",
    harvest: `เก็บ${crop} 80 กิโลกรัม`,
    deliver: `ส่ง${crop} 80 กิโลกรัม ไปจุดรับผลผลิต`,
  };
  const speechExample = speechExamples[draft.context.activity];
  const pendingDrafts = unfinishedDrafts(
    saved ? null : draft,
    storedDrafts,
    outbox.map((item) => item.id),
  );
  const switchDraft = async (next: LocalDraft) => {
    if (switchingDraftRef.current) return;
    switchingDraftRef.current = true;
    setSwitchingDraft(true);
    try {
      const library = unfinishedDrafts(
        !saved ? draftRef.current : null,
        storedDraftsRef.current,
        outbox.map((item) => item.id),
      ).filter((item) => item.id !== next.id);
      // Save both in one transaction before changing the screen. An entered
      // draft remains recoverable; an empty job never enters the library.
      await saveLocalEntries([
        [key, next],
        [storedDraftsKey, library],
      ]);
      storedDraftsRef.current = library;
      setStoredDrafts(library);
      draftRef.current = next;
      dirty.current = { ...next.touched };
      setDraft(next);
      setSaved(null);
      setTarget(null);
      setManualEntry(false);
      setReviewEdit(null);
      setMessage("");
      setWorkList(null);
      setResumeList(false);
      setChoosingWork(false);
      navigate("record");
    } catch {
      setMessage("เก็บบันทึกเดิมไม่สำเร็จ กรุณาลองอีกครั้ง ข้อมูลเดิมยังอยู่");
    } finally {
      switchingDraftRef.current = false;
      setSwitchingDraft(false);
    }
  };
  const startWork = (
    activity: string,
    source?: Entity,
    inputKind?: LocalDraft["inputKind"],
  ) => {
    const next = empty(workspace.today);
    next.voiceFirst = true;
    next.step = 0;
    next.inputKind = inputKind || null;
    next.context.activity = activity;
    Object.assign(
      next.context,
      initialGrowingContext(workspace.plots, workspace.cycles, workspace.today),
    );
    if (source) {
      next.context.plot_id = source.plot.id;
      next.context.cycle_id = source.cycle.id;
      next.fields.item =
        activity === "deliver" ? source.fields.item : source.cycle.crop;
      next.fields.unit = ["กิโลกรัม", "กรัม", "ตัน"].includes(
        source.fields.unit,
      )
        ? source.fields.unit
        : "กิโลกรัม";
      next.quickStart = true;
    }
    void switchDraft(next);
  };
  const supersededIds = new Set(
    activities.map((a) => a.supersedes_id).filter(Boolean),
  );
  const previousWork = activities
    .filter(
      (a) =>
        a.context.activity === workList &&
        !["draft", "returned"].includes(a.status) &&
        !supersededIds.has(a.id),
    )
    .sort((a, b) =>
      b.context.activity_date.localeCompare(a.context.activity_date),
    );
  const growingWork =
    workList === "plant"
      ? previousWork.filter(
          (a, i, all) => all.findIndex((b) => b.cycle.id === a.cycle.id) === i,
        )
      : previousWork;
  const spokenChanges =
    !!draft.proposal &&
    Object.entries(draft.proposal.fields).some(
      ([name, value]) =>
        value != null &&
        (!draft.proposal.fieldTarget || draft.proposal.fieldTarget === name) &&
        value !== draft.fields[name],
    );
  const missingDetails = [
    !draft.fields.item?.trim() && itemLabel,
    !(Number(draft.fields.quantity) > 0) && "ปริมาณ",
    !draft.fields.unit && "หน่วย",
    draft.context.activity === "deliver" &&
      !draft.fields.destination?.trim() &&
      "จุดรับผลผลิต",
  ].filter(Boolean);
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
          {activityLabel(
            a.context.activity,
            a.input_kind || a.registry_snapshot?.category,
          )}{" "}
          · {a.fields.item}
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
      {(view === "home" || (view === "record" && choosingWork)) && (
        <>
          <div className="intro">
            <div>
              <span className="eyebrow">วันนี้ในแปลงของเรา</span>
              <h1>
                {user.role === "extension"
                  ? "ช่วยบันทึกให้สมาชิก"
                  : `สวัสดี ${user.name.split(" ")[0]}`}
              </h1>
              <p>วันนี้ทำอะไร กดรูปงานแล้วพูดได้เลย</p>
            </div>
            <Leaf size={58} strokeWidth={1} />
          </div>
          {resumeList ? (
            <section
              className="panel simple-work-list"
              aria-label="บันทึกที่ค้างไว้"
            >
              <button
                className="text-button"
                onClick={() => setResumeList(false)}
              >
                <ArrowLeft size={22} /> กลับหน้าแรก
              </button>
              <h2>เลือกบันทึกที่ทำต่อ</h2>
              {pendingDrafts.map((item) => (
                <button
                  className="continue-work"
                  key={item.id}
                  disabled={switchingDraft}
                  onClick={() => void switchDraft(item)}
                >
                  <BookOpen size={28} />
                  <span>
                    <strong>
                      {activityLabel(item.context.activity, item.inputKind)}
                    </strong>
                    <span>
                      {item.fields.item ||
                        item.capture?.text ||
                        item.voiceText?.typed ||
                        item.note ||
                        "บันทึกเสียงและข้อมูลที่ใส่ไว้"}
                    </span>
                    {item.fields.quantity != null && (
                      <small>
                        {item.fields.quantity} {item.fields.unit}
                      </small>
                    )}
                    <small>
                      {
                        workspace.plots.find(
                          (p) => p.id === item.context.plot_id,
                        )?.name
                      }{" "}
                      · {dayLabel(item.context.activity_date)}
                    </small>
                  </span>
                </button>
              ))}
            </section>
          ) : workList ? (
            <section className="panel simple-work-list">
              <button className="text-button" onClick={() => setWorkList(null)}>
                <ArrowLeft size={22} /> กลับหน้าแรก
              </button>
              <h2>
                {workList === "plant"
                  ? "เลือกแปลงที่ปลูกไว้"
                  : "เลือกผลผลิตที่เก็บแล้ว"}
              </h2>
              <p>เลือกหนึ่งรายการ ระบบเลือกแปลงและรอบปลูกเดิมให้</p>
              {growingWork.map((a) => (
                <button
                  className="continue-work"
                  key={a.id}
                  onClick={() =>
                    startWork(workList === "plant" ? "harvest" : "deliver", a)
                  }
                >
                  <Leaf size={30} />
                  <span>
                    <strong>
                      {workList === "plant" ? a.cycle.crop : a.fields.item}
                    </strong>
                    <span>{a.plot.name}</span>
                    {user.role === "extension" && (
                      <small>
                        สมาชิก:{" "}
                        {
                          workspace.members.find((m) => m.id === a.member_id)
                            ?.name
                        }
                      </small>
                    )}
                    {workList === "harvest" && (
                      <small>
                        เก็บได้ {a.fields.quantity} {a.fields.unit}
                      </small>
                    )}
                    <small>
                      {workList === "plant" ? "ปลูก" : "เก็บเกี่ยว"}{" "}
                      {dayLabel(a.context.activity_date)} · {a.cycle.name}
                    </small>
                  </span>
                  <ChevronRight size={26} />
                </button>
              ))}
              {!growingWork.length && (
                <div className="empty-state">
                  <h3>
                    {workList === "plant"
                      ? "ยังไม่มีบันทึกปลูกที่ส่งแล้ว"
                      : "ยังไม่มีบันทึกเก็บเกี่ยวที่ส่งแล้ว"}
                  </h3>
                  <p>
                    {workList === "plant"
                      ? "บันทึกการปลูกก่อน แล้วกลับมาเลือกเก็บเกี่ยวได้"
                      : "บันทึกเก็บเกี่ยวก่อน แล้วกลับมาเลือกส่งผลผลิตได้"}
                  </p>
                  <button
                    className="primary"
                    onClick={() =>
                      workList === "plant"
                        ? startWork("plant")
                        : setWorkList("plant")
                    }
                  >
                    {workList === "plant" ? "บันทึกปลูก" : "เลือกที่ปลูกไว้"}
                  </button>
                </div>
              )}
            </section>
          ) : (
            <>
              {pendingDrafts.length > 0 && (
                <button
                  className="draft-resume"
                  disabled={switchingDraft}
                  onClick={() => {
                    if (pendingDrafts.length === 1)
                      void switchDraft(pendingDrafts[0]);
                    else setResumeList(true);
                  }}
                >
                  <BookOpen size={26} />
                  <span>
                    <strong>ทำบันทึกที่ค้างไว้ต่อ</strong>
                    <small>
                      {pendingDrafts.length > 1
                        ? `มี ${pendingDrafts.length} บันทึกที่ใส่ข้อมูลไว้`
                        : "ข้อมูลเดิมยังอยู่ ไม่ต้องเริ่มใหม่"}
                    </small>
                  </span>
                  <ChevronRight size={24} />
                </button>
              )}
              <div className="simple-home-actions">
                {[
                  { id: "plant", label: "ปลูก", kind: null, icon: Leaf },
                  {
                    id: "input",
                    label: "ใส่ปุ๋ย",
                    kind: "fertilizer",
                    icon: Plus,
                  },
                  {
                    id: "input",
                    label: "ใช้น้ำหมัก",
                    kind: "ferment",
                    icon: Droplets,
                  },
                  {
                    id: "harvest",
                    label: "เก็บเกี่ยว",
                    kind: null,
                    icon: Leaf,
                  },
                  { id: "deliver", label: "ส่งผลผลิต", kind: null, icon: Send },
                ].map((work) => (
                  <button
                    key={work.label}
                    disabled={switchingDraft}
                    onClick={() =>
                      startWork(
                        work.id,
                        undefined,
                        work.kind as LocalDraft["inputKind"],
                      )
                    }
                  >
                    <work.icon size={32} aria-hidden="true" />
                    <span>
                      <strong>{work.label}</strong>
                    </span>
                    <Mic size={24} aria-hidden="true" />
                  </button>
                ))}
              </div>
              {user.role === "farmer" &&
                tasks.length + otherTasks.length > 0 && (
                  <button
                    className="correction-alert"
                    onClick={() => navigate("corrections")}
                  >
                    <AlertCircle size={24} /> เจ้าหน้าที่ฝากให้แก้ไข{" "}
                    {tasks.length + otherTasks.length} งาน{" "}
                    <ChevronRight size={22} />
                  </button>
                )}
            </>
          )}
          <section className="home-tip">
            <Leaf size={24} />
            <p>
              {workspace.demo_mode
                ? "ข้อมูลสมาชิกและทะเบียนในพื้นที่นี้เป็นข้อมูลสาธิต"
                : "บันทึกตามสิ่งที่ทำจริง และตรวจข้อมูลก่อนส่งทุกครั้ง"}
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
        !choosingWork &&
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
              <button
                className="secondary"
                onClick={() =>
                  navigate(user.role === "farmer" ? "history" : "tasks")
                }
              >
                <History size={19} />
                {user.role === "farmer" ? "ดูประวัติ" : "ดูงานที่ส่ง"}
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
                <span className="eyebrow">
                  {draft.voiceFirst && draft.step === 0
                    ? "พูดบันทึกงาน"
                    : draft.step <= 2
                      ? "เลือกงาน"
                      : draft.step === 3
                        ? "บอกสิ่งที่ทำ"
                        : "ตรวจแล้วส่ง"}
                </span>
                <h1
                  ref={recordHeading}
                  tabIndex={-1}
                  className="record-heading"
                >
                  {draft.voiceFirst && draft.step === 0
                    ? activityLabel(draft.context.activity, draft.inputKind)
                    : draft.quickStart && draft.step === 3
                      ? draft.context.activity === "harvest"
                        ? "เก็บเกี่ยวได้เท่าไร"
                        : "ส่งผลผลิตเท่าไร"
                      : draft.step <= 2
                        ? "วันนี้ทำอะไร"
                        : draft.step === 3
                          ? "บอกสิ่งที่ทำ"
                          : "ตรวจแล้วส่ง"}
                </h1>
                <p>
                  {draft.voiceFirst && draft.step === 0
                    ? draft.capture
                      ? "พูดแล้ว ค่อยเติมเฉพาะข้อมูลที่ขาด"
                      : "ไม่ต้องกรอกอะไรตอนนี้ พูดเสร็จค่อยตรวจแก้"
                    : draft.step === 3
                      ? "กดพูด หรือเปิดกรอกเอง ข้อมูลครบแล้วจะแสดงให้ตรวจก่อนส่ง"
                      : draft.step === 4
                        ? "แตะข้อมูลที่ต้องการแก้ แล้วกดส่งครั้งเดียว"
                        : "เลือกงานแล้วเริ่มบันทึกได้เลย"}
                </p>
              </div>
            </div>
            <section className="panel farmer-form">
              {draft.voiceFirst && draft.step === 0 && (
                <VoiceFirstEntry
                  workspace={workspace}
                  context={draft.context}
                  inputKind={draft.inputKind}
                  capture={draft.capture}
                  blob={draft.blob}
                  textState={draft.voiceText}
                  activities={activities}
                  activitiesLoaded={activitiesLoaded}
                  sourceChosen={!!draft.quickStart}
                  onBlob={(b) => set({ blob: b })}
                  onText={(patch) =>
                    setDraft((d) => ({
                      ...d,
                      voiceText: {
                        raw: d.voiceText?.raw || "",
                        typed: d.voiceText?.typed || "",
                        ...patch,
                      },
                    }))
                  }
                  onCapture={(capture) => {
                    if (!capture) {
                      dirty.current = {};
                      setDraft((d) => ({
                        ...d,
                        capture: null,
                        blob: null,
                        proposal: null,
                        proposals: [],
                        quickStart: false,
                        fields: {
                          item: null,
                          quantity: null,
                          unit: null,
                          sacks: null,
                          destination: null,
                        },
                        touched: {},
                      }));
                    } else set({ capture });
                  }}
                  onContext={(plot_id, cycle_id) =>
                    setDraft((d) => ({
                      ...d,
                      context: { ...d.context, plot_id, cycle_id },
                    }))
                  }
                  onDate={(day) =>
                    setDraft((d) => {
                      const choices = cyclesOnDay(
                        workspace.cycles,
                        d.context.plot_id,
                        day,
                      );
                      return {
                        ...d,
                        context: {
                          ...d.context,
                          activity_date: day,
                          cycle_id: choices.length === 1 ? choices[0].id : null,
                        },
                      };
                    })
                  }
                  onSource={(source) =>
                    setDraft((d) => ({
                      ...d,
                      quickStart: true,
                      registry: null,
                      context: {
                        ...d.context,
                        plot_id: source.plot.id,
                        cycle_id: source.cycle.id,
                      },
                      fields: {
                        ...d.fields,
                        item:
                          d.context.activity === "deliver"
                            ? source.fields.item
                            : source.cycle.crop,
                        unit: ["กิโลกรัม", "กรัม", "ตัน"].includes(
                          source.fields.unit,
                        )
                          ? source.fields.unit
                          : "กิโลกรัม",
                      },
                    }))
                  }
                  onReady={(result) => {
                    proposal(result, {}, null);
                    set({ step: 4 });
                  }}
                  onManual={() => set({ step: 4 })}
                />
              )}
              {draft.step <= 2 && !draft.voiceFirst && (
                <>
                  {workspace.plots.length === 1 &&
                  validGrowingContext &&
                  draft.context.plot_id &&
                  draft.context.cycle_id ? (
                    <div className="selected-growing-context">
                      <MapPin size={25} aria-hidden="true" />
                      <div>
                        <strong>{plot?.name}</strong>
                        <span>
                          {crop} ·{" "}
                          {
                            workspace.cycles.find(
                              (c) => c.id === draft.context.cycle_id,
                            )?.name
                          }
                        </span>
                      </div>
                    </div>
                  ) : (
                    <section
                      className="growing-choice"
                      aria-label="เลือกแปลงและชุดปลูก"
                    >
                      <h2>ทำแปลงไหน</h2>
                      <div className="farm-plots">
                        {workspace.plots.map((p) => (
                          <button
                            className={
                              "farm-plot " +
                              (p.id === draft.context.plot_id ? "chosen" : "")
                            }
                            key={p.id}
                            onClick={() => {
                              const choices = cyclesOnDay(
                                workspace.cycles,
                                p.id,
                                draft.context.activity_date,
                              );
                              chooseGrowingContext(
                                p.id,
                                choices.length === 1 ? choices[0].id : "",
                              );
                            }}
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
                          ปลูกชุดไหน
                          <select
                            value={draft.context.cycle_id || ""}
                            onChange={(e) =>
                              chooseGrowingContext(
                                draft.context.plot_id,
                                e.target.value,
                              )
                            }
                          >
                            <option value="">เลือกชุดปลูก</option>
                            {workspace.cycles
                              .filter(
                                (c) => c.plot_id === draft.context.plot_id,
                              )
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} · {c.crop} · {dayLabel(c.starts_on)}{" "}
                                  ถึง {dayLabel(c.ends_on)} ·{" "}
                                  {(
                                    {
                                      Organic: "อินทรีย์",
                                      T1: "ปรับเปลี่ยนปีที่ 1",
                                      T2: "ปรับเปลี่ยนปีที่ 2",
                                    } as Record<string, string>
                                  )[c.standard] || c.standard}
                                </option>
                              ))}
                          </select>
                        </label>
                      )}
                    </section>
                  )}

                  {["harvest", "deliver"].includes(draft.context.activity) ? (
                    <p className="notice">
                      {activityNames[draft.context.activity]} ·
                      ใช้แปลงและรอบปลูกจากรายการเดิม
                    </p>
                  ) : (
                    <div className="activity-grid care-activities">
                      {[
                        { id: "plant", name: "ปลูก", inputKind: null },
                        {
                          id: "input",
                          name: "ใส่ปุ๋ย",
                          inputKind: "fertilizer",
                        },
                        {
                          id: "input",
                          name: "ใช้น้ำหมัก",
                          inputKind: "ferment",
                        },
                      ].map(({ id, name, inputKind }) => (
                        <button
                          className={
                            "activity-card " +
                            (draft.context.activity === id &&
                            (id === "plant" || draft.inputKind === inputKind)
                              ? "chosen"
                              : "")
                          }
                          key={name}
                          onClick={() =>
                            chooseCareActivity(
                              id,
                              inputKind as LocalDraft["inputKind"],
                            )
                          }
                        >
                          <Leaf size={24} />
                          <strong>{name}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                  <details className="record-options date-choice">
                    <summary>
                      วันที่ทำงาน: {dayLabel(draft.context.activity_date)}
                    </summary>
                    <label>
                      เปลี่ยนวันที่
                      <input
                        type="date"
                        aria-label="วันที่ทำกิจกรรม"
                        max={workspace.today}
                        value={draft.context.activity_date}
                        onChange={(e) => ctx("activity_date", e.target.value)}
                      />
                    </label>
                  </details>
                </>
              )}
              {draft.step === 3 && (
                <>
                  <div className="context-strip">
                    <MapPin size={17} />
                    {plot?.name}
                    <Leaf size={17} />
                    {activityLabel(draft.context.activity, draft.inputKind)}
                    <CalendarDays size={17} />
                    {dayLabel(draft.context.activity_date)}
                  </div>
                  {(!manualEntry || !!target) && (
                    <VoiceInput
                      inputKind={draft.inputKind}
                      example={speechExample}
                      context={draft.context}
                      blob={draft.blob}
                      onBlob={(b) =>
                        set({
                          blob: b,
                          ...(!target
                            ? {
                                proposal: null,
                                proposals: [],
                                confirmed: false,
                              }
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
                  )}
                  {draft.proposal && (
                    <section
                      className="spoken-review"
                      aria-label="ตรวจข้อมูลจากคำพูด"
                    >
                      <h2>
                        <CheckCircle2 size={24} /> ได้ยินแล้ว
                        ขอข้อมูลเพิ่มอีกนิด
                      </h2>
                      <p>
                        {draft.proposal.item_notice
                          ? "ตรวจชื่อรายการด้านล่างก่อนกดไปต่อ"
                          : spokenChanges
                            ? "บางช่องยังเป็นค่าที่คุณแก้เอง กดปุ่มเพื่อใช้ข้อมูลนี้"
                            : "เติมเฉพาะข้อมูลที่ยังขาด แล้วตรวจสรุปก่อนส่ง"}
                      </p>
                      {draft.proposal.item_notice && (
                        <div className="notice" role="alert">
                          <AlertCircle size={22} />
                          <div>{draft.proposal.item_notice}</div>
                        </div>
                      )}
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
                      {spokenChanges && (
                        <button
                          className="primary use-spoken"
                          onClick={useSpokenDetails}
                        >
                          <Check size={24} /> ใช้รายละเอียดจากคำพูด
                        </button>
                      )}
                      <p className="field-help">
                        แปลง วันที่ และกิจกรรมยังใช้ที่เลือกไว้ หากต่างจากคำพูด
                        จะให้ตรวจอีกครั้งก่อนส่ง
                      </p>
                    </section>
                  )}
                  <details
                    className="manual-entry"
                    open={manualEntry}
                    onToggle={(e) => setManualEntry(e.currentTarget.open)}
                  >
                    <summary>กรอกเอง / แก้รายละเอียด</summary>
                    {["input", "plant"].includes(draft.context.activity) && (
                      <>
                        <div
                          className="quick-record-items"
                          aria-label="รายการที่เลือกใช้ได้"
                        >
                          {[...favorites, ...recent, ...entries]
                            .filter(
                              (e, i, all) =>
                                (e.usable || draft.alreadyUsed) &&
                                all.findIndex((x) => x.id === e.id) === i,
                            )
                            .slice(0, 3)
                            .map((e) => (
                              <button
                                className="secondary"
                                key={e.id}
                                onClick={() => select(e)}
                              >
                                {e.name}
                              </button>
                            ))}
                        </div>
                        <datalist id="record-item-list">
                          {entries
                            .filter((e) => e.usable || draft.alreadyUsed)
                            .map((e) => (
                              <option key={e.id} value={e.name} />
                            ))}
                        </datalist>
                        <details className="record-options">
                          <summary>หาไม่พบ / แจ้งสิ่งที่ใช้ไปแล้ว</summary>
                          <label className="checkbox">
                            <input
                              type="checkbox"
                              checked={draft.alreadyUsed}
                              onChange={(e) =>
                                set({
                                  alreadyUsed: e.target.checked,
                                  confirmed: false,
                                })
                              }
                            />
                            แจ้งสิ่งที่ใช้ไปแล้ว รวมรายการที่ยังไม่อนุมัติ
                          </label>
                          <button
                            className="secondary"
                            onClick={() => setRequestNew(true)}
                          >
                            ขอเพิ่มรายการ
                          </button>
                        </details>
                      </>
                    )}
                    <div className="form-grid spaced">
                      <label className="wide">
                        <span>{itemLabel}</span>
                        <div className="field-with-voice">
                          <input
                            aria-label="รายการ"
                            list="record-item-list"
                            value={draft.fields.item || ""}
                            onChange={(e) => {
                              const entry = entries.find(
                                (x) =>
                                  x.name === e.target.value &&
                                  (x.usable || draft.alreadyUsed),
                              );
                              if (entry) select(entry);
                              else {
                                set({ registry: null });
                                field("item", e.target.value);
                              }
                            }}
                          />
                        </div>
                        {["harvest", "deliver"].includes(
                          draft.context.activity,
                        ) && (
                          <span className="field-help">
                            เติมชื่อพืชจากรอบปลูกนี้ให้แล้ว หากไม่ตรง
                            พิมพ์แก้ได้
                          </span>
                        )}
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
                  </details>
                  <details className="record-options">
                    <summary>ตัวเลือกเพิ่มเติม</summary>
                    <label>
                      พูดแก้เฉพาะช่อง
                      <select
                        aria-label="เลือกช่องที่ต้องการพูดแก้"
                        value={target || ""}
                        onChange={(e) => setTarget(e.target.value || null)}
                      >
                        <option value="">เลือกช่องที่ต้องการแก้</option>
                        <option value="item">{itemLabel}</option>
                        <option value="quantity">ปริมาณ</option>
                        <option value="unit">หน่วย</option>
                        <option value="activity_date">วันที่</option>
                      </select>
                    </label>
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
                  </details>
                </>
              )}
              {draft.step === 4 && (
                <>
                  {draft.proposal?.item_notice && (
                    <p className="notice" role="alert">
                      {draft.proposal.item_notice}
                    </p>
                  )}
                  {draft.voiceFirst &&
                    !draft.fields.item &&
                    (draft.proposal?.registry_candidates?.length || 0) > 1 && (
                      <section
                        className="review-item-choices"
                        aria-label="เลือกชื่อที่พูด"
                      >
                        <h2>หมายถึงรายการไหน</h2>
                        {draft.proposal.registry_candidates.map(
                          (entry: Entity) => (
                            <button
                              key={entry.id}
                              className="secondary"
                              onClick={() => {
                                const usable = entries.find(
                                  (e) => e.id === entry.id && e.usable,
                                );
                                if (usable) select(usable);
                                else field("item", entry.name);
                              }}
                            >
                              {entry.name}
                            </button>
                          ),
                        )}
                      </section>
                    )}
                  {spokenChanges && (
                    <details className="record-options">
                      <summary>คำพูดต่างจากค่าที่คุณกรอกไว้</summary>
                      <p>
                        เก็บค่าที่คุณแก้เองไว้แล้ว ตรวจสรุปนี้
                        หรือเลือกใช้ข้อมูลจากคำพูดแทน
                      </p>
                      <button className="secondary" onClick={useSpokenDetails}>
                        ใช้รายละเอียดจากคำพูด
                      </button>
                    </details>
                  )}
                  <div className="summary-grid editable-summary">
                    <button
                      className="review-value"
                      onClick={() => {
                        if (draft.voiceFirst) setReviewEdit("plot");
                        else {
                          set({ step: 2 });
                          setReviewEdit(null);
                        }
                      }}
                      disabled={!!draft.quickStart}
                    >
                      แปลง<strong>{plot?.name || "แตะเพื่อเลือกแปลง"}</strong>
                      <small>
                        {
                          workspace.cycles.find(
                            (c) => c.id === draft.context.cycle_id,
                          )?.name
                        }
                      </small>
                    </button>
                    <button
                      className="review-value"
                      onClick={() => setReviewEdit("date")}
                    >
                      วันที่
                      <strong>{dayLabel(draft.context.activity_date)}</strong>
                      <small>แตะเพื่อแก้</small>
                    </button>
                    <span>
                      กิจกรรม
                      <strong>
                        {activityLabel(draft.context.activity, draft.inputKind)}
                      </strong>
                    </span>
                    <button
                      className="review-value"
                      onClick={() => setReviewEdit("item")}
                    >
                      รายการ
                      <strong>{draft.fields.item || "แตะเพื่อเติมชื่อ"}</strong>
                      <small>แตะเพื่อแก้</small>
                    </button>
                    <button
                      className="review-value"
                      onClick={() => setReviewEdit("quantity")}
                    >
                      ปริมาณ
                      <strong>
                        {draft.fields.quantity ?? "แตะเพื่อเติมจำนวน"}{" "}
                        {draft.fields.unit || "และหน่วย"}
                      </strong>
                      <small>แตะเพื่อแก้</small>
                    </button>
                    {draft.context.activity === "deliver" && (
                      <>
                        <button
                          className="review-value"
                          onClick={() => setReviewEdit("destination")}
                        >
                          จุดรับ
                          <strong>
                            {draft.fields.destination || "แตะเพื่อเติมจุดรับ"}
                          </strong>
                          <small>แตะเพื่อแก้</small>
                        </button>
                        <button
                          className="review-value"
                          onClick={() => setReviewEdit("sacks")}
                        >
                          จำนวนกระสอบ
                          <strong>{draft.fields.sacks ?? "ไม่ได้ระบุ"}</strong>
                          <small>ถ้ามี · แตะเพื่อแก้</small>
                        </button>
                      </>
                    )}
                  </div>
                  {reviewEdit && (
                    <section
                      className="inline-review-edit"
                      aria-label="แก้ข้อมูลก่อนส่ง"
                    >
                      {reviewEdit === "plot" ? (
                        <>
                          <label>
                            แปลงที่ทำงาน
                            <select
                              aria-label="แปลงที่ทำงาน"
                              value={draft.context.plot_id}
                              onChange={(e) => {
                                const choices = cyclesOnDay(
                                  workspace.cycles,
                                  e.target.value,
                                  draft.context.activity_date,
                                );
                                setDraft((d) => ({
                                  ...d,
                                  registry: null,
                                  context: {
                                    ...d.context,
                                    plot_id: e.target.value,
                                    cycle_id:
                                      choices.length === 1
                                        ? choices[0].id
                                        : null,
                                  },
                                  confirmed: false,
                                }));
                              }}
                            >
                              <option value="">เลือกแปลง</option>
                              {workspace.plots.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            ชุดที่ปลูก
                            <select
                              aria-label="ชุดที่ปลูก"
                              value={draft.context.cycle_id || ""}
                              onChange={(e) => ctx("cycle_id", e.target.value)}
                            >
                              <option value="">เลือกชุดปลูก</option>
                              {workspace.cycles
                                .filter(
                                  (c) => c.plot_id === draft.context.plot_id,
                                )
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name} · {c.crop}
                                  </option>
                                ))}
                            </select>
                          </label>
                        </>
                      ) : reviewEdit === "date" ? (
                        <label>
                          วันที่ทำงาน
                          <input
                            autoFocus
                            type="date"
                            max={workspace.today}
                            value={draft.context.activity_date}
                            onChange={(e) =>
                              ctx("activity_date", e.target.value)
                            }
                          />
                        </label>
                      ) : reviewEdit === "quantity" ? (
                        <div className="form-grid">
                          <label>
                            ปริมาณ
                            <input
                              autoFocus
                              type="number"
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
                          </label>
                          <label>
                            หน่วย
                            <select
                              value={draft.fields.unit || ""}
                              onChange={(e) => field("unit", e.target.value)}
                            >
                              <option value="" disabled>
                                เลือกหน่วย
                              </option>
                              {(["plant", "harvest", "deliver"].includes(
                                draft.context.activity,
                              )
                                ? ["กิโลกรัม", "กรัม", "ตัน"]
                                : [
                                    "กิโลกรัม",
                                    "กรัม",
                                    "ตัน",
                                    "ลิตร",
                                    "มิลลิลิตร",
                                  ]
                              ).map((u) => (
                                <option key={u}>{u}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                      ) : (
                        <label>
                          {reviewEdit === "item"
                            ? itemLabel
                            : reviewEdit === "sacks"
                              ? "จำนวนกระสอบ (ถ้ามี)"
                              : "จุดรับผลผลิต"}
                          <input
                            autoFocus
                            type={reviewEdit === "sacks" ? "number" : "text"}
                            min={reviewEdit === "sacks" ? 1 : undefined}
                            step={reviewEdit === "sacks" ? 1 : undefined}
                            value={draft.fields[reviewEdit] ?? ""}
                            onChange={(e) => {
                              if (reviewEdit === "item") {
                                const entry = uniqueRegistryMatch(
                                  entries,
                                  e.target.value,
                                );
                                if (entry) {
                                  select(entry);
                                  return;
                                }
                                set({ registry: null });
                              }
                              field(
                                reviewEdit,
                                reviewEdit === "sacks"
                                  ? e.target.value === ""
                                    ? null
                                    : Number(e.target.value)
                                  : e.target.value,
                              );
                            }}
                          />
                        </label>
                      )}
                      <button
                        className="secondary"
                        onClick={() => setReviewEdit(null)}
                      >
                        <Check size={20} />
                        แก้เสร็จแล้ว
                      </button>
                    </section>
                  )}
                  <button className="text-button read-summary" onClick={read}>
                    <Volume2 size={22} />
                    ฟังสรุป
                  </button>
                  {readMessage && <p role="status">{readMessage}</p>}
                  {draft.proposal?.source?.text && (
                    <details className="record-options">
                      <summary>คำพูดที่ได้ยิน</summary>
                      <p>{draft.proposal.source.text}</p>
                    </details>
                  )}
                  {draft.voiceFirst && reviewAudioUrl && (
                    <details className="record-options">
                      <summary>เสียงที่บันทึกไว้</summary>
                      <audio src={reviewAudioUrl} controls />
                    </details>
                  )}
                  {(draft.evidence.length > 0 || draft.note) && (
                    <p className="field-help">
                      แนบหลักฐาน {draft.evidence.length} ไฟล์{" "}
                      {draft.note ? "· มีหมายเหตุแนบไปด้วย" : ""}
                    </p>
                  )}
                  {draft.voiceFirst && (
                    <details className="record-options">
                      <summary>แนบรูป / หมายเหตุเพิ่มเติม (ถ้ามี)</summary>
                      <label className="button secondary upload">
                        <Upload size={20} /> แนบรูปหลักฐาน
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => {
                            if (e.target.files?.[0])
                              void uploadEvidence(e.target.files[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <label>
                        หมายเหตุ
                        <textarea
                          value={draft.note}
                          onChange={(e) => set({ note: e.target.value })}
                        />
                      </label>
                    </details>
                  )}
                  {!valid && (
                    <p className="notice" role="alert">
                      {missingDetails.length
                        ? `ยังขาด${missingDetails.join(" และ ")} แตะช่องด้านบนเพื่อเติมได้เลย`
                        : "กรุณาตรวจวันที่ หน่วย และจำนวนให้ตรงกับชุดปลูก"}
                      กรุณาแก้ช่องที่เปลี่ยนก่อนส่ง
                    </p>
                  )}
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
                      {!draft.quickStart &&
                        draft.proposal.suggested_context?.plot_id &&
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
                                chooseGrowingContext(p.id, p.cycle_id);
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
                          <p>
                            คำพูดกล่าวถึง
                            {
                              activityNames[
                                draft.proposal.suggested_context.activity
                              ]
                            }{" "}
                            หากเลือกงานไม่ตรง ให้ย้อนกลับไปเลือกงานที่ถูกต้อง
                            เก็บเกี่ยวและส่งผลผลิตให้เลือกจากรายการเดิมที่หน้าแรก
                          </p>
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
                  <div className="notice">
                    <Send size={19} />
                    ส่งให้ทีมส่งเสริมตรวจความครบ
                    ก่อนผู้ตรวจและผู้จัดการพิจารณาต่อ
                  </div>
                </>
              )}
              {draft.step === 3 && missingDetails.length > 0 && (
                <p className="missing-details" role="status">
                  ยังขาด{missingDetails.join(" และ ")} — พูดให้ครบ หรือเปิด
                  “กรอกเอง / แก้รายละเอียด”
                </p>
              )}
              <div className="panel-actions">
                <button
                  className="secondary"
                  onClick={() => {
                    if (draft.voiceFirst) {
                      if (draft.step === 4) {
                        dirty.current = {};
                        set({
                          step: 0,
                          capture: null,
                          blob: null,
                          proposal: null,
                          proposals: [],
                          touched: {},
                          fields: {
                            item: null,
                            quantity: null,
                            unit: null,
                            sacks: null,
                            destination: null,
                          },
                          quickStart: false,
                        });
                      } else {
                        setChoosingWork(true);
                        navigate(user.role === "farmer" ? "home" : "record");
                      }
                      return;
                    }
                    if (draft.quickStart && draft.step === 3) {
                      setWorkList(
                        draft.context.activity === "harvest"
                          ? "plant"
                          : "harvest",
                      );
                      if (user.role === "extension") setChoosingWork(true);
                      else navigate("home");
                      return;
                    }
                    draft.step <= 2
                      ? user.role === "extension"
                        ? setChoosingWork(true)
                        : navigate("home")
                      : set({ step: Math.max(2, draft.step - 1) });
                  }}
                >
                  <ArrowLeft size={18} />
                  {draft.voiceFirst && draft.step === 4
                    ? "พูดใหม่"
                    : "ย้อนกลับ"}
                </button>
                {draft.step <= 2 ? null : draft.step < 4 ? (
                  <button
                    className="primary"
                    disabled={
                      !draft.context.plot_id ||
                      !draft.context.cycle_id ||
                      !draft.context.activity_date ||
                      (draft.step === 2 &&
                        draft.context.activity === "input" &&
                        !draft.inputKind) ||
                      (draft.step === 3 && !valid)
                    }
                    onClick={() => set({ step: draft.step + 1 })}
                  >
                    ตรวจข้อมูล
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
