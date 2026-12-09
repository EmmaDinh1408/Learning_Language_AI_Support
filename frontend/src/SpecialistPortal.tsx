import { type FormEvent, useEffect, useRef, useState } from "react";
import { cloud, parseSession, ready } from "./CloudParent";
import "./device.css";

type Case = { owner_id: string; profile_id: string };
type ProgressRow = { local_day: string; kind: string; total: number };
const caseKey = (item: Case) => item.owner_id + "/" + item.profile_id;
const labels: Record<string, string> = { aac: "AAC", practice: "Luyện nói", scenario: "Tình huống" };

export default function SpecialistPortal() {
  const session = useRef<ReturnType<typeof parseSession> | null>(null);
  const refresh = useRef<Promise<ReturnType<typeof parseSession>> | null>(null);
  const [id, setId] = useState<string>();
  const [cases, setCases] = useState<Case[]>([]);
  const [choice, setChoice] = useState("");
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = cases.find((item) => caseKey(item) === choice);

  const call = async (path: string, method: string, body?: object) => {
    const current = session.current;
    if (!current) throw new Error("Hãy đăng nhập.");
    try { return await cloud(path, method, body, current.access_token); }
    catch (reason) {
      if (!(reason instanceof Error && "status" in reason && reason.status === 401)) throw reason;
      if (session.current === current) {
        refresh.current ??= cloud("/auth/v1/token?grant_type=refresh_token", "POST", { refresh_token: current.refresh_token })
          .then(parseSession).finally(() => { refresh.current = null; });
        const next = await refresh.current;
        if (session.current === current) session.current = next;
      }
      if (!session.current || session.current.user?.id !== current.user?.id) throw reason;
      return cloud(path, method, body, session.current.access_token);
    }
  };

  const list = async () => {
    const rows = await call("/rest/v1/eve_specialist_grants?select=owner_id,profile_id&specialist_id=eq." + id, "GET");
    return Array.isArray(rows) ? rows as Case[] : [];
  };

  useEffect(() => {
    if (!id) return;
    let active = true;
    const update = async () => {
      const available = await list();
      if (!active) return;
      setCases(available);
      if (!available.some((item) => caseKey(item) === choice)) { setProgress([]); setChoice(""); return; }
      const chosen = available.find((item) => caseKey(item) === choice)!;
      const rows = await call("/rest/v1/rpc/eve_shared_progress", "POST", { parent: chosen.owner_id, child: chosen.profile_id });
      if (active) setProgress(Array.isArray(rows) ? rows as ProgressRow[] : []);
    };
    const reload = () => void update().catch(() => {
      if (active) { setProgress([]); setMessage("Chưa mở được tiến độ hoặc quyền đã được thu hồi."); }
    });
    reload();
    const timer = window.setInterval(reload, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id, choice]);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = { email: fields.get("email"), password: fields.get("password") };
    const creating = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "register";
    setBusy(true); setMessage("");
    try {
      if (creating) {
        await cloud("/auth/v1/signup", "POST", credentials);
        setMessage("Đã gửi yêu cầu tạo tài khoản. Hãy xác nhận email rồi đăng nhập.");
        return;
      }
      session.current = parseSession(await cloud("/auth/v1/token?grant_type=password", "POST", credentials));
      const identifier = await call("/rest/v1/rpc/eve_join_as_specialist", "POST", {});
      if (typeof identifier !== "string") throw new Error("Mã tài khoản không hợp lệ.");
      setId(identifier);
    } catch {
      session.current = null;
      setMessage("Chưa mở được tài khoản chuyên gia. Hãy kiểm tra thông tin đăng nhập.");
    } finally { setBusy(false); }
  };

  const propose = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true); setMessage("");
    try {
      await call("/rest/v1/rpc/eve_submit_proposal", "POST", {
        parent: selected.owner_id, child: selected.profile_id, proposal_kind: fields.get("kind"),
        proposal_title: fields.get("title"), proposal_detail: fields.get("detail"),
      });
      form.reset();
      setMessage("Đã gửi đề xuất cho phụ huynh.");
    } catch {
      setProgress([]);
      setMessage("Chưa gửi được đề xuất. Hãy kiểm tra lại quyền.");
    } finally { setBusy(false); }
  };

  return <div className="v2-shell">
    <header className="v2-header">
      <a className="v2-brand" href="./">EVE</a>
      {id && <button type="button" onClick={() => {
        const previous = session.current;
        session.current = null; setId(undefined); setCases([]); setChoice(""); setProgress([]); setMessage("");
        if (previous) void cloud("/auth/v1/logout?scope=local", "POST", {}, previous.access_token).catch(() => undefined);
      }}>Đăng xuất</button>}
    </header>
    <main className="v2-main">
      <h1>Cổng chuyên gia</h1>
      {message && <p role="status">{message}</p>}
      {!ready ? <p>Cổng chuyên gia cần cấu hình Supabase.</p> : !id ? (
        <form className="v2-panel v2-form" onSubmit={(event) => void signIn(event)}>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required minLength={8} /></label>
          <div className="v2-actions">
            <button className="v2-primary" disabled={busy} type="submit" value="login">Đăng nhập</button>
            <button disabled={busy} type="submit" value="register">Tạo tài khoản</button>
          </div>
        </form>
      ) : <div className="v2-panel">
        <label>Mã chia sẻ với phụ huynh<input readOnly value={id} onFocus={(event) => event.currentTarget.select()} /></label>
        <label>Hồ sơ được chia sẻ<select value={choice} onChange={(event) => {
          setProgress([]); setMessage(""); setChoice(event.target.value);
        }}>
          <option value="">Chọn hồ sơ</option>
          {cases.map((item, index) => <option key={caseKey(item)} value={caseKey(item)}>
            Hồ sơ {index + 1} · {item.owner_id.slice(0, 6)}/{item.profile_id.slice(0, 6)}
          </option>)}
        </select></label>
        {selected && <>
          <h2>Tiến độ 30 ngày</h2>
          {progress.length ? <table>
            <thead><tr><th scope="col">Ngày</th><th scope="col">Hoạt động</th><th scope="col">Lượt</th></tr></thead>
            <tbody>{progress.map((row) => <tr key={row.local_day + row.kind}>
              <td>{row.local_day}</td><td>{labels[row.kind] ?? row.kind}</td><td>{row.total}</td>
            </tr>)}</tbody>
          </table> : <p>Chưa có lượt hoạt động đã chia sẻ.</p>}
          <form key={choice} className="v2-form" onSubmit={(event) => void propose(event)}>
            <h2>Gửi đề xuất</h2>
            <label>Loại đề xuất<select name="kind"><option value="week">Kế hoạch học</option><option value="scenario">Tình huống</option></select></label>
            <label>Tiêu đề<input name="title" required maxLength={80} /></label>
            <label>Nội dung<textarea name="detail" required maxLength={800} /></label>
            <button className="v2-primary" type="submit" disabled={busy}>Gửi cho phụ huynh</button>
          </form>
        </>}
      </div>}
    </main>
  </div>;
}
