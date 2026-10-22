import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import VoiceInput from "./VoiceInput";
import { api, dayLabel, Entity, Workspace } from "./client";
import { cyclesOnDay, sourceRecords } from "./recordFlow";

export type CapturedSpeech = { text: string; transcript_id: string | null };
type Props = {
  workspace: Workspace;
  context: any;
  inputKind?: "fertilizer" | "ferment" | null;
  capture?: CapturedSpeech | null;
  blob: Blob | null;
  textState?: { raw: string; typed: string };
  activities: Entity[];
  activitiesLoaded: boolean;
  sourceChosen: boolean;
  onBlob: (blob: Blob | null) => void;
  onText: (patch: Partial<{ raw: string; typed: string }>) => void;
  onCapture: (capture: CapturedSpeech | null) => void;
  onContext: (plotId: string, cycleId: string | null) => void;
  onDate: (day: string) => void;
  onSource: (source: Entity) => void;
  onReady: (result: any) => void;
  onManual: () => void;
};

// No plot, cycle, item or amount is required before recording. Context is
// resolved only after speech; the server still validates the chosen scope.
export default function VoiceFirstEntry(p: Props) {
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [manual, setManual] = useState(false);
  const followup = useRef<HTMLElement>(null);
  const manualRequest = useRef<AbortController | null>(null);
  const callbacks = useRef(p);
  callbacks.current = p;
  const afterSpeech = !!p.capture || manual;
  useEffect(() => {
    if (afterSpeech) {
      followup.current?.focus();
      followup.current?.scrollIntoView({ block: "start" });
    }
  }, [afterSpeech]);
  useEffect(() => () => manualRequest.current?.abort(), [p.capture]);
  const needsSource = ["harvest", "deliver"].includes(p.context.activity);
  const sources = sourceRecords(p.activities, p.context.activity);
  const cycle = p.workspace.cycles.find(
    (c) => c.id === p.context.cycle_id && c.plot_id === p.context.plot_id,
  );
  const contextReady = !!(
    cycle &&
    ((needsSource && p.sourceChosen) ||
      (cycle.starts_on <= p.context.activity_date &&
        cycle.ends_on >= p.context.activity_date))
  );
  const ready = contextReady && (!needsSource || p.sourceChosen);
  const manualReview = async () => {
    if (!p.capture) {
      p.onManual();
      return;
    }
    try {
      setError("");
      manualRequest.current?.abort();
      const controller = new AbortController();
      manualRequest.current = controller;
      const result = await api(
        "/drafts/manual",
        {
          context: p.context,
          text: p.capture.text,
          transcript_id: p.capture.transcript_id,
          input_kind: p.context.activity === "input" ? p.inputKind : null,
        },
        { signal: controller.signal },
      );
      if (!controller.signal.aborted && callbacks.current.capture === p.capture)
        callbacks.current.onReady(result);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    }
  };

  useEffect(() => {
    if (
      afterSpeech &&
      needsSource &&
      p.activitiesLoaded &&
      !p.sourceChosen &&
      sources.length === 1
    )
      callbacks.current.onSource(sources[0]);
  }, [
    afterSpeech,
    needsSource,
    p.activitiesLoaded,
    p.sourceChosen,
    sources.length,
  ]);

  useEffect(() => {
    if (!afterSpeech || !ready) return;
    if (manual && !p.capture) {
      callbacks.current.onManual();
      return;
    }
    const controller = new AbortController();
    let active = true;
    setError("");
    api(
      "/drafts",
      {
        context: p.context,
        text: p.capture!.text,
        transcript_id: p.capture!.transcript_id,
        input_kind: p.context.activity === "input" ? p.inputKind : null,
      },
      { signal: controller.signal },
    )
      .then((result) => {
        if (active) callbacks.current.onReady(result);
      })
      .catch((e) => {
        if (active && e.name !== "AbortError") setError(e.message);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    afterSpeech,
    ready,
    manual,
    p.capture?.text,
    p.capture?.transcript_id,
    p.context.plot_id,
    p.context.cycle_id,
    p.context.activity,
    p.context.activity_date,
    p.inputKind,
    retry,
  ]);

  if (!afterSpeech)
    return (
      <div className="voice-first-entry">
        <VoiceInput
          context={p.context}
          inputKind={p.inputKind}
          blob={p.blob}
          onBlob={p.onBlob}
          textState={p.textState}
          onTextState={p.onText}
          onStarted={() => ({})}
          onResult={() => {}}
          captureOnly
          onCaptured={p.onCapture}
          simple
          onManual={() => setManual(true)}
          example={
            p.context.activity === "input"
              ? p.inputKind === "fertilizer"
                ? "ใส่ปุ๋ยคอกยี่สิบกิโลกรัม"
                : "ใช้น้ำหมักหอยเชอรี่ยี่สิบลิตร"
              : p.context.activity === "plant"
                ? "ปลูกถั่วเขียวยี่สิบกิโลกรัม"
                : p.context.activity === "harvest"
                  ? "เก็บถั่วเขียวแปดสิบกิโลกรัม"
                  : "ส่งถั่วเขียวสิบกิโลกรัม สองกระสอบ ไปจุดรับผลผลิต"
          }
        />
      </div>
    );

  return (
    <section
      ref={followup}
      tabIndex={-1}
      className="voice-followup"
      aria-label="ข้อมูลหลังพูด"
    >
      {p.capture && (
        <div className="heard-speech">
          <strong>ได้ยินว่า</strong>
          <p>{p.capture.text}</p>
        </div>
      )}
      {!ready &&
        (needsSource && !p.sourceChosen ? (
          <>
            <h2>
              {p.context.activity === "harvest"
                ? "เก็บจากที่ปลูกไว้รายการไหน"
                : "ส่งจากที่เก็บไว้รายการไหน"}
            </h2>
            {!p.activitiesLoaded ? (
              <p role="status">กำลังหารายการเดิม…</p>
            ) : sources.length ? (
              sources.map((a) => (
                <button
                  className="continue-work"
                  key={a.id}
                  onClick={() => p.onSource(a)}
                >
                  <span>
                    <strong>
                      {p.context.activity === "harvest"
                        ? a.cycle.crop
                        : a.fields.item}
                    </strong>
                    <span>{a.plot.name}</span>
                    <small>
                      {a.cycle.name} · {dayLabel(a.context.activity_date)}
                    </small>
                    {p.context.activity === "deliver" && (
                      <small>
                        เก็บไว้ {a.fields.quantity} {a.fields.unit}
                      </small>
                    )}
                  </span>
                </button>
              ))
            ) : (
              <p className="notice">
                {p.context.activity === "harvest"
                  ? "ยังไม่มีรายการปลูกที่ส่งแล้ว กรุณาให้ทีมส่งเสริมตรวจรายการปลูกก่อน"
                  : "ยังไม่มีรายการเก็บเกี่ยวที่ส่งแล้ว กรุณาบันทึกเก็บเกี่ยวก่อน"}{" "}
                คำพูดนี้เก็บไว้ให้แล้ว
              </p>
            )}
          </>
        ) : (
          <>
            <h2>ทำแปลงไหน</h2>
            <p>เลือกให้ตรงกับที่พูด ข้อมูลอื่นไม่ต้องกรอกซ้ำ</p>
            <div className="farm-plots">
              {p.workspace.plots.map((plot) => (
                <button
                  className={
                    "farm-plot " +
                    (p.context.plot_id === plot.id ? "chosen" : "")
                  }
                  key={plot.id}
                  onClick={() => {
                    const choices = cyclesOnDay(
                      p.workspace.cycles,
                      plot.id,
                      p.context.activity_date,
                    );
                    p.onContext(
                      plot.id,
                      choices.length === 1 ? choices[0].id : null,
                    );
                  }}
                >
                  <span>
                    <strong>{plot.name}</strong>
                    <small>{plot.crop}</small>
                  </span>
                </button>
              ))}
            </div>
            {p.context.plot_id && !contextReady && (
              <>
                <h3>ปลูกชุดไหน</h3>
                {p.workspace.cycles
                  .filter(
                    (c) =>
                      c.plot_id === p.context.plot_id &&
                      c.starts_on <= p.context.activity_date &&
                      c.ends_on >= p.context.activity_date,
                  )
                  .map((c) => (
                    <button
                      key={c.id}
                      className="continue-work"
                      onClick={() => p.onContext(p.context.plot_id, c.id)}
                    >
                      <span>
                        <strong>{c.name}</strong>
                        <small>
                          {c.crop} · {dayLabel(c.starts_on)} –{" "}
                          {dayLabel(c.ends_on)}
                        </small>
                      </span>
                    </button>
                  ))}
                {!cyclesOnDay(
                  p.workspace.cycles,
                  p.context.plot_id,
                  p.context.activity_date,
                ).length && (
                  <p className="notice">
                    ยังไม่มีรอบปลูกที่ตรงวันนี้
                    กรุณาให้ทีมส่งเสริมเพิ่มรอบปลูกก่อน คำพูดนี้เก็บไว้ให้แล้ว
                  </p>
                )}
              </>
            )}
            <details className="record-options">
              <summary>งานนี้ทำวันอื่น</summary>
              <label>
                วันที่ทำงาน
                <input
                  type="date"
                  max={p.workspace.today}
                  value={p.context.activity_date}
                  onChange={(e) => p.onDate(e.target.value)}
                />
              </label>
            </details>
          </>
        ))}
      {ready && !error && (
        <p className="voice-processing" role="status">
          <LoaderCircle className="spin" /> กำลังจัดข้อมูลให้ รอสักครู่…
        </p>
      )}
      {error && (
        <div className="notice" role="alert">
          <p>{error}</p>
          <p>คำพูดยังอยู่ แก้เองได้ ไม่ต้องพูดใหม่</p>
          <button className="primary" onClick={() => setRetry((n) => n + 1)}>
            ลองจัดข้อมูลอีกครั้ง
          </button>
          <button className="secondary" onClick={() => void manualReview()}>
            ตรวจและกรอกเอง
          </button>
        </div>
      )}
      <button
        className="text-button"
        onClick={() => {
          setManual(false);
          setError("");
          p.onCapture(null);
        }}
      >
        <ArrowLeft size={20} /> พูดใหม่
      </button>
    </section>
  );
}
