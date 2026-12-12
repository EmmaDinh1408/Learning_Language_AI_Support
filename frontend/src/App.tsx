import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Apple,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  CircleUserRound,
  Cloud,
  Coffee,
  Cookie,
  Eraser,
  Eye,
  EyeOff,
  Gamepad2,
  Heart,
  ImagePlus,
  Languages,
  Laugh,
  Leaf,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mic,
  Milk,
  Moon,
  PencilLine,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Square,
  Sparkles,
  Star,
  Sun,
  Trash2,
  UserRound,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "./api";
import type { Account, ApiCard, CreateCardInput, Language, PartnerReply, Preferences, Progress, ScheduleItem } from "./api";
import { encodeMonoWav } from "./audio";
import { cancelSpeech, speakText } from "./speech";

type Screen = "aac" | "eve" | "schedule";
type ParentTab = "overview" | "cards" | "settings";
type CardKind = "pronoun" | "verb" | "noun" | "feeling";
const defaultPreferences: Preferences = {
  grid: "3 × 3",
  showTranslations: true,
  rate: "0.85×",
  sound: true,
};

type AacCard = {
  id: string;
  vi: string;
  en: string;
  translations: ApiCard["translations"];
  kind: CardKind;
  category: string;
  Icon: LucideIcon;
};

const iconByName: Record<string, LucideIcon> = {
  person: UserRound,
  heart: Heart,
  milk: Milk,
  coffee: Coffee,
  apple: Apple,
  laugh: Laugh,
  game: Gamepad2,
  moon: Moon,
  cookie: Cookie,
  leaf: Leaf,
  sun: Sun,
  mic: Mic,
  sparkles: Sparkles,
};

function fromApiCard(card: ApiCard): AacCard {
  return {
    ...card,
    vi: card.translations.vi ?? "",
    en: card.translations.en ?? "",
    Icon: iconByName[card.icon] ?? Sparkles,
  };
}

const kindClass: Record<CardKind, string> = {
  pronoun: "word-pronoun",
  verb: "word-verb",
  noun: "word-noun",
  feeling: "word-feeling",
};

function EveFace({ small = false }: { small?: boolean }) {
  return (
    <div className={small ? "eve-face eve-face-small" : "eve-face"} aria-label="Trợ lý EVE">
      <span className="eve-antenna">
        <Sparkles size={small ? 10 : 15} />
      </span>
      <div className="eve-screen">
        <span className="eve-eye" />
        <span className="eve-eye" />
        <span className="eve-smile" />
      </div>
      {!small && (
        <>
          <span className="eve-ear left" />
          <span className="eve-ear right" />
        </>
      )}
    </div>
  );
}

function Logo() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <EveFace small />
      </div>
      <div>
        <strong>EVE</strong>
        <span>Cùng con cất lời</span>
      </div>
    </div>
  );
}

