import { type FormEvent, useEffect, useRef, useState } from "react";
import { Timeline } from "./ChatHistory";
import { DeviceAudio } from "./deviceAudio";
import type { SavedTurn } from "./deviceApi";
import "./device.css";

const root = String(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
const ready = root.startsWith("https://") && !!key;
const pageSize = 40;

type CloudSession = { access_token: string; refresh_token: string };

async function cloud(path: string, method: string, body?: object, token?: string): Promise<unknown> {
  const response = await fetch(root + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      apikey: key, "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const issue = new Error(response.status === 401 ? "Phiên đã hết hạn." : "Chưa truy cập được dữ liệu tài khoản.");
    throw Object.assign(issue, { status: response.status });
  }
  if (response.status === 204) return null;
  return response.json();
}

function parseSession(data: unknown): CloudSession {
  const value = data as Partial<CloudSession> | null;
  if (!value || !value.access_token || !value.refresh_token) throw new Error("Chưa mở được phiên tài khoản.");
  return { access_token: value.access_token, refresh_token: value.refresh_token };
}

export default function CloudParent() {
  const [signedIn, setSignedIn] = useState(false);
  const account = useRef<CloudSession | null>(null);
  const loginGeneration = useRef(0);
  const [turns, setTurns] = useState<SavedTurn[]>([]);
  const [memories, setMemories] = useState<{ id: string; fact: string }[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [audio] = useState(() => new DeviceAudio());
  const refresh = useRef<Promise<CloudSession> | null>(null);
  useEffect(() => {
    const hide = () => { if (document.hidden) audio.stop(); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); audio.close(); };
  }, [audio]);

  const get = async (table: string, filter: Record<string, string>) => {
    const path = `/rest/v1/${table}?` + new URLSearchParams(filter);
    const session = account.current;
    const generation = loginGeneration.current;
    if (!session) throw new Error("Hãy đăng nhập.");
    try { return await cloud(path, "GET", undefined, session.access_token); }
    catch (reason) {
      if (!(reason instanceof Error && "status" in reason && reason.status === 401)) throw reason;
      if (account.current === session) {
        refresh.current ??= cloud("/auth/v1/token?grant_type=refresh_token", "POST", { refresh_token: session.refresh_token })
          .then(parseSession).finally(() => { refresh.current = null; });
        const updated = await refresh.current;
        if (account.current === session) account.current = updated;
      }
      if (!account.current || generation !== loginGeneration.current) throw new Error("Hãy đăng nhập.");
      return cloud(path, "GET", undefined, account.current.access_token);
    }
  };
  const load = async (older = false) => {
    const generation = loginGeneration.current;
    const last = older && turns[turns.length - 1];
    const filters = {
      select: "id,session_id,created_at,locale,child,eve,provider,has_audio", deleted: "eq.false",
      order: "created_at.desc,id.desc", limit: String(pageSize + 1),
      ...(last ? { or: `(created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id}))` } : {}),
    };
    const rows = await get("eve_chat_turns", filters);
    if (!Array.isArray(rows)) throw new Error("Dữ liệu lịch sử không hợp lệ.");
    if (!account.current || generation !== loginGeneration.current) return;
    setMore(rows.length > pageSize);
    setTurns(older ? [...turns, ...(rows as SavedTurn[]).slice(0, pageSize)] : (rows as SavedTurn[]).slice(0, pageSize));
    if (!older) {
      const facts = await get("eve_chat_memories", { select: "id,fact", deleted: "eq.false", order: "changed_at.desc" });
      if (Array.isArray(facts) && account.current && generation === loginGeneration.current) setMemories(facts);
    }
  };
  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    loginGeneration.current += 1;
    setBusy(true); setError("");
    try {
      account.current = parseSession(await cloud("/auth/v1/token?grant_type=password", "POST", {
        email: inputs.get("email"), password: inputs.get("password"),
      }));
      setSignedIn(true);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa đăng nhập được."); }
    finally { setBusy(false); }
  };
  const reload = async (older = false) => {
    setBusy(true); setError("");
    try { await load(older); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa tải được lịch sử."); }
    finally { setBusy(false); }
  };
  const play = async (id: string) => {
    const generation = loginGeneration.current;
    setError("");
    try {
      const rows = await get("eve_chat_turns", { id: "eq." + id, select: "audio", deleted: "eq.false", limit: "1" });
      if (!Array.isArray(rows) || typeof rows[0]?.audio !== "string") throw new Error("Bản ghi chưa có trên web.");
      if (!account.current || generation !== loginGeneration.current) return;
      const bytes = Uint8Array.from(atob(rows[0].audio), (char) => char.charCodeAt(0));
      if (!document.hidden) await audio.playRecording(new Blob([bytes], { type: "audio/wav" }));
    } catch (reason) { if (account.current) setError(reason instanceof Error ? reason.message : "Chưa phát được bản ghi."); }
  };
  return <div className="v2-shell">
    <header className="v2-header"><a className="v2-brand" href="./">EVE</a>
      {signedIn && <button type="button" onClick={() => {
        const session = account.current;
        loginGeneration.current += 1;
        account.current = null; audio.stop(); setSignedIn(false); setTurns([]); setMemories([]); setError(""); setMore(false);
        if (session) void cloud("/auth/v1/logout?scope=local", "POST", {}, session.access_token).catch(() => undefined);
      }}>Đăng xuất</button>}
    </header>
    <main className="v2-main">
      <h1>Web phụ huynh</h1>
      {error && <p role="alert" className="v2-message">{error}</p>}
      {!ready ? <p>Web phụ huynh chưa được cấu hình Supabase.</p> : !signedIn ?
        <form className="v2-panel v2-form" onSubmit={(event) => void login(event)}>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="v2-primary" type="submit" disabled={busy}>Đăng nhập</button>
        </form> : <>
          <div className="v2-actions"><h2>Lịch sử đã đồng bộ</h2><button type="button" disabled={busy} onClick={() => void reload()}>Tải lại</button></div>
          <Timeline items={turns} play={play} />
          {more && <button type="button" disabled={busy} onClick={() => void reload(true)}>Xem các lượt trước</button>}
          <h2>Điều EVE ghi nhớ</h2>
          {!memories.length ? <p>Chưa có sở thích đã đồng bộ.</p> : <ul>{memories.map((item) => <li key={item.id}>{item.fact}</li>)}</ul>}
        </>}
    </main>
  </div>;
}
