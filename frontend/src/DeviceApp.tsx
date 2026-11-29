import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, MessagesSquare, Mic, Shield, Volume2, AudioLines } from "lucide-react";
import type { Language } from "./api";
import { CardImage, cardVoice, defaultCards, Practice, Scenarios, Today } from "./ChildActivities";
import content from "./content.json";
import { type Card, type DeviceState, dayKey, defaults, device, DeviceError, post } from "./deviceApi";
import { DeviceAudio } from "./deviceAudio";
import { DeviceParent } from "./DeviceParent";
import { VoiceChat, type VoiceSession } from "./VoiceChat";
import "./device.css";

const fallback: DeviceState = { name: null, settings: defaults, cards: [], schedule: [], branchEnabled: false };
type Screen = "aac" | "chat" | "practice" | "scenario" | "schedule";
type GateMode = "setup" | "unlock";

function savedLanguage(): Language {
  try { return localStorage.getItem("eve-device-language") === "en" ? "en" : "vi"; }
  catch { return "vi"; }
}

function Gate({ mode, close, onSuccess }: { mode: GateMode; close: () => void; onSuccess: (token?: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const controller = new AbortController();
    if (mode === "unlock") void device.gate(controller.signal).then(({ retryAfter }) => {
      if (retryAfter && !controller.signal.aborted) {
        const now = Date.now();
        setClock(now);
        setLockedUntil(now + retryAfter * 1000);
      }
    }).catch(() => undefined);
    return () => { controller.abort(); dialog?.close(); };
  }, [mode]);
  useEffect(() => {
    if (lockedUntil <= clock) return;
    const timer = window.setTimeout(() => setClock(Date.now()), 300);
    return () => window.clearTimeout(timer);
  }, [lockedUntil, clock]);
  const seconds = Math.max(0, Math.ceil((lockedUntil - clock) / 1000));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || seconds) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      if (mode === "setup") {
        await post("setup", { name: fields.get("name"), pin: fields.get("pin"), confirmation: fields.get("confirmation") });
        onSuccess();
      } else {
        const { token } = await post<{ token: string }>("unlock", { pin: fields.get("pin") });
        onSuccess(token);
      }
    } catch (reason) {
      if (reason instanceof DeviceError && reason.retryAfter) {
        const now = Date.now();
        setClock(now);
        setLockedUntil(now + reason.retryAfter * 1000);
      }
      const description = reason instanceof DeviceError ? reason.message : "Không kết nối được dữ liệu EVE trên máy.";
      setError(reason instanceof DeviceError && reason.attemptsLeft
        ? `${description} Còn ${reason.attemptsLeft} lần thử.` : description);
    } finally {
      setPending(false);
    }
  };
  return <dialog className="v2-dialog" ref={ref} aria-labelledby="v2-gate-title" onCancel={(event) => {
    event.preventDefault();
    if (!pending) close();
  }}>
    <h2 id="v2-gate-title">{mode === "setup" ? "Thiết lập hồ sơ trên máy" : "Mở góc phụ huynh"}</h2>
    <form onSubmit={(event) => void submit(event)}>
      {mode === "setup" && <label>Biệt danh của con<input name="name" autoComplete="off" required maxLength={30} /></label>}
      <label>PIN 6 số<input name="pin" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} /></label>
      {mode === "setup" && <label>Nhập lại PIN<input name="confirmation" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} /></label>}
      {error && <p role="alert">{error}</p>}
      {seconds > 0 && <p role="status">Thử lại sau {seconds} giây.</p>}
      <div className="v2-actions">
        <button type="submit" className="v2-primary" disabled={pending || seconds > 0}>{mode === "setup" ? "Lưu hồ sơ" : "Mở khóa"}</button>
        <button type="button" disabled={pending} onClick={close}>Quay lại</button>
      </div>
    </form>
  </dialog>;
}