export function AuthScreen({
  onAuth,
  onGuest,
  language = "vi",
  serverError,
}: {
  onAuth: (user: Account) => void;
  onGuest?: () => void;
  language?: Language;
  serverError?: string;
}) {
  const localize = (vi: string, en: string) => language === "vi" ? vi : en;
  const [tab, setTab] = useState<"login" | "register">("login");
  const [authMode, setAuthMode] = useState<"form" | "forgot" | "recovery">("form");
  const [email, setEmail] = useState("");
  const [recoveryUser, setRecoveryUser] = useState<Account | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const visibleError = busy ? "" : error || serverError;

  useEffect(() => {
    let active = true;
    const processCallback = async (callbackUrl: string) => {
      const pending = window as Window & { __EVE_PENDING_AUTH_CALLBACK__?: string };
      if (pending.__EVE_PENDING_AUTH_CALLBACK__ === callbackUrl) delete pending.__EVE_PENDING_AUTH_CALLBACK__;
      let callback: URL;
      try {
        callback = new URL(callbackUrl);
      } catch {
        setError(localize("Liên kết xác thực không hợp lệ.", "The authentication link is invalid."));
        return;
      }
      if (callback.protocol !== "vn.eve.language:" || callback.host !== "auth" || callback.pathname !== "/callback") return;
      const values = new URLSearchParams(callback.hash.replace(/^#/, ""));
      const query = new URLSearchParams(callback.search);
      const code = values.get("error_code") || query.get("error_code");
      if (code) {
        setAuthMode("form");
        setTab("login");
        setError(localize("Liên kết đã hết hạn hoặc đã được sử dụng. Hãy yêu cầu liên kết mới.", "This link has expired or was already used. Request a new link."));
        return;
      }
      const type = values.get("type") || query.get("type");
      if (type === "signup" || type === "email") {
        const accessToken = values.get("access_token");
        const refreshToken = values.get("refresh_token");
        if (!accessToken || !refreshToken) {
          setError(localize("Không xác thực được liên kết email. Hãy thử đăng nhập hoặc gửi lại email xác minh.", "Could not validate the email link. Try signing in or resend the confirmation email."));
          return;
        }
        setBusy(true);
        setError("");
        try {
          const result = await api.acceptAuthCallback(accessToken, refreshToken, type, language);
          if (active) onAuth(result.user);
        } catch (reason) {
          if (active) setError(reason instanceof Error ? reason.message : localize("Liên kết email không còn hợp lệ.", "The email link is no longer valid."));
        } finally {
          if (active) setBusy(false);
        }
        return;
      }
      if (type !== "recovery") {
        setError(localize("Liên kết không đúng loại hoặc không còn hợp lệ.", "This link is invalid or has expired."));
        return;
      }
      const accessToken = values.get("access_token");
      const refreshToken = values.get("refresh_token");
      if (!accessToken || !refreshToken) {
        setError(localize("Liên kết khôi phục không hợp lệ. Hãy gửi yêu cầu mới.", "The recovery link is invalid. Request a new one."));
        return;
      }
      setBusy(true);
      setError("");
      try {
        const result = await api.acceptRecoverySession(accessToken, refreshToken, language);
        if (active) {
          setRecoveryUser(result.user);
          setEmail(result.user.email);
          setAuthMode("recovery");
          setNotice("");
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : localize("Liên kết khôi phục không còn hợp lệ.", "The recovery link is no longer valid."));
      } finally {
        if (active) setBusy(false);
      }
    };
    const onCallback = (event: Event) => {
      const url = (event as CustomEvent<{ url?: string }>).detail?.url;
      if (url) void processCallback(url);
    };
    document.addEventListener("eve-auth-callback", onCallback);
    const pending = window as Window & { __EVE_PENDING_AUTH_CALLBACK__?: string };
    if (pending.__EVE_PENDING_AUTH_CALLBACK__) void processCallback(pending.__EVE_PENDING_AUTH_CALLBACK__);
    return () => {
      active = false;
      document.removeEventListener("eve-auth-callback", onCallback);
    };
  }, [language]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (authMode === "forgot") {
        const result = await api.requestPasswordReset(email.trim(), language);
        setNotice(result.message);
        setAuthMode("form");
        return;
      }
      if (authMode === "recovery") {
        const newPassword = String(form.get("newPassword"));
        if (newPassword !== form.get("confirmPassword")) {
          setError(localize("Mật khẩu xác nhận chưa khớp.", "The passwords do not match."));
          return;
        }
        await api.completePasswordRecovery(newPassword, language);
        setRecoveryUser(null);
        setAuthMode("form");
        setTab("login");
        setNotice(localize("Đã cập nhật mật khẩu. Hãy đăng nhập bằng mật khẩu mới.", "Password updated. Sign in with your new password."));
        return;
      }
      const result = tab === "login"
        ? await api.login(email.trim(), String(form.get("password")), language)
        : await api.register(
            String(form.get("name")), email.trim(), String(form.get("password")),
            String(form.get("childName")), language,
          );
      onAuth(result.user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : localize("Không thể kết nối máy chủ EVE.", "Could not connect to EVE."));
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    if (!email.trim()) {
      setError(localize("Nhập email trước khi gửi lại liên kết xác minh.", "Enter your email before resending the confirmation link."));
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.resendConfirmation(email.trim(), language);
      setNotice(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : localize("Chưa gửi được email. Hãy thử lại sau.", "Could not send the email. Try again later."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-story">
        <Logo />
        <div className="story-copy">
          <span className="eyebrow">
            <ShieldCheck size={16} /> {localize("Không gian an toàn giác quan", "A sensory-friendly space")}
          </span>
          <h1>
            {localize("Mỗi lời nói nhỏ,", "Every little word,")}
            <br />
            <em>{localize("một bước tiến lớn.", "a step forward.")}</em>
          </h1>
          <p>
            {localize("EVE giúp trẻ bày tỏ nhu cầu, luyện nói và tự tin giao tiếp theo nhịp riêng của mình.", "EVE helps children express their needs and practice speaking at their own pace.")}
          </p>
          <div className="story-points">
            <div>
              <span>
                <Waves />
              </span>
              <p>
                <b>{localize("Dịu nhẹ & tập trung", "Calm and focused")}</b>
                <small>{localize("Màu pastel, không âm thanh đột ngột", "Soft colors and gentle sounds")}</small>
              </p>
            </div>
            <div>
              <span>
                <Cloud />
              </span>
              <p>
                <b>{localize("Luôn sẵn sàng", "Available offline")}</b>
                <small>{localize("Lưu trên máy, không cần AI đám mây", "Practice with materials saved on this device")}</small>
              </p>
            </div>
            <div>
              <span>
                <ShieldCheck />
              </span>
              <p>
                <b>{localize("An toàn cho trẻ", "Child safety")}</b>
                <small>{localize("Nội dung AI có kiểm soát và bảo vệ dữ liệu", "AI safety checks and data protection")}</small>
              </p>
            </div>
          </div>
        </div>
        <div className="auth-eve">
          <div className="speech-mini">{localize("Chào bạn, mình là EVE!", "Hi, I’m EVE!")}</div>
          <EveFace />
          <span className="orbit one">
            <Star />
          </span>
          <span className="orbit two">
            <Heart />
          </span>
        </div>
        <span className="auth-note">{localize("Hỗ trợ con giao tiếp theo nhịp riêng", "Communication at your child’s pace")}</span>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="mobile-logo">
            <Logo />
          </div>
          <div className="auth-heading">
            <span className="hello-icon"><Leaf /></span>
            <h2>{authMode === "forgot"
              ? localize("Quên mật khẩu?", "Forgot password?")
              : authMode === "recovery"
                ? localize("Đặt mật khẩu mới", "Set a new password")
                : tab === "login" ? localize("Chào mừng trở lại", "Welcome back") : localize("Bắt đầu cùng EVE", "Get started with EVE")}</h2>
            <p>{authMode === "forgot"
              ? localize("Nhập email tài khoản để nhận liên kết khôi phục.", "Enter your account email to receive a recovery link.")
              : authMode === "recovery"
                ? localize("Tạo mật khẩu mới cho tài khoản Cloud của bạn.", "Choose a new password for your Cloud account.")
                : tab === "login"
                  ? localize("Đăng nhập để tiếp tục hành trình của con.", "Sign in to continue learning.")
                  : localize("Tạo tài khoản phụ huynh trong một phút.", "Create a parent account.")}</p>
          </div>
          {authMode === "form" ? (
            <div className="auth-tabs">
              <button type="button" className={tab === "login" ? "active" : ""} onClick={() => { setTab("login"); setError(""); setNotice(""); }}>
                {localize("Đăng nhập", "Sign in")}
              </button>
              <button type="button" className={tab === "register" ? "active" : ""} onClick={() => { setTab("register"); setError(""); setNotice(""); }}>
                {localize("Đăng ký", "Register")}
              </button>
            </div>
          ) : (
            <button type="button" className="quiet-button" onClick={() => { setAuthMode("form"); setError(""); setNotice(""); }}>
              <ArrowLeft /> {localize("Quay lại đăng nhập", "Back to sign in")}
            </button>
          )}
          <form onSubmit={submit} className="auth-form">
            {authMode === "form" && tab === "register" && (
              <label>
                <span>{localize("Họ và tên phụ huynh", "Parent’s name")}</span>
                <div className="input-wrap"><UserRound /><input name="name" required maxLength={80} placeholder={localize("Ví dụ: Minh Anh", "E.g. Alex")} /></div>
              </label>
            )}
            {authMode === "form" && tab === "register" && (
              <label>
                <span>{localize("Tên gọi của bé", "Child’s nickname")}</span>
                <div className="input-wrap"><UserRound /><input name="childName" required maxLength={40} placeholder={localize("Ví dụ: Bé Bơ", "E.g. Sam")} /></div>
              </label>
            )}
            {(authMode === "form" || authMode === "forgot") && (
              <label>
                <span>Email</span>
                <div className="input-wrap">
                  <CircleUserRound />
                  <input type="email" name="email" required maxLength={254} placeholder="ten@email.com" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
                </div>
              </label>
            )}
            {authMode === "form" && (
              <label>
                <span>{localize("Mật khẩu", "Password")}</span>
                <div className="input-wrap">
                  <LockKeyhole />
                  <input type={showPassword ? "text" : "password"} name="password" required minLength={tab === "register" ? 8 : 1} maxLength={200} placeholder={tab === "register" ? localize("Tối thiểu 8 ký tự", "At least 8 characters") : localize("Nhập mật khẩu", "Enter password")} autoComplete={tab === "register" ? "new-password" : "current-password"} />
                  <button type="button" className="peek" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? localize("Ẩn mật khẩu", "Hide password") : localize("Hiện mật khẩu", "Show password")}>
                    {showPassword ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </label>
            )}
            {authMode === "recovery" && <>
              <label>
                <span>{localize("Mật khẩu mới", "New password")}</span>
                <div className="input-wrap"><LockKeyhole /><input type="password" name="newPassword" required minLength={8} maxLength={200} autoComplete="new-password" /></div>
              </label>
              <label>
                <span>{localize("Xác nhận mật khẩu mới", "Confirm new password")}</span>
                <div className="input-wrap"><LockKeyhole /><input type="password" name="confirmPassword" required minLength={8} maxLength={200} autoComplete="new-password" /></div>
              </label>
            </>}
            {visibleError && <p className="error-note" role="alert">{visibleError}</p>}
            {notice && <p className="success-note" role="status">{notice}</p>}
            <button className="primary auth-submit" type="submit" disabled={busy || (authMode === "recovery" && !recoveryUser)}>
              {busy ? localize("Đang xử lý…", "Please wait…") : authMode === "forgot"
                ? localize("Gửi liên kết khôi phục", "Send recovery link")
                : authMode === "recovery" ? localize("Cập nhật mật khẩu", "Update password")
                  : tab === "login" ? localize("Đăng nhập", "Sign in") : localize("Tạo tài khoản", "Create account")}
            </button>
            {authMode === "form" && tab === "login" && <>
              <button type="button" className="quiet-button" onClick={() => { setAuthMode("forgot"); setError(""); setNotice(""); }}>
                {localize("Quên mật khẩu?", "Forgot password?")}
              </button>
              <button type="button" className="quiet-button" onClick={resendConfirmation} disabled={busy}>
                {localize("Gửi lại email xác minh", "Resend confirmation email")}
              </button>
            </>}
            {authMode === "form" && tab === "register" && <button type="button" className="quiet-button" onClick={resendConfirmation} disabled={busy}>
              {localize("Gửi lại email xác minh", "Resend confirmation email")}
            </button>}
            {authMode === "form" && onGuest && <button className="primary auth-submit" type="button" onClick={onGuest} disabled={busy}>
              {localize("Tiếp tục mà không dùng tài khoản", "Continue without an account")}
            </button>}
            {authMode === "form" && <p className="terms">
              {localize("Dữ liệu được lưu trên máy này. Không gửi âm thanh của bé đến dịch vụ bên ngoài.", "Learning data is saved on this device. Microphone audio stays on the device.")}
            </p>}
          </form>
        </div>
      </section>
    </main>
  );
}

function ChildHeader({
  onParent,
  lang,
  setLang,
  childName,
}: {
  onParent: () => void;
  lang: Language;
  setLang: (language: Language) => void;
  childName: string;
}) {
  return (
    <header className="child-header">
      <Logo />
      <div className="child-profile">
        <span className="profile-avatar">{childName.slice(0, 1).toUpperCase()}</span>
        <p>
          <small>{lang === "vi" ? "Xin chào," : "Hello,"}</small>
          <b>{childName}</b>
        </p>
        <ChevronDown size={18} />
      </div>
      <div className="header-actions">
        <div className="lang-toggle" aria-label="Chọn ngôn ngữ">
          <button className={lang === "vi" ? "active" : ""} onClick={() => setLang("vi")}>
            VI
          </button>
          <button className={lang === "en" ? "active" : ""} onClick={() => setLang("en")}>
            EN
          </button>
        </div>
        <button
          className="parent-entry"
          onClick={onParent}
          aria-label={lang === "vi" ? "Mở góc phụ huynh" : "Open parent area"}
        >
          <LockKeyhole />
          <span>{lang === "vi" ? "Góc phụ huynh" : "Parent area"}</span>
        </button>
      </div>
    </header>
  );
}

function AacScreen({
  lang,
  cards,
  childName,
  onCardUsed,
  preferences,
}: {
  lang: Language;
  cards: AacCard[];
  childName: string;
  onCardUsed: () => void;
  preferences: Preferences;
}) {
  const [category, setCategory] = useState("Tất cả");
  const [sentence, setSentence] = useState<AacCard[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const speechRequestRef = useRef(0);
  const categories = ["Tất cả", ...new Set(cards.map((card) => card.category))];
  const categoryLabel = (value: string) => {
    if (lang === "vi") {
      return (
        {
          "Cần thiết": "Con cần",
          "Ăn uống": "Ăn, uống",
          "Cảm xúc": "Con cảm thấy",
          "Hành động": "Con muốn làm",
          "Thẻ của bé": "Của con",
        }[value] ?? value
      );
    }
    return (
      {
        "Tất cả": "All",
        "Cần thiết": "I need",
        "Ăn uống": "Eat, drink",
        "Cảm xúc": "I feel",
        "Hành động": "Let's do",
        "Thẻ của bé": "My cards",
      }[value] ?? value
    );
  };
  const categoryPrompt = (value: string) => {
    const prompts: Record<string, Record<Language, string>> = {
      "Tất cả": { vi: "Các thẻ giao tiếp", en: "Communication cards" },
      "Cần thiết": { vi: "Con cần gì?", en: "What do you need?" },
      "Ăn uống": { vi: "Con muốn ăn hay uống gì?", en: "What would you like to eat or drink?" },
      "Cảm xúc": { vi: "Con đang cảm thấy thế nào?", en: "How are you feeling?" },
      "Hành động": { vi: "Con muốn làm gì?", en: "What would you like to do?" },
      "Thẻ của bé": { vi: `Thẻ của ${childName}`, en: `${childName}'s cards` },
    };
    return prompts[value]?.[lang] ?? categoryLabel(value);
  };

  const visibleCards =
    category === "Tất cả"
      ? cards
      : cards.filter((card) => card.category === category);
  const label = (card: AacCard) => card.translations[lang] ?? (lang === "vi" ? card.vi : card.en);

  const speak = (text: string) => {
    if (!preferences.sound) return;
    const requestId = ++speechRequestRef.current;
    setSpeechError("");
    setSpeaking(true);
    void speakText(text, lang, Number(preferences.rate.replace("×", "")))
      .then(() => {
        if (speechRequestRef.current === requestId) setSpeaking(false);
      })
      .catch((reason: unknown) => {
        if (speechRequestRef.current === requestId) {
          setSpeaking(false);
          setSpeechError(reason instanceof Error ? reason.message : "EVE chưa đọc được câu này.");
        }
      });
  };

  useEffect(() => () => cancelSpeech(), []);

  const addCard = (card: AacCard) => {
    if (sentence.length >= 5) return;
    speak(label(card));
    setSentence((current) => [...current, card]);
    onCardUsed();
  };

  return (
    <div className="child-content">
      <section className="welcome-row">
        <div>
          <span className="section-kicker">{lang === "vi" ? "Bảng giao tiếp của con" : "Your communication board"}</span>
          <h1>{lang === "vi" ? "Hôm nay con muốn nói gì?" : "What would you like to say?"}</h1>
        </div>
        <span className="offline-pill">
          <Cloud size={16} /> {lang === "vi" ? "Dữ liệu lưu trên máy" : "Saved on this device"}
        </span>
      </section>

      <section className="sentence-builder" aria-label="Thanh ghép câu">
        <div className="sentence-top">
          <span>
            <Sparkles size={18} /> {lang === "vi" ? "Câu của con" : "My sentence"}
          </span>
          <small>{sentence.length}/5 {lang === "vi" ? "thẻ" : "cards"}</small>
        </div>
        <div className="sentence-content">
          <div className="sentence-cards">
            {sentence.length === 0 && (
              <span className="empty-sentence">{lang === "vi" ? "Chạm vào các thẻ bên dưới để ghép câu…" : "Tap cards below to make a sentence…"}</span>
            )}
            {sentence.map((card, index) => {
              const Icon = card.Icon;
              return (
                <div className={`mini-word ${kindClass[card.kind]}`} key={`${card.id}-${index}`}>
                  <Icon />
                  <b>{label(card)}</b>
                </div>
              );
            })}
          </div>
          <div className="sentence-actions">
            <button
              className={`speak-all ${speaking ? "is-speaking" : ""}`}
              onClick={() => speak(sentence.map(label).join(" "))}
              disabled={!sentence.length}
            >
              <Volume2 />
              <span>{speaking ? (lang === "vi" ? "Đang đọc…" : "Speaking…") : lang === "vi" ? "Phát cả câu" : "Speak sentence"}</span>
            </button>
            <button
              className="erase"
              aria-label={lang === "vi" ? "Xóa thẻ cuối" : "Remove last card"}
              disabled={!sentence.length}
              onClick={() => setSentence((current) => current.slice(0, -1))}
            >
              <Eraser />
            </button>
          </div>
        </div>
      </section>
      {speechError && <p className="speech-error" role="status">{speechError}</p>}

      <nav className="category-strip" aria-label={lang === "vi" ? "Danh mục thẻ" : "Card categories"}>
        {categories.map((item) => (
          <button
            key={item}
            className={category === item ? "active" : ""}
            onClick={() => {
              setCategory(item);
              speak(categoryPrompt(item));
            }}
            aria-label={categoryPrompt(item)}
            aria-pressed={category === item}
          >
            {item === "Tất cả" && <Sparkles />}
            {item === "Cần thiết" && <Heart />}
            {item === "Ăn uống" && <Apple />}
            {item === "Cảm xúc" && <Laugh />}
            {item === "Hành động" && <Gamepad2 />}
            {item === "Thẻ của bé" && <Star />}
            {categoryLabel(item)}
            <Volume2 className="category-sound-icon" aria-hidden="true" />
          </button>
        ))}
      </nav>

      {visibleCards.length ? (
        <section
          className="aac-grid"
          style={{ gridTemplateColumns: `repeat(${preferences.grid === "2 × 2" ? 2 : 3}, minmax(0, 1fr))` }}
        >
          {visibleCards.map((card) => {
            const Icon = card.Icon;
            return (
              <button
                className={`aac-card ${kindClass[card.kind]}`}
                key={card.id}
                onClick={() => addCard(card)}
              >
                <span className="card-art">
                  <Icon strokeWidth={1.7} />
                </span>
                <span className="card-label">
                  <b>{label(card)}</b>
                  {preferences.showTranslations && <small>{lang === "vi" ? card.en : card.vi}</small>}
                </span>
                <span className="sound-dot">
                  <Volume2 />
                </span>
              </button>
            );
          })}
        </section>
      ) : (
        <div className="empty-custom">
          <ImagePlus />
          <h3>
            {category === "Thẻ của bé"
              ? lang === "vi"
                ? `Chưa có thẻ riêng cho ${childName}`
                : `No personal cards for ${childName} yet`
              : lang === "vi"
                ? "Chưa có thẻ trong danh mục này"
                : "No cards in this category"}
          </h3>
          <p>
            {category === "Thẻ của bé"
              ? lang === "vi"
                ? "Phụ huynh có thể tạo thẻ mới trong Góc phụ huynh."
                : "A parent can add personal cards in the parent area."
              : lang === "vi"
                ? "Hãy chọn một danh mục khác nhé."
                : "Try choosing another category."}
          </p>
        </div>
      )}
    </div>
  );
}

function SpeechScreen({ lang, preferences }: { lang: Language; preferences: Preferences }) {
  const [mode, setMode] = useState<"chat" | "practice">("chat");
  const [response, setResponse] = useState<PartnerReply | null>(null);
  const [pending, setPending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [requestingMic, setRequestingMic] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState("");
  const [lastPhrase, setLastPhrase] = useState("");
  const recorderRef = useRef<{
    stream: MediaStream;
    context: AudioContext;
    source: MediaStreamAudioSourceNode;
    processor: ScriptProcessorNode;
    silentOutput: GainNode;
    chunks: Float32Array[];
    frameCount: number;
    timeoutId: number;
  } | null>(null);
  const starters =
    lang === "vi"
      ? mode === "chat"
        ? ["Con vui", "Con muốn chơi", "Con muốn nghỉ"]
        : ["Con muốn uống sữa", "Con muốn ăn táo", "Con muốn nghỉ"]
      : mode === "chat"
        ? ["I feel happy", "I want to play", "I want to rest"]
        : ["I want milk", "I want an apple", "I want to rest"];
  const suggestions = response?.suggestions ?? starters;
  const replyText =
    response?.text ??
    (lang === "vi" ? "Chào con! Hôm nay con cảm thấy thế nào?" : "Hi! How are you feeling today?");

  const speak = (text: string) => {
    if (!preferences.sound) return;
    setError("");
    void speakText(text, lang, Number(preferences.rate.replace("×", ""))).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Không thể phát giọng đọc.");
    });
  };

  useEffect(() => {
    if (!preferences.sound) return;
    const greeting =
      lang === "vi" ? "Chào con! Hôm nay con muốn làm gì?" : "Hi! What would you like to do today?";
    void speakText(greeting, lang, Number(preferences.rate.replace("×", ""))).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Không thể phát giọng đọc.");
    });
    return () => cancelSpeech();
  }, [lang, preferences.rate, preferences.sound]);

  const stopRecording = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;
    window.clearTimeout(recorder.timeoutId);
    recorder.processor.onaudioprocess = null;
    recorder.stream.getTracks().forEach((track) => track.stop());
    recorder.source.disconnect();
    recorder.processor.disconnect();
    recorder.silentOutput.disconnect();
    await recorder.context.close();
    setRecording(false);

    if (recorder.frameCount < recorder.context.sampleRate * 0.3) {
      setError(lang === "vi" ? "Con thử nói thêm một chút nhé." : "Try speaking a little longer.");
      return;
    }

    setTranscribing(true);
    setError("");
    try {
      const audio = encodeMonoWav(recorder.chunks, recorder.context.sampleRate);
      const transcript = await api.transcribeSpeech(audio, lang);
      if (!transcript.text.trim()) {
        setError(lang === "vi" ? "EVE chưa nghe rõ. Con thử nói lại nhé." : "EVE didn't catch that. Try again.");
        return;
      }
      await respond(transcript.text);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể nhận dạng giọng nói trên máy này.");
    } finally {
      setTranscribing(false);
    }
  };

  const startRecording = async () => {
    if (requestingMic) return;
    if (!navigator.mediaDevices?.getUserMedia || !("AudioContext" in window)) {
      setError(
        lang === "vi"
          ? "Thiết bị hoặc trình duyệt này chưa hỗ trợ micro."
          : "This device or browser does not support microphone access.",
      );
      return;
    }

    setError("");
    setResponse(null);
    setLastPhrase("");
    setRequestingMic(true);
    let acquiredStream: MediaStream | null = null;
    let acquiredContext: AudioContext | null = null;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      acquiredContext = new AudioContext();
      const stream = acquiredStream;
      const context = acquiredContext;
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      const silentOutput = context.createGain();
      const chunks: Float32Array[] = [];
      let frameCount = 0;
      const maxFrames = context.sampleRate * 8;
      silentOutput.gain.value = 0;

      const recorder = {
        stream,
        context,
        source,
        processor,
        silentOutput,
        chunks,
        frameCount,
        timeoutId: 0,
      };
      processor.onaudioprocess = (event) => {
        const remaining = maxFrames - recorder.frameCount;
        if (remaining <= 0) {
          void stopRecording();
          return;
        }
        const input = event.inputBuffer.getChannelData(0);
        const chunk = input.slice(0, Math.min(input.length, remaining));
        recorder.chunks.push(chunk);
        recorder.frameCount += chunk.length;
        if (recorder.frameCount >= maxFrames) void stopRecording();
      };
      source.connect(processor);
      processor.connect(silentOutput);
      silentOutput.connect(context.destination);
      recorder.timeoutId = window.setTimeout(() => void stopRecording(), 8_000);
      recorderRef.current = recorder;
      setRecording(true);
    } catch (reason) {
      acquiredStream?.getTracks().forEach((track) => track.stop());
      if (acquiredContext && acquiredContext.state !== "closed") {
        await acquiredContext.close();
      }
      if (reason instanceof Error && reason.name === "NotAllowedError") {
        setError(lang === "vi" ? "Hãy cho phép dùng micro để nói với EVE nhé." : "Allow microphone access to talk with EVE.");
      } else {
        setError(reason instanceof Error ? reason.message : "Không thể mở micro trên thiết bị này.");
      }
    } finally {
      setRequestingMic(false);
    }
  };

  useEffect(
    () => () => {
      const recorder = recorderRef.current;
      if (recorder) {
        window.clearTimeout(recorder.timeoutId);
        recorder.processor.onaudioprocess = null;
        recorder.stream.getTracks().forEach((track) => track.stop());
        recorder.source.disconnect();
        recorder.processor.disconnect();
        recorder.silentOutput.disconnect();
        void recorder.context.close();
        recorderRef.current = null;
      }
    },
    [],
  );

  const respond = async (phrase: string) => {
    setPending(true);
    setError("");
    setLastPhrase(phrase);
    try {
      const result = await api.partnerReply(phrase, lang);
      setResponse(result);
      speak(result.text);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể kết nối EVE.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="eve-page child-content">
      <section className="eve-toolbar">
        <div>
          <span className="section-kicker">{lang === "vi" ? "Bạn đồng hành tại máy" : "On-device practice partner"}</span>
          <h1>{lang === "vi" ? "Cùng EVE tập nói" : "Practice with EVE"}</h1>
        </div>
        <div className="mode-toggle">
          <button className={mode === "chat" ? "active" : ""} onClick={() => { setMode("chat"); setResponse(null); }}>
            <Sparkles /> {lang === "vi" ? "Hội thoại" : "Chat"}
          </button>
          <button
            className={mode === "practice" ? "active" : ""}
            onClick={() => { setMode("practice"); setResponse(null); }}
          >
            <Mic /> {lang === "vi" ? "Luyện câu" : "Practice"}
          </button>
        </div>
      </section>
      <section className="eve-stage">
        <div className="safety-label">
          <ShieldCheck /> {lang === "vi" ? "Câu ngắn, lựa chọn rõ ràng" : "Short phrases and clear choices"}
        </div>
        <div className="speech-bubble" aria-live="polite">
          <button onClick={() => speak(replyText)} aria-label={lang === "vi" ? "Nghe EVE nói" : "Hear EVE speak"}>
            <Volume2 />
          </button>
          <p>{replyText}</p>
          <small>{lang === "vi" ? "Chạm loa để nghe lại chậm" : "Tap the speaker to hear it again"}</small>
          {response && (
            <small role="status">
              {response.provider === "qwen"
                ? lang === "vi"
                  ? "Qwen chạy cục bộ"
                  : "Qwen running locally"
                : lang === "vi"
                  ? "Phản hồi ngoại tuyến"
                  : "Offline response"}
            </small>
          )}
          {response?.notice && <small role="status">{response.notice}</small>}
        </div>
        <div className="eve-character">
          <EveFace />
          <div className="eve-body">
            <span />
            <span />
          </div>
        </div>
        {lastPhrase && <p className="eve-status">{lang === "vi" ? `Con chọn: “${lastPhrase}”` : `You chose: “${lastPhrase}”`}</p>}
        {!lastPhrase && <p className="eve-status">{lang === "vi" ? "Con hãy chạm vào một câu gợi ý nhé" : "Tap a suggested phrase to begin"}</p>}
        {error && <p className="error-note" role="alert">{error}</p>}
      </section>
      <div className="record-zone voice-zone">
        <span className="record-hint" role="status">
          {recording
            ? lang === "vi"
              ? "Con nói xong thì chạm micro lần nữa"
              : "Tap the microphone again when you finish"
            : requestingMic
              ? lang === "vi"
                ? "Đang mở micro…"
                : "Starting microphone…"
              : transcribing || pending
              ? lang === "vi"
                ? "EVE đang lắng nghe…"
                : "EVE is listening…"
              : lang === "vi"
                ? "Chạm micro và nói với EVE"
                : "Tap the microphone and talk to EVE"}
        </span>
        <button
          className={`record-button ${recording ? "recording" : ""}`}
          onClick={() => (recording ? void stopRecording() : void startRecording())}
          disabled={pending || transcribing || requestingMic}
          aria-label={recording ? (lang === "vi" ? "Gửi câu nói" : "Send spoken message") : (lang === "vi" ? "Bắt đầu nói" : "Start speaking")}
          aria-pressed={recording}
        >
          {recording ? <Square /> : requestingMic || transcribing || pending ? <LoaderCircle className="voice-spinner" /> : <Mic />}
        </button>
        <small className="voice-privacy">
          {lang === "vi" ? "Giọng nói xử lý trên máy, không lưu âm thanh" : "Voice is processed locally; audio is not stored"}
        </small>
        <button
          className="retry-button"
          onClick={() => { setResponse(null); setLastPhrase(""); setError(""); }}
          aria-label={lang === "vi" ? "Bắt đầu lại" : "Start over"}
          disabled={recording || requestingMic || transcribing || pending}
        >
          <RotateCcw />
        </button>
      </div>
      <section className="scaffolding">
        <div className="scaffold-title">
          <div>
            <span>{lang === "vi" ? "Con có thể chọn một câu" : "Choose a phrase"}</span>
            <small>{lang === "vi" ? "Nếu con chưa muốn nói, hãy chạm vào một câu" : "Tap a phrase if you don't want to speak"}</small>
          </div>
          <span className="step-pill">{lang === "vi" ? "Gợi ý cho con" : "Suggestions"}</span>
        </div>
        <div className="suggestion-grid">
          {suggestions.map((text, index) => {
            const Icon = [Laugh, Gamepad2, Leaf][index % 3];
            const kind = index === 0 ? "feeling" : index === 2 ? "noun" : "verb";
            return (
            <button className={`suggestion-card ${kindClass[kind]}`} key={text} onClick={() => respond(text)} disabled={pending}>
              <Icon />
              <b>{text}</b>
              <Volume2 />
            </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function ScheduleScreen({ lang, childName }: { lang: Language; childName: string }) {
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.schedule()
      .then(({ items: loadedItems }) => setItems(loadedItems))
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Không thể tải lịch trình."),
      )
      .finally(() => setLoading(false));
  }, []);

  const toggleDone = async (item: ScheduleItem) => {
    setError("");
    try {
      await api.completeSchedule(item.id, !item.done);
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, done: !item.done } : entry)),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể lưu thay đổi lịch trình.");
    }
  };
  const completed = items.filter((item) => item.done).length;
  const title = (item: ScheduleItem) => (lang === "vi" ? item.vi : item.en);

  return (
    <div className="child-content schedule-page">
      <section className="welcome-row">
        <div>
          <span className="section-kicker">{lang === "vi" ? "Lịch trình trực quan" : "Visual schedule"}</span>
          <h1>{lang === "vi" ? `Một ngày của ${childName}` : `${childName}'s day`}</h1>
        </div>
        <span className="date-pill">
          <Sun /> {new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
        </span>
      </section>
      <div className="schedule-progress">
        <div>
          <span>{lang === "vi" ? "Các hoạt động của con" : "Your activities"}</span>
          <b>{lang === "vi" ? `${completed} trên ${items.length} hoạt động` : `${completed} of ${items.length} activities`}</b>
        </div>
        <div className="progress-track">
          <span style={{ width: `${items.length ? (completed / items.length) * 100 : 0}%` }} />
        </div>
      </div>
      {error && <p className="error-note" role="alert">{error}</p>}
      <section className="schedule-list">
        {loading ? (
          <p role="status">{lang === "vi" ? "Đang tải lịch của con…" : "Loading your schedule…"}</p>
        ) : items.map((item) => {
          const Icon = iconByName[item.icon] ?? Sparkles;
          return (
            <button
              key={item.id}
              className={`schedule-item ${item.done ? "done" : ""}`}
              onClick={() => void toggleDone(item)}
            >
              <time>{item.time}</time>
              <span className={`schedule-icon ${item.color}`}>
                <Icon />
              </span>
              <div>
                <b>{title(item)}</b>
                <small>{item.done ? (lang === "vi" ? "Đã hoàn thành" : "Completed") : lang === "vi" ? "Sắp tới" : "Up next"}</small>
              </div>
              <span className="done-check">{item.done && <Check />}</span>
            </button>
          );
        })}
      </section>
      <div className="gentle-note">
        <Leaf />
        <p>
          <b>{lang === "vi" ? "Con đang làm rất tốt" : "You are doing great"}</b>
          <span>{lang === "vi" ? "Hoàn thành từng việc theo nhịp của con nhé." : "Take each activity at your own pace."}</span>
        </p>
      </div>
    </div>
  );
}

function BottomNav({
  screen,
  setScreen,
  lang,
}: {
  screen: Screen;
  setScreen: (screen: Screen) => void;
  lang: Language;
}) {
  const nav: { key: Screen; label: string; Icon: LucideIcon }[] = [
    { key: "aac", label: lang === "vi" ? "Bảng giao tiếp" : "Communication", Icon: BookOpen },
    { key: "eve", label: lang === "vi" ? "Nói cùng EVE" : "Talk with EVE", Icon: Mic },
    { key: "schedule", label: lang === "vi" ? "Lịch của con" : "My schedule", Icon: Sun },
  ];
  return (
    <nav className="bottom-nav">
      {nav.map(({ key, label, Icon }) => (
        <button key={key} className={screen === key ? "active" : ""} onClick={() => setScreen(key)}>
          <Icon />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

function ParentGate({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.verifyPassword(password);
      onSuccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Mật khẩu chưa đúng.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-layer">
      <div className="gate-modal" role="dialog" aria-modal="true">
        <button className="modal-close" onClick={onClose} aria-label="Đóng">
          <X />
        </button>
        <span className="gate-icon">
          <LockKeyhole />
        </span>
        <span className="section-kicker">Cổng dành cho người lớn</span>
        <h2>Góc phụ huynh</h2>
        <p>Nhập lại mật khẩu phụ huynh để tiếp tục.</p>
        <form onSubmit={submit}>
          <input
            autoFocus
            type="password"
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-label="Mật khẩu phụ huynh"
          />
          {error && <span className="error-note" role="alert">{error}</span>}
          <button className="primary gate-submit" type="submit" disabled={busy}>
            {busy ? "Đang xác nhận…" : "Xác nhận & tiếp tục"}
          </button>
        </form>
        <button className="quiet-button" onClick={onClose}>
          <ArrowLeft /> Quay lại chế độ của con
        </button>
      </div>
    </div>
  );
}

function AddCardModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (card: CreateCardInput) => Promise<void>;
}) {
  const [saved, setSaved] = useState(false);
  const [vi, setVi] = useState("");
  const [en, setEn] = useState("");
  const [kind, setKind] = useState<CardKind>("noun");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave({ translations: { vi, en }, kind, category: "Thẻ của bé", icon: "sparkles" });
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể lưu thẻ.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-layer">
      <div className="add-card-modal" role="dialog" aria-modal="true" aria-labelledby="new-card-title">
        <header>
          <div>
            <span className="section-kicker">Cá nhân hóa bảng AAC</span>
            <h2 id="new-card-title">Tạo thẻ mới cho con</h2>
          </div>
          <button className="modal-close inline" onClick={onClose} aria-label="Đóng biểu mẫu">
            <X />
          </button>
        </header>
        {saved ? (
          <div className="save-success">
            <span>
              <Check />
            </span>
            <h3>Đã thêm thẻ mới</h3>
            <p>Thẻ “{vi} / {en}” đã được lưu vào bảng giao tiếp.</p>
            <button className="primary" onClick={onClose}>
              Hoàn tất
            </button>
          </div>
        ) : (
          <form className="card-form-layout" onSubmit={save}>
            <div>
              <span className="field-title">Xem trước thẻ</span>
              <div className={`upload-box ${kindClass[kind]}`}>
                <Sparkles />
                <b>{vi || "Tiếng Việt"} / {en || "English"}</b>
                <small>Thẻ chữ lưu trên thiết bị này</small>
              </div>
            </div>
            <div className="new-card-fields">
              <span className="field-title">Tên và phân loại</span>
              <label>
                <span>Tên tiếng Việt</span>
                <input value={vi} onChange={(event) => setVi(event.target.value)} required maxLength={80} />
              </label>
              <label>
                <span>Tên tiếng Anh</span>
                <input value={en} onChange={(event) => setEn(event.target.value)} required maxLength={80} />
              </label>
              <fieldset>
                <legend>Loại từ theo Fitzgerald Key</legend>
                <label className="radio-card word-noun">
                  <input type="radio" name="kind" checked={kind === "noun"} onChange={() => setKind("noun")} />
                  <span />
                  <b>Danh từ</b>
                  <small>Người, món ăn, đồ vật</small>
                </label>
                <label className="radio-card word-verb">
                  <input type="radio" name="kind" checked={kind === "verb"} onChange={() => setKind("verb")} />
                  <span />
                  <b>Động từ</b>
                  <small>Hành động</small>
                </label>
                <label className="radio-card word-feeling">
                  <input type="radio" name="kind" checked={kind === "feeling"} onChange={() => setKind("feeling")} />
                  <span />
                  <b>Cảm xúc</b>
                  <small>Trạng thái</small>
                </label>
              </fieldset>
              {error && <p className="error-note" role="alert">{error}</p>}
              <button className="primary save-card" type="submit" disabled={saving}>
                <Check /> {saving ? "Đang lưu…" : "Lưu vào bảng của con"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ParentDashboard({
  onChild,
  onLogout,
  user,
  cards,
  progress,
  preferences,
  updatePreferences,
  onCreateCard,
  onDeleteCard,
  appError,
}: {
  onChild: () => void;
  onLogout: () => void;
  user: Account;
  cards: AacCard[];
  progress: Progress | null;
  preferences: Preferences;
  updatePreferences: (update: Partial<Preferences>) => void;
  onCreateCard: (card: CreateCardInput) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  appError: string;
}) {
  const [tab, setTab] = useState<ParentTab>("overview");
  const [addCard, setAddCard] = useState(false);
  const [search, setSearch] = useState("");
  const [parentError, setParentError] = useState("");
  const { grid, rate, sound, showTranslations } = preferences;

  const content = useMemo(() => {
    if (tab === "cards")
      return (
        <div className="parent-inner cards-manager">
          <div className="parent-title">
            <div>
              <span className="section-kicker">Thư viện cá nhân</span>
              <h1>Thẻ của {user.childName}</h1>
              <p>Quản lý thẻ quen thuộc trong cuộc sống hàng ngày của con.</p>
            </div>
            <button className="primary" onClick={() => setAddCard(true)}>
              <Plus /> Tạo thẻ mới
            </button>
          </div>
          {parentError && <p className="error-note" role="alert">{parentError}</p>}
          <div className="manager-toolbar">
            <div className="search-box">
              <Search />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm thẻ…" />
            </div>
            <span className="step-pill">{cards.length} thẻ</span>
          </div>
          <div className="managed-grid">
            {cards
              .filter((card) =>
                Object.values(card.translations)
                  .join(" ")
                  .toLocaleLowerCase()
                  .includes(search.toLocaleLowerCase()),
              )
              .map((card) => {
              const Icon = card.Icon;
              return (
                <div className={`managed-card ${kindClass[card.kind]}`} key={card.id}>
                  <Icon />
                  <div>
                    <b>{card.vi}</b>
                    <small>{card.en}</small>
                  </div>
                  <button
                    aria-label={`Xóa thẻ ${card.vi}`}
                    onClick={() => {
                      if (window.confirm(`Xóa thẻ “${card.vi}” khỏi bảng giao tiếp?`)) {
                          void onDeleteCard(card.id)
                            .then(() => setParentError(""))
                            .catch((reason: unknown) =>
                              setParentError(reason instanceof Error ? reason.message : "Không thể xóa thẻ."),
                            );
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              );
            })}
            <button className="add-tile" onClick={() => setAddCard(true)}>
              <Plus />
              <b>Thêm thẻ mới</b>
            </button>
          </div>
        </div>
      );
    if (tab === "settings")
      return (
        <div className="parent-inner settings-page">
          <div className="parent-title">
            <div>
              <span className="section-kicker">Tùy chỉnh theo nhu cầu của con</span>
              <h1>Cài đặt giác quan</h1>
              <p>Mọi thay đổi được áp dụng ngay cho chế độ trẻ em.</p>
            </div>
          </div>
          <div className="settings-layout">
            <section className="settings-card">
              <header>
                <span>
                  <Eye />
                </span>
                <div>
                  <h3>Hiển thị bảng giao tiếp</h3>
                  <p>Điều chỉnh mật độ và độ rõ của thẻ.</p>
                </div>
              </header>
              <div className="setting-row">
                <div>
                  <b>Kích thước lưới</b>
                  <small>Ít thẻ hơn sẽ có vùng chạm lớn hơn</small>
                </div>
                <div className="choice-toggle">
                  {(["2 × 2", "3 × 3"] as const).map((v) => (
                    <button key={v} className={grid === v ? "active" : ""} onClick={() => updatePreferences({ grid: v })}>
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <b>Chữ dưới thẻ</b>
                  <small>{showTranslations ? "Đang hiện cả hai ngôn ngữ" : "Đang ẩn bản dịch"}</small>
                </div>
                <button
                  className={`switch ${showTranslations ? "on" : ""}`}
                  role="switch"
                  aria-checked={showTranslations}
                  onClick={() => updatePreferences({ showTranslations: !showTranslations })}
                >
                  <span />
                </button>
              </div>
            </section>
            <section className="settings-card">
              <header>
                <span>
                  <Volume2 />
                </span>
                <div>
                  <h3>Âm thanh dịu nhẹ</h3>
                  <p>Kiểm soát tốc độ và phản hồi âm thanh.</p>
                </div>
              </header>
              <div className="setting-row">
                <div>
                  <b>Tốc độ giọng đọc</b>
                  <small>Chậm và rõ ràng hơn</small>
                </div>
                <div className="choice-toggle">
                  {(["0.75×", "0.85×", "1.0×"] as const).map((v) => (
                    <button key={v} className={rate === v ? "active" : ""} onClick={() => updatePreferences({ rate: v })}>
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <div>
                  <b>Giọng đọc</b>
                  <small>Bật hoặc tắt giọng đọc thẻ và EVE</small>
                </div>
                <button
                  className={`switch ${sound ? "on" : ""}`}
                  role="switch"
                  aria-checked={sound}
                  onClick={() => updatePreferences({ sound: !sound })}
                >
                  <span />
                </button>
              </div>
            </section>
            <div className="applied-note">
              <ShieldCheck />
              <div>
                <b>Môi trường sensory-friendly đang bật</b>
                <span>Không nhấp nháy, không tự phát âm thanh, giảm chuyển động.</span>
              </div>
              <Check />
            </div>
          </div>
        </div>
      );
    return (
      <div className="parent-inner">
        <div className="parent-title">
          <div>
            <span className="section-kicker">Tổng quan 7 ngày</span>
            <h1>Xin chào, {user.name}</h1>
            <p>Hoạt động giao tiếp gần đây của {user.childName}.</p>
          </div>
          <span className="date-select">
            7 ngày gần nhất <ChevronDown />
          </span>
        </div>
        <section className="metric-grid">
          <article>
            <span className="metric-icon blue">
              <BookOpen />
            </span>
            <div>
              <small>Lượt giao tiếp AAC</small>
              <strong>{progress?.aacUses ?? 0}</strong>
              <em>Lượt chọn thẻ AAC</em>
            </div>
          </article>
          <article>
            <span className="metric-icon green">
              <Mic />
            </span>
            <div>
              <small>Lượt hội thoại EVE</small>
              <strong>{progress?.conversations ?? 0}</strong>
              <em>Không chấm điểm phát âm</em>
            </div>
          </article>
          <article>
            <span className="metric-icon yellow">
              <Star />
            </span>
            <div>
              <small>Thẻ giao tiếp</small>
              <strong>{progress?.cardCount ?? cards.length}</strong>
              <em>Thẻ khả dụng</em>
            </div>
          </article>
          <article>
            <span className="metric-icon purple">
              <Languages />
            </span>
            <div>
              <small>Ngôn ngữ</small>
              <strong>VI · EN</strong>
              <em>Có thể mở rộng thêm</em>
            </div>
          </article>
        </section>
        <div className="dashboard-grid">
          <section className="panel progress-panel">
            <header>
              <div>
                <h3>Hoạt động đã ghi nhận</h3>
                <p>Số lượt trong 7 ngày gần nhất</p>
              </div>
              <div className="legend">Dữ liệu tổng hợp cục bộ</div>
            </header>
            <div className="activity-summary">
              <b>{progress?.aacUses ?? 0}</b><span>lượt AAC</span>
              <b>{progress?.conversations ?? 0}</b><span>lượt cùng EVE</span>
            </div>
          </section>
          <section className="panel words-panel">
            <header>
              <div>
                <h3>Nguyên tắc hỗ trợ</h3>
                <p>EVE không đánh giá khả năng nói của trẻ.</p>
              </div>
            </header>
            <p className="privacy-copy">Hội thoại không được lưu. Số liệu chỉ đếm lượt dùng trên máy này; không có điểm số phát âm hay chẩn đoán.</p>
          </section>
          <section className="panel insight-panel">
            <span className="insight-eve">
              <EveFace small />
            </span>
            <div>
              <span>Gợi ý từ EVE</span>
              <h3>Đi theo nhịp riêng của con.</h3>
              <p>Hãy dùng thẻ hình ảnh và những câu gợi ý ngắn để bắt đầu giao tiếp cùng nhau.</p>
            </div>
            <span className="local-model-note">EVE chạy nội bộ, không gửi dữ liệu ra ngoài.</span>
          </section>
          <section className="panel quick-panel">
            <header>
              <div>
                <h3>Thao tác nhanh</h3>
                <p>Cá nhân hóa trải nghiệm của con</p>
              </div>
            </header>
            <div>
              <button onClick={() => setAddCard(true)}>
                <span>
                  <Plus />
                </span>
                <b>Tạo thẻ mới</b>
                <small>Thêm hình quen thuộc</small>
              </button>
              <button onClick={() => setTab("settings")}>
                <span>
                  <Settings2 />
                </span>
                <b>Cài đặt giác quan</b>
                <small>Lưới, giọng đọc, âm thanh</small>
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }, [tab, grid, rate, sound, showTranslations, cards, search, user, progress, onCreateCard, onDeleteCard, parentError]);

  return (
    <div className="parent-app">
      <aside className="parent-sidebar">
        <Logo />
        <div className="mode-badge">
          <ShieldCheck /> Chế độ phụ huynh
        </div>
        <nav>
          <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>
            <BarChart3 /> Tổng quan
          </button>
          <button className={tab === "cards" ? "active" : ""} onClick={() => setTab("cards")}>
            <BookOpen /> Quản lý thẻ
          </button>
          <button className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>
            <Settings2 /> Cài đặt giác quan
          </button>
        </nav>
        <div className="child-mini-profile">
          <span>{user.childName.slice(0, 1).toUpperCase()}</span>
          <div>
            <b>{user.childName}</b>
            <small>Hồ sơ giao tiếp</small>
          </div>
          <PencilLine />
        </div>
        <button className="back-child" onClick={onChild}>
          <ArrowLeft /> Trở về chế độ của con
        </button>
        <button className="logout" onClick={onLogout}>
          <LogOut /> Đăng xuất
        </button>
      </aside>
      <main className="parent-main">
        <header className="parent-mobile-header">
          <Logo />
          <button onClick={onChild}>
            <ArrowLeft /> Chế độ của con
          </button>
        </header>
        <div className="parent-topbar">
          <div className="parent-person">
            <span>{user.name.slice(0, 2).toUpperCase()}</span>
            <div>
              <b>{user.name}</b>
              <small>Phụ huynh của {user.childName}</small>
            </div>
            <ChevronDown />
          </div>
        </div>
        <nav className="parent-mobile-tabs">
          <button onClick={() => setTab("overview")}>Tổng quan</button>
          <button onClick={() => setTab("cards")}>Thẻ AAC</button>
          <button onClick={() => setTab("settings")}>Cài đặt</button>
        </nav>
        {appError && <p className="error-note" role="alert">{appError}</p>}
        {content}
      </main>
      {addCard && (
        <AddCardModal
          onClose={() => setAddCard(false)}
          onSave={onCreateCard}
        />
      )}
    </div>
  );
}

function App() {
  const [user, setUser] = useState<Account | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [startupError, setStartupError] = useState("");
  const [parentMode, setParentMode] = useState(false);
  const [gate, setGate] = useState(false);
  const [screen, setScreen] = useState<Screen>("aac");
  const [lang, setLang] = useState<Language>("vi");
  const [cards, setCards] = useState<AacCard[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [appError, setAppError] = useState("");
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const preferenceWrites = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    document.documentElement.lang = parentMode ? "vi" : lang;
  }, [lang, parentMode]);

  useEffect(() => {
    let active = true;
    api.session()
      .then(({ user: currentUser }) => {
        if (!active) return;
        if (!currentUser) return;
        setUser(currentUser);
        setLang(currentUser.language);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setStartupError(reason instanceof Error ? reason.message : "Không thể kết nối API nội bộ.");
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([api.cards(), api.progress(), api.preferences()])
      .then(([cardResult, currentProgress, currentPreferences]) => {
        if (!active) return;
        setCards(cardResult.cards.map(fromApiCard));
        setProgress(currentProgress);
        setPreferences(currentPreferences.preferences);
        setAppError("");
      })
      .catch((reason: unknown) => {
        if (active) setAppError(reason instanceof Error ? reason.message : "Không thể tải dữ liệu.");
      });
    return () => {
      active = false;
    };
  }, [user]);

  const refreshProgress = async () => {
    const currentProgress = await api.progress();
    setProgress(currentProgress);
  };
  const handleLanguageChange = (language: Language) => {
    setLang(language);
    void api.updateLanguage(language).then(({ user: updatedUser }) => setUser(updatedUser)).catch(
      (reason: unknown) => setAppError(reason instanceof Error ? reason.message : "Không thể lưu ngôn ngữ."),
    );
  };
  const handleCardUsed = async () => {
    try {
      await api.useCard();
      await refreshProgress();
    } catch (reason) {
      setAppError(reason instanceof Error ? reason.message : "Không thể lưu hoạt động.");
    }
  };
  const handleCreateCard = async (card: CreateCardInput) => {
    const result = await api.createCard(card);
    setCards((current) => [...current, fromApiCard(result.card)]);
    void refreshProgress().catch((reason: unknown) =>
      setAppError(reason instanceof Error ? reason.message : "Không thể tải số liệu."),
    );
  };
  const handleDeleteCard = async (id: string) => {
    await api.deleteCard(id);
    setCards((current) => current.filter((card) => card.id !== id));
    void refreshProgress().catch((reason: unknown) =>
      setAppError(reason instanceof Error ? reason.message : "Không thể tải số liệu."),
    );
  };
  const handleLogout = async () => {
    try {
      await api.logout();
      setUser(null);
      setCards([]);
      setProgress(null);
      setParentMode(false);
      setAppError("");
      setStartupError("");
    } catch (reason) {
      setAppError(reason instanceof Error ? reason.message : "Không thể đăng xuất.");
    }
  };
  const updatePreferences = (update: Partial<Preferences>) => {
    const next = { ...preferences, ...update };
    setPreferences(next);
    preferenceWrites.current = preferenceWrites.current
      .then(async () => {
        await api.updatePreferences(next);
        setAppError("");
      })
      .catch((reason: unknown) =>
        setAppError(reason instanceof Error ? reason.message : "Không thể lưu cài đặt."),
      );
  };

  if (sessionLoading)
    return (
      <main className="auth-page">
        <section className="auth-panel"><p role="status">Đang mở không gian học cục bộ…</p></section>
      </main>
    );
  if (!user) return <AuthScreen onAuth={(currentUser) => { setUser(currentUser); setLang(currentUser.language); setStartupError(""); }} serverError={startupError} />;
  if (parentMode)
    return (
      <ParentDashboard
        onChild={() => setParentMode(false)}
        onLogout={() => void handleLogout()}
        user={user}
        cards={cards}
        progress={progress}
        preferences={preferences}
        updatePreferences={updatePreferences}
        onCreateCard={handleCreateCard}
        onDeleteCard={handleDeleteCard}
        appError={appError}
      />
    );

  return (
    <div className="child-app">
      <ChildHeader onParent={() => setGate(true)} lang={lang} setLang={handleLanguageChange} childName={user.childName} />
      {appError && <p className="error-note" role="alert">{appError}</p>}
      <main>
        {screen === "aac" && <AacScreen lang={lang} cards={cards} childName={user.childName} onCardUsed={() => void handleCardUsed()} preferences={preferences} />}
        {screen === "eve" && <SpeechScreen lang={lang} preferences={preferences} />}
        {screen === "schedule" && <ScheduleScreen lang={lang} childName={user.childName} />}
      </main>
      <BottomNav screen={screen} setScreen={setScreen} lang={lang} />
      {gate && (
        <ParentGate
          onClose={() => setGate(false)}
          onSuccess={() => {
            setGate(false);
            setParentMode(true);
            void refreshProgress().catch((reason: unknown) =>
              setAppError(reason instanceof Error ? reason.message : "Không thể tải số liệu."),
            );
          }}
        />
      )}
    </div>
  );
}

export default App;
