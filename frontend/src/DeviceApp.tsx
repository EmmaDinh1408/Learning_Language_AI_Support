import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, LogIn, LogOut, MessageCircle, MessagesSquare, Mic, Shield, Volume2, AudioLines } from "lucide-react";
import { api } from "./api";
import type { Account, Language } from "./api";
import { AuthScreen } from "./App";
import { CardImage, cardVoice, defaultCards, Scenarios, Today } from "./ChildActivities";
import content from "./content.json";
import { type Card, type DeviceState, dayKey, defaults, device, DeviceError, post } from "./deviceApi";
import { DeviceAudio } from "./deviceAudio";
import { DeviceParent } from "./DeviceParent";
import { PracticeArea } from "./VocabularyReview";
import { VoiceChat, type VoiceSession } from "./VoiceChat";
import { ApprovedDay } from "./WeeklyPlan";
import { bindProfile, hasProfileScope, profileLanguageKey, switchProfile } from "./profileContext";
import "./device.css";

const fallback: DeviceState = {
  name: null, settings: defaults, cards: [], schedule: [], scenarios: [], branchEnabled: false, connected: false,
};
const aacPrompts: Record<string, string[]> = {
  "": ["I", "want", "help"], I: ["want", "love", "help"], want: ["drink", "eat", "play"],
  drink: ["water", "milk", "more"], eat: ["rice", "bread", "apple"],
  play: ["friend", "more", "stop"], hurt: ["help", "mom", "dad"],
};
type Screen = "aac" | "chat" | "practice" | "scenario" | "schedule";
type GateMode = "setup" | "unlock";

function savedLanguage(): Language {
  try { return localStorage.getItem(profileLanguageKey()) === "en" ? "en" : "vi"; }
  catch { return "vi"; }
}

function Gate({ mode, shared, needsProfile, childName, close, onSuccess }: {
  mode: GateMode; shared: boolean; needsProfile: boolean;
  childName: string;
  close: () => void; onSuccess: (token?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const controller = new AbortController();
    if (mode === "unlock" && !shared) void device.gate(controller.signal).then(({ retryAfter }) => {
      if (retryAfter && !controller.signal.aborted) {
        const now = Date.now();
        setClock(now);
        setLockedUntil(now + retryAfter * 1000);
      }
    }).catch(() => undefined);
    return () => { controller.abort(); dialog?.close(); };
  }, [mode, shared]);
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
      if (shared) {
        const { token } = await api.authorizeParentPin(
          String(fields.get("pin")),
          mode === "setup" ? String(fields.get("confirmation")) : undefined,
          needsProfile ? String(fields.get("name")) : undefined,
        );
        onSuccess(token);
      } else if (mode === "setup") {
        await post("setup", { name: fields.get("name"), pin: fields.get("pin"), confirmation: fields.get("confirmation") });
        const { token } = await post<{ token: string }>("unlock", { pin: fields.get("pin") });
        onSuccess(token);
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
    <h2 id="v2-gate-title">{mode === "setup" ? "Thiết lập PIN phụ huynh" : "Mở góc phụ huynh"}</h2>
    <form onSubmit={(event) => void submit(event)}>
      {mode === "setup" && needsProfile && <label>Biệt danh của con<input name="name" autoComplete="off" required maxLength={30} defaultValue={childName} /></label>}
      <label>PIN 6 số<input name="pin" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} /></label>
      {mode === "setup" && <label>Nhập lại PIN<input name="confirmation" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} /></label>}
      {error && <p role="alert">{error}</p>}
      {seconds > 0 && <p role="status">Thử lại sau {seconds} giây.</p>}
      <div className="v2-actions">
        <button type="submit" className="v2-primary" disabled={pending || seconds > 0}>
          {mode === "setup" ? needsProfile ? "Lưu hồ sơ" : "Lưu PIN" : "Mở khóa"}
        </button>
        <button type="button" disabled={pending} onClick={close}>Quay lại</button>
      </div>
    </form>
  </dialog>;
}

