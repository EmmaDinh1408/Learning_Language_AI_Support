import { useEffect, useRef, useState } from "react";
import { Bot, Grid2x2, Mic, RotateCcw, Settings, Square, Volume2, VolumeX } from "lucide-react";
import { api, type Language } from "./api";
import {
  type ActiveMicrophone,
  NativeAudioError,
  formatMicrophoneError,
  getNativeMicStatus,
  hasMicrophoneSupport,
  openAndroidAppSettings,
  startMicrophone,
} from "./deviceAudio";
import { device, post } from "./deviceApi";

type VoiceTurn = { id: string; child: string; eve: string; audio: Blob; locale: Language; provider?: string; modelLabel?: string };
export type VoiceSession = { id: string; turns: VoiceTurn[] };

const CLOUD_FAILURE_NOTES: Record<string, [string, string]> = {
  disabled: ["Cloud AI chưa được kích hoạt", "Cloud AI is not enabled"],
  consent_required: ["Cần phụ huynh bật AI trực tuyến", "A parent must enable online AI"],
  unavailable: ["Cloud AI tạm thời không khả dụng", "Cloud AI is temporarily unavailable"],
  limit: ["Cloud AI đã hết hạn mức", "Cloud AI quota reached"],
};

/** Honest source label: never leave a local/offline reply unlabelled and say why Online was skipped. */
export function voiceStatusLabel(provider: string, modelLabel: string | undefined, cloudStatus: string | undefined, vi: boolean): string {
  if (provider === "gemini") return vi ? `AI trực tuyến — ${modelLabel ?? "Gemini"}` : `Online AI — ${modelLabel ?? "Gemini"}`;
  if (provider === "groq" || provider === "openai" || provider === "cloud") {
    return vi ? `AI trực tuyến — ${modelLabel ?? "Cloud AI"}` : `Online AI — ${modelLabel ?? "Cloud AI"}`;
  }
  const base = provider === "product_knowledge" ? (vi ? "Tri thức EVE trên máy" : "Local EVE Knowledge") : (vi ? "AI ngoại tuyến" : "Offline AI");
  const note = cloudStatus ? CLOUD_FAILURE_NOTES[cloudStatus]?.[vi ? 0 : 1] : undefined;
  return note ? `${base} · ${note}` : base;
}