function Board({ cards, language, settings, play, stopVoice }: {
  cards: Card[]; language: Language; settings: DeviceState["settings"];
  play: (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void; stopVoice: () => void;
}) {
  const vi = language === "vi";
  const [category, setCategory] = useState("");
  const [sentence, setSentence] = useState<Card[]>([]);
  const selected = cards.filter((card) => card[language] && (!category || category === card.category));
  const join = sentence.map((card) => card[language]).join(" ");
  const presses = useRef<Card[]>([]);
  const select = (card: Card) => {
    if (presses.current.length >= 5) return;
    presses.current = [...presses.current, card];
    setSentence(presses.current);
    if (settings.autoRead) play([cardVoice(card, language)]);
  };
  const erase = (all: boolean) => {
    stopVoice();
    presses.current = all ? [] : presses.current.slice(0, -1);
    setSentence(presses.current);
  };
  return <section className="v2-board">
    <h1>{vi ? "Bảng giao tiếp" : "Communication board"}</h1>
    <div className="v2-panel v2-sentence">
      <div className="v2-sentence-title"><h2>{vi ? "Câu của con" : "My sentence"}</h2><span>{sentence.length}/5</span></div>
      <p role="status">{join || (vi ? "Chạm thẻ để ghép câu." : "Tap cards to make a sentence.")}</p>
      <div className="v2-actions">
        <button type="button" disabled={!sentence.length} className="v2-primary" onClick={() => {
          const id = crypto.randomUUID();
          play(sentence.map((card) => cardVoice(card, language)), () => { void device.event("aac", id); });
        }}><Volume2 aria-hidden="true" />{vi ? "Phát cả câu" : "Speak sentence"}</button>
        <button type="button" disabled={!sentence.length} onClick={() => erase(false)}>{vi ? "Bỏ thẻ cuối" : "Remove last card"}</button>
        <button type="button" disabled={!sentence.length} onClick={() => erase(true)}>{vi ? "Xóa cả câu" : "Clear sentence"}</button>
      </div>
    </div>
    <nav aria-label={vi ? "Chủ đề thẻ" : "Card topics"} className="v2-topics">
      <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>{vi ? "Tất cả" : "All"}</button>
      {content.categories.map((group) => <button type="button" key={group.id} aria-pressed={category === group.id}
        onClick={() => {
          setCategory(group.id);
          if (settings.autoRead) play([{ text: group.prompt[language], clip: `category/${group.id}` }]);
        }}>{group[language]}</button>)}
    </nav>
    <div className={`v2-card-grid v2-columns-${settings.columns}`}>
      {selected.map((card) => <button key={card.id} type="button" className={`v2-card word-${card.kind}`} disabled={sentence.length >= 5}
        onClick={() => select(card)}>
        <CardImage card={card} /><strong>{card[language]}</strong>
        {settings.translations && <small>{card[vi ? "en" : "vi"]}</small>}
      </button>)}
    </div>
  </section>;
}

export default function DeviceApp() {
  const [state, setState] = useState(fallback);
  const [language, setLanguage] = useState<Language>(savedLanguage);
  const [screen, setScreen] = useState<Screen>("aac");
  const [gateMode, setGateMode] = useState<GateMode>();
  const [token, setToken] = useState<string>();
  const [voiceError, setVoiceError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [day, setDay] = useState(dayKey);
  const stateDay = useRef(day);
  const [audio] = useState(() => new DeviceAudio());
  const [voiceSession, setVoiceSession] = useState<VoiceSession>(() => ({ id: crypto.randomUUID(), turns: [] }));
  const stateRequest = useRef<AbortController | undefined>(undefined);
  const activeToken = useRef<string | undefined>(undefined);
  const vi = language === "vi";
  const cards = [...defaultCards, ...state.cards];

  const reload = useCallback(async () => {
    stateRequest.current?.abort();
    const request = new AbortController();
    stateRequest.current = request;
    const today = dayKey();
    setDay(today);
    try {
      const updated = await device.state(today, request.signal);
      if (!request.signal.aborted) { stateDay.current = today; setState(updated); setLoadError(false); }
    } catch {
      if (!request.signal.aborted) setLoadError(true);
    }
  }, []);

  const stopVoice = useCallback(() => { audio.stop(); setVoiceError(""); }, [audio]);
  const play = useCallback((parts: ReturnType<typeof cardVoice>[], onStart?: () => void, rate = state.settings.rate) => {
    setVoiceError("");
    void audio.play(parts, language, rate, onStart).catch(() => {
      setVoiceError(language === "vi" ? "Chưa phát được giọng đọc. Câu vẫn hiển thị trên màn hình." : "Audio is unavailable. The words are still on screen.");
    });
  }, [audio, language, state.settings.rate]);
  const replay = useCallback((recording: Blob) => {
    setVoiceError("");
    void audio.playRecording(recording).catch(() => {
      setVoiceError(language === "vi" ? "Chưa phát được bản ghi." : "The recording couldn't be played.");
    });
  }, [audio, language]);

  const closeParent = useCallback((notify = true) => {
    const previous = activeToken.current;
    activeToken.current = undefined;
    setToken(undefined);
    stopVoice();
    if (previous && notify) void post("parent/lock", {}, { token: previous, keepalive: true }).catch(() => undefined);
    void reload();
  }, [reload, stopVoice]);

  const eraseDevice = () => {
    setState(fallback);
    setScreen("aac");
    setLanguage("vi");
    setVoiceSession({ id: crypto.randomUUID(), turns: [] });
    try { localStorage.removeItem("eve-device-language"); } catch { /* No persistent language to clear. */ }
    closeParent(false);
  };

  useEffect(() => { document.documentElement.lang = token ? "vi" : language; }, [token, language]);
  useEffect(() => {
    void reload();
    return () => { stateRequest.current?.abort(); audio.close(); };
  }, [reload, audio]);
  useEffect(() => {
    const sync = () => {
      if (navigator.onLine) void post("chat/sync").catch(() => undefined);
    };
    window.addEventListener("online", sync);
    const timer = window.setInterval(sync, 30_000);
    sync();
    return () => { window.removeEventListener("online", sync); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const checkDay = () => { if (dayKey() !== day) void reload(); };
    const onVisibility = () => {
      if (document.hidden) { stopVoice(); if (activeToken.current) closeParent(); }
      else void reload();
    };
    const onPageHide = () => {
      stopVoice();
      if (activeToken.current) closeParent();
    };
    const timer = window.setInterval(checkDay, 1000);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("eve-pause", onPageHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("eve-pause", onPageHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [closeParent, day, reload, stopVoice]);
  useEffect(() => {
    if (!token) return;
    let idle = window.setTimeout(closeParent, 300_000);
    let touch: number | undefined;
    const activity = () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(closeParent, 300_000);
      window.clearTimeout(touch);
      touch = window.setTimeout(() => {
        void post("parent/touch", {}, { token }).catch((error: unknown) => {
          if (activeToken.current === token && error instanceof DeviceError && error.status === 403) closeParent(false);
        });
      }, 350);
    };
    window.addEventListener("pointerdown", activity);
    window.addEventListener("keydown", activity);
    return () => {
      window.clearTimeout(idle);
      window.clearTimeout(touch);
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
    };
  }, [closeParent, token]);

  const changeLanguage = (next: Language) => {
    if (next === language) return;
    stopVoice();
    setLanguage(next);
    try { localStorage.setItem("eve-device-language", next); } catch { /* Still available for this tab. */ }
  };

  if (token) return <DeviceParent token={token} day={day} close={closeParent} eraseDevice={eraseDevice} reloadChild={reload}
    language={language} changeLanguage={changeLanguage} previewRate={(rate) => play([cardVoice(defaultCards[0], language)], undefined, rate)}
    voiceError={voiceError} replay={replay} />;

  const links = [
    { id: "aac", label: vi ? "Bảng giao tiếp" : "Communication board", icon: BookOpen },
    { id: "chat", label: vi ? "Nói chuyện" : "Voice chat", icon: AudioLines },
    { id: "practice", label: vi ? "Luyện nói" : "Speaking practice", icon: Mic },
    { id: "scenario", label: vi ? "Tình huống" : "Situations", icon: MessagesSquare },
    { id: "schedule", label: vi ? "Lịch hôm nay" : "Today's schedule", icon: CalendarDays },
  ] as const;
  return <div className="v2-shell">
    <header className="v2-header">
      <a className="v2-brand" href="./">EVE</a>
      <div className="v2-header-actions">
        {state.name && <span>{state.name}</span>}
        <button type="button" lang="vi" aria-pressed={vi} onClick={() => changeLanguage("vi")}>Tiếng Việt</button>
        <button type="button" lang="en" aria-pressed={!vi} onClick={() => changeLanguage("en")}>English</button>
        <button type="button" onClick={() => { stopVoice(); setGateMode(state.name ? "unlock" : "setup"); }}>
          <Shield aria-hidden="true" />{vi ? "Góc phụ huynh" : "Parent area"}
        </button>
        {import.meta.env.VITE_SUPABASE_URL && <a href="?parent=cloud">{vi ? "Web phụ huynh" : "Parent portal"}</a>}
      </div>
    </header>
    <nav aria-label={vi ? "Màn hình của con" : "Child screens"} className="v2-navigation">
      {links.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={screen === id ? "page" : undefined}
        onClick={() => { if (screen !== id) { stopVoice(); setScreen(id); } }}>
        <Icon aria-hidden="true" />{label}
      </button>)}
    </nav>
    <main key={language} className="v2-main v2-child-content">
      {loadError && <p role="status" className="v2-message">{vi ? "Dữ liệu cá nhân chưa kết nối. Con vẫn có thể dùng thẻ mặc định." : "Device data is unavailable. The default cards are still available."}</p>}
      {voiceError && <p role="status" className="v2-message">{voiceError}</p>}
      {screen === "aac" && <Board cards={cards} language={language} settings={state.settings} play={play} stopVoice={stopVoice} />}
      {screen === "chat" && !gateMode && <VoiceChat language={language} session={voiceSession} remember={setVoiceSession}
        speak={(text) => play([{ text }])} replay={replay} stopVoice={stopVoice} />}
      {screen === "practice" && !gateMode && <Practice language={language} play={play} stopVoice={stopVoice} />}
      {screen === "scenario" && !gateMode && <Scenarios language={language} enabled={state.branchEnabled} play={play} stopVoice={stopVoice} />}
      {screen === "schedule" && <Today key={day} language={language} cards={cards.filter((card) => card[language])}
        items={stateDay.current === day ? state.schedule : []}
        onMark={async (item) => {
          const today = dayKey();
          if (today !== stateDay.current) { await reload(); return; }
          await post("mark", { id: item.id, day: today, done: !item.done });
          await reload();
        }} />}
    </main>
    {gateMode && <Gate mode={gateMode} close={() => setGateMode(undefined)} onSuccess={(granted) => {
      setGateMode(undefined);
      if (granted && !document.hidden) { activeToken.current = granted; setToken(granted); }
      else if (granted) void post("parent/lock", {}, { token: granted, keepalive: true }).catch(() => undefined);
      else { stopVoice(); setScreen("aac"); void reload(); }
    }} />}
  </div>;
}