function Board({ cards, language, settings, play, stopVoice, signedIn, day }: {
  cards: Card[]; language: Language; settings: DeviceState["settings"]; signedIn: boolean; day: string;
  play: (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void; stopVoice: () => void;
}) {
  const vi = language === "vi";
  const [category, setCategory] = useState("");
  const [sentence, setSentence] = useState<Card[]>([]);
  const [prediction, setPrediction] = useState<{ sentence: Card[]; day: string; ids: string[] }>();
  useEffect(() => {
    if (!signedIn || sentence.length >= 5) return;
    const request = new AbortController();
    void device.suggestions(day, language, sentence.map((card) => card.id), request.signal).then(({ cardIds }) => {
      if (!request.signal.aborted) setPrediction({ sentence, day, ids: cardIds });
    }).catch(() => undefined);
    return () => request.abort();
  }, [day, language, sentence, signedIn]);
  const selected = cards.filter((card) => card[language] && (!category || category === card.category));
  const last = sentence[sentence.length - 1]?.id ?? "";
  const predicted = signedIn && prediction?.sentence === sentence && prediction.day === day ? prediction.ids : [];
  const suggestionIds = new Set([...predicted, ...(aacPrompts[last] ?? ["more", "please", "thanks"])]);
  const suggestions = [...suggestionIds].flatMap((id) => {
    const card = cards.find((item) => item.id === id && !item.hidden && item[language]);
    return card ? [card] : [];
  }).slice(0, 3);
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
    <p className="v2-kicker">{vi ? "Bảng giao tiếp" : "Communication board"}</p>
    <h1>{vi ? "Hôm nay con muốn nói gì?" : "What would you like to say today?"}</h1>
    <div className="v2-panel v2-sentence">
      <div className="v2-sentence-title"><h2>{vi ? "Câu của con" : "My sentence"}</h2><span>{sentence.length}/5</span></div>
      <div className="v2-sentence-words" role="status" aria-label={sentence.length ? join : undefined}>
        {sentence.length
          ? sentence.map((card, index) => <span className={`word-${card.kind}`} key={index}>{card[language]}</span>)
          : vi ? "Chạm thẻ để ghép câu." : "Tap cards to make a sentence."}
      </div>
      <div className="v2-actions">
        <button type="button" disabled={!sentence.length} className="v2-primary" onClick={() => {
          const id = crypto.randomUUID();
          play(sentence.map((card) => cardVoice(card, language)), () => {
            if (signedIn) void device.event("aac", id, undefined, sentence.map((card) => card.id));
          });
        }}><Volume2 aria-hidden="true" />{vi ? "Phát cả câu" : "Speak sentence"}</button>
        <button type="button" disabled={!sentence.length} onClick={() => erase(false)}>{vi ? "Bỏ thẻ cuối" : "Remove last card"}</button>
        <button type="button" disabled={!sentence.length} onClick={() => erase(true)}>{vi ? "Xóa cả câu" : "Clear sentence"}</button>
      </div>
    </div>
    {sentence.length < 5 && suggestions.length > 0 && <section className="v2-panel v2-aac-suggestions" aria-labelledby="v2-aac-suggestions-title">
      <h2 id="v2-aac-suggestions-title">{vi ? "EVE gợi ý" : "EVE suggests"}</h2>
      <div className="v2-actions">{suggestions.map((card) => <button type="button"
        className={`v2-suggested-card word-${card.kind}`} key={card.id} onClick={() => select(card)}>
        <CardImage card={card} />{card[language]}
      </button>)}</div>
    </section>}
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

export default function DeviceApp({ guestOnly = false }: { guestOnly?: boolean }) {
  const [state, setState] = useState(fallback);
  const [account, setAccount] = useState<Account | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [authError, setAuthError] = useState("");
  const [language, setLanguage] = useState<Language>(savedLanguage);
  const [screen, setScreen] = useState<Screen>("aac");
  const [gateMode, setGateMode] = useState<GateMode>();
  const [gateShared, setGateShared] = useState(false);
  const [gateNeedsProfile, setGateNeedsProfile] = useState(false);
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
    if (guestOnly) return;
    stateRequest.current?.abort();
    const request = new AbortController();
    stateRequest.current = request;
    const today = dayKey();
    setDay(today);
    try {
      const updated = await device.state(today, request.signal);
      if (!request.signal.aborted) {
        bindProfile(updated.profileId);
        stateDay.current = today; setState(updated); setLoadError(false);
      }
    } catch (reason) {
      if (reason instanceof DeviceError && reason.status === 404 && new URLSearchParams(location.search).has("profile")) {
        switchProfile();
        return;
      }
      if (!request.signal.aborted) setLoadError(true);
    }
  }, [guestOnly]);

  useEffect(() => {
    if (guestOnly) return;
    let active = true;
    void api.session().then(({ user }) => {
      if (!active) return;
      setAccount(user);
      if (user) setLanguage(user.language);
    }).catch((reason: unknown) => {
      if (active) setAuthError(reason instanceof Error ? reason.message : "Không thể kiểm tra phiên đăng nhập.");
    });
    return () => { active = false; };
  }, [guestOnly]);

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
    try { localStorage.removeItem(profileLanguageKey()); } catch { /* No persistent language to clear. */ }
    closeParent(false);
  };

  const handleLogin = (user: Account) => {
    setAccount(user);
    setLanguage(user.language);
    setScreen("aac");
    setAuthError("");
    setShowLogin(false);
    void reload();
  };
  const handleLogout = async () => {
    try {
      if (state.connected) {
        await post("account/logout");
        setState((current) => ({ ...current, connected: false, branchEnabled: false }));
      }
      await api.logout();
      setAccount(null);
      setScreen("aac");
      setVoiceSession({ id: crypto.randomUUID(), turns: [] });
      setShowLogin(false);
      setAuthError("");
      closeParent(false);
      if (hasProfileScope()) switchProfile();
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : "Không thể đăng xuất.");
    }
  };

  useEffect(() => { document.documentElement.lang = token ? "vi" : language; }, [token, language]);
  useEffect(() => {
    void reload();
    return () => { stateRequest.current?.abort(); audio.close(); };
  }, [reload, audio]);
  useEffect(() => {
    if (!account) return;
    let active = true;
    const sync = () => {
      if (!navigator.onLine) return;
      void post<{ status: string; changed?: boolean }>("sync").then((result) => {
        if (active && result.status === "archived") { switchProfile(); return; }
        if (active && result.changed) void reload();
      }).catch(() => undefined);
    };
    window.addEventListener("online", sync);
    const timer = window.setInterval(sync, 30_000);
    sync();
    return () => { active = false; window.removeEventListener("online", sync); window.clearInterval(timer); };
  }, [account, reload]);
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
    try { localStorage.setItem(profileLanguageKey(), next); } catch { /* Still available for this tab. */ }
  };

  if (showLogin && !account) return <AuthScreen
    onAuth={handleLogin}
    onGuest={() => { setShowLogin(false); setAuthError(""); }}
    serverError={authError}
  />;

  if (token) {
    if (!account) return <AuthScreen onAuth={handleLogin} serverError={authError} />;
    return <DeviceParent token={token} day={day} close={closeParent} eraseDevice={eraseDevice} reloadChild={reload}
      language={language} changeLanguage={changeLanguage} previewRate={(rate) => play([cardVoice(defaultCards[0], language)], undefined, rate)}
      voiceError={voiceError} replay={replay} account={account} onAccountUpdate={setAccount}
      onLogout={() => void handleLogout()} />;
  }

  const allLinks = [
    { id: "aac", label: vi ? "Bảng giao tiếp" : "Communication board", icon: BookOpen },
    { id: "chat", label: vi ? "Nói chuyện" : "Voice chat", icon: AudioLines },
    { id: "practice", label: vi ? "Luyện nói" : "Speaking practice", icon: Mic },
    { id: "scenario", label: vi ? "Tình huống" : "Situations", icon: MessagesSquare },
    { id: "schedule", label: vi ? "Lịch hôm nay" : "Today's schedule", icon: CalendarDays },
  ] as const;
  const links = account ? allLinks : allLinks.slice(0, 1);
  return <div className="v2-shell">
    <a className="v2-skip" href="#eve-child-main">{vi ? "Đến nội dung chính" : "Skip to main content"}</a>
    <header className="v2-header">
      <a className="v2-brand" href="./"><MessageCircle aria-hidden="true" />EVE</a>
      <div className="v2-header-actions">
        {(account || state.name) && <span className="v2-profile-name">{state.name || account?.childName}</span>}
        <div className="v2-language-picker" role="group" aria-label={vi ? "Ngôn ngữ" : "Language"}>
          <button type="button" lang="vi" aria-pressed={vi} onClick={() => changeLanguage("vi")}>Tiếng Việt</button>
          <button type="button" lang="en" aria-pressed={!vi} onClick={() => changeLanguage("en")}>English</button>
        </div>
        {!guestOnly && <button className="v2-parent-entry" type="button" aria-label={vi ? "Góc phụ huynh" : "Parent area"} onClick={() => {
          stopVoice();
          if (!account) {
            setShowLogin(true);
            return;
          }
          stateRequest.current?.abort();
          const request = new AbortController();
          stateRequest.current = request;
          const today = dayKey();
          void Promise.all([api.parentPinStatus(), device.state(today, request.signal)]).then(([{ shared, configured }, updated]) => {
            if (request.signal.aborted) return;
            stateDay.current = today;
            setDay(today);
            setState(updated);
            setLoadError(false);
            setGateShared(shared);
            setGateNeedsProfile(!updated.name);
            setGateMode(!updated.name || (shared && !configured) ? "setup" : "unlock");
          }).catch((reason: unknown) => {
            if (!request.signal.aborted) {
              setAuthError(reason instanceof Error ? reason.message : "Không thể kiểm tra PIN phụ huynh.");
            }
          });
        }}>
          <Shield aria-hidden="true" /><span>{vi ? "Góc phụ huynh" : "Parent area"}</span>
        </button>}
        {!guestOnly && (account
          ? <button type="button" className="v2-primary" onClick={() => { stopVoice(); void handleLogout(); }}>
            <LogOut aria-hidden="true" />{vi ? "Đăng xuất" : "Sign out"}
          </button>
          : <button type="button" className="v2-primary" onClick={() => { stopVoice(); setShowLogin(true); }}>
            <LogIn aria-hidden="true" />{vi ? "Đăng nhập" : "Sign in"}
          </button>)}
        {guestOnly && <a href="./">{vi ? "Mở EVE trực tuyến" : "Open EVE online"}</a>}
        {import.meta.env.VITE_SUPABASE_URL && <a href="?parent=cloud">{vi ? "Web phụ huynh" : "Parent portal"}</a>}
      </div>
    </header>
    {account && <nav aria-label={vi ? "Màn hình của con" : "Child screens"} className="v2-navigation">
      {links.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-current={screen === id ? "page" : undefined}
        onClick={() => { if (screen !== id) { stopVoice(); setScreen(id); } }}>
        <Icon aria-hidden="true" />{label}
      </button>)}
    </nav>}
    <main key={language} id="eve-child-main" tabIndex={-1} className="v2-main v2-child-content">
      {account && authError && <p role="alert" className="v2-message">{authError}</p>}
      {loadError && <p role="status" className="v2-message">{vi ? "Dữ liệu cá nhân chưa kết nối. Con vẫn có thể dùng thẻ mặc định." : "Device data is unavailable. The default cards are still available."}</p>}
      {voiceError && <p role="status" className="v2-message">{voiceError}</p>}
      {screen === "aac" && <Board cards={cards} language={language} settings={state.settings} play={play} stopVoice={stopVoice}
        signedIn={Boolean(account)} day={day} />}
      {screen === "chat" && !gateMode && <VoiceChat language={language} session={voiceSession} remember={setVoiceSession}
        speak={(text) => play([{ text }])} replay={replay} stopVoice={stopVoice} openBoard={() => {
          setScreen("aac"); requestAnimationFrame(() => document.getElementById("eve-child-main")?.focus());
        }} />}
      {screen === "practice" && !gateMode && <PracticeArea language={language} day={day} cards={cards}
        play={play} stopVoice={stopVoice} />}
      {screen === "scenario" && !gateMode && <Scenarios language={language} cards={cards} scenarios={state.scenarios}
        play={play} stopVoice={stopVoice} />}
      {screen === "schedule" && stateDay.current === day && state.weeklyToday?.[language] && <ApprovedDay
        day={state.weeklyToday[language]} language={language} cards={cards} openBoard={() => setScreen("aac")} />}
      {screen === "schedule" && <Today key={day} language={language} cards={cards.filter((card) => card[language])}
        items={stateDay.current === day ? state.schedule : []}
        onMark={async (item) => {
          const today = dayKey();
          if (today !== stateDay.current) { await reload(); return; }
          await post("mark", { id: item.id, day: today, done: !item.done });
          await reload();
          if (navigator.onLine) void post("sync").catch(() => undefined);
        }} />}
    </main>
    {gateMode && <Gate key={gateMode} mode={gateMode} shared={gateShared} needsProfile={gateNeedsProfile}
      childName={account?.childName ?? ""}
      close={() => setGateMode(undefined)} onSuccess={(granted) => {
      setGateMode(undefined);
      if (granted && !document.hidden) { activeToken.current = granted; setToken(granted); }
      else if (granted) void post("parent/lock", {}, { token: granted, keepalive: true }).catch(() => undefined);
      else {
        stopVoice();
        setScreen("aac");
        void reload();
      }
    }} />}
  </div>;
}
