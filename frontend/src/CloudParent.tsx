import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { RealtimeClient } from "@supabase/realtime-js";
import { CardImage, defaultCards } from "./ChildActivities";
import { Timeline } from "./ChatHistory";
import content from "./content.json";
import { DeviceAudio } from "./deviceAudio";
import { type CloudCard, ownedPhoto, photoBucket, uploadCardPhoto } from "./cloudPhotos";
import { SpecialistSharing, primaryProfile } from "./SpecialistSharing";
import { type Activity, type ActivityKind, type Card, type DayCounts, type SavedTurn, type Settings, dayKey, defaults } from "./deviceApi";
import "./device.css";

const root = String(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
export const ready = root.startsWith("https://") && !!key;
const pageSize = 40;

type CloudSession = { access_token: string; refresh_token: string; user?: { id?: string } };
type CloudTab = "progress" | "cards" | "schedule" | "settings" | "history" | "sharing";
type CloudWorkspace = {
  child_name: string;
  settings: Settings;
  cards: CloudCard[];
  schedule: Activity[];
  updated_at: string;
};
type CloudEvent = { id: string; kind: ActivityKind; outcome: string | null; local_day: string; created_at: number };
type CloudMark = { item_id: string; local_day: string; done: boolean; updated_at: string };

const activityLabels: Record<ActivityKind, string> = { aac: "Giao tiếp AAC", practice: "Luyện nói", scenario: "Tình huống" };
const cardKinds = { noun: "Danh từ", verb: "Động từ", pronoun: "Đại từ", feeling: "Cảm xúc" };
const tabs: readonly [CloudTab, string][] = [
  ["progress", "Tiến độ"],
  ["cards", "Thẻ của bé"],
  ["schedule", "Quản lý lịch"],
  ["settings", "Cài đặt"],
  ["history", "Hội thoại"],
  ["sharing", "Chuyên gia"],
];

const emptyWorkspace: CloudWorkspace = {
  child_name: "",
  settings: defaults,
  cards: [],
  schedule: [],
  updated_at: "",
};

export async function cloud(path: string, method: string, body?: object | Uint8Array, token?: string, extraHeaders?: Record<string, string>): Promise<unknown> {
  const response = await fetch(root + path, {
    method,
    body: body instanceof Uint8Array ? new Blob([new Uint8Array(body)]) : body ? JSON.stringify(body) : undefined,
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders ?? {}),
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const issue = new Error(response.status === 401 ? "Phiên đã hết hạn." : "Chưa truy cập được dữ liệu tài khoản.");
    throw Object.assign(issue, { status: response.status });
  }
  if (method === "GET" && path.startsWith(`/storage/v1/object/${photoBucket}/`)) return response.arrayBuffer();
  if (method === "HEAD" || response.status === 204 || response.status === 201 && !response.headers.get("content-type")?.includes("json")) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export function parseSession(data: unknown): CloudSession {
  const value = data as Partial<CloudSession> | null;
  if (!value || !value.access_token || !value.refresh_token) throw new Error("Chưa mở được phiên tài khoản.");
  return { access_token: value.access_token, refresh_token: value.refresh_token, user: value.user };
}

function recentDays(today: string): string[] {
  const [y, m, d] = today.split("-").map(Number);
  const base = new Date(y, m - 1, d);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(base);
    date.setDate(base.getDate() - (6 - index));
    return dayKey(date);
  });
}

async function resizePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.size > 12 * 1024 * 1024) {
    throw new Error("Chọn một ảnh không quá 12 MB.");
  }
  const image = await createImageBitmap(file);
  try {
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(side, 384);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Thiết bị chưa xử lý được ảnh.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    image.close();
  }
}

