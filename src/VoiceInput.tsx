import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Upload,
  RotateCcw,
  Keyboard,
  LoaderCircle,
  Volume2,
  X,
} from "lucide-react";
import { api } from "./client";

type Props = {
  inputKind?: "fertilizer" | "ferment" | null;
  example?: string;
  context: any;
  blob: Blob | null;
  onBlob: (blob: Blob | null) => void;
  onStarted: () => Record<string, number>;
  onResult: (
    draft: any,
    baseline: Record<string, number>,
    target: string | null,
  ) => void;
  target?: string | null;
  onDone?: () => void;
  textState?: { raw: string; typed: string };
  onTextState?: (patch: Partial<{ raw: string; typed: string }>) => void;
  captureOnly?: boolean;
  onCaptured?: (capture: {
    text: string;
    transcript_id: string | null;
  }) => void;
  simple?: boolean;
  onManual?: () => void;
};
export default function VoiceInput({
  inputKind,
  example = "ใส่น้ำหมักหอยเชอรี่ 20 ลิตร",
  context,
  blob,
  onBlob,
  onStarted,
  onResult,
  target = null,
  onDone,
  textState,
  onTextState,
  captureOnly = false,
  onCaptured,
  simple = false,
  onManual,
}: Props) {
  const [recording, setRecording] = useState(false),
    [seconds, setSeconds] = useState(0),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [raw, setRaw] = useState(textState?.raw || ""),
    [typed, setTyped] = useState(textState?.typed || ""),
    [url, setUrl] = useState("");
  const recorder = useRef<MediaRecorder | null>(null),
    section = useRef<HTMLElement | null>(null),
    stream = useRef<MediaStream | null>(null),
    sequence = useRef(0),
    controller = useRef<AbortController | null>(null),
    startedAt = useRef(0),
    opening = useRef(false);
  useEffect(() => {
    if (target) section.current?.scrollIntoView({ block: "start" });
  }, [target]);
  const invalidate = () => {
    sequence.current++;
    controller.current?.abort();
    setBusy("");
  };
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const elapsed = (performance.now() - startedAt.current) / 1000;
      setSeconds(Math.min(30, Math.floor(elapsed)));
      if (elapsed >= 30 && recorder.current?.state === "recording")
        recorder.current.stop();
    }, 100);
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(
    () => () => {
      sequence.current++;
      controller.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  const process = async (audio: Blob | null, message = "") => {
    invalidate();
    const seq = sequence.current;
    const baseline = onStarted();
    const fieldTarget = target;
    const abort = new AbortController();
    controller.current = abort;
    setError("");
    let transcriptId: string | null = null,
      text = message;
    try {
      if (audio) {
        setRaw("");
        onTextState?.({ raw: "" });
        setBusy("กำลังแปลงเสียง");
        const form = new FormData();
        form.append(
          "file",
          audio,
          "recording." +
            (audio.type.includes("mp4")
              ? "m4a"
              : audio.type.includes("wav")
                ? "wav"
                : "webm"),
        );
        const result = await api("/transcribe", form, { signal: abort.signal });
        if (seq !== sequence.current) return;
        text = result.text;
        transcriptId = result.transcript_id;
        setRaw(text);
        onTextState?.({ raw: text });
      } else {
        setRaw(text);
        onTextState?.({ raw: text });
      }
      if (captureOnly) {
        if (!text.trim()) throw new Error("ยังไม่ได้ยินคำพูด กรุณาพูดใหม่");
        setBusy("");
        onCaptured?.({ text, transcript_id: transcriptId });
        return;
      }
      setBusy("กำลังเสนอข้อมูล");
      const draft = await api(
        "/drafts",
        {
          context,
          text,
          transcript_id: transcriptId,
          input_kind: context.activity === "input" ? inputKind || null : null,
        },
        { signal: abort.signal },
      );
      if (seq !== sequence.current) return;
      onResult(draft, baseline, fieldTarget);
      onDone?.();
      setBusy("");
    } catch (e) {
      if (seq !== sequence.current) return;
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
      setBusy("");
    }
  };
  const start = async () => {
    if (opening.current) return;
    opening.current = true;
    invalidate();
    const openingSequence = sequence.current;
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error("อุปกรณ์นี้อัดเสียงไม่ได้ ใช้อัปโหลดหรือพิมพ์แทนได้");
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (openingSequence !== sequence.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const mime = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(
        media,
        mime ? { mimeType: mime } : undefined,
      );
      const chunks: Blob[] = [];
      const seq = sequence.current;
      recorder.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        if (seq !== sequence.current) return;
        setRecording(false);
        const audio = new Blob(chunks, { type: rec.mimeType });
        onBlob(audio);
        void process(audio);
      };
      rec.onerror = () => {
        media.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setError("อัดเสียงไม่สำเร็จ กรุณาลองใหม่หรือพิมพ์แทน");
      };
      startedAt.current = performance.now();
      setSeconds(0);
      setRecording(true);
      rec.start(250);
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      setError(
        (e as Error).name === "NotAllowedError"
          ? "ยังไม่ได้อนุญาตไมโครโฟน ใช้พิมพ์แทนได้"
          : (e as Error).message,
      );
    } finally {
      opening.current = false;
    }
  };
  return (
    <section
      ref={section}
      className={"voice-box" + (simple ? " voice-first-mic" : "")}
      aria-label="พูดหรือพิมพ์เสริม"
    >
      <div className="voice-title">
        <Mic size={20} />
        <strong>
          {target
            ? `พูดแก้เฉพาะ${{ item: "รายการ", quantity: "ปริมาณ", unit: "หน่วย", activity_date: "วันที่", destination: "จุดรับ", sacks: "กระสอบ" }[target] || target}`
            : simple
              ? recording
                ? "กำลังฟังอยู่ พูดได้เลย"
                : "พูดสิ่งที่ทำได้เลย"
              : "พูดบันทึกงาน"}
        </strong>
        {target && (
          <button
            className="text-button"
            onClick={() => {
              invalidate();
              onDone?.();
            }}
          >
            <X size={17} />
            ปิด
          </button>
        )}
      </div>
      <p>
        {target
          ? "พูดเฉพาะช่องที่ต้องการแก้ แล้วตรวจค่าก่อนใช้"
          : simple
            ? "บอกว่าทำอะไร ใช้อะไร เท่าไร พูดเสร็จกดหยุด"
            : "กดปุ่มไมค์ → พูด → กดหยุด แล้วตรวจข้อมูล"}
      </p>
      {!target && <p className="speech-example">เช่น “{example}”</p>}
      <div className="voice-controls">
        <button
          className={recording ? "record-stop" : "primary"}
          disabled={!!busy}
          onClick={recording ? () => recorder.current?.stop() : start}
        >
          {recording ? <Square size={21} /> : <Mic size={21} />}
          {recording
            ? simple
              ? `พูดเสร็จแล้ว · หยุด (${seconds})`
              : `หยุดอัด · ${seconds} วินาที`
            : blob
              ? "อัดเสียงใหม่"
              : simple
                ? "กดเพื่อพูด"
                : "เริ่มอัดเสียง"}
        </button>
      </div>
      {busy && (
        <div className="inline-status" role="status">
          <LoaderCircle size={18} className="spin" />
          {busy}…
          <button className="text-button" onClick={invalidate}>
            <X size={16} />
            ยกเลิกการรอผล
          </button>
        </div>
      )}
      {simple && (
        <p className="voice-privacy">
          บันทึกเสียงเฉพาะตอนที่กำลังฟัง ไม่เกิน 30 วินาที
        </p>
      )}
      <details
        className={simple ? "voice-other-methods" : "voice-methods"}
        open={simple ? undefined : true}
        onToggle={
          simple
            ? (event) => {
                if (event.currentTarget.open && recording) {
                  invalidate();
                  if (recorder.current?.state === "recording")
                    recorder.current.stop();
                  stream.current?.getTracks().forEach((t) => t.stop());
                  setRecording(false);
                }
              }
            : undefined
        }
      >
        <summary>
          {simple ? "พูดไม่ได้ / ใช้วิธีอื่น" : "วิธีบันทึกอื่น"}
        </summary>
        {simple && onManual && (
          <button className="secondary" onClick={onManual}>
            ให้ฉันกรอกเอง
          </button>
        )}
        <details>
          <summary>
            <Keyboard size={18} />
            พิมพ์ประโยคแทนเสียง
          </summary>
          <textarea
            aria-label="ข้อความที่ต้องการให้ช่วยจัดข้อมูล"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              onTextState?.({ typed: e.target.value });
            }}
            placeholder={"เช่น " + example}
            maxLength={4000}
          />
          <button
            className="secondary"
            disabled={!typed.trim() || !!busy || recording}
            onClick={() => void process(null, typed)}
          >
            <Keyboard size={17} />
            เสนอข้อมูลจากข้อความ
          </button>
        </details>
        <details className="voice-extras">
          <summary>ไฟล์เสียง / ฟังเสียงเดิม</summary>
          <details className="voice-alternatives">
            <summary>
              <Upload size={20} /> ใช้ไฟล์เสียงที่มีอยู่
            </summary>
            <label className="button secondary upload">
              <Upload size={19} />
              อัปโหลดเสียง
              <input
                type="file"
                accept="audio/*,.webm,.m4a"
                disabled={recording}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    if (f.size > 4 * 1024 * 1024) {
                      setError("ไฟล์เสียงต้องไม่เกิน 4 MB");
                      return;
                    }
                    onBlob(f);
                    void process(f);
                  }
                  e.target.value = "";
                }}
              />
            </label>
          </details>
          {url && !recording && (
            <details className="voice-playback">
              <summary>
                <Volume2 size={20} /> ฟังเสียงที่อัดไว้ / ลองส่งอีกครั้ง
              </summary>
              <audio src={url} controls />
              <button
                className="text-button"
                onClick={() => void process(blob)}
                disabled={!!busy}
              >
                <RotateCcw size={17} />
                ส่งเสียงที่เก็บไว้อีกครั้ง
              </button>
            </details>
          )}
          {raw && (
            <details>
              <summary>
                <Volume2 size={18} />
                ข้อความที่ได้ยิน / ข้อความต้นฉบับ
              </summary>
              <p className="original-text">{raw}</p>
            </details>
          )}
        </details>
      </details>
      {error && (
        <div className="notice" role="alert">
          {error} · เสียงยังเก็บอยู่ในเครื่องให้ลองส่งใหม่ได้
        </div>
      )}
    </section>
  );
}
