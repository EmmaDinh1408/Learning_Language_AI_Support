import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines, BookOpen, CalendarDays, Check, GraduationCap, LogIn, LogOut,
  MessageCircle, MessagesSquare, Mic, Shield, Sparkles,
} from "lucide-react";
import { AacComposer } from "./AacComposer";
import { api } from "./api";
import type { Account, Language } from "./api";
import { AuthScreen } from "./App";
import { EveAudioAccessibilityManager } from "./audioAccessibility";
import { cardVoice, defaultCards, Scenarios, Today } from "./ChildActivities";
import { DailyLessons } from "./DailyLessons";
import {
  type DeviceState, dayKey, defaultAacSettings, defaults, device, DeviceError,
  normalizeSpeechRate, post, SYNC_SOON_EVENT,
} from "./deviceApi";
import { DeviceAudio } from "./deviceAudio";
import { DeviceParent } from "./DeviceParent";
import { PracticeArea } from "./VocabularyReview";
import { VoiceChat, type VoiceSession } from "./VoiceChat";
import { ApprovedDay } from "./WeeklyPlan";
import { bindProfile, hasProfileScope, profileLanguageKey, switchProfile } from "./profileContext";
import "./device.css";

const fallback: DeviceState = {
  name: null, autoLockMinutes: 5, settings: defaults, aacSettings: defaultAacSettings,
  topics: [], cards: [], schedule: [], scenarios: [],
  scenariosV41: [], branchEnabled: false, connected: false,
};
type Screen = "aac" | "lessons" | "chat" | "practice" | "scenario" | "schedule";
type GateMode = "setup" | "unlock";
const PARENT_NAV_KEY = "eve_parent_nav_v41";
const CARD_DRAFT_KEY = "eve_card_draft_v41";

function savedLanguage(): Language {
  try { return localStorage.getItem(profileLanguageKey()) === "en" ? "en" : "vi"; }
  catch { return "vi"; }
}

function clearParentDrafts() {
  try {
    sessionStorage.removeItem(PARENT_NAV_KEY);
    sessionStorage.removeItem(CARD_DRAFT_KEY);
  } catch { /* ignore */ }
}

function LogoutConfirmDialog({
  vi,
  pendingSync,
  busy,
  onCancel,
  onConfirm,
}: {
  vi: boolean;
  pendingSync: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      className="v2-dialog"
      ref={ref}
      aria-labelledby="eve-logout-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="eve-logout-title">{vi ? "Xác nhận đăng xuất" : "Confirm sign out"}</h2>
      <p>
        {pendingSync
          ? (vi
            ? "Hồ sơ còn thay đổi chưa đồng bộ. Dữ liệu vẫn được giữ trên máy này. Bạn có chắc muốn đăng xuất?"
            : "Some changes haven't synced yet, but they stay safe on this device. Sign out anyway?")
          : (vi
            ? "Bạn có muốn đăng xuất khỏi tài khoản trên máy này? Câu con đang ghép (nếu có) sẽ được giữ nguyên nếu bạn chọn Hủy."
            : "Do you want to sign out of this account? Tap Cancel to stay signed in without losing your sentence.")}
      </p>
      <div className="v2-actions">
        <button type="button" className="v2-primary" disabled={busy} onClick={onConfirm}>
          <LogOut aria-hidden="true" />{busy ? (vi ? "Đang đăng xuất…" : "Signing out…") : (vi ? "Đăng xuất" : "Sign out")}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          {vi ? "Hủy" : "Cancel"}
        </button>
      </div>
    </dialog>
  );
}

