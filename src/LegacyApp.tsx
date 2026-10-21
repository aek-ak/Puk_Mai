import React, { useEffect, useRef, useState } from "react";
import {
  Sprout,
  Leaf,
  MapPin,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Mic,
  Square,
  Upload,
  Keyboard,
  History,
  Plus,
  CalendarDays,
  Wheat,
  Droplets,
  Truck,
  ChevronRight,
  RotateCcw,
  Volume2,
  AlertCircle,
  FlaskConical,
  Download,
  BookOpen,
  LoaderCircle,
  X,
  Sun,
  ShieldCheck,
  Activity as ActivityIcon,
  Cpu,
  MemoryStick,
  Server,
} from "lucide-react";
import "@fontsource/noto-sans-thai/400.css";
import "@fontsource/noto-sans-thai/500.css";
import "@fontsource/noto-sans-thai/600.css";
import "@fontsource/noto-sans-thai/700.css";
import "./styles.css";

type Activity = "plant" | "input" | "harvest" | "deliver";
type Context = { plot_id: string; activity: Activity; activity_date: string };
type Plot = {
  id: string;
  name: string;
  crop: string;
  area: number;
  cycle: string;
};
type Bootstrap = {
  member: { name: string };
  plots: Plot[];
  inputs: string[];
  crops: string[];
  destinations: string[];
  units: string[];
  today: string;
  yesterday: string;
};
type Fields = {
  item: string | null;
  quantity: number | null;
  unit: string | null;
  sacks: number | null;
  destination: string | null;
};
type Transcript = {
  text: string;
  transcript_id: string;
  model_id: string;
  provider: string;
  processing_ms: number;
};
type Draft = {
  id: string;
  context: Context;
  fields: Fields;
  source: { text: string };
  conflicts: string[];
  missing: string[];
  item_candidates: string[];
  sacks_mentioned: boolean;
  text_meta: { model_id: string; processing_ms: number } | null;
};
type RecordItem = Context &
  Fields & {
    id: string;
    plot: Plot;
    created_at: string;
    officer_status: string;
    original_transcript: string;
    asr_model_id: string | null;
    farmer_status: string;
  };
type RuntimeEvent = {
  operation: string;
  outcome: string;
  http_status: number | null;
  processing_ms: number;
  finished_at: string;
};
type Runtime = {
  pid: number | null;
  uptime_seconds: number;
  cpu_percent: number | null;
  ram_mb: number | null;
  requests_total: number;
  successes_total: number;
  failures_total: number;
  active_requests: number;
  active_seconds: number | null;
  last_request: RuntimeEvent | null;
  recent_requests: RuntimeEvent[];
};
type ServiceHealth = {
  status: string;
  model_id?: string;
  provider?: string;
  error?: string;
  device?: string;
  runtime?: Runtime | null;
};
type Health = { asr: ServiceHealth; text: ServiceHealth };

const elapsedLabel = (seconds: number) =>
  seconds < 60
    ? `${Math.floor(seconds)} วินาที`
    : seconds < 3600
      ? `${Math.floor(seconds / 60)} นาที`
      : `${Math.floor(seconds / 3600)} ชม. ${Math.floor((seconds % 3600) / 60)} นาที`;
