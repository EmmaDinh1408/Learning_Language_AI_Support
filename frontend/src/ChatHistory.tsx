import { useEffect, useState } from "react";
import { device, type ChatHistory as History, type SavedTurn, post } from "./deviceApi";

type TimelineProps = { items: SavedTurn[]; play: (id: string) => Promise<void>; erase?: (session: string) => void };

export function Timeline({ items, play, erase }: TimelineProps) {
  const sessions = new Map<string, SavedTurn[]>();
  for (const turn of items) {
    const turns = sessions.get(turn.session_id) ?? [];
    turns.push(turn);
    sessions.set(turn.session_id, turns);
  }
  if (!items.length) return <p>Chưa có cuộc trò chuyện đã lưu.</p>;
  return <div>
    {[...sessions].map(([id, turns]) => <article className="v2-panel" key={id}>
      <h3>Phiên {new Date(turns[turns.length - 1].created_at).toLocaleString("vi")}</h3>
      <ol className="v2-chat-turns">
        {[...turns].reverse().map((turn) => <li key={turn.id}>
          <p><strong>Bé</strong> {turn.child}</p>
          <p><strong>EVE</strong> {turn.eve}</p>
          {turn.has_audio && <button type="button" onClick={() => void play(turn.id)}>Nghe giọng bé</button>}
        </li>)}
      </ol>
      {erase && <button type="button" onClick={() => erase(id)}>Xóa phiên</button>}
    </article>)}
  </div>;
}

export function ChatHistory({ token, replay, close }: { token: string; replay: (audio: Blob) => void; close: () => void }) {
  const [snapshot, setSnapshot] = useState<History>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [erase, setErase] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const failed = (reason: unknown) => {
    if (reason instanceof Error && "status" in reason && reason.status === 403) close();
    else setError(reason instanceof Error ? reason.message : "Chưa đọc được lịch sử.");
  };
  useEffect(() => {
    let active = true;
    void device.chatHistory(token).then((updated) => { if (active) setSnapshot(updated); })
      .catch((reason: unknown) => { if (active) failed(reason); });
    return () => { active = false; };
  }, [token]);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      await action();
      setSnapshot(await device.chatHistory(token));
    } catch (reason) { failed(reason); }
    finally { setBusy(false); }
  };
  if (!snapshot) return <p role="status">{error || "Đang mở lịch sử…"}</p>;
  const patch = (update: Partial<Pick<History, "saveHistory" | "cloudSync" | "onlineAi">>) => {
    void run(async () => {
      await post("chat/parent/settings", {
        saveHistory: snapshot.saveHistory, cloudSync: snapshot.cloudSync, onlineAi: snapshot.onlineAi, ...update,
      }, { token });
      if (update.cloudSync) await post("chat/sync");
    });
  };
  return <section>
    <h2>Lịch sử nói chuyện</h2>
    <label className="v2-toggle"><input type="checkbox" disabled={busy} checked={snapshot.saveHistory}
      onChange={(event) => patch({ saveHistory: event.target.checked })} />Lưu chữ, giọng bé và sở thích trên máy</label>
    <label className="v2-toggle"><input type="checkbox" disabled={busy || (!snapshot.cloudSync && !snapshot.canSync)} checked={snapshot.cloudSync}
      onChange={(event) => patch({ cloudSync: event.target.checked })} />Đồng bộ bản ghi và ghi nhớ lên tài khoản phụ huynh</label>
    {!snapshot.canSync && <p>Đăng nhập trong Quyền riêng tư để đồng bộ.</p>}
    <label className="v2-toggle"><input type="checkbox" disabled={busy || !snapshot.canOnline} checked={snapshot.onlineAi}
      onChange={(event) => patch({ onlineAi: event.target.checked })} />Cho phép AI trực tuyến xử lý văn bản hội thoại</label>
    <p>AI trực tuyến dùng bản chữ, ngữ cảnh gần đây và sở thích liên quan để trả lời. Bản ghi giọng bé đồng bộ qua tùy chọn lưu trữ ở trên.</p>
    {snapshot.cloudSync && <button type="button" disabled={busy} onClick={() => void run(async () => {
      const result = await post<{ status: string }>("chat/sync");
      setNotice(result.status === "synced" ? "Đã kiểm tra đồng bộ. Những lượt còn lại sẽ tiếp tục được gửi." :
        result.status === "signin" || result.status === "off" ? "Đăng nhập lại bằng tài khoản đã liên kết để đồng bộ."
          : "Dữ liệu sẽ đồng bộ khi kết nối sẵn sàng.");
    })}>Đồng bộ ngay</button>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {erase && <div className="v2-actions">
      <p>Xóa chữ và ghi âm của phiên này?</p>
      <button type="button" disabled={busy} onClick={() => void run(async () => {
        await post("chat/parent/erase-session", { sessionId: erase }, { token });
        setErase(undefined);
      })}>Xác nhận xóa</button>
      <button type="button" onClick={() => setErase(undefined)}>Hủy</button>
    </div>}
    <Timeline items={snapshot.turns} erase={setErase} play={async (id) => {
      try { replay(await device.chatAudio(token, id)); } catch (reason) { failed(reason); }
    }} />
    {snapshot.before && <button type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const page = await device.chatHistory(token, snapshot.before!);
        const seen = new Set(snapshot.turns.map((turn) => turn.id));
        setSnapshot({ ...page, turns: [...snapshot.turns, ...page.turns.filter((turn) => !seen.has(turn.id))] });
      } catch (reason) { failed(reason); } finally { setBusy(false); }
    }}>Xem các lượt trước</button>}
    <h3>Điều EVE ghi nhớ</h3>
    {!snapshot.memories.length && <p>Chưa có sở thích đã lưu.</p>}
    <ul className="v2-list">{snapshot.memories.map((memory) => <li key={memory.id}>
      {editing === memory.id ? <form className="v2-actions" onSubmit={(event) => {
        event.preventDefault();
        const fact = new FormData(event.currentTarget).get("fact");
        void run(async () => { await post("chat/parent/memory", { id: memory.id, fact }, { token }); setEditing(undefined); });
      }}>
        <input name="fact" aria-label="Sở thích" maxLength={45} required defaultValue={memory.fact} />
        <button disabled={busy} type="submit">Lưu</button><button type="button" onClick={() => setEditing(undefined)}>Hủy</button>
      </form> : <>
        <strong>{memory.fact}</strong>
        <button type="button" onClick={() => setEditing(memory.id)}>Sửa</button>
        <button type="button" disabled={busy} onClick={() => void run(() =>
          post("chat/parent/memory", { id: memory.id, fact: null }, { token }))}>Quên mục này</button>
      </>}
    </li>)}</ul>
  </section>;
}
