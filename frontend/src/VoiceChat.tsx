import { useEffect, useRef, useState } from "react";
import { Bot, Mic, RotateCcw, Square, Volume2 } from "lucide-react";
import { api, type Language } from "./api";
import { startMicrophone } from "./deviceAudio";
import { device, post } from "./deviceApi";

export type VoiceTurn = { id: string; child: string; eve: string; audio: Blob; locale: Language };
export type VoiceSession = { id: string; turns: VoiceTurn[] };

async function base64(audio: Blob): Promise<string> {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

export function VoiceChat({ language, session, remember, speak, replay, stopVoice }: {
  language: Language; session: VoiceSession; remember: (session: VoiceSession) => void;
  speak: (text: string) => void; replay: (audio: Blob) => void; stopVoice: () => void;
}) {
  const vi = language === "vi";
  const [supported, setSupported] = useState<boolean>();
  const [phase, setPhase] = useState<"idle" | "opening" | "recording" | "thinking">("idle");
  const [message, setMessage] = useState("");
  const controller = useRef<AbortController | null>(null);
  const recorder = useRef<Awaited<ReturnType<typeof startMicrophone>> | null>(null);
  const latest = session.turns[session.turns.length - 1];

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    recorder.current?.stop();
    recorder.current = null;
  };
  useEffect(() => {
    const availability = new AbortController();
    void device.availability(availability.signal).then((value) => {
      if (!availability.signal.aborted) setSupported(value[language] && Boolean(navigator.mediaDevices?.getUserMedia));
    }).catch(() => { if (!availability.signal.aborted) setSupported(false); });
    const hidden = (event: Event) => {
      if (document.hidden || event.type === "eve-pause") { cancel(); setPhase("idle"); }
    };
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("eve-pause", hidden);
    return () => {
      availability.abort(); cancel();
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("eve-pause", hidden);
    };
  }, [language]);

  const finish = async () => {
    const current = controller.current;
    const active = recorder.current;
    if (!current || !active) return;
    recorder.current = null;
    setPhase("thinking");
    try {
      const audio = active.capture();
      const transcript = audio ? (await api.transcribeDeviceSpeech(audio, language, current.signal)).text.trim() : "";
      if (current.signal.aborted) return;
      if (!audio || !transcript) {
        setMessage(vi ? "EVE chưa nghe rõ. Con thử nói lại nhé." : "I didn't catch that. Please try again.");
        return;
      }
      const id = crypto.randomUUID();
      const result = await post<{ text: string; provider: string; saved: boolean }>("chat/turn", {
        id, sessionId: session.id, locale: language, text: transcript, audio: await base64(audio),
        history: session.turns.slice(-8).map(({ child, eve }) => ({ child, eve })),
      }, { signal: current.signal });
      if (current.signal.aborted) return;
      remember({ ...session, turns: [...session.turns, { id, child: transcript, eve: result.text, audio, locale: language }] });
      if (result.provider === "fallback") {
        setMessage(vi ? "EVE đang dùng câu trả lời đơn giản." : "EVE is using simple replies.");
      }
      speak(result.text);
    } catch {
      if (!current.signal.aborted) setMessage(vi ? "EVE chưa trả lời được. Con thử lại nhé." : "I couldn't reply. Please try again.");
    } finally {
      if (controller.current === current) { controller.current = null; setPhase("idle"); }
    }
  };
  const start = async () => {
    if (controller.current || supported !== true) return;
    stopVoice();
    setMessage("");
    setPhase("opening");
    const current = new AbortController();
    controller.current = current;
    try {
      const next = await startMicrophone(current.signal, () => void finish());
      if (current.signal.aborted) return;
      recorder.current = next;
      setPhase("recording");
    } catch {
      if (controller.current === current) {
        controller.current = null;
        setPhase("idle");
        setMessage(vi ? "EVE chưa mở được micro." : "EVE couldn't open the microphone.");
      }
    }
  };
  return <section className="v2-panel v2-practice v2-voice">
    <h1>{vi ? "Nói chuyện với EVE" : "Talk with EVE"}</h1>
    <div className="v2-voice-stage">
      <span className="v2-voice-mascot"><Bot aria-hidden="true" /></span>
      <p role="status">{phase === "recording" ? vi ? "EVE đang nghe…" : "EVE is listening…" :
      phase === "thinking" ? vi ? "EVE đang suy nghĩ…" : "EVE is thinking…" :
      phase === "opening" ? vi ? "Đang mở micro…" : "Opening microphone…" :
      message || (supported === false ? vi ? "Nhận dạng cục bộ chưa có trên máy." : "Local speech recognition is unavailable." :
        vi ? "Chạm micro để nói với EVE." : "Tap the microphone to talk.")}</p>
    </div>
    <div className="v2-actions">
      <button className="v2-primary" type="button" disabled={!supported || phase === "opening" || phase === "thinking"}
        onClick={() => phase === "recording" ? void finish() : void start()}>
        {phase === "recording" ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
        {phase === "recording" ? vi ? "Gửi câu nói" : "Send voice" : vi ? "Bắt đầu nói" : "Start speaking"}
      </button>
      {latest && <button type="button" disabled={phase !== "idle"} onClick={() => speak(latest.eve)}>
        <Volume2 aria-hidden="true" />{vi ? "Nghe lại EVE" : "Hear EVE again"}</button>}
      <button type="button" onClick={() => {
        cancel(); stopVoice(); setPhase("idle"); setMessage(""); remember({ id: crypto.randomUUID(), turns: [] });
      }}><RotateCcw aria-hidden="true" />{vi ? "Phiên mới" : "New session"}</button>
    </div>
    {session.turns.length > 0 && <ol className="v2-list">
      {session.turns.map((turn, index) => <li key={turn.id}>
        <strong>{vi ? "Lượt" : "Turn"} {index + 1}</strong>
        <button type="button" disabled={phase !== "idle"} onClick={() => replay(turn.audio)}>
          {vi ? "Nghe giọng của con" : "Hear your voice"}
        </button>
      </li>)}
    </ol>}
  </section>;
}