export default function CloudParent() {
  const [signedIn, setSignedIn] = useState(false);
  const [pilot, setPilot] = useState(false);
  const [live, setLive] = useState(false);
  const [profileId, setProfileId] = useState(primaryProfile);
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const activeProfile = useRef(primaryProfile);
  const [tab, setTab] = useState<CloudTab>("progress");
  const [period, setPeriod] = useState<"today" | "week">("week");
  const account = useRef<CloudSession | null>(null);
  const loginGeneration = useRef(0);
  const [workspace, setWorkspace] = useState<CloudWorkspace>(emptyWorkspace);
  const [events, setEvents] = useState<CloudEvent[]>([]);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [turns, setTurns] = useState<SavedTurn[]>([]);
  const [memories, setMemories] = useState<{ id: string; fact: string }[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingCard, setEditingCard] = useState<CloudCard | null | undefined>(undefined);
  const [cardPhoto, setCardPhoto] = useState<string | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<Activity | null | undefined>(undefined);
  const openedRevision = useRef("");
  const [audio] = useState(() => new DeviceAudio());
  const refresh = useRef<Promise<CloudSession> | null>(null);
  const realtime = useRef<RealtimeClient | null>(null);
  const snapshot = useRef(0);
  const photoUrls = useRef(new Map<string, { url: string; refreshAt: number }>());
  const today = dayKey();

  useEffect(() => {
    const hide = () => { if (document.hidden) audio.stop(); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); audio.close(); };
  }, [audio]);

  const requestWithSession = useCallback(async (
    path: string, method: string, body?: object | Uint8Array,
    extraHeaders?: Record<string, string>,
  ) => {
    const session = account.current;
    const generation = loginGeneration.current;
    if (!session) throw new Error("Hãy đăng nhập.");
    try {
      return await cloud(path, method, body, session.access_token, extraHeaders);
    } catch (reason) {
      if (!(reason instanceof Error && "status" in reason && reason.status === 401)) throw reason;
      if (account.current === session) {
        refresh.current ??= cloud("/auth/v1/token?grant_type=refresh_token", "POST", { refresh_token: session.refresh_token })
          .then(parseSession).finally(() => { refresh.current = null; });
        const updated = await refresh.current;
        if (account.current === session && updated.user?.id === session.user?.id) {
          account.current = updated;
          void realtime.current?.setAuth(updated.access_token).catch(() => undefined);
        }
      }
      if (!account.current || generation !== loginGeneration.current) throw new Error("Hãy đăng nhập.");
      return cloud(path, method, body, account.current.access_token, extraHeaders);
    }
  }, []);

  const requestCloud = useCallback((method: string, table: string, filter: Record<string, string>,
    body?: object, extraHeaders?: Record<string, string>) => {
    const alternateTables: Record<string, string> = {
      eve_device_workspace: "eve_profile_workspace", eve_device_events: "eve_profile_events",
      eve_device_marks: "eve_profile_marks", eve_chat_turns: "eve_profile_turns",
      eve_chat_memories: "eve_profile_memories",
    };
    const child = activeProfile.current;
    if (child !== primaryProfile && alternateTables[table]) {
      table = alternateTables[table];
      filter = { ...filter, profile_id: "eq." + child };
      if (body) body = { ...body, profile_id: child };
    }
    const query = new URLSearchParams(filter).toString();
    return requestWithSession(`/rest/v1/${table}${query ? "?" + query : ""}`, method, body, extraHeaders);
  }, [requestWithSession]);

  const signPhotos = useCallback(async (cards: CloudCard[], owner: string, generation: number) => {
    const paths = [...new Set(cards.flatMap(({ photoPath }) =>
      photoPath && ownedPhoto(photoPath, owner) && (photoUrls.current.get(photoPath)?.refreshAt ?? 0) <= Date.now()
        ? [photoPath] : []))];
    if (paths.length) {
      const results = await requestWithSession(`/storage/v1/object/sign/${photoBucket}`, "POST", { paths, expiresIn: 180 });
      if (!Array.isArray(results)) throw new Error("Chưa mở được ảnh thẻ.");
      if (generation !== loginGeneration.current) return cards;
      for (const row of results) {
        if (!paths.includes(row?.path) || typeof row.signedURL !== "string") continue;
        const url = new URL(root + "/storage/v1" + row.signedURL);
        if (url.href.startsWith(`${root}/storage/v1/object/sign/${photoBucket}/${row.path}?`) && url.searchParams.has("token")) {
          photoUrls.current.set(row.path, { url: url.href, refreshAt: Date.now() + 120_000 });
        }
      }
    }
    return cards.map((card) => card.photoPath
      ? { ...card, photo: photoUrls.current.get(card.photoPath)?.url ?? null }
      : { ...card, photo: card.photo?.startsWith("data:image/jpeg;base64,") ? card.photo : null });
  }, [requestWithSession]);

  const loadAll = useCallback(async (last?: SavedTurn, workspaceOnly = false) => {
    const generation = loginGeneration.current;
    const revision = last ? snapshot.current : ++snapshot.current;
    const turnFilters = {
      select: "id,session_id,created_at,locale,child,eve,provider,has_audio",
      deleted: "eq.false",
      order: "created_at.desc,id.desc",
      limit: String(pageSize + 1),
      ...(last ? { or: `(created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id}))` } : {}),
    };
    if (!workspaceOnly) {
      const turnRows = await requestCloud("GET", "eve_chat_turns", turnFilters);
      if (!Array.isArray(turnRows)) throw new Error("Dữ liệu lịch sử không hợp lệ.");
      if (!account.current || generation !== loginGeneration.current || revision !== snapshot.current) return;
      setMore(turnRows.length > pageSize);
      setTurns((current) => [...(last ? current : []), ...(turnRows as SavedTurn[]).slice(0, pageSize)]);
      if (last) return;
    }

    const currentDay = dayKey();
    const weekStart = recentDays(currentDay)[0];
    const [facts, wsRows, evRows, mkRows, enrollment] = await Promise.all([
      workspaceOnly ? null : requestCloud("GET", "eve_chat_memories", { select: "id,fact", deleted: "eq.false", order: "changed_at.desc" }),
      requestCloud("GET", "eve_device_workspace", {
        select: "child_name,settings,cards,schedule,updated_at",
        limit: "1",
      }),
      requestCloud("GET", "eve_device_events", {
        select: "id,kind,outcome,local_day,created_at",
        local_day: `gte.${weekStart}`,
        order: "created_at.desc",
        limit: "500",
      }),
      requestCloud("GET", "eve_device_marks", {
        select: "item_id,local_day,done,updated_at",
        local_day: `eq.${currentDay}`,
        limit: "100",
      }),
      requestCloud("GET", "eve_pilot_accounts", { select: "enabled", limit: "1" }).catch((reason: unknown) => {
        if (reason instanceof Error && "status" in reason && reason.status === 404) return [];
        throw reason;
      }),
    ]);
    const owner = account.current?.user?.id;
    if (!owner || generation !== loginGeneration.current || revision !== snapshot.current) return;
    if (Array.isArray(facts)) setMemories(facts as { id: string; fact: string }[]);
    setPilot(Array.isArray(enrollment) && enrollment[0]?.enabled === true);
    if (Array.isArray(wsRows) && wsRows[0]) {
      const row = wsRows[0] as Partial<CloudWorkspace>;
      const child = activeProfile.current;
      const cards = await signPhotos(Array.isArray(row.cards) ? row.cards : [],
        child === primaryProfile ? owner : owner + "/" + child, generation);
      if (generation !== loginGeneration.current || revision !== snapshot.current) return;
      setWorkspace({
        child_name: row.child_name ?? "",
        settings: { ...defaults, ...(row.settings ?? {}) },
        cards,
        schedule: Array.isArray(row.schedule) ? row.schedule : [],
        updated_at: row.updated_at ?? "",
      });
    } else setWorkspace(emptyWorkspace);
    if (Array.isArray(evRows)) setEvents(evRows as CloudEvent[]);
    if (Array.isArray(mkRows)) {
      const doneMap: Record<string, boolean> = {};
      for (const mark of mkRows as CloudMark[]) doneMap[mark.item_id] = Boolean(mark.done);
      setMarks(doneMap);
    }
  }, [requestCloud, signPhotos]);

  useEffect(() => {
    const owner = account.current?.user?.id;
    if (!signedIn || !pilot || !owner) return;
    let active = true;
    let debounce = 0;
    const invalidate = () => {
      if (!active || document.hidden || debounce) return;
      debounce = window.setTimeout(() => {
        debounce = 0;
        void loadAll(undefined, true).catch(() => undefined);
      }, 350);
    };
    const client = new RealtimeClient(root.replace(/^https:/, "wss:") + "/realtime/v1", {
      params: { apikey: key },
      accessToken: async () => account.current?.access_token ?? null,
    });
    realtime.current = client;
    const channel = client.channel("eve-pilot-" + owner)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "eve_pilot_revisions", filter: "owner_id=eq." + owner }, invalidate)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "eve_pilot_revisions", filter: "owner_id=eq." + owner }, invalidate)
      .subscribe((status) => {
        if (!active) return;
        setLive(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") invalidate();
      });
    return () => {
      active = false;
      window.clearTimeout(debounce);
      realtime.current = null;
      setLive(false);
      void client.removeChannel(channel).finally(() => client.disconnect());
    };
  }, [signedIn, pilot, loadAll]);

  useEffect(() => {
    if (!signedIn || busy) return;
    const update = () => {
      if (!document.hidden && navigator.onLine) void loadAll().catch(() => undefined);
    };
    const timer = window.setInterval(update, live ? 60_000 : 30_000);
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [signedIn, busy, live, loadAll]);

  const saveWorkspace = async (next: CloudWorkspace, message: string) => {
    const owner = account.current?.user?.id;
    if (!owner) return false;
    const generation = loginGeneration.current;
    ++snapshot.current;
    const updated: CloudWorkspace = { ...next, updated_at: new Date().toISOString() };
    setBusy(true); setError(""); setNotice("");
    try {
      if (next.cards.length > 40) throw new Error("Mỗi hồ sơ có tối đa 40 thẻ riêng.");
      const cards: CloudCard[] = [];
      for (const card of next.cards) {
        if (generation !== loginGeneration.current) return false;
        const child = activeProfile.current;
        cards.push(await uploadCardPhoto(card, child === primaryProfile ? owner : owner + "/" + child,
          pilot, requestWithSession));
      }
      if (generation !== loginGeneration.current) return false;
      const rows = await requestCloud(
        next.updated_at ? "PATCH" : "POST",
        "eve_device_workspace",
        next.updated_at ? { updated_at: "eq." + next.updated_at } : {},
        { ...updated, cards, ai_enabled: false },
        { Prefer: "return=representation" },
      );
      if (generation !== loginGeneration.current) return false;
      if (!Array.isArray(rows) || rows[0]?.updated_at !== updated.updated_at) {
        await loadAll(undefined, true);
        throw new Error("Hồ sơ vừa được sửa trên thiết bị khác. Hãy kiểm tra rồi lưu lại.");
      }
      ++snapshot.current;
      setWorkspace({ ...updated, cards: cards.map((card, index) => ({ ...card, photo: next.cards[index].photo })) });
      setNotice(message);
      return true;
    } catch (reason) {
      if (generation === loginGeneration.current) {
        setError(reason instanceof Error ? reason.message : "Chưa lưu được thay đổi lên đám mây.");
      }
      return false;
    } finally {
      if (generation === loginGeneration.current) setBusy(false);
    }
  };

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    loginGeneration.current += 1;
    setBusy(true); setError(""); setNotice("");
    try {
      account.current = parseSession(await cloud("/auth/v1/token?grant_type=password", "POST", {
        email: inputs.get("email"), password: inputs.get("password"),
      }));
      setSignedIn(true);
      const children = await requestCloud("GET", "eve_child_profiles", {
        select: "id,name", archived: "eq.false", order: "name.asc",
      }).catch((reason: unknown) => {
        if (reason instanceof Error && "status" in reason && reason.status === 404) return [];
        throw reason;
      });
      if (Array.isArray(children)) setProfiles(children as { id: string; name: string }[]);
      await loadAll();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa đăng nhập được."); }
    finally { setBusy(false); }
  };

  const reload = async (older = false) => {
    setBusy(true); setError(""); setNotice("");
    try { await loadAll(older ? turns.at(-1) : undefined); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Chưa tải được dữ liệu."); }
    finally { setBusy(false); }
  };

  const switchCloudProfile = (id: string) => {
    if (id === activeProfile.current) return;
    loginGeneration.current += 1;
    activeProfile.current = id;
    setProfileId(id);
    audio.stop();
    photoUrls.current.clear();
    setWorkspace(emptyWorkspace); setEvents([]); setMarks({}); setTurns([]); setMemories([]); setMore(false);
    setEditingCard(undefined); setCardPhoto(null); setEditingSchedule(undefined);
    void reload();
  };

  const play = async (id: string) => {
    const generation = loginGeneration.current;
    setError("");
    try {
      const rows = await requestCloud("GET", "eve_chat_turns", { id: "eq." + id, select: "audio", deleted: "eq.false", limit: "1" });
      if (!Array.isArray(rows) || typeof rows[0]?.audio !== "string") throw new Error("Bản ghi chưa có trên web.");
      if (!account.current || generation !== loginGeneration.current) return;
      const bytes = Uint8Array.from(atob(rows[0].audio), (char) => char.charCodeAt(0));
      if (!document.hidden) await audio.playRecording(new Blob([bytes], { type: "audio/wav" }));
    } catch (reason) { if (account.current) setError(reason instanceof Error ? reason.message : "Chưa phát được bản ghi."); }
  };

  const daysList = recentDays(today);
  const countsByDay: Record<string, DayCounts> = Object.fromEntries(
    daysList.map((day) => [day, { aac: 0, practice: 0, scenario: 0 }]),
  );
  for (const event of events) {
    if (countsByDay[event.local_day]) countsByDay[event.local_day][event.kind] += 1;
  }
  const visibleDays = Object.entries(countsByDay).filter(([day]) => period === "week" || day === today);
  const columns = Object.keys(activityLabels) as ActivityKind[];
  const totals = columns.map((kind) => visibleDays.reduce((sum, [, counts]) => sum + counts[kind], 0));
  const allScheduleCards = [...defaultCards, ...workspace.cards.filter((card) => !card.hidden)];
  const visibleSchedule = workspace.schedule.filter((item) => !item.hidden);

  return <div className="v2-shell">
    <header className="v2-header">
      <a className="v2-brand" href="./">EVE · Web phụ huynh</a>
      <div className="v2-header-actions">
        {signedIn && workspace.child_name && <span className="v2-profile-name">{workspace.child_name}</span>}
        {signedIn && <button type="button" disabled={busy} onClick={() => void reload()}>Tải lại</button>}
        {signedIn && <button type="button" onClick={() => {
          const session = account.current;
          loginGeneration.current += 1;
          account.current = null; audio.stop(); setSignedIn(false); setTurns([]); setMemories([]);
          setPilot(false); setLive(false); setBusy(false); photoUrls.current.clear();
          setProfiles([]); activeProfile.current = primaryProfile; setProfileId(primaryProfile);
          setEditingCard(undefined); setCardPhoto(null); setEditingSchedule(undefined); setTab("progress");
          setEvents([]); setMarks({}); setWorkspace(emptyWorkspace); setError(""); setNotice(""); setMore(false);
          if (session) void cloud("/auth/v1/logout?scope=local", "POST", {}, session.access_token).catch(() => undefined);
        }}>Đăng xuất</button>}
      </div>
    </header>
    <main className="v2-main">
      <h1>Web phụ huynh</h1>
      {error && <p role="alert" className="v2-message">{error}</p>}
      {notice && <p role="status" className="v2-message">{notice}</p>}
      {!ready ? <p>Web phụ huynh chưa được cấu hình Supabase.</p> : !signedIn ?
        <form className="v2-panel v2-form" onSubmit={(event) => void login(event)}>
          <p>Đăng nhập bằng cùng tài khoản Supabase trên máy của bé để theo dõi tiến độ, quản lý thẻ, lịch và nghe lại hội thoại từ xa.</p>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="v2-primary" type="submit" disabled={busy}>Đăng nhập</button>
        </form> : <>
          <label>Hồ sơ trẻ<select value={profileId} disabled={busy} onChange={(event) => switchCloudProfile(event.target.value)}>
            <option value={primaryProfile}>Hồ sơ chính</option>
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select></label>
          <p role="status">{pilot && live ? "Đang nhận cập nhật trực tiếp." : "Dữ liệu tự tải lại khi có kết nối."}</p>
          <nav className="v2-topics" aria-label="Quản lý từ xa">
            {tabs.map(([id, title]) => (
              <button type="button" key={id} aria-current={tab === id ? "page" : undefined}
                onClick={() => { setTab(id); setNotice(""); setError(""); }}>{title}</button>
            ))}
          </nav>
          <div className="v2-panel">
            {tab === "sharing" && account.current?.user?.id && <SpecialistSharing key={profileId}
              profile={profileId} owner={account.current.user.id} request={requestWithSession} />}
            {tab === "progress" && <section>
              <h2>Tiến độ sử dụng từ xa</h2>
              <label>Khoảng thời gian
                <select value={period} onChange={(event) => setPeriod(event.target.value === "today" ? "today" : "week")}>
                  <option value="today">Hôm nay</option>
                  <option value="week">7 ngày lịch</option>
                </select>
              </label>
              {totals.every((count) => !count) ? <p role="status">Chưa có lượt sử dụng đã đồng bộ trong khoảng này.</p> :
                <div className="v2-table-wrap"><table>
                  <thead><tr><th scope="col">Ngày</th>{columns.map((kind) => <th key={kind} scope="col">{activityLabels[kind]}</th>)}</tr></thead>
                  <tbody>{visibleDays.map(([day, counts]) => <tr key={day}>
                    <th scope="row">{day.split("-").reverse().join("/")}</th>
                    {columns.map((kind) => <td key={kind}>{counts[kind]}</td>)}
                  </tr>)}</tbody>
                  <tfoot><tr><th scope="row">Tổng</th>{totals.map((count, i) => <td key={columns[i]}>{count}</td>)}</tr></tfoot>
                </table></div>}
              <p>Số liệu được đồng bộ từ máy của bé. EVE không chấm điểm phát âm.</p>
              <p>Xem thống kê từng thẻ và kế hoạch ôn trong Góc phụ huynh trên thiết bị đã ghi nhận lượt học.</p>
            </section>}

            {tab === "cards" && <section>
              <h2>Thẻ của bé</h2>
              <button type="button" disabled={busy} onClick={() => { setEditingCard(null); setCardPhoto(null); }}>Thêm thẻ</button>
              {editingCard !== undefined && <form key={editingCard?.id ?? "new"} className="v2-form" onSubmit={(event) => {
                event.preventDefault();
                if (editingCard && openedRevision.current !== workspace.updated_at) {
                  setError("Hồ sơ đã cập nhật. Hãy mở lại thẻ để xem bản mới.");
                  return;
                }
                const fields = new FormData(event.currentTarget);
                const nextCard: CloudCard = {
                  id: editingCard?.id ?? crypto.randomUUID().slice(0, 12),
                  vi: String(fields.get("vi")).trim(),
                  en: String(fields.get("en") ?? "").trim(),
                  category: String(fields.get("category")),
                  kind: String(fields.get("kind")) as Card["kind"],
                  icon: "sparkles",
                  photo: cardPhoto,
                  hidden: editingCard?.hidden ?? false,
                  ...(editingCard?.photoPath && cardPhoto === (editingCard.photo ?? null)
                    ? { photoPath: editingCard.photoPath } : {}),
                };
                const nextCards = editingCard
                  ? workspace.cards.map((item) => item.id === editingCard.id ? nextCard : item)
                  : [...workspace.cards, nextCard];
                void saveWorkspace({ ...workspace, cards: nextCards }, "Đã lưu thẻ lên máy chủ.")
                  .then((saved) => { if (saved) setEditingCard(undefined); });
              }}>
                <h3>{editingCard ? "Sửa thẻ" : "Thêm thẻ"}</h3>
                <label>Nhãn tiếng Việt<input name="vi" required maxLength={80} defaultValue={editingCard?.vi} /></label>
                <label>Nhãn tiếng Anh (tùy chọn)<input name="en" maxLength={80} defaultValue={editingCard?.en} /></label>
                <label>Chủ đề<select name="category" defaultValue={editingCard?.category ?? content.categories[0].id}>
                  {content.categories.map((category) => <option key={category.id} value={category.id}>{category.vi}</option>)}
                </select></label>
                <label>Loại thẻ<select name="kind" defaultValue={editingCard?.kind ?? "noun"}>
                  {Object.entries(cardKinds).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
                </select></label>
                <label>Chọn ảnh<input type="file" accept="image/*" disabled={busy} onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void resizePhoto(file).then(setCardPhoto).catch((reason: unknown) =>
                    setError(reason instanceof Error ? reason.message : "Ảnh không hợp lệ."));
                }} /></label>
                {cardPhoto && <div className="v2-actions"><img className="v2-card-image" src={cardPhoto} alt="Ảnh thẻ xem trước" referrerPolicy="no-referrer" />
                  <button type="button" onClick={() => setCardPhoto(null)}>Bỏ ảnh</button></div>}
                <div className="v2-actions">
                  <button className="v2-primary" type="submit" disabled={busy}>Lưu thẻ</button>
                  <button type="button" onClick={() => setEditingCard(undefined)}>Hủy</button>
                </div>
              </form>}
              {!workspace.cards.length && <p>Chưa có thẻ riêng.</p>}
              <ul className="v2-list">{workspace.cards.map((card) => <li key={card.id}>
                <CardImage card={card} />
                <strong>{card.vi} {card.hidden && <small>(đã ẩn)</small>}</strong>
                <button type="button" disabled={busy} onClick={() => {
                  openedRevision.current = workspace.updated_at; setEditingCard(card); setCardPhoto(card.photo ?? null);
                }}>Sửa</button>
                <button type="button" disabled={busy} onClick={() => {
                  const nextCards = workspace.cards.map((item) => item.id === card.id ? { ...item, hidden: !item.hidden } : item);
                  void saveWorkspace({ ...workspace, cards: nextCards }, card.hidden ? "Đã hiện lại thẻ." : "Đã ẩn thẻ.");
                }}>{card.hidden ? "Hiện lại" : "Ẩn"}</button>
              </li>)}</ul>
            </section>}

            {tab === "schedule" && <section>
              <h2>Quản lý lịch hằng ngày</h2>
              <button type="button" disabled={busy} onClick={() => setEditingSchedule(null)}>Thêm hoạt động</button>
              {editingSchedule !== undefined && <form key={editingSchedule?.id ?? "new"} className="v2-form" onSubmit={(event) => {
                event.preventDefault();
                if (editingSchedule && openedRevision.current !== workspace.updated_at) {
                  setError("Hồ sơ đã cập nhật. Hãy mở lại hoạt động để xem bản mới.");
                  return;
                }
                const fields = new FormData(event.currentTarget);
                const nextItem: Activity = {
                  ...editingSchedule,
                  id: editingSchedule?.id ?? crypto.randomUUID().slice(0, 12),
                  vi: String(fields.get("vi")).trim(),
                  en: String(fields.get("en") ?? "").trim(),
                  cardId: String(fields.get("card") ?? "") || null,
                  hidden: editingSchedule?.hidden ?? false,
                };
                const nextSchedule = editingSchedule
                  ? workspace.schedule.map((item) => item.id === editingSchedule.id ? nextItem : item)
                  : [...workspace.schedule, nextItem];
                void saveWorkspace({ ...workspace, schedule: nextSchedule }, "Đã lưu lịch lên máy chủ.")
                  .then((saved) => { if (saved) setEditingSchedule(undefined); });
              }}>
                <h3>{editingSchedule ? "Sửa hoạt động" : "Thêm hoạt động"}</h3>
                <label>Tên tiếng Việt<input name="vi" required maxLength={80} defaultValue={editingSchedule?.vi} /></label>
                <label>Tên tiếng Anh (tùy chọn)<input name="en" maxLength={80} defaultValue={editingSchedule?.en} /></label>
                <label>Thẻ minh họa<select name="card" defaultValue={editingSchedule?.cardId ?? ""}>
                  <option value="">Biểu tượng mặc định</option>
                  {allScheduleCards.map((card) => <option key={card.id} value={card.id}>{card.vi}</option>)}
                </select></label>
                <div className="v2-actions">
                  <button className="v2-primary" type="submit" disabled={busy}>Lưu hoạt động</button>
                  <button type="button" onClick={() => setEditingSchedule(undefined)}>Hủy</button>
                </div>
              </form>}
              {!workspace.schedule.length && <p>Chưa có lịch đã đồng bộ.</p>}
              <ol className="v2-list">{workspace.schedule.map((item, index) => <li key={item.id}>
                <strong>{item.vi} {marks[item.id] && <small>· Đã xong hôm nay</small>} {item.hidden && <small>(đã ẩn)</small>}</strong>
                <button type="button" disabled={busy} onClick={() => {
                  openedRevision.current = workspace.updated_at; setEditingSchedule(item);
                }}>Sửa</button>
                {!item.hidden && <>
                  <button type="button" disabled={busy || visibleSchedule[0]?.id === item.id} onClick={() => {
                    const next = [...workspace.schedule];
                    let target = index - 1;
                    while (target >= 0 && next[target].hidden) target -= 1;
                    if (target >= 0) {
                      [next[index], next[target]] = [next[target], next[index]];
                      void saveWorkspace({ ...workspace, schedule: next }, "Đã cập nhật thứ tự lịch.");
                    }
                  }}>Lên</button>
                  <button type="button" disabled={busy || visibleSchedule[visibleSchedule.length - 1]?.id === item.id} onClick={() => {
                    const next = [...workspace.schedule];
                    let target = index + 1;
                    while (target < next.length && next[target].hidden) target += 1;
                    if (target < next.length) {
                      [next[index], next[target]] = [next[target], next[index]];
                      void saveWorkspace({ ...workspace, schedule: next }, "Đã cập nhật thứ tự lịch.");
                    }
                  }}>Xuống</button>
                </>}
                <button type="button" disabled={busy} onClick={() => {
                  const next = workspace.schedule.map((entry) => entry.id === item.id ? { ...entry, hidden: !entry.hidden } : entry);
                  void saveWorkspace({ ...workspace, schedule: next }, item.hidden ? "Đã hiện lại hoạt động." : "Đã ẩn hoạt động.");
                }}>{item.hidden ? "Hiện lại" : "Ẩn"}</button>
              </li>)}</ol>
            </section>}

            {tab === "settings" && <form className="v2-form" onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void saveWorkspace({
                ...workspace,
                child_name: String(fields.get("childName") ?? "").trim().slice(0, 30),
                settings: {
                  columns: Number(fields.get("columns")) === 2 ? 2 : 3,
                  rate: Number(fields.get("rate")) === 0.8 ? 0.8 : 1,
                  autoRead: fields.has("autoRead"),
                  translations: fields.has("translations"),
                },
              }, "Đã lưu cài đặt từ xa. Thiết bị của bé sẽ tự cập nhật.");
            }}>
              <h2>Cài đặt thiết bị của bé</h2>
              <label>Biệt danh của con<input name="childName" maxLength={30} defaultValue={workspace.child_name} /></label>
              <label>Số cột tối đa<select name="columns" defaultValue={workspace.settings.columns}>
                <option value="2">2 cột</option><option value="3">3 cột</option>
              </select></label>
              <label>Tốc độ giọng đọc<select name="rate" defaultValue={workspace.settings.rate}>
                <option value="0.8">0,8×</option><option value="1">1×</option>
              </select></label>
              <label className="v2-toggle"><input type="checkbox" name="autoRead" defaultChecked={workspace.settings.autoRead} />Đọc khi chạm thẻ</label>
              <label className="v2-toggle"><input type="checkbox" name="translations" defaultChecked={workspace.settings.translations} />Hiện bản dịch trên thẻ</label>
              <p>Tùy chọn lưu lịch sử và đồng bộ nằm trong Góc phụ huynh trên từng thiết bị.</p>
              <button className="v2-primary" type="submit" disabled={busy}>Lưu cài đặt từ xa</button>
            </form>}

            {tab === "history" && <section>
              <h2>Lịch sử hội thoại đã đồng bộ</h2>
              <Timeline items={turns} play={play} />
              {more && <button type="button" disabled={busy} onClick={() => void reload(true)}>Xem các lượt trước</button>}
              <h3>Điều EVE ghi nhớ</h3>
              {!memories.length ? <p>Chưa có sở thích đã đồng bộ.</p> : <ul className="v2-list">{memories.map((item) => <li key={item.id}><strong>{item.fact}</strong></li>)}</ul>}
            </section>}
          </div>
        </>}
    </main>
  </div>;
}