async function base64(audio: Blob): Promise<string> {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

export function VoiceChat({ language, session, remember, speak, replay, stopVoice, openBoard }: {
  language: Language; session: VoiceSession; remember: (session: VoiceSession) => void;
  speak: (text: string) => void; replay: (audio: Blob) => void; stopVoice: () => void; openBoard: () => void;
}) {
  const vi = language === "vi";
  const [supported, setSupported] = useState<boolean>();
  const [phase, setPhase] = useState<"idle" | "opening" | "recording" | "thinking">("idle");
  const [message, setMessage] = useState("");
  const [canOpenSettings, setCanOpenSettings] = useState(false);
  const [autoReadReplies, setAutoReadReplies] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const recorder = useRef<ActiveMicrophone | null>(null);
  const sessionRef = useRef(session.id);
  sessionRef.current = session.id;
  // Prevent React re-renders from auto-replaying an already spoken AI reply
  const lastSpokenTurnIdRef = useRef<string | null>(
    session.turns.length > 0 ? session.turns[session.turns.length - 1].id : null,
  );
  const latest = session.turns[session.turns.length - 1];

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    recorder.current?.stop();
    recorder.current = null;
  };
  useEffect(() => {
    let latestAvailability: Record<"vi" | "en", boolean> | null = null;
    const availability = new AbortController();
    const recompute = () => {
      if (!availability.signal.aborted && latestAvailability) {
        setSupported(latestAvailability[language] && hasMicrophoneSupport());
      }
    };
    const refreshLiveMicStatus = () => {
      recompute();
      const live = getNativeMicStatus();
      if (live?.granted && !live.muted) {
        setCanOpenSettings(false);
        setMessage((prev) => (prev && (prev.includes("Micro") || prev.includes("microphone") || prev.includes("Microphone")) ? "" : prev));
      }
    };
    void device.availability(availability.signal).then((value) => {
      latestAvailability = value;
      recompute();
    }).catch(() => { if (!availability.signal.aborted) setSupported(false); });
    const hidden = (event: Event) => {
      if (document.hidden || event.type === "eve-pause" || event.type === "eve-audio-stop") {
        cancel();
        setPhase("idle");
      }
    };
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("eve-pause", hidden);
    document.addEventListener("eve-audio-stop", hidden);
    document.addEventListener("eve-android-ready", refreshLiveMicStatus);
    document.addEventListener("eve-native-mic-status", refreshLiveMicStatus);
    document.addEventListener("eve-app-resume", refreshLiveMicStatus);
    return () => {
      availability.abort(); cancel();
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("eve-pause", hidden);
      document.removeEventListener("eve-audio-stop", hidden);
      document.removeEventListener("eve-android-ready", refreshLiveMicStatus);
      document.removeEventListener("eve-native-mic-status", refreshLiveMicStatus);
      document.removeEventListener("eve-app-resume", refreshLiveMicStatus);
    };
  }, [language]);

  const finish = async () => {
    const current = controller.current;
    const active = recorder.current;
    if (!current || !active) return;
    recorder.current = null;
    setPhase("thinking");
    try {
      const audio = await active.capture();
      if (!audio) throw new NativeAudioError("no_audio", "No audio captured.");
      let transcript = "";
      try {
        transcript = (await api.transcribeDeviceSpeech(audio, language, current.signal)).text.trim();
      } catch (sttErr) {
        if (current.signal.aborted) return;
        const formattedStt = formatMicrophoneError(sttErr, language);
        throw new NativeAudioError(
          formattedStt.code === "stt_unavailable" ? "stt_unavailable" : "stt_failed",
          formattedStt.message,
        );
      }
      if (current.signal.aborted) return;
      if (!transcript) {
        const retryPrompt = formatMicrophoneError(new NativeAudioError("unclear_speech", ""), language).message;
        setMessage(retryPrompt);
        speak(retryPrompt);
        return;
      }
      const id = crypto.randomUUID();
      const turnSession = session.id;
      const result = await post<{ text: string; provider: string; saved: boolean; modelLabel?: string; reason?: string; cloudStatus?: string }>("chat/turn", {
        id, sessionId: turnSession, locale: language, text: transcript, audio: await base64(audio),
        history: session.turns.slice(-8).map(({ child, eve }) => ({ child, eve })),
      }, { signal: current.signal });
      if (current.signal.aborted || sessionRef.current !== turnSession) return;
      const nextTurn: VoiceTurn = {
        id,
        child: transcript,
        eve: result.text,
        audio,
        locale: language,
        provider: result.provider,
        modelLabel: result.modelLabel,
      };
      remember({ ...session, turns: [...session.turns, nextTurn] });
      setMessage(voiceStatusLabel(result.provider, result.modelLabel, result.cloudStatus, vi));
      if (autoReadReplies && lastSpokenTurnIdRef.current !== id) {
        lastSpokenTurnIdRef.current = id;
        speak(result.text);
      }
    } catch (reason) {
      if (!current.signal.aborted) {
        const formatted = formatMicrophoneError(reason, language);
        setCanOpenSettings(formatted.canOpenSettings);
        const failPrompt = reason instanceof NativeAudioError
          ? formatted.message
          : (vi ? "EVE chưa trả lời được lúc này. Con thử lại nhé." : "EVE couldn't reply right now. Please try again.");
        setMessage(failPrompt);
        speak(failPrompt);
      }
    } finally {
      if (controller.current === current) { controller.current = null; setPhase("idle"); }
    }
  };
  const start = async () => {
    if (controller.current || supported !== true) return;
    stopVoice();
    setMessage("");
    setCanOpenSettings(false);
    setPhase("opening");
    const current = new AbortController();
    controller.current = current;
    try {
      // Allow 280ms acoustic decay after stopping Piper TTS before opening mic.
      await new Promise((resolve) => setTimeout(resolve, 280));
      if (current.signal.aborted) return;
      const next = await startMicrophone(current.signal, () => void finish());
      if (current.signal.aborted) return;
      recorder.current = next;
      setPhase("recording");
    } catch (reason) {
      if (controller.current === current) {
        controller.current = null;
        setPhase("idle");
        const formatted = formatMicrophoneError(reason, language);
        setCanOpenSettings(formatted.canOpenSettings);
        setMessage(formatted.message);
        speak(formatted.message);
      }
    }
  };
  return <section className="v2-panel v2-practice v2-voice">
    <div className="eve-section-header">
      <h1>{vi ? "Nói chuyện với EVE" : "Talk with EVE"}</h1>
      <button
        type="button"
        aria-pressed={autoReadReplies}
        className={autoReadReplies ? "eve-chip is-active" : "eve-chip"}
        onClick={() => setAutoReadReplies((prev) => !prev)}
      >
        {autoReadReplies ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        {vi
          ? (autoReadReplies ? "Tự đọc phản hồi: Bật" : "Tự đọc phản hồi: Tắt")
          : (autoReadReplies ? "Auto-read replies: On" : "Auto-read replies: Off")}
      </button>
    </div>
    <div className="v2-voice-stage">
      <span className="v2-voice-mascot"><Bot aria-hidden="true" /></span>
      <div>
        {latest && phase === "idle" && (
          <p className="eve-story-text" style={{ marginBottom: 6 }}>
            <strong>EVE:</strong> {latest.eve}
          </p>
        )}
        <p role="status">{phase === "recording" ? vi ? "EVE đang nghe…" : "EVE is listening…" :
          phase === "thinking" ? vi ? "EVE đang suy nghĩ…" : "EVE is thinking…" :
          phase === "opening" ? vi ? "Đang mở micro…" : "Opening microphone…" :
          message || (supported === false
            ? vi ? "Nhận dạng cục bộ chưa có trên máy. Con dùng thẻ AAC nhé." : "Local speech recognition is unavailable. Please use AAC cards."
            : vi ? "Chạm micro để nói với EVE." : "Tap the microphone to talk.")}</p>
      </div>
    </div>
    <div className="v2-actions">
      <button className="v2-primary" type="button" disabled={!supported || phase === "opening" || phase === "thinking"}
        onClick={() => phase === "recording" ? void finish() : void start()}>
        {phase === "recording" ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
        {phase === "recording" ? vi ? "Gửi câu nói" : "Send voice" : vi ? "Bắt đầu nói" : "Start speaking"}
      </button>
      {canOpenSettings && <button type="button" onClick={() => openAndroidAppSettings()}>
        <Settings aria-hidden="true" />{vi ? "Mở Cài đặt quyền Micro" : "Open Mic Settings"}
      </button>}
      {latest && <button type="button" disabled={phase !== "idle"} onClick={() => speak(latest.eve)}>
        <Volume2 aria-hidden="true" />{vi ? "Nghe lại EVE" : "Hear EVE again"}</button>}
      <button type="button" onClick={() => stopVoice()}>
        <Square aria-hidden="true" />{vi ? "Dừng đọc" : "Stop"}
      </button>
      <button type="button" onClick={() => { cancel(); stopVoice(); openBoard(); }}>
        <Grid2x2 aria-hidden="true" />{vi ? "Dùng thẻ AAC" : "Use AAC cards"}
      </button>
      <button type="button" onClick={() => {
        cancel(); stopVoice(); setPhase("idle"); setMessage(""); lastSpokenTurnIdRef.current = null; remember({ id: crypto.randomUUID(), turns: [] });
      }}><RotateCcw aria-hidden="true" />{vi ? "Phiên mới" : "New session"}</button>
    </div>
    {session.turns.length > 0 && <ol className="v2-list">
      {session.turns.map((turn, index) => <li key={turn.id}>
        <div>
          <strong>{vi ? "Lượt" : "Turn"} {index + 1}</strong>
          <p className="v2-note">{turn.eve}</p>
        </div>
        <button type="button" disabled={phase !== "idle"} onClick={() => replay(turn.audio)}>
          <Volume2 aria-hidden="true" />{vi ? "Nghe giọng của con" : "Hear your voice"}
        </button>
        <button type="button" disabled={phase !== "idle"} onClick={() => speak(turn.eve)}>
          <Volume2 aria-hidden="true" />{vi ? "Nghe EVE" : "Hear EVE"}
        </button>
      </li>)}
    </ol>}
  </section>;
}
