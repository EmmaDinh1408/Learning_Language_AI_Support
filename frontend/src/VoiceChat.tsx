import { type FormEvent, useEffect, useRef, useState } from "react";
import { Bot, Mic, RotateCcw, Send, Square, Volume2 } from "lucide-react";
import { api, type Language } from "./api";
import { startMicrophone } from "./deviceAudio";
import { device, post } from "./deviceApi";

export type VoiceTurn = { id: string; child: string; eve: string; audio?: Blob; locale: Language; provider?: string };
export type VoiceSession = { id: string; turns: VoiceTurn[] };
type ComposerDraft = { text: string; voice?: { text: string; audio: Blob } };

async function base64(audio: Blob): Promise<string> {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

function providerLabel(provider: string | undefined, vi: boolean): string | null {
  if (provider === "local") return vi ? "AI cục bộ" : "Local AI";
  if (provider === "fallback") return vi ? "AI ngoại tuyến" : "Offline AI";
  return null;
}

export function VoiceChat({ language, session, remember, speak, replay, stopVoice, openBoard }: {
  language: Language; session: VoiceSession; remember: (session: VoiceSession) => void;
  speak: (text: string) => void; replay: (audio: Blob) => void; stopVoice: () => void; openBoard: () => void;
}) {
  const vi = language === "vi";
  const [supported, setSupported] = useState<boolean>();
  const [phase, setPhase] = useState<"idle" | "opening" | "recording" | "thinking">("idle");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<ComposerDraft>({ text: "" });
  const controller = useRef<AbortController | null>(null);
  const recorder = useRef<Awaited<ReturnType<typeof startMicrophone>> | null>(null);
  const feedEnd = useRef<HTMLDivElement | null>(null);
  const composer = useRef<HTMLInputElement | null>(null);
  const latest = session.turns[session.turns.length - 1];

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    recorder.current?.stop();
    recorder.current = null;
  };
  useEffect(() => {
    setDraft((value) => value.voice ? { text: "" } : value);
    const availability = new AbortController();
    void device.availability(availability.signal).then((value) => {
      if (!availability.signal.aborted) setSupported(value[language] && Boolean(navigator.mediaDevices?.getUserMedia));
    }).catch(() => { if (!availability.signal.aborted) setSupported(false); });
    const hidden = (event: Event) => {
      if (document.hidden || event.type === "eve-pause") {
        cancel();
        setDraft((value) => value.voice ? { text: "" } : value);
        setPhase("idle");
      }
    };
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("eve-pause", hidden);
    return () => {
      availability.abort(); cancel();
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("eve-pause", hidden);
    };
  }, [language]);

  useEffect(() => {
    feedEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [session.turns.length, phase]);

  const sendTurn = async (transcript: string, audio: Blob | undefined, current: AbortController) => {
    const id = crypto.randomUUID();
    const result = await post<{ text: string; provider: string; saved: boolean }>("chat/turn", {
      id, sessionId: session.id, locale: language, text: transcript,
      audio: audio ? await base64(audio) : null,
      history: session.turns.slice(-8).map(({ child, eve }) => ({ child, eve })),
    }, { signal: current.signal });
    if (current.signal.aborted) return;
    remember({
      ...session,
      turns: [...session.turns, { id, child: transcript, eve: result.text, audio, locale: language, provider: result.provider }],
    });
    setMessage("");
    speak(result.text);
  };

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
        setMessage(vi ? "EVE chưa nghe rõ. Con có thể nói lại, gõ câu hoặc chọn thẻ trên Bảng giao tiếp."
          : "I didn't catch that. Try again, type, or choose a card on the communication board.");
        return;
      }
      setDraft({ text: transcript, voice: { text: transcript, audio } });
    } catch {
      if (!current.signal.aborted) setMessage(vi ? "EVE chưa trả lời được. Con thử lại nhé." : "I couldn't reply. Please try again.");
    } finally {
      if (controller.current === current) { controller.current = null; setPhase("idle"); }
    }
  };

  const start = async (retake = false) => {
    if (controller.current || supported !== true || (!retake && (draft.text.trim() || draft.voice))) return;
    if (retake) setDraft({ text: "" });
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
        setMessage(vi ? "EVE chưa mở được micro. Con vẫn có thể nhập câu bên dưới." : "EVE couldn't open the microphone. You can still type below.");
      }
    }
  };

  const submitText = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!text || controller.current || phase !== "idle") return;
    stopVoice();
    setMessage("");
    setDraft({ text: "" });
    setPhase("thinking");
    const current = new AbortController();
    controller.current = current;
    try {
      await sendTurn(text, draft.voice?.text === text ? draft.voice.audio : undefined, current);
    } catch {
      if (!current.signal.aborted) {
        setDraft(draft);
        setMessage(vi ? "EVE chưa trả lời được. Con thử lại nhé." : "I couldn't reply. Please try again.");
      }
    } finally {
      if (controller.current === current) { controller.current = null; setPhase("idle"); }
    }
  };

  return <section className="v2-panel v2-practice v2-voice">
    <h1>{vi ? "Nói chuyện với EVE" : "Talk with EVE"}</h1>
    <div className="v2-voice-stage">
      <span className="v2-voice-mascot"><Bot aria-hidden="true" /></span>
      <p role="status">{phase === "recording" ? vi ? "EVE đang nghe…" : "EVE is listening…" :
      phase === "thinking" ? vi ? "EVE đang suy nghĩ…" : "EVE is thinking…" :
      phase === "opening" ? vi ? "Đang mở micro…" : "Opening microphone…" :
      message || (supported === false
        ? vi ? "Chưa có micro/nhận dạng giọng nói trên máy. Con có thể gõ câu để trò chuyện với EVE."
          : "Local speech recognition is unavailable. You can type below to chat with EVE."
        : vi ? "Chạm micro để nói hoặc gõ câu để trò chuyện với EVE." : "Tap the microphone to talk or type below.")}</p>
    </div>
    {session.turns.length > 0 && <ol className="v2-chat-feed" aria-label={vi ? "Cuộc trò chuyện với EVE" : "Conversation with EVE"}>
      {session.turns.map((turn) => {
        const badge = providerLabel(turn.provider, vi);
        return <li key={turn.id} className="v2-chat-pair">
          <div className="v2-bubble v2-bubble-child">
            <span className="v2-bubble-role">{vi ? "Con" : "Child"}</span>
            <p>{turn.child}</p>
            {turn.audio && <button type="button" className="v2-bubble-action" disabled={phase !== "idle"} onClick={() => replay(turn.audio!)}>
              <Volume2 aria-hidden="true" />{vi ? "Nghe giọng của con" : "Hear your voice"}
            </button>}
          </div>
          <div className="v2-bubble v2-bubble-eve">
            <span className="v2-bubble-role">EVE {badge && <small>· {badge}</small>}</span>
            <p>{turn.eve}</p>
            <button type="button" className="v2-bubble-action" disabled={phase !== "idle"} onClick={() => speak(turn.eve)}>
              <Volume2 aria-hidden="true" />{vi ? "Nghe EVE" : "Hear EVE"}
            </button>
          </div>
        </li>;
      })}
      <div ref={feedEnd} />
    </ol>}
    {draft.voice && <div className="v2-bubble v2-bubble-child">
      <p role="status">{vi ? "Con xem lại lời EVE nghe được rồi chạm Gửi." : "Check what EVE heard, then tap Send."}</p>
      <div className="v2-actions">
      <button type="button" disabled={!draft.text.trim()} onClick={() => speak(draft.text.trim())}>
        <Volume2 aria-hidden="true" />{vi ? "Nghe câu sẽ gửi" : "Hear the message to send"}
      </button>
      <button type="button" onClick={() => replay(draft.voice!.audio)}>
        <Volume2 aria-hidden="true" />{vi ? "Nghe lại bản thu" : "Play the recording"}
      </button>
      <button type="button" onClick={() => composer.current?.focus()}>{vi ? "Sửa lời" : "Edit words"}</button>
      <button type="button" disabled={!supported} onClick={() => void start(true)}>{vi ? "Nói lại" : "Try speaking again"}</button>
      <button type="button" onClick={() => { stopVoice(); setDraft({ text: "" }); }}>
        {vi ? "Bỏ bản thu" : "Discard recording"}
      </button>
      </div>
    </div>}
    <form className="v2-chat-composer" onSubmit={(event) => void submitText(event)}>
      <input
        ref={composer}
        type="text"
        value={draft.text}
        onChange={(event) => setDraft({ ...draft, text: event.target.value })}
        placeholder={vi ? "Nhập câu con muốn nói với EVE…" : "Type what you want to say to EVE…"}
        aria-label={vi ? "Nhập câu con muốn nói với EVE" : "Type a message to EVE"}
        maxLength={500}
        disabled={phase !== "idle"}
      />
      <button className="v2-primary" type="submit" disabled={phase !== "idle" || !draft.text.trim()}>
        <Send aria-hidden="true" />{vi ? "Gửi" : "Send"}
      </button>
    </form>
    <div className="v2-actions">
      <button className="v2-primary" type="button" disabled={!supported || phase === "opening" || phase === "thinking" || Boolean(draft.text.trim() || draft.voice)}
        onClick={() => phase === "recording" ? void finish() : void start()}>
        {phase === "recording" ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
        {phase === "recording" ? vi ? "Xem lại lời nói" : "Review speech" : vi ? "Bắt đầu nói" : "Start speaking"}
      </button>
      <button type="button" onClick={() => { cancel(); stopVoice(); openBoard(); }}>
        {vi ? "Dùng thẻ AAC" : "Use AAC cards"}
      </button>
      {latest && <button type="button" disabled={phase !== "idle"} onClick={() => speak(latest.eve)}>
        <Volume2 aria-hidden="true" />{vi ? "Nghe lại EVE" : "Hear EVE again"}</button>}
      <button type="button" onClick={() => {
        cancel(); stopVoice(); setPhase("idle"); setMessage(""); setDraft({ text: "" }); remember({ id: crypto.randomUUID(), turns: [] });
      }}><RotateCcw aria-hidden="true" />{vi ? "Phiên mới" : "New session"}</button>
    </div>
  </section>;
}