function Gate({ mode, shared, needsProfile, childName, promptNote, close, onSuccess, language }: {
  language: Language;
  mode: GateMode; shared: boolean; needsProfile: boolean;
  childName: string; promptNote?: string;
  close: () => void; onSuccess: (token?: string) => void;
}) {
  const t = (vi: string, en: string) => language === "vi" ? vi : en;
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
      const description = reason instanceof DeviceError ? reason.message : t("Không kết nối được dữ liệu EVE trên máy.", "Could not connect to EVE data on this device.");
      setError(reason instanceof DeviceError && reason.attemptsLeft
        ? t(`${description} Còn ${reason.attemptsLeft} lần thử.`, `${description} Attempts left: ${reason.attemptsLeft}.`) : description);
    } finally {
      setPending(false);
    }
  };
  return <dialog className="v2-dialog" ref={ref} aria-labelledby="v2-gate-title" onCancel={(event) => {
    event.preventDefault();
    if (!pending) close();
  }}>
    <h2 id="v2-gate-title">{mode === "setup" ? t("Thiết lập PIN phụ huynh", "Set parent PIN") : t("Mở góc phụ huynh", "Open parent area")}</h2>
    {promptNote && <p className="eve-feedback is-info" role="status">{promptNote}</p>}
    <form onSubmit={(event) => void submit(event)}>
      {mode === "setup" && needsProfile && <label>{t("Biệt danh của con", "Child’s nickname")}<input name="name" autoComplete="off" required maxLength={30} defaultValue={childName} /></label>}
      <label>{t("PIN 6 số", "6-digit PIN")}<input name="pin" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} /></label>
      {mode === "setup" && <label>{t("Nhập lại PIN", "Confirm PIN")}<input name="confirmation" type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} /></label>}
      {error && <p role="alert">{error}</p>}
      {seconds > 0 && <p role="status">{t(`Thử lại sau ${seconds} giây.`, `Try again in ${seconds} seconds.`)}</p>}
      <div className="v2-actions">
        <button type="submit" className="v2-primary" disabled={pending || seconds > 0}>
          {mode === "setup" ? needsProfile ? t("Lưu hồ sơ", "Save profile") : t("Lưu PIN", "Save PIN") : t("Mở khóa", "Unlock")}
        </button>
        <button type="button" disabled={pending} onClick={close}>{t("Quay lại", "Back")}</button>
      </div>
    </form>
  </dialog>;
}

