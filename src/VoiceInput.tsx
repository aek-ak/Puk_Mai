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
};
export default function VoiceInput({
  context,
  blob,
  onBlob,
  onStarted,
  onResult,
  target = null,
  onDone,
  textState,
  onTextState,
}: Props) {
  const [recording, setRecording] = useState(false),
    [seconds, setSeconds] = useState(0),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [raw, setRaw] = useState(textState?.raw || ""),
    [typed, setTyped] = useState(textState?.typed || ""),
    [url, setUrl] = useState("");
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    sequence = useRef(0),
    controller = useRef<AbortController | null>(null),
    startedAt = useRef(0),
    opening = useRef(false);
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
      setBusy("กำลังเสนอข้อมูล");
      const draft = await api(
        "/drafts",
        { context, text, transcript_id: transcriptId },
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
    <section className="voice-box" aria-label="พูดหรือพิมพ์เสริม">
      <div className="voice-title">
        <Mic size={20} />
        <strong>
          {target
            ? `พูดแก้เฉพาะ${{ item: "รายการ", quantity: "ปริมาณ", unit: "หน่วย", activity_date: "วันที่", destination: "จุดรับ", sacks: "กระสอบ" }[target] || target}`
            : "พูดหรือพิมพ์เสริมได้"}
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
      <p>กดเลือกหรือพิมพ์ครบแล้ว ส่งได้เลย ไม่จำเป็นต้องอัดเสียง</p>
      <div className="voice-controls">
        <button
          className={recording ? "record-stop" : "primary"}
          onClick={recording ? () => recorder.current?.stop() : start}
        >
          {recording ? <Square size={21} /> : <Mic size={21} />}
          {recording
            ? `หยุดอัด · ${seconds} วินาที`
            : blob
              ? "อัดเสียงใหม่"
              : "เริ่มอัดเสียง"}
        </button>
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
                if (f.size > 12 * 1024 * 1024) {
                  setError("ไฟล์เสียงต้องไม่เกิน 12 MB");
                  return;
                }
                onBlob(f);
                void process(f);
              }
              e.target.value = "";
            }}
          />
        </label>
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
      {url && !recording && (
        <div className="voice-playback">
          <audio src={url} controls />
          <button
            className="text-button"
            onClick={() => void process(blob)}
            disabled={!!busy}
          >
            <RotateCcw size={17} />
            ส่งเสียงที่เก็บไว้อีกครั้ง
          </button>
        </div>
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
          placeholder="เช่น ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร"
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
      {raw && (
        <details open>
          <summary>
            <Volume2 size={18} />
            ข้อความที่ได้ยิน / ข้อความต้นฉบับ
          </summary>
          <p className="original-text">{raw}</p>
        </details>
      )}
      {error && (
        <div className="notice" role="alert">
          {error} · เสียงยังเก็บอยู่ในเครื่องให้ลองส่งใหม่ได้
        </div>
      )}
    </section>
  );
}