function RuntimeStats({
  service,
  kind,
}: {
  service?: ServiceHealth;
  kind: "asr" | "text";
}) {
  const runtime = service?.runtime;
  const active =
    service?.status !== "unavailable" && !!runtime?.active_requests;
  const last = runtime?.last_request;
  return (
    <div className="runtime-stats">
      <div
        className={"runtime-activity " + (active ? "working" : "")}
        role="status"
      >
        {active ? (
          <LoaderCircle size={18} className="spin" />
        ) : (
          <ActivityIcon size={18} />
        )}
        <span>
          {active
            ? kind === "asr"
              ? "กำลังแปลงเสียง"
              : "กำลังเรียก Typhoon Text API"
            : service?.status === "ready"
              ? kind === "asr"
                ? service?.device === "hosted"
                  ? "พร้อมรับเสียงผ่าน Typhoon hosted API"
                  : "พร้อมรับเสียง · โมเดลอยู่ในหน่วยความจำ"
                : "พร้อมเรียกผ่านอินเทอร์เน็ต"
              : "ยังไม่พร้อมรับงาน"}
          {active && runtime?.active_seconds != null && (
            <small>ทำงานมา {elapsedLabel(runtime.active_seconds)}</small>
          )}
        </span>
      </div>
      {!runtime ? (
        <p className="muted">ยังไม่มีข้อมูล monitor จากบริการนี้</p>
      ) : (
        <>
          {kind === "asr" && service?.device !== "hosted" ? (
            <div className="resource-grid">
              <div>
                <span>
                  <Cpu size={17} />
                  CPU ของตัวถอดเสียง
                </span>
                <strong data-testid="asr-cpu">
                  {runtime.cpu_percent == null
                    ? "กำลังวัด"
                    : `${runtime.cpu_percent.toFixed(1)}%`}
                </strong>
                <meter
                  min="0"
                  max="100"
                  value={runtime.cpu_percent || 0}
                  aria-label="การใช้ CPU ของบริการถอดเสียง"
                />
                <small>สัดส่วนเทียบ CPU ทั้งเครื่อง</small>
              </div>
              <div>
                <span>
                  <MemoryStick size={17} />
                  RAM ของตัวถอดเสียง
                </span>
                <strong data-testid="asr-ram">
                  {runtime.ram_mb == null
                    ? "—"
                    : runtime.ram_mb >= 1024
                      ? `${(runtime.ram_mb / 1024).toFixed(2)} GB`
                      : `${runtime.ram_mb.toFixed(0)} MB`}
                </strong>
                <small>
                  PID {runtime.pid} ·{" "}
                  {service?.device === "cuda" ? "ใช้ GPU" : "ใช้ CPU"}
                </small>
              </div>
            </div>
          ) : (
            <p className="runtime-remote">
              <Server size={17} />
              {kind === "asr"
                ? "โมเดลเสียงอยู่ที่ Typhoon ไม่อ้าง CPU/RAM ของผู้ให้บริการ"
                : "โมเดลข้อความอยู่ที่ Typhoon ไม่ใช้ RAM โหลดโมเดลบนเครื่องนี้"}
            </p>
          )}
          <div className="request-counts">
            <span>
              เรียกแล้ว
              <strong data-testid={`${kind}-requests`}>
                {runtime.requests_total}
              </strong>
            </span>
            <span>
              สำเร็จ<strong>{runtime.successes_total}</strong>
            </span>
            <span>
              ผิดพลาด<strong>{runtime.failures_total}</strong>
            </span>
          </div>
          <p className="runtime-last">
            {last ? (
              <>
                งานล่าสุด {last.outcome === "success" ? "สำเร็จ" : "ผิดพลาด"} ·{" "}
                {(last.processing_ms / 1000).toFixed(2)} วินาที
                <br />
                {new Date(last.finished_at).toLocaleTimeString("th-TH", {
                  timeZone: "Asia/Bangkok",
                })}{" "}
                น. (เวลาไทย)
              </>
            ) : (
              "ยังไม่มีการเรียกงานหลังเริ่มบริการรอบนี้"
            )}
          </p>
          <small className="runtime-uptime">
            เปิดบริการมา {elapsedLabel(runtime.uptime_seconds)} ·
            ตัวนับเริ่มใหม่เมื่อรีสตาร์ต
          </small>
          {!!runtime.recent_requests.length && (
            <details className="runtime-events">
              <summary>ดู {runtime.recent_requests.length} งานล่าสุด</summary>
              <ul>
                {runtime.recent_requests.map((event, i) => (
                  <li key={`${event.finished_at}-${i}`}>
                    <time>
                      {new Date(event.finished_at).toLocaleTimeString("th-TH", {
                        timeZone: "Asia/Bangkok",
                      })}
                    </time>
                    <span>
                      {event.outcome === "success" ? "สำเร็จ" : "ผิดพลาด"}
                      {event.http_status ? ` (${event.http_status})` : ""}
                    </span>
                    <span>
                      {(event.processing_ms / 1000).toFixed(2)} วินาที
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
const activities: Record<
  Activity,
  { label: string; hint: string; example: string; icon: typeof Sprout }
> = {
  plant: {
    label: "ปลูก",
    hint: "เริ่มต้นรอบใหม่",
    example: "ปลูกถั่วเหลือง ใช้เมล็ดสิบกิโล",
    icon: Sprout,
  },
  input: {
    label: "ใส่ปุ๋ย / ใช้น้ำหมัก",
    hint: "ดูแลให้เติบโต",
    example: "ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร",
    icon: Droplets,
  },
  harvest: {
    label: "เก็บเกี่ยว",
    hint: "เก็บผลจากความตั้งใจ",
    example: "เก็บถั่วได้ห้าร้อยกิโล",
    icon: Wheat,
  },
  deliver: {
    label: "ส่งผลผลิต",
    hint: "ส่งต่อผลผลิตจากแปลง",
    example: "ส่งถั่วสิบกระสอบ รวมสามร้อยกิโล ที่จุดรับผักไหม",
    icon: Truck,
  },
};
const emptyFields: Fields = {
  item: null,
  quantity: null,
  unit: null,
  sacks: null,
  destination: null,
};
async function api<T>(path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    path.includes("transcribe") ? 195000 : 55000,
  );
  try {
    const response = await fetch("/api" + path, {
      method: body === undefined ? "GET" : "POST",
      headers:
        body instanceof FormData || body === undefined
          ? {}
          : { "Content-Type": "application/json" },
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => {
      throw new Error("ระบบขัดข้อง กรุณาลองอีกครั้ง");
    });
    if (!response.ok)
      throw new Error(
        typeof data.detail === "string"
          ? data.detail
          : "ข้อมูลยังไม่ครบ กรุณาตรวจอีกครั้ง",
      );
    return data;
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError")
      throw new Error("ใช้เวลานานเกินไป กรุณาลองส่งอีกครั้ง");
    if (e instanceof TypeError)
      throw new Error("เชื่อมต่อไม่ได้ กรุณาตรวจเครือข่ายแล้วลองอีกครั้ง");
    throw e instanceof Error
      ? e
      : new Error("เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง");
  } finally {
    clearTimeout(timeout);
  }
}
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("th-TH", {
    dateStyle: "long",
    timeZone: "Asia/Bangkok",
  }).format(new Date(value + "T12:00:00+07:00"));
const audioExtension = (blob: Blob) =>
  ({
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "video/mp4": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/flac": "flac",
    "audio/ogg": "ogg",
    "audio/aac": "aac",
  })[blob.type.split(";")[0]] || "webm";
function FieldScene({ variant = 0 }: { variant?: number }) {
  return (
    <svg
      viewBox="0 0 320 120"
      preserveAspectRatio="xMidYMid slice"
      className={"field-scene scene-" + variant}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={"clip" + variant}>
          <rect width="320" height="120" rx="0" />
        </clipPath>
      </defs>
      <g clipPath={"url(#clip" + variant + ")"}>
        <rect
          width="320"
          height="120"
          fill={variant === 1 ? "#e6eee6" : "#edf0df"}
        />
        <circle cx="258" cy="26" r="14" fill="#e7c576" />
        <path d="M-20 78Q70 3 168 65T340 50V140H-20Z" fill="#b9c7a4" />
        <path d="M-20 91Q80 30 190 88T340 70V140H-20Z" fill="#839d75" />
        <path d="M-20 100Q150 55 340 108V140H-20Z" fill="#54765b" />
        <g fill="none" stroke="#d1dbb7" strokeWidth="3" opacity=".7">
          <path d="M-10 112Q150 66 330 123" />
          <path d="M-10 125Q150 79 330 137" />
          <path d="M-10 139Q150 93 330 151" />
        </g>
        {variant === 1 ? (
          <path
            d="M180 86Q204 75 232 86T296 99Q247 112 205 105Z"
            fill="#b3ced0"
          />
        ) : (
          <g transform="translate(61 42)">
            <rect x="0" y="13" width="31" height="24" rx="2" fill="#eadcc1" />
            <path d="M-6 15L15-1L37 15Z" fill="#a27d5e" />
            <rect x="13" y="22" width="8" height="15" fill="#74846a" />
          </g>
        )}
        <path
          d="M295 71V36M282 50Q277 25 295 35Q314 28 307 48Z"
          stroke="#54765b"
          fill="#6c8969"
          strokeWidth="3"
        />
      </g>
    </svg>
  );
}
export default function LegacyApp() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthUpdatedAt, setHealthUpdatedAt] = useState<number | null>(null);
  const [healthUnavailable, setHealthUnavailable] = useState(false);
  const [page, setPage] = useState(
    location.pathname === "/dev"
      ? "dev"
      : location.pathname === "/history"
        ? "history"
        : "record",
  );
  const [step, setStep] = useState(1);
  const [context, setContext] = useState<Context>({
    plot_id: "",
    activity: "plant",
    activity_date: "",
  });
  const [typed, setTyped] = useState(false);
  const [text, setText] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fields, setFields] = useState<Fields>(emptyFields);
  const [conflictConfirmed, setConflictConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState<RecordItem | null>(null);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [detail, setDetail] = useState<RecordItem | null>(null);
  const [manualAvailable, setManualAvailable] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startTime = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const busyRef = useRef(false);
  const lastReviewContext = useRef<Context | null>(null);
  const run = async (label: string, fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  };
  const load = () =>
    run("กำลังเปิดสมุดบันทึก", async () => {
      const d = await api<Bootstrap>("/bootstrap");
      setData(d);
      setContext((c) => ({ ...c, activity_date: c.activity_date || d.today }));
    });
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    let cancelled = false;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const status = await api<Health>("/health");
        if (!cancelled) {
          setHealth(status);
          setHealthUpdatedAt(Date.now());
          setHealthUnavailable(false);
        }
      } catch {
        if (!cancelled) setHealthUnavailable(true);
      } finally {
        pending = false;
      }
    };
    void refresh();
    const interval = setInterval(refresh, page === "dev" ? 3000 : 12000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [page]);
  useEffect(() => {
    if (page === "history" && data)
      void run("กำลังเปิดประวัติ", async () =>
        setRecords(await api<RecordItem[]>("/records")),
      );
  }, [page, data]);
  useEffect(() => {
    heading.current?.focus();
  }, [step, page, saved]);
  useEffect(() => {
    if (step === 4) lastReviewContext.current = context;
  }, [step, context]);
  useEffect(() => {
    if (!blob) {
      setAudioUrl("");
      return;
    }
    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  useEffect(() => {
    if (!recording) return;
    const interval = setInterval(() => {
      const elapsed = Math.min(
        30,
        (performance.now() - startTime.current) / 1000,
      );
      setSeconds(Math.floor(elapsed));
      if (elapsed >= 30 && recorder.current?.state === "recording")
        recorder.current.stop();
    }, 100);
    return () => clearInterval(interval);
  }, [recording]);
  useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(() => {
    const prevent = (e: BeforeUnloadEvent) => {
      if (blob && !saved) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [blob, saved]);
  const plot = data?.plots.find((p) => p.id === context.plot_id);
  const changeContext = (c: Partial<Context>) => {
    setContext((old) => ({ ...old, ...c }));
    setConflictConfirmed(false);
  };
  const navigate = (p: string) => {
    if (p !== "dev") {
      window.location.href = "/";
      return;
    }
    if (recording || busy) return;
    setPage(p);
    setError("");
    setDetail(null);
    history.replaceState({}, "", "/dev");
  };
  const startRecording = async () => {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error(
          "อัดเสียงบนอุปกรณ์นี้ไม่ได้ กรุณาอัปโหลดเสียงหรือพิมพ์แทน",
        );
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const mime = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((x) => MediaRecorder.isTypeSupported(x));
      const rec = new MediaRecorder(
        media,
        mime ? { mimeType: mime } : undefined,
      );
      recorder.current = rec;
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        setBlob(new Blob(chunks.current, { type: rec.mimeType }));
        setTranscript(null);
        setDraft(null);
        setRecording(false);
        media.getTracks().forEach((t) => t.stop());
      };
      rec.onerror = () => {
        setError("อัดเสียงไม่สำเร็จ กรุณาลองใหม่หรือพิมพ์แทน");
        setRecording(false);
        media.getTracks().forEach((t) => t.stop());
      };
      setTyped(false);
      setSeconds(0);
      startTime.current = performance.now();
      rec.start(250);
      setRecording(true);
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      const err = e as Error;
      setError(
        err.name === "NotAllowedError"
          ? "ยังไม่ได้อนุญาตไมโครโฟน กดอนุญาตในเบราว์เซอร์ หรือพิมพ์แทนได้"
          : err.message,
      );
    }
  };
  const transcribe = async () => {
    if (!blob) throw new Error("กรุณาอัดหรือเลือกไฟล์เสียงก่อน");
    const form = new FormData();
    form.append("file", blob, "recording." + audioExtension(blob));
    const t = await api<Transcript>("/transcribe", form);
    setTranscript(t);
    return t;
  };
  const prepare = (manual = false) =>
    run(manual ? "กำลังเปิดแบบบันทึก" : "กำลังจัดข้อมูลให้ตรวจ", async () => {
      if (
        page !== "dev" &&
        draft &&
        JSON.stringify(context) === JSON.stringify(lastReviewContext.current) &&
        draft.source.text === (typed ? text : transcript?.text || "")
      ) {
        setStep(4);
        return;
      }
      let source = typed ? null : transcript;
      if (!manual && !typed && !source && blob) {
        setBusy("กำลังแปลงเสียง");
        source = await transcribe();
      }
      if (!manual && !source && !text.trim())
        throw new Error("กรุณาพูดหรือพิมพ์ก่อน");
      try {
        setBusy(manual ? "กำลังเปิดแบบบันทึก" : "กำลังจัดข้อมูลให้ตรวจ");
        const d = await api<Draft>("/drafts" + (manual ? "/manual" : ""), {
          context,
          text: typed ? text : "",
          transcript_id: source?.transcript_id || null,
        });
        setDraft(d);
        setFields(d.fields);
        setConflictConfirmed(false);
        if (page !== "dev") setStep(4);
      } catch (e) {
        setManualAvailable(true);
        throw e;
      }
    });
  const reset = () => {
    setStep(1);
    setSaved(null);
    setDraft(null);
    setTranscript(null);
    setBlob(null);
    setText("");
    setTyped(false);
    setFields(emptyFields);
    setError("");
    setManualAvailable(false);
    setConflictConfirmed(false);
    setContext((c) => ({
      ...c,
      activity_date: data?.today || c.activity_date,
    }));
    navigate("record");
  };
  const save = () =>
    run("กำลังบันทึก", async () => {
      if (!draft) return;
      const r = await api<RecordItem>("/records", {
        draft_id: draft.id,
        context,
        fields,
        farmer_confirmed: true,
        conflict_confirmed: conflictConfirmed,
      });
      setSaved(r);
      setBlob(null);
    });
  const field = <K extends keyof Fields>(name: K, value: Fields[K]) =>
    setFields((f) => ({ ...f, [name]: value }));
  const contextChanged =
    draft && JSON.stringify(context) !== JSON.stringify(draft.context);
  const hasConflict =
    !!draft && (draft.conflicts.length > 0 || !!contextChanged);
  const needs = (name: string) =>
    draft?.missing.includes(name) && !fields[name as keyof Fields];
  const valid =
    !!fields.item?.trim() &&
    !!fields.quantity &&
    fields.quantity > 0 &&
    !!fields.unit &&
    (context.activity !== "deliver" ||
      (!!fields.destination?.trim() &&
        (!draft?.sacks_mentioned || !!fields.sacks))) &&
    (context.activity === "input" ||
      ["กิโลกรัม", "กรัม", "ตัน"].includes(fields.unit || ""));
  const renderContext = () => (
    <div className="context-strip">
      <span>
        <MapPin size={17} />
        {plot?.name}
      </span>
      <span>
        <Leaf size={17} />
        {activities[context.activity].label}
      </span>
      <span>
        <CalendarDays size={17} />
        {context.activity_date && dateLabel(context.activity_date)}
      </span>
    </div>
  );
  const renderAudio = () => (
    <>
      <div className="speech-example">
        <span className="eyebrow">ลองเล่าแบบนี้ก็ได้</span>
        <p>“{activities[context.activity].example}”</p>
        <small>พูดไทยหรืออีสาน ตามที่ถนัดได้เลย</small>
      </div>
      {typed ? (
        <div className="typed-input">
          <label htmlFor="spoken-text">อยากบันทึกว่าอะไร</label>
          <textarea
            id="spoken-text"
            placeholder="เช่น ปลูกถั่วเหลือง ใช้เมล็ดสิบกิโล"
            value={text}
            maxLength={4000}
            onChange={(e) => {
              setText(e.target.value);
              setDraft(null);
            }}
          />
          <button className="text-button" onClick={() => setTyped(false)}>
            <Mic />
            กลับไปใช้เสียง
          </button>
        </div>
      ) : (
        <div className={"recorder " + (recording ? "is-recording" : "")}>
          <button
            className="mic-button"
            onClick={
              recording
                ? () => recorder.current?.stop()
                : () => run("กำลังเปิดไมโครโฟน", startRecording)
            }
            disabled={!!busy}
            aria-label={
              recording
                ? "หยุดอัดเสียง"
                : blob
                  ? "อัดเสียงใหม่"
                  : "เริ่มอัดเสียง"
            }
          >
            {recording ? (
              <Square fill="currentColor" size={32} />
            ) : (
              <Mic size={40} />
            )}
          </button>
          <strong>
            {recording
              ? "กำลังฟัง… กดเพื่อหยุด"
              : blob
                ? "อัดเสร็จแล้ว ฟังอีกครั้งได้"
                : "กดแล้วเล่าให้ฟัง"}
          </strong>
          <span className="timer">
            {recording
              ? `00:${seconds.toString().padStart(2, "0")} / 00:30`
              : "พูดได้ครั้งละ 30 วินาที ไม่ต้องกดค้าง"}
          </span>
          <div className="sound-bars" aria-hidden="true">
            {Array.from({ length: 27 }, (_, i) => (
              <i
                key={i}
                style={{
                  height: 8 + Math.sin(i * 1.8) ** 2 * 28 + "px",
                  animationDelay: i * 0.05 + "s",
                }}
              />
            ))}
          </div>
          {blob && !recording && (
            <div className="audio-preview">
              <audio controls src={audioUrl} />
              <a
                className="text-button"
                href={audioUrl}
                download={"pukmai-audio." + audioExtension(blob)}
              >
                <Download size={18} />
                เก็บไฟล์เสียง
              </a>
            </div>
          )}
        </div>
      )}
      {!recording && (
        <div className="audio-alternatives">
          <label
            className={"button secondary upload " + (busy ? "disabled" : "")}
          >
            <Upload size={19} />
            อัปโหลดเสียง
            <input
              type="file"
              accept="audio/*,.webm,.m4a"
              disabled={!!busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 12 * 1024 * 1024) {
                  setError("ไฟล์ต้องไม่เกิน 12 เมกะไบต์");
                  return;
                }
                setBlob(f);
                setTranscript(null);
                setDraft(null);
                setTyped(false);
                setError("");
                e.target.value = "";
              }}
            />
          </label>
          <button
            className="secondary"
            disabled={!!busy}
            onClick={() => setTyped(true)}
          >
            <Keyboard size={19} />
            พิมพ์แทน
          </button>
        </div>
      )}
    </>
  );
  const renderFields = () => (
    <div className="form-grid">
      <label className="wide">
        {needs("item")
          ? context.activity === "input"
            ? "ใช้ปัจจัยอะไร"
            : "ปลูกพืชอะไร"
          : "รายการ / ชื่อพืชหรือปัจจัย"}
        <input
          aria-label="รายการ"
          list="item-list"
          value={fields.item || ""}
          onChange={(e) => field("item", e.target.value || null)}
          placeholder="ระบุชื่อรายการ"
        />
        <datalist id="item-list">
          {(context.activity === "input" ? data?.inputs : data?.crops)?.map(
            (x) => (
              <option key={x} value={x} />
            ),
          )}
        </datalist>
      </label>
      {!!draft?.item_candidates.length && (
        <div className="wide choice-note">
          เลือกชื่อที่ตรงกับที่ใช้
          <div className="chips">
            {draft.item_candidates.map((x) => (
              <button
                key={x}
                className={fields.item === x ? "selected" : "secondary"}
                onClick={() => field("item", x)}
              >
                <Leaf size={16} />
                {x}
              </button>
            ))}
          </div>
        </div>
      )}
      <label>
        {needs("quantity")
          ? fields.unit === "ลิตร"
            ? "ใช้กี่ลิตร"
            : "ปริมาณเท่าไร"
          : context.activity === "plant"
            ? "ปริมาณเมล็ด"
            : ["harvest", "deliver"].includes(context.activity)
              ? "น้ำหนัก"
              : "ปริมาณ"}
        <input
          aria-label="ปริมาณ"
          type="number"
          min="0.001"
          step="any"
          inputMode="decimal"
          value={fields.quantity ?? ""}
          onChange={(e) =>
            field(
              "quantity",
              e.target.value === "" ? null : Number(e.target.value),
            )
          }
          placeholder="เช่น 20"
        />
      </label>
      <label>
        หน่วย
        <select
          aria-label="หน่วย"
          value={fields.unit || ""}
          onChange={(e) => field("unit", e.target.value || null)}
        >
          <option value="">เลือกหน่วย</option>
          {data?.units
            .filter(
              (u) =>
                context.activity === "input" ||
                ["กิโลกรัม", "กรัม", "ตัน"].includes(u),
            )
            .map((u) => (
              <option key={u}>{u}</option>
            ))}
        </select>
      </label>
      {context.activity === "deliver" && (
        <>
          <label>
            จำนวนกระสอบ {draft?.sacks_mentioned ? "" : "(ถ้ามี)"}
            <input
              aria-label="จำนวนกระสอบ"
              type="number"
              min="1"
              step="1"
              value={fields.sacks ?? ""}
              onChange={(e) =>
                field(
                  "sacks",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
          </label>
          <label>
            ส่งที่จุดรับไหน
            <input
              aria-label="จุดรับ"
              list="destinations"
              value={fields.destination || ""}
              onChange={(e) => field("destination", e.target.value || null)}
            />
            <datalist id="destinations">
              {data?.destinations.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </datalist>
          </label>
        </>
      )}
    </div>
  );
  const renderRecord = (r: RecordItem) => (
    <>
      <div className="summary-grid">
        <span>
          แปลง<strong>{r.plot.name}</strong>
        </span>
        <span>
          วันที่ทำงาน<strong>{dateLabel(r.activity_date)}</strong>
        </span>
        <span>
          กิจกรรม<strong>{activities[r.activity].label}</strong>
        </span>
        <span>
          รายการ<strong>{r.item}</strong>
        </span>
        <span>
          ปริมาณ
          <strong>
            {r.quantity?.toLocaleString("th-TH")} {r.unit}
          </strong>
        </span>
        {r.destination && (
          <span>
            จุดรับ<strong>{r.destination}</strong>
          </span>
        )}
        {r.sacks && (
          <span>
            จำนวนกระสอบ<strong>{r.sacks} กระสอบ</strong>
          </span>
        )}
      </div>
      <div className="notice success-note">
        <CheckCircle2 size={20} />
        เกษตรกรยืนยันแล้ว
      </div>
      <div className="notice">
        <ShieldCheck size={20} />
        {r.officer_status === "pending_review"
          ? "รอเจ้าหน้าที่ตรวจ · ไม่พบในบัญชีปัจจัยสาธิต"
          : "ยังไม่ได้ตรวจโดยเจ้าหน้าที่"}
      </div>
    </>
  );

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <button
            className="brand"
            onClick={() => navigate("record")}
            disabled={recording || !!busy}
          >
            <span className="brand-mark">
              <Sprout size={28} />
            </span>
            <span>
              ผักไหม<span className="brand-light">บันทึก</span>
              <small>สมุดบันทึกของคนปลูก</small>
            </span>
          </button>
          <nav aria-label="เมนูหลัก">
            <button
              className={page === "record" ? "nav-active" : ""}
              onClick={() => navigate("record")}
              disabled={recording || !!busy}
            >
              <BookOpen size={19} />
              <span>บันทึกงาน</span>
            </button>
            <button
              className={page === "history" ? "nav-active" : ""}
              onClick={() => navigate("history")}
              disabled={recording || !!busy}
            >
              <History size={19} />
              <span>ประวัติ</span>
            </button>
          </nav>
          <div className="profile">
            <span className="avatar">ส</span>
            <span>
              {data?.member.name || "เกษตรกรตัวอย่าง"}
              <small>สมาชิกสาธิต</small>
            </span>
          </div>
        </div>
      </header>
      <main>
        <div className="page-topline">
          <span>
            <Sun size={17} /> วันที่ดี เริ่มจากสิ่งที่เราปลูก
          </span>
          <span className="demo-badge">พื้นที่ทดลองใช้งาน</span>
        </div>
        {!data ? (
          <section className="panel loading-panel">
            <Sprout size={38} />
            <h1>กำลังเปิดสมุดบันทึก</h1>
            {error && <p role="alert">{error}</p>}
            <button onClick={load}>
              <RotateCcw />
              ลองอีกครั้ง
            </button>
          </section>
        ) : (
          <>
            {page === "record" && !saved && (
              <>
                <div className="intro">
                  <div>
                    <div className="eyebrow">บันทึกนิดเดียว ดูแลได้ทั้งฤดู</div>
                    <h1 ref={heading} tabIndex={-1}>
                      {
                        [
                          "",
                          "วันนี้ทำแปลงไหน",
                          "วันนี้ทำอะไร",
                          "เล่าให้ฟังหน่อย",
                          "ตรวจแล้วบันทึก",
                        ][step]
                      }
                    </h1>
                    <p>
                      {
                        [
                          "",
                          "เลือกแปลงที่ลงมือทำ แล้วมาเล่าให้ฟังกัน",
                          "เลือกงานและวันที่ ที่อยากเก็บไว้ในสมุด",
                          "เรื่องในแปลงของคุณ พูดง่าย ๆ ได้เลย",
                          "ดูให้ตรงกับที่ทำ แก้ไขช่องไหนก็ได้",
                        ][step]
                      }
                    </p>
                  </div>
                  <span className="intro-leaf" aria-hidden="true">
                    <Sprout size={68} strokeWidth={1} />
                  </span>
                </div>
                <ol className="stepper">
                  {["เลือกแปลง", "เลือกงาน", "พูด", "ตรวจและบันทึก"].map(
                    (label, i) => (
                      <li
                        key={label}
                        className={
                          step === i + 1
                            ? "current"
                            : step > i + 1
                              ? "done"
                              : ""
                        }
                      >
                        <span className="step-number">
                          {step > i + 1 ? <Check size={17} /> : "0" + (i + 1)}
                        </span>
                        <span>{label}</span>
                      </li>
                    ),
                  )}
                </ol>
                <div className="work-layout">
                  <section
                    className={"work-panel " + (step === 1 ? "plot-panel" : "")}
                  >
                    {step === 1 && (
                      <>
                        <div className="section-heading">
                          <h2>
                            <MapPin size={21} />
                            แปลงของคุณ
                          </h2>
                          <span>ทั้งหมด 3 แปลง</span>
                        </div>
                        <div className="plot-list">
                          {data.plots.map((p, i) => (
                            <button
                              key={p.id}
                              className={
                                "plot-card " +
                                (context.plot_id === p.id ? "chosen" : "")
                              }
                              onClick={() => changeContext({ plot_id: p.id })}
                              aria-pressed={context.plot_id === p.id}
                            >
                              <FieldScene variant={i} />
                              <div className="plot-body">
                                <div>
                                  <h3>{p.name}</h3>
                                  <p>
                                    <Sprout size={16} />
                                    {p.crop}
                                    <span className="dot" />
                                    {p.area} ไร่
                                  </p>
                                </div>
                                <span className="radio-check">
                                  {context.plot_id === p.id && (
                                    <Check size={17} />
                                  )}
                                </span>
                              </div>
                              <div className="plot-bottom">
                                <span>{p.cycle}</span>
                                <span>
                                  ดูแลอยู่ <span className="green-dot" />
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                        <div className="selection-note">
                          <Leaf size={18} />
                          {plot
                            ? `เลือก${plot.name}แล้ว ไปเลือกงานต่อได้เลย`
                            : "เลือก 1 แปลงที่ต้องการบันทึกงานวันนี้"}
                        </div>
                      </>
                    )}
                    {step === 2 && (
                      <>
                        {renderContext()}
                        <div className="activity-grid">
                          {(Object.keys(activities) as Activity[]).map((a) => {
                            const Icon = activities[a].icon;
                            return (
                              <button
                                key={a}
                                className={
                                  "activity-card " +
                                  (context.activity === a ? "chosen" : "")
                                }
                                onClick={() => changeContext({ activity: a })}
                                aria-pressed={context.activity === a}
                              >
                                <span className={"activity-icon icon-" + a}>
                                  <Icon size={27} />
                                </span>
                                <span>
                                  <strong>{activities[a].label}</strong>
                                  <small>{activities[a].hint}</small>
                                </span>
                                {context.activity === a && <Check size={19} />}
                              </button>
                            );
                          })}
                        </div>
                        <div className="date-section">
                          <h2>
                            <CalendarDays size={21} />
                            ทำงานวันไหน
                          </h2>
                          <div className="chips">
                            <button
                              className={
                                context.activity_date === data.today
                                  ? "selected"
                                  : "secondary"
                              }
                              onClick={() =>
                                changeContext({ activity_date: data.today })
                              }
                            >
                              <Sun size={18} />
                              วันนี้
                            </button>
                            <button
                              className={
                                context.activity_date === data.yesterday
                                  ? "selected"
                                  : "secondary"
                              }
                              onClick={() =>
                                changeContext({ activity_date: data.yesterday })
                              }
                            >
                              <History size={18} />
                              เมื่อวาน
                            </button>
                            <label className="date-picker">
                              <CalendarDays size={18} />
                              <span>เลือกวัน</span>
                              <input
                                aria-label="เลือกวันทำกิจกรรม"
                                type="date"
                                max={data.today}
                                value={context.activity_date}
                                onChange={(e) =>
                                  changeContext({
                                    activity_date: e.target.value,
                                  })
                                }
                              />
                            </label>
                          </div>
                          <p className="date-caption">
                            {context.activity_date
                              ? dateLabel(context.activity_date)
                              : "กรุณาเลือกวันที่"}{" "}
                            · เวลาไทย
                          </p>
                        </div>
                      </>
                    )}
                    {step === 3 && (
                      <>
                        {renderContext()}
                        {renderAudio()}
                        {health?.asr.status !== "ready" && !typed && (
                          <div className="notice">
                            <AlertCircle size={19} />
                            {health?.asr.status === "loading"
                              ? "กำลังเตรียมระบบเสียง อัดเก็บไว้ก่อนได้"
                              : "ระบบเสียงยังไม่พร้อม อัดเก็บไว้หรือพิมพ์แทนได้"}
                          </div>
                        )}
                        {(manualAvailable ||
                          health?.text.status !== "ready") && (
                          <div className="manual-option">
                            <p>ถ้าระบบช่วยจัดข้อมูลยังไม่พร้อม</p>
                            <button
                              className="text-button"
                              disabled={!!busy || recording}
                              onClick={() => prepare(true)}
                            >
                              <Keyboard size={18} />
                              กรอกช่องสั้น ๆ เอง
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    {step === 4 && draft && (
                      <>
                        <div className="review-heading">
                          <span className="small-icon">
                            <CheckCircle2 />
                          </span>
                          <div>
                            <h2>งานนี้ ตรงตามที่ทำไหม</h2>
                            <p>ข้อมูลที่ขาด เติมเฉพาะช่องนั้นได้เลย</p>
                          </div>
                        </div>
                        <div className="form-grid context-form">
                          <label>
                            แปลง
                            <select
                              value={context.plot_id}
                              onChange={(e) =>
                                changeContext({ plot_id: e.target.value })
                              }
                            >
                              {data.plots.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            วันที่ทำกิจกรรม
                            <input
                              type="date"
                              max={data.today}
                              value={context.activity_date}
                              onChange={(e) =>
                                changeContext({ activity_date: e.target.value })
                              }
                            />
                          </label>
                          <label className="wide">
                            กิจกรรม
                            <select
                              value={context.activity}
                              onChange={(e) =>
                                changeContext({
                                  activity: e.target.value as Activity,
                                })
                              }
                            >
                              {Object.entries(activities).map(([key, a]) => (
                                <option key={key} value={key}>
                                  {a.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        {renderFields()}
                        {hasConflict && (
                          <div className="conflict-box">
                            <strong>
                              <AlertCircle size={20} />
                              มีข้อมูลต่างจากที่เลือก
                            </strong>
                            {draft.conflicts.map((x) => (
                              <p key={x}>{x}</p>
                            ))}
                            {contextChanged && (
                              <p>
                                คุณแก้แปลง วันที่ หรือกิจกรรมจากตอนเริ่มรายการ
                              </p>
                            )}
                            <label className="checkbox">
                              <input
                                type="checkbox"
                                checked={conflictConfirmed}
                                onChange={(e) =>
                                  setConflictConfirmed(e.target.checked)
                                }
                              />
                              ยืนยันใช้แปลง วันที่ และงานตามแบบฟอร์มนี้
                            </label>
                          </div>
                        )}
                        <details className="transcript">
                          <summary>
                            <Volume2 size={18} />
                            {draft.text_meta || transcript
                              ? "ข้อความที่ระบบได้ยิน / ข้อความต้นฉบับ"
                              : "ข้อความที่พิมพ์ไว้"}
                          </summary>
                          <p>{draft.source.text || "รายการนี้กรอกข้อมูลเอง"}</p>
                        </details>
                        <div className="notice">
                          <ShieldCheck size={20} />
                          {context.activity === "input" &&
                          fields.item &&
                          !data.inputs.includes(fields.item)
                            ? "ไม่พบในบัญชีปัจจัยสาธิต รายการนี้จะรอเจ้าหน้าที่ตรวจ"
                            : "การยืนยันนี้คือการบันทึกงาน ยังไม่ใช่การอนุมัติโดยเจ้าหน้าที่"}
                        </div>
                      </>
                    )}
                    <div className="panel-actions">
                      {step > 1 ? (
                        <button
                          className="secondary"
                          disabled={!!busy || recording}
                          onClick={() => {
                            setStep((s) => s - 1);
                            setError("");
                          }}
                        >
                          <ArrowLeft size={19} />
                          {step === 4 ? "กลับไปแก้" : "ย้อนกลับ"}
                        </button>
                      ) : (
                        <span className="step-caption">ขั้นที่ 1 จาก 4</span>
                      )}
                      {step < 3 ? (
                        <button
                          className="primary"
                          disabled={
                            !context.plot_id || !context.activity_date || !!busy
                          }
                          onClick={() => setStep((s) => s + 1)}
                        >
                          ไปต่อ
                          <ArrowRight size={20} />
                        </button>
                      ) : step === 3 ? (
                        <button
                          className="primary"
                          disabled={
                            !!busy ||
                            recording ||
                            (typed ? !text.trim() : !blob)
                          }
                          onClick={() => prepare()}
                        >
                          {busy ? (
                            <LoaderCircle className="spin" size={19} />
                          ) : (
                            <Check size={19} />
                          )}
                          ตรวจข้อมูล
                          <ArrowRight size={19} />
                        </button>
                      ) : (
                        <button
                          className="primary"
                          disabled={
                            !!busy ||
                            !valid ||
                            (hasConflict && !conflictConfirmed)
                          }
                          onClick={save}
                        >
                          <CheckCircle2 size={20} />
                          ยืนยันบันทึก
                        </button>
                      )}
                    </div>
                  </section>
                  <aside className="helper-column">
                    <div className="helper-card">
                      <span className="helper-icon">
                        <Mic size={25} />
                      </span>
                      <h3>ทำแล้ว เล่าเลย</h3>
                      <p>
                        เรื่องเล็ก ๆ ในแปลง
                        <br />
                        คือเรื่องสำคัญของฤดูกาล
                      </p>
                      <div className="helper-divider" />
                      <div className="helper-item">
                        <CheckCircle2 size={18} />
                        <span>พูดไทยหรืออีสานก็ได้</span>
                      </div>
                      <div className="helper-item">
                        <CheckCircle2 size={18} />
                        <span>ไม่ต้องจำรหัสแปลง</span>
                      </div>
                      <div className="helper-item">
                        <CheckCircle2 size={18} />
                        <span>ตรวจและแก้ก่อนบันทึก</span>
                      </div>
                      <div className="helper-art">
                        <Sprout size={75} strokeWidth={1} />
                        <span>ปลูกด้วยใจ บันทึกด้วยเสียง</span>
                      </div>
                    </div>
                    <div className="demo-note">
                      <FlaskConical size={17} />
                      <p>
                        สมาชิก แปลง และบัญชีปัจจัย
                        <br />
                        เป็นข้อมูลสาธิตสำหรับทดลอง
                      </p>
                    </div>
                  </aside>
                </div>
              </>
            )}
            {page === "record" && saved && (
              <section className="panel success-panel">
                <div className="success-icon">
                  <Check size={43} />
                </div>
                <span className="eyebrow">เก็บเรื่องราวของวันนี้แล้ว</span>
                <h1 ref={heading} tabIndex={-1}>
                  บันทึกเรียบร้อย
                </h1>
                <p>อีกหนึ่งงานเล็ก ๆ ที่ช่วยดูแลทั้งฤดูกาล</p>
                {renderRecord(saved)}
                <div className="panel-actions">
                  <button
                    className="secondary"
                    onClick={() => navigate("history")}
                  >
                    <History size={19} />
                    ดูประวัติ
                  </button>
                  <button className="primary" onClick={reset}>
                    <Plus size={20} />
                    บันทึกอีกงาน
                  </button>
                </div>
              </section>
            )}
            {page === "history" && (
              <>
                <div className="intro">
                  <div>
                    <span className="eyebrow">เรื่องราวจากแปลงของคุณ</span>
                    <h1 ref={heading} tabIndex={-1}>
                      สมุดบันทึกของฉัน
                    </h1>
                    <p>ย้อนดูสิ่งที่ทำ เก็บทุกความตั้งใจไว้ด้วยกัน</p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => (saved ? reset() : navigate("record"))}
                  >
                    <Plus size={20} />
                    บันทึกงาน
                  </button>
                </div>
                {detail ? (
                  <section className="panel">
                    <button
                      className="text-button"
                      onClick={() => setDetail(null)}
                    >
                      <ArrowLeft size={19} />
                      กลับไปประวัติ
                    </button>
                    <h2>
                      {activities[detail.activity].label} · {detail.plot.name}
                    </h2>
                    {renderRecord(detail)}
                    <details className="transcript">
                      <summary>
                        <Volume2 size={18} />
                        ข้อความต้นฉบับ
                      </summary>
                      <p>{detail.original_transcript || "กรอกด้วยตนเอง"}</p>
                    </details>
                    <p className="muted">
                      บันทึกเมื่อ{" "}
                      {new Date(detail.created_at).toLocaleString("th-TH", {
                        timeZone: "Asia/Bangkok",
                      })}
                    </p>
                  </section>
                ) : records.length ? (
                  <div className="history-list">
                    {records.map((r) => {
                      const Icon = activities[r.activity].icon;
                      return (
                        <button
                          className="history-card"
                          key={r.id}
                          onClick={() => setDetail(r)}
                        >
                          <span className="small-icon">
                            <Icon size={26} />
                          </span>
                          <div>
                            <small>
                              {dateLabel(r.activity_date)} · {r.plot.name}
                            </small>
                            <h3>
                              {activities[r.activity].label} · {r.item}
                            </h3>
                            <p>
                              {r.quantity} {r.unit}{" "}
                              <span className="status-pill">
                                {r.officer_status === "pending_review"
                                  ? "รอเจ้าหน้าที่ตรวจ"
                                  : "ยืนยันบันทึกแล้ว"}
                              </span>
                            </p>
                          </div>
                          <ChevronRight size={24} />
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <section className="panel empty-state">
                    <BookOpen size={48} strokeWidth={1.2} />
                    <h2>สมุดเล่มนี้รอเรื่องแรกอยู่</h2>
                    <p>เริ่มจากงานที่คุณทำในแปลงวันนี้ได้เลย</p>
                    <button
                      className="primary"
                      onClick={() => navigate("record")}
                    >
                      <Plus size={20} />
                      บันทึกงานแรก
                    </button>
                  </section>
                )}
              </>
            )}
            {page === "dev" && (
              <>
                <div className="intro">
                  <div>
                    <span className="eyebrow">สำหรับผู้พัฒนา</span>
                    <h1 ref={heading} tabIndex={-1}>
                      ห้องทดลองเสียง
                    </h1>
                    <p>ตรวจเสียงจริงและแยกดูผลแต่ละส่วน</p>
                  </div>
                  <FlaskConical size={44} strokeWidth={1.2} />
                </div>
                <div className="monitor-heading">
                  <span>
                    <ActivityIcon size={19} />
                    Monitor บริการที่กำลังรัน
                  </span>
                  <small>
                    {healthUnavailable
                      ? "เชื่อมต่อไม่ได้ · ค่าด้านล่างเป็นข้อมูลครั้งก่อน"
                      : `อัปเดตทุก 3 วินาที${healthUpdatedAt ? " · ล่าสุด " + new Date(healthUpdatedAt).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok" }) : ""}`}
                  </small>
                </div>
                {healthUnavailable && (
                  <div className="notice monitor-warning" role="alert">
                    <AlertCircle size={19} />
                    ยังอ่านสถานะใหม่ไม่ได้ ตรวจว่า backend ยังเปิดอยู่
                    ข้อมูลด้านล่างอาจเก่า
                  </div>
                )}
                <div className="dev-status">
                  {(["asr", "text"] as const).map((k) => (
                    <div className="panel" key={k}>
                      <h2>
                        {k === "asr" ? "เสียง → ข้อความ" : "ข้อความ → แบบฟอร์ม"}
                      </h2>
                      <span
                        className={
                          "status-pill " +
                          (!healthUnavailable && health?.[k].status === "ready"
                            ? "ready"
                            : "")
                        }
                      >
                        {healthUnavailable
                          ? "ข้อมูลเก่า"
                          : health?.[k].status || "กำลังตรวจ"}
                      </span>
                      <p>Provider: {health?.[k].provider || "—"}</p>
                      <code>
                        {health?.[k].model_id || "ยังเชื่อมต่อไม่ได้"}
                      </code>
                      {k === "asr" && (
                        <p>Device: {health?.asr.device || "—"}</p>
                      )}
                      {k === "asr" && health?.asr.error && (
                        <div className="notice">
                          <AlertCircle size={18} />
                          {health.asr.error}
                        </div>
                      )}
                      {k === "text" && (
                        <button
                          className="text-button"
                          disabled={!!busy}
                          onClick={() =>
                            run("กำลังตรวจสิทธิ์รุ่นข้อความ", async () => {
                              await api("/check-text", {});
                              setHealth(await api<Health>("/health"));
                            })
                          }
                        >
                          <RotateCcw size={18} />
                          ตรวจการเรียกจริง
                        </button>
                      )}
                      <RuntimeStats
                        service={
                          healthUnavailable
                            ? { ...health?.[k], status: "unavailable" }
                            : health?.[k]
                        }
                        kind={k}
                      />
                    </div>
                  ))}
                </div>
                <section
                  className="usage-flow"
                  aria-label="เว็บเรียกใช้ Typhoon ตรงไหน"
                >
                  <h2>เว็บเรียกใช้มันตรงไหน</h2>
                  <ol>
                    <li>
                      <Mic size={21} />
                      <strong>1. อัดเสียง</strong>
                      <span>เสียงยังอยู่ในเบราว์เซอร์ ยังไม่ส่งเข้าโมเดล</span>
                    </li>
                    <li>
                      <Cpu size={21} />
                      <strong>2. ส่งเสียงให้ Isan</strong>
                      <span>
                        {health?.asr.device === "hosted"
                          ? "ส่งไฟล์ผ่านเซิร์ฟเวอร์ไปยัง Typhoon hosted Isan API"
                          : "กด “ตรวจข้อมูล” หรือ “ทดสอบเฉพาะ ASR” เพื่อถอดเสียงที่บริการพอร์ต 8001"}
                      </span>
                    </li>
                    <li>
                      <Server size={21} />
                      <strong>3. จัดลงแบบฟอร์ม</strong>
                      <span>
                        ส่งข้อความให้ Typhoon Text API แล้วกลับมาให้คุณตรวจ
                        ก่อนยืนยันบันทึก
                      </span>
                    </li>
                  </ol>
                  <p>
                    {health?.asr.device === "hosted"
                      ? "เลือก hosted ตามการตั้งค่า จึงไม่ต้องโหลดโมเดลเสียงในเครื่องนี้"
                      : "การเปิดโมเดลรอไว้ช่วยให้ส่งเสียงครั้งต่อไปได้ทันที โดยไม่โหลดโมเดลใหม่ทุกครั้ง"}
                  </p>
                </section>
                <section className="panel dev-panel">
                  <div className="form-grid">
                    <label>
                      บริบทแปลง
                      <select
                        value={context.plot_id}
                        onChange={(e) =>
                          changeContext({ plot_id: e.target.value })
                        }
                      >
                        <option value="">เลือกแปลง</option>
                        {data.plots.map((p) => (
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
                          changeContext({
                            activity: e.target.value as Activity,
                          })
                        }
                      >
                        {Object.entries(activities).map(([key, a]) => (
                          <option key={key} value={key}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      วันที่ทำรายการ
                      <input
                        type="date"
                        max={data.today}
                        value={context.activity_date}
                        onChange={(e) =>
                          changeContext({ activity_date: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  {renderAudio()}
                  <div className="panel-actions">
                    <button
                      className="primary"
                      disabled={!!busy || !blob || recording}
                      onClick={() =>
                        run("กำลังแปลงเสียง", async () => {
                          await transcribe();
                        })
                      }
                    >
                      <Mic size={19} />
                      ทดสอบเฉพาะ ASR
                    </button>
                    <button
                      className="secondary"
                      disabled={
                        !!busy ||
                        !context.plot_id ||
                        recording ||
                        (!transcript && !text)
                      }
                      onClick={() => prepare()}
                    >
                      <Leaf size={19} />
                      แยกข้อมูลด้วย Text API
                    </button>
                  </div>
                  {transcript && (
                    <div className="dev-result">
                      <h2>ข้อความถอดเสียงต้นฉบับ</h2>
                      <p>{transcript.text}</p>
                      <small>
                        {transcript.provider} · {transcript.model_id} ·{" "}
                        {transcript.processing_ms} ms
                      </small>
                    </div>
                  )}
                  {draft && (
                    <div className="dev-result">
                      <h2>ข้อมูลที่แยกได้</h2>
                      <pre>{JSON.stringify(draft, null, 2)}</pre>
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
        {busy && (
          <div className="busy-banner" role="status">
            <LoaderCircle className="spin" size={20} />
            {busy}…
          </div>
        )}
        {error && data && (
          <div className="error-banner" role="alert">
            <AlertCircle size={22} />
            <span>{error}</span>
            <button className="text-button" onClick={() => setError("")}>
              <X size={18} />
              ปิด
            </button>
          </div>
        )}
      </main>
      <footer>
        <span>
          <Sprout size={17} />
          ผักไหมบันทึก <span className="footer-dot">·</span> เติบโตไปด้วยกัน
        </span>
        <button
          className="text-button"
          onClick={() => navigate("dev")}
          disabled={recording || !!busy}
        >
          <FlaskConical size={16} />
          ห้องทดลองเสียง
        </button>
      </footer>
    </div>
  );
}
