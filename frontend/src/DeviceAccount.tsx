import { type FormEvent, useState } from "react";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import type { Language } from "./api";
import { DeviceError, post } from "./deviceApi";

export function DeviceAccount({ connected, backLabel, close, onChanged, openHistory, language }: {
  connected: boolean;
  backLabel: string;
  language: Language;
  close: () => void;
  onChanged: (connected: boolean) => void;
  openHistory?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const t = (vi: string, en: string) => language === "vi" ? vi : en;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (connected) await post("account/logout");
      else await post("account/login", { email: fields.get("email"), password: fields.get("password") });
      onChanged(!connected);
      close();
    } catch (reason) {
      setError(reason instanceof DeviceError ? reason.message : t("Chưa kết nối được EVE. Vui lòng thử lại.", "Could not connect to EVE. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return <div className="v2-shell v2-account-page" lang={language}>
    <header className="v2-header">
      <span className="v2-brand">EVE</span>
      <button type="button" disabled={busy} onClick={close}><ArrowLeft aria-hidden="true" />{backLabel}</button>
    </header>
    <main className="v2-main v2-account-main">
      <section className="v2-panel v2-account-card" aria-labelledby="v2-account-title">
        <span className="v2-account-icon"><LockKeyhole aria-hidden="true" /></span>
        <h1 id="v2-account-title">{connected ? t("Tài khoản phụ huynh", "Parent account") : t("Đăng nhập phụ huynh", "Parent sign in")}</h1>
        {error && <p role="alert" className="v2-message">{error}</p>}
        <form className="v2-form v2-sign-in-form" onSubmit={(event) => void submit(event)}>
          {connected
            ? <>
              <p>{t("Đăng xuất trên thiết bị này sẽ tạm dừng đồng bộ. Hồ sơ trên máy vẫn dùng được.", "Signing out on this device pauses sync. The on-device profile remains available.")}</p>
              {openHistory && <button type="button" disabled={busy} onClick={openHistory}>{t("Mở lịch sử hội thoại", "Open conversation history")}</button>}
            </>
            : <>
              <label>{t("Email", "Email")}<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
              <label>{t("Mật khẩu", "Password")}<input type="password" name="password" autoComplete="current-password" required maxLength={200} /></label>
            </>}
          <button type="submit" className="v2-primary" disabled={busy}>
            {connected ? busy ? t("Đang đăng xuất…", "Signing out…") : t("Đăng xuất", "Sign out") : busy ? t("Đang đăng nhập…", "Signing in…") : t("Đăng nhập", "Sign in")}
          </button>
        </form>
      </section>
    </main>
  </div>;
}