export default function DeviceApp({ guestOnly = false }: { guestOnly?: boolean }) {
  const [state, setState] = useState(fallback);
  const [account, setAccount] = useState<Account | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const authCallbackPending = useRef(false);
  const [language, setLanguage] = useState<Language>(savedLanguage);
  const [screen, setScreen] = useState<Screen>("aac");
  const [gateMode, setGateMode] = useState<GateMode>();
  const [gateShared, setGateShared] = useState(false);
  const [gateNeedsProfile, setGateNeedsProfile] = useState(false);
  const [gatePromptNote, setGatePromptNote] = useState("");
  const [token, setToken] = useState<string>();
  const [voiceError, setVoiceError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [day, setDay] = useState(dayKey);
  const [welcomeDismissed, setWelcomeDismissed] = useState(() => {
    try { return localStorage.getItem("eve_welcome_v422") === "1"; } catch { return true; }
  });
  const stateDay = useRef(day);
  const [audio] = useState(() => new DeviceAudio());
  const audioManager = useMemo(() => new EveAudioAccessibilityManager(audio), [audio]);
  const [voiceSession, setVoiceSession] = useState<VoiceSession>(() => ({ id: crypto.randomUUID(), turns: [] }));
  const stateRequest = useRef<AbortController | undefined>(undefined);
  const activeToken = useRef<string | undefined>(undefined);
  const lastProfileIdRef = useRef<string | undefined>(undefined);
  const pickerActiveRef = useRef(false);
  const backgroundAtRef = useRef<number | null>(null);
  const autoLockMsRef = useRef((fallback.autoLockMinutes ?? 5) * 60_000);
  autoLockMsRef.current = (state.autoLockMinutes ?? 5) * 60_000;

  const vi = language === "vi";
  const cards = [...defaultCards, ...state.cards];
  const effectiveRate = normalizeSpeechRate(state.settings.rate);

  // Keep EVE Audio Accessibility Manager synchronized with active profile, language, rate & settings
  useEffect(() => {
    audioManager.configure({
      language,
      rate: effectiveRate,
      profileScope: state.profileId || "default",
      settings: state.aacSettings?.audioFeedback,
      onError: setVoiceError,
    });
    void audioManager.prewarm(language);
  }, [audioManager, language, effectiveRate, state.profileId, state.aacSettings?.audioFeedback]);

  // Stop any queued/active audio immediately on profile switch or active microphone capture
  useEffect(() => {
    if (lastProfileIdRef.current && state.profileId && lastProfileIdRef.current !== state.profileId) {
      audioManager.stop();
    }
    if (state.profileId) lastProfileIdRef.current = state.profileId;
  }, [audioManager, state.profileId]);

  useEffect(() => {
    const onMicActive = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      if (detail?.active) audioManager.stop();
    };
    document.addEventListener("eve-mic-active", onMicActive);
    return () => document.removeEventListener("eve-mic-active", onMicActive);
  }, [audioManager]);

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
    const onAuthCallback = (event: Event) => {
      const url = (event as CustomEvent<{ url?: string }>).detail?.url;
      if (!url) return;
      const pending = window as Window & { __EVE_PENDING_AUTH_CALLBACK__?: string };
      pending.__EVE_PENDING_AUTH_CALLBACK__ = url;
      authCallbackPending.current = true;
      setAuthError("");
      setAccount(null);
      setShowLogin(true);
    };
    document.addEventListener("eve-auth-callback", onAuthCallback);
    const pending = window as Window & { __EVE_PENDING_AUTH_CALLBACK__?: string };
    if (pending.__EVE_PENDING_AUTH_CALLBACK__) {
      authCallbackPending.current = true;
      setShowLogin(true);
    }
    return () => document.removeEventListener("eve-auth-callback", onAuthCallback);
  }, []);

  useEffect(() => {
    if (guestOnly) return;
    let active = true;
    void api.session().then(({ user }) => {
      if (!active || authCallbackPending.current) return;
      setAccount(user);
      if (user) setLanguage(user.language);
    }).catch((reason: unknown) => {
      if (active) setAuthError(reason instanceof Error ? reason.message : "Không thể kiểm tra phiên đăng nhập.");
    });
    return () => { active = false; };
  }, [guestOnly]);

  const stopVoice = useCallback(() => { audioManager.stop(); setVoiceError(""); }, [audioManager]);
  const play = useCallback((parts: ReturnType<typeof cardVoice>[], onStart?: () => void, rate = effectiveRate) => {
    setVoiceError("");
    audioManager.speak(parts, {
      kind: "aac_sentence",
      rate: normalizeSpeechRate(rate),
      force: true,
      onStart,
    });
  }, [audioManager, effectiveRate]);
  const replay = useCallback((recording: Blob) => {
    setVoiceError("");
    audioManager.stop();
    void audio.playRecording(recording).catch(() => {
      setVoiceError(language === "vi" ? "Chưa phát được bản ghi." : "The recording couldn't be played.");
    });
  }, [audio, audioManager, language]);

  const closeParent = useCallback((notify = true, preserveDraft = false) => {
    const previous = activeToken.current;
    activeToken.current = undefined;
    setToken(undefined);
    stopVoice();
    if (!preserveDraft) clearParentDrafts();
    if (previous && notify) void post("parent/lock", {}, { token: previous, keepalive: true }).catch(() => undefined);
    void reload();
  }, [reload, stopVoice]);

  const openParentGate = useCallback((promptNote = "") => {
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
      setGatePromptNote(promptNote);
      setGateMode(!updated.name || (shared && !configured) ? "setup" : "unlock");
    }).catch((reason: unknown) => {
      if (!request.signal.aborted) {
        setAuthError(reason instanceof Error ? reason.message : "Không thể kiểm tra PIN phụ huynh.");
      }
    });
  }, [account, stopVoice]);

  const eraseDevice = () => {
    clearParentDrafts();
    setState(fallback);
    setScreen("aac");
    setLanguage("vi");
    setVoiceSession({ id: crypto.randomUUID(), turns: [] });
    try { localStorage.removeItem(profileLanguageKey()); } catch { /* No persistent language to clear. */ }
    closeParent(false, false);
  };

  const handleLogin = (user: Account) => {
    authCallbackPending.current = false;
    clearParentDrafts();
    setAccount(user);
    setLanguage(user.language);
    setScreen("aac");
    setAuthError("");
    setShowLogin(false);
    void reload();
  };

  const executeLogout = async () => {
    setLogoutBusy(true);
    try {
      if (state.connected) {
        await post("account/logout");
        setState((current) => ({ ...current, connected: false, branchEnabled: false }));
      }
      await api.logout();
      clearParentDrafts();
      setAccount(null);
      setScreen("aac");
      setVoiceSession({ id: crypto.randomUUID(), turns: [] });
      setShowLogin(false);
      setShowLogoutConfirm(false);
      setAuthError("");
      closeParent(false, false);
      if (hasProfileScope()) switchProfile();
    } catch (reason) {
      setShowLogoutConfirm(false);
      setAuthError(reason instanceof Error ? reason.message : "Không thể đăng xuất.");
    } finally {
      setLogoutBusy(false);
    }
  };

  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    void reload();
    return () => { stateRequest.current?.abort(); audio.close(); };
  }, [reload, audio]);

  useEffect(() => {
    if (!account) return;
    let active = true;
    let running = false;
    let delay = 15_000;
    let timer = 0;
    let debounce = 0;
    let again = false;
    const sync = () => {
      window.clearTimeout(timer);
      if (!active || !navigator.onLine || document.hidden) return;
      if (running) { again = true; return; }
      running = true;
      void post<{ status: string; changed?: boolean }>("sync").then((result) => {
        if (active && result.status === "archived") { switchProfile(); return; }
        if (active && result.changed) void reload();
        delay = result.status === "pending" ? Math.min(delay * 2, 120_000) : 60_000;
      }).catch(() => { delay = Math.min(delay * 2, 120_000); }).finally(() => {
        running = false;
        if (active && again) { again = false; timer = window.setTimeout(sync, 800); return; }
        if (active && navigator.onLine && !document.hidden) timer = window.setTimeout(sync, delay);
      });
    };
    // A local change (event, mark, lesson progress, parent edit) syncs within ~1.5 s.
    const syncSoon = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(sync, 1_500);
    };
    window.addEventListener("online", sync);
    window.addEventListener(SYNC_SOON_EVENT, syncSoon);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      active = false;
      window.removeEventListener("online", sync);
      window.removeEventListener(SYNC_SOON_EVENT, syncSoon);
      document.removeEventListener("visibilitychange", sync);
      window.clearTimeout(timer);
      window.clearTimeout(debounce);
    };
  }, [account, reload]);

  // BUG-001, BUG-002 & BUG-004 FIX: Decouple audio stopping & short multitasking / Photo Picker
  // from Parent Session lock! Only lock on configured inactivity timeout, explicit lock, or device screen lock.
  useEffect(() => {
    const checkDay = () => { if (dayKey() !== day) void reload(); };

    const handleSessionResume = (elapsedMs: number, fromPicker: boolean, deviceLocked: boolean) => {
      const currentToken = activeToken.current;
      if (!currentToken) {
        void reload();
        return;
      }
      if (fromPicker || pickerActiveRef.current) {
        pickerActiveRef.current = false;
        void post("parent/touch", {}, { token: currentToken }).catch(() => undefined);
        return;
      }
      if (deviceLocked || elapsedMs >= autoLockMsRef.current) {
        closeParent(true, true);
        openParentGate(
          deviceLocked
            ? "Màn hình điện thoại vừa khóa. Nhập lại PIN để tiếp tục nơi bạn đang làm dở (bản nháp vẫn được giữ)."
            : "Phiên phụ huynh đã tự khóa sau thời gian chờ. Nhập lại PIN để tiếp tục nơi bạn đang làm dở.",
        );
        return;
      }
      void post("parent/touch", {}, { token: currentToken }).catch((error: unknown) => {
        if (activeToken.current === currentToken && error instanceof DeviceError && error.status === 403) {
          closeParent(false, true);
          openParentGate("Phiên phụ huynh đã hết hạn. Nhập lại PIN để tiếp tục.");
        }
      });
    };

    const onAudioStop = () => { stopVoice(); };

    const onPickerState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      pickerActiveRef.current = Boolean(detail?.active);
      if (pickerActiveRef.current) backgroundAtRef.current = null;
    };

    const onAppBackground = () => {
      stopVoice();
      if (!pickerActiveRef.current) {
        backgroundAtRef.current = Date.now();
      }
    };

    const onAppResume = (ev: Event) => {
      const detail = (ev as CustomEvent<{ elapsedMs?: number; fromPicker?: boolean; deviceLocked?: boolean }>).detail || {};
      const elapsed = typeof detail.elapsedMs === "number"
        ? detail.elapsedMs
        : (backgroundAtRef.current ? Date.now() - backgroundAtRef.current : 0);
      backgroundAtRef.current = null;
      handleSessionResume(elapsed, Boolean(detail.fromPicker), Boolean(detail.deviceLocked));
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopVoice();
        if (!pickerActiveRef.current && backgroundAtRef.current === null) {
          backgroundAtRef.current = Date.now();
        }
      } else if (!window.__EVE_ANDROID_NATIVE_AUDIO__) {
        const elapsed = backgroundAtRef.current ? Date.now() - backgroundAtRef.current : 0;
        backgroundAtRef.current = null;
        handleSessionResume(elapsed, pickerActiveRef.current, false);
      }
    };

    const onPageHide = () => { stopVoice(); };

    const timer = window.setInterval(checkDay, 1000);
    document.addEventListener("eve-audio-stop", onAudioStop);
    document.addEventListener("eve-picker-state", onPickerState);
    document.addEventListener("eve-app-background", onAppBackground);
    document.addEventListener("eve-app-resume", onAppResume);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("eve-audio-stop", onAudioStop);
      document.removeEventListener("eve-picker-state", onPickerState);
      document.removeEventListener("eve-app-background", onAppBackground);
      document.removeEventListener("eve-app-resume", onAppResume);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [closeParent, day, openParentGate, reload, stopVoice]);

  useEffect(() => {
    if (!token) return;
    const timeoutMs = (state.autoLockMinutes ?? 5) * 60_000;
    const lockOnIdle = () => {
      if (pickerActiveRef.current) return;
      closeParent(true, true);
      openParentGate("Phiên phụ huynh đã tự khóa sau thời gian không thao tác. Nhập lại PIN để tiếp tục.");
    };
    let idle = window.setTimeout(lockOnIdle, timeoutMs);
    let touch: number | undefined;
    const activity = () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(lockOnIdle, autoLockMsRef.current);
      window.clearTimeout(touch);
      touch = window.setTimeout(() => {
        void post("parent/touch", {}, { token }).catch((error: unknown) => {
          if (activeToken.current === token && error instanceof DeviceError && error.status === 403) {
            closeParent(false, true);
          }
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
  }, [closeParent, openParentGate, state.autoLockMinutes, token]);

  // Keep an offline choice until the authenticated profile acknowledges it.
  useEffect(() => {
    if (!account) return;
    const key = "eve-pending-language:" + account.id;
    let active = true;
    let running = false;
    const flush = async () => {
      if (running || !active || !navigator.onLine) return;
      running = true;
      try {
        while (active) {
          const next = localStorage.getItem(key);
          if (next !== "vi" && next !== "en") break;
          await api.updateLanguage(next);
          if (localStorage.getItem(key) === next) localStorage.removeItem(key);
        }
      } catch { /* Keep the pending choice for the next sync. */ }
      finally { running = false; }
    };
    try {
      const pending = localStorage.getItem(key);
      if (pending === "vi" || pending === "en") setLanguage(pending);
    } catch { /* Storage can be unavailable in a private browser. */ }
    void flush();
    const timer = window.setInterval(flush, 60_000);
    window.addEventListener("online", flush);
    window.addEventListener("eve-language-changed", flush);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", flush);
      window.removeEventListener("eve-language-changed", flush);
    };
  }, [account?.id]);

  const changeLanguage = (next: Language) => {
    if (next === language) {
      audioManager.speakText(next === "vi" ? "Tiếng Việt" : "English", "button", { language: next });
      return;
    }
    stopVoice();
    setLanguage(next);
    try {
      localStorage.setItem(profileLanguageKey(), next);
      if (account) {
        localStorage.setItem("eve-pending-language:" + account.id, next);
        window.dispatchEvent(new Event("eve-language-changed"));
      }
    } catch { /* Still available for this tab. */ }
    audioManager.speakText(next === "vi" ? "Tiếng Việt" : "English", "button", { language: next });
  };

  if (showLogin && !account) return <AuthScreen
    onAuth={handleLogin}
    language={language}
    onGuest={() => { setShowLogin(false); setAuthError(""); }}
    serverError={authError}
  />;

  if (token) {
    if (!account) return <AuthScreen language={language} onAuth={handleLogin} serverError={authError} />;
    return <DeviceParent
      token={token}
      day={day}
      close={(notify = true) => closeParent(notify, false)}
      eraseDevice={eraseDevice}
      reloadChild={reload}
      language={language}
      changeLanguage={changeLanguage}
      previewRate={(rate) => play([cardVoice(defaultCards[0], language)], undefined, rate)}
      speakTextSimple={(text) => play([{ text }])}
      voiceError={voiceError}
      replay={replay}
      account={account}
      onAccountUpdate={setAccount}
      onLogout={() => void executeLogout()}
    />;
  }

  const allLinks = [
    { id: "aac", label: vi ? "Bảng giao tiếp" : "AAC Board", icon: BookOpen },
    { id: "lessons", label: vi ? "Bài học hôm nay" : "Lessons", icon: GraduationCap },
    { id: "chat", label: vi ? "Nói chuyện" : "Voice chat", icon: AudioLines },
    { id: "practice", label: vi ? "Luyện nói" : "Practice", icon: Mic },
    { id: "scenario", label: vi ? "Tình huống" : "Stories", icon: MessagesSquare },
    { id: "schedule", label: vi ? "Lịch hôm nay" : "Schedule", icon: CalendarDays },
  ] as const;
  const links = account ? allLinks : allLinks.slice(0, 1);

  return <div className="v2-shell">
    <a className="v2-skip" href="#eve-child-main">{vi ? "Đến nội dung chính" : "Skip to main content"}</a>
    <header className="v2-header">
      <a className="v2-brand" href="./"><MessageCircle aria-hidden="true" />EVE</a>
      <div className="v2-header-actions">
        {(account || state.name) && <span className="v2-profile-name">{state.name || account?.childName}</span>}
        <div className="v2-language-picker eve-lang-compact" role="group" aria-label={vi ? "Ngôn ngữ" : "Language"}>
          <button
            type="button"
            lang="vi"
            aria-pressed={vi}
            aria-label="Tiếng Việt"
            title="Tiếng Việt"
            className={vi ? "eve-lang-btn is-active" : "eve-lang-btn"}
            onClick={() => changeLanguage("vi")}
          >
            {vi && <Check className="eve-lang-check" aria-hidden="true" />}
            <span>VIE</span>
          </button>
          <button
            type="button"
            lang="en"
            aria-pressed={!vi}
            aria-label="English"
            title="English"
            className={!vi ? "eve-lang-btn is-active" : "eve-lang-btn"}
            onClick={() => changeLanguage("en")}
          >
            {!vi && <Check className="eve-lang-check" aria-hidden="true" />}
            <span>EN</span>
          </button>
        </div>
        {!guestOnly && <button
          className="v2-parent-entry"
          type="button"
          aria-label={vi ? "Góc phụ huynh" : "Parent area"}
          title={vi ? "Góc phụ huynh" : "Parent area"}
          onClick={() => {
            audioManager.speakText(vi ? "Góc phụ huynh" : "Parent area", "button");
            openParentGate();
          }}
        >
          <Shield aria-hidden="true" /><span>{vi ? "Góc phụ huynh" : "Parent area"}</span>
        </button>}
        {!guestOnly && (account
          ? <button
            type="button"
            className="v2-primary eve-icon-only-btn"
            aria-label={vi ? "Đăng xuất" : "Sign out"}
            title={vi ? "Đăng xuất" : "Sign out"}
            onClick={() => {
              audioManager.speakText(vi ? "Đăng xuất" : "Sign out", "button");
              setShowLogoutConfirm(true);
            }}
          >
            <LogOut aria-hidden="true" />
          </button>
          : <button
            type="button"
            className="v2-primary eve-icon-only-btn"
            aria-label={vi ? "Đăng nhập" : "Sign in"}
            title={vi ? "Đăng nhập" : "Sign in"}
            onClick={() => {
              audioManager.speakText(vi ? "Đăng nhập" : "Sign in", "button");
              stopVoice();
              setShowLogin(true);
            }}
          >
            <LogIn aria-hidden="true" />
          </button>)}
        {guestOnly && <a href="./">{vi ? "Mở EVE trực tuyến" : "Open EVE online"}</a>}
        {import.meta.env.VITE_SUPABASE_URL && <a href="?parent=cloud">{vi ? "Web phụ huynh" : "Parent portal"}</a>}
      </div>
    </header>
    {account && <nav aria-label={vi ? "Màn hình của con" : "Child screens"} className="v2-navigation eve-nav-6">
      {links.map(({ id, label, icon: Icon }) => <button
        type="button"
        key={id}
        aria-current={screen === id ? "page" : undefined}
        onClick={() => {
          setVoiceError("");
          if (screen !== id) {
            setScreen(id);
          }
          // Speak tab label immediately on 1st tap (never canceled by tab switch!)
          audioManager.speakText(label, "tab", { language, source: `nav_tab_${id}` });
        }}
      >
        <Icon aria-hidden="true" /><span>{label}</span>
      </button>)}
    </nav>}
    <main key={language} id="eve-child-main" tabIndex={-1} className="v2-main v2-child-content">
      {!welcomeDismissed && (
        <div className="eve-welcome-banner" role="region" aria-label={vi ? "Chào mừng đến với EVE" : "Welcome to EVE"}>
          <Sparkles aria-hidden="true" />
          <div>
            <strong>{vi ? "Chào mừng gia đình đến với EVE!" : "Welcome to EVE!"}</strong>
            <p className="v2-note">
              {vi
                ? "Âm thanh phản hồi nhanh ngay từ lần chạm đầu tiên, tách rõ Từ vựng và Mẫu câu, lưu tiến độ học tự động."
                : "Instant first-tap offline voice guidance, separate Vocabulary & Sentence Patterns, and persistent learning progress."}
            </p>
          </div>
          <button type="button" onClick={() => {
            setWelcomeDismissed(true);
            try { localStorage.setItem("eve_welcome_v422", "1"); } catch { /* ignore */ }
          }}>{vi ? "Đã hiểu" : "Got it"}</button>
        </div>
      )}
      {account && authError && <p role="alert" className="v2-message">{authError}</p>}
      {loadError && <p role="status" className="v2-message">{vi ? "Dữ liệu cá nhân chưa kết nối. Con vẫn có thể dùng thẻ mặc định." : "Device data is unavailable. The default cards are still available."}</p>}
      {voiceError && <p role="status" className="v2-message">{voiceError}</p>}
      {screen === "aac" && <AacComposer
        cards={cards}
        topics={state.topics ?? []}
        language={language}
        settings={state.settings}
        aacSettings={state.aacSettings}
        play={play}
        stopVoice={stopVoice}
        audioManager={audioManager}
        signedIn={Boolean(account)}
        day={day}
      />}
      {screen === "lessons" && !gateMode && <DailyLessons
        language={language}
        cards={cards}
        play={play}
        stopVoice={stopVoice}
        audioManager={audioManager}
        onOpenAac={() => { stopVoice(); setScreen("aac"); }}
      />}
      {screen === "chat" && !gateMode && <VoiceChat language={language} session={voiceSession} remember={setVoiceSession}
        speak={(text) => audioManager.speakText(text, "conversation", { force: true })} replay={replay} stopVoice={stopVoice} openBoard={() => {
          setScreen("aac"); requestAnimationFrame(() => document.getElementById("eve-child-main")?.focus());
        }} />}
      {screen === "practice" && !gateMode && <PracticeArea language={language} day={day} cards={cards}
        play={play} stopVoice={stopVoice} audioManager={audioManager} />}
      {screen === "scenario" && !gateMode && <Scenarios language={language} cards={cards} scenarios={state.scenarios}
        scenariosV41={state.scenariosV41} topics={state.topics} play={play} stopVoice={stopVoice} audioManager={audioManager} />}
      {screen === "schedule" && stateDay.current === day && state.weeklyToday?.[language] && <ApprovedDay
        day={state.weeklyToday[language]} language={language} cards={cards} openBoard={() => setScreen("aac")} />}
      {screen === "schedule" && <Today key={day} language={language} cards={cards.filter((card) => card[language] || card.vi)}
        items={stateDay.current === day ? state.schedule : []}
        todayPlan={stateDay.current === day ? state.todayPlan : undefined}
        audioManager={audioManager}
        onMarkPlan={async (item) => {
          await device.markPlanItem(item.id, !item.done);
          await reload();
        }}
        onMark={async (item) => {
          const today = dayKey();
          if (today !== stateDay.current) { await reload(); return; }
          await post("mark", { id: item.id, day: today, done: !item.done });
          await reload();
          if (navigator.onLine) void post("sync").catch(() => undefined);
        }} />}
    </main>
    {showLogoutConfirm && (
      <LogoutConfirmDialog
        vi={vi}
        pendingSync={Boolean(state.pendingSync)}
        busy={logoutBusy}
        onCancel={() => setShowLogoutConfirm(false)}
        onConfirm={() => void executeLogout()}
      />
    )}
    {gateMode && <Gate key={gateMode} language={language} mode={gateMode} shared={gateShared} needsProfile={gateNeedsProfile}
      childName={account?.childName ?? ""} promptNote={gatePromptNote}
      close={() => { setGateMode(undefined); setGatePromptNote(""); }} onSuccess={(granted) => {
        setGateMode(undefined);
        setGatePromptNote("");
        if (granted) { activeToken.current = granted; setToken(granted); }
        else {
          stopVoice();
          setScreen("aac");
          void reload();
        }
      }} />}
  </div>;
}
