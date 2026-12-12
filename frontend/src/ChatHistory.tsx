import { useEffect, useState } from "react";
import { device, type ChatHistory as History, type SavedTurn, type VoicebotConfig, post } from "./deviceApi";

const CLOUD_STATUS_LABELS: Record<string, string> = {
  ok: "AI trực tuyến — GroqCloud",
  offline: "AI ngoại tuyến",
  disabled: "Cloud AI chưa được kích hoạt",
  consent_required: "Cloud AI chưa đáp ứng điều kiện sử dụng",
  unavailable: "Cloud AI tạm thời không khả dụng",
  limit: "Cloud AI đã hết hạn mức",
};

const VOICEBOT_TOPICS: { id: string; label: string }[] = [
  { id: "vocab", label: "Học từ vựng" },
  { id: "animals", label: "Động vật và thiên nhiên" },
  { id: "daily", label: "Giao tiếp hằng ngày" },
  { id: "emotions", label: "Cảm xúc cơ bản" },
  { id: "colors", label: "Màu sắc và đồ vật" },
  { id: "stories", label: "Kể chuyện giáo dục" },
];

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
  const patch = (update: Partial<Pick<History, "saveHistory" | "cloudSync" | "onlineAi" | "voicebotConfig">>) => {
    void run(async () => {
      await post("chat/parent/settings", {
        saveHistory: snapshot.saveHistory, cloudSync: snapshot.cloudSync, onlineAi: snapshot.onlineAi,
        voicebotConfig: snapshot.voicebotConfig, ...update,
      }, { token });
      if (update.cloudSync) await post("chat/sync");
    });
  };
  const updateConfig = (next: Partial<VoicebotConfig>) => {
    patch({ voicebotConfig: { ...snapshot.voicebotConfig, ...next } });
  };
  const toggleTopic = (topicId: string, checked: boolean) => {
    const current = snapshot.voicebotConfig.topics;
    const next = checked
      ? VOICEBOT_TOPICS.map((t) => t.id).filter((id) => id === topicId || current.includes(id))
      : current.filter((id) => id !== topicId);
    if (next.length > 0) updateConfig({ topics: next });
  };
  return <section>
    <h2>Cấu hình VoiceBot</h2>
    <p role="status"><strong>Trạng thái AI trẻ em:</strong> {CLOUD_STATUS_LABELS[snapshot.cloudStatus ?? "offline"] ?? CLOUD_STATUS_LABELS.offline}</p>
    <label className="v2-toggle"><input type="checkbox" disabled={busy || (!snapshot.onlineAi && !snapshot.canOnline)}
      checked={snapshot.onlineAi}
      onChange={(event) => patch({ onlineAi: event.target.checked })} />Bật quyền sử dụng AI trực tuyến cho hồ sơ này (máy chủ quyết định kích hoạt và tự về Offline AI khi chưa mở)</label>
    {snapshot.onlineAi && <button type="button" disabled={busy} onClick={() => patch({ onlineAi: false })}>Thu hồi quyền Cloud AI</button>}
    {!snapshot.canOnline && <p>Đăng nhập tài khoản phụ huynh trong Quyền riêng tư để kích hoạt AI trực tuyến.</p>}
    <div className="v2-form">
      <label>Nhóm tuổi<select disabled={busy} value={snapshot.voicebotConfig.ageGroup}
        onChange={(event) => updateConfig({ ageGroup: event.target.value as VoicebotConfig["ageGroup"] })}>
        <option value="3-5">3–5 tuổi — Mầm non</option>
        <option value="6-8">6–8 tuổi — Tiểu học</option>
        <option value="9-12">9–12 tuổi</option>
        <option value="13-17">13–17 tuổi</option>
      </select></label>
      <label>Chế độ AI<select disabled={busy} value={snapshot.voicebotConfig.aiMode}
        onChange={(event) => updateConfig({ aiMode: event.target.value as VoicebotConfig["aiMode"] })}>
        <option value="auto">Tự động — Cloud + Offline</option>
        <option value="online">Ưu tiên trực tuyến</option>
        <option value="offline">Chỉ ngoại tuyến</option>
      </select></label>
      <label>Độ dài câu trả lời<select disabled={busy} value={snapshot.voicebotConfig.replyLength}
        onChange={(event) => updateConfig({ replyLength: event.target.value as VoicebotConfig["replyLength"] })}>
        <option value="short">Ngắn — 1 đến 2 câu</option>
        <option value="medium">Vừa — 2 đến 3 câu</option>
      </select></label>
      <label>Giới hạn thời gian/ngày<select disabled={busy} value={snapshot.voicebotConfig.dailyLimitMinutes}
        onChange={(event) => updateConfig({ dailyLimitMinutes: Number(event.target.value) as VoicebotConfig["dailyLimitMinutes"] })}>
        <option value={15}>15 phút</option>
        <option value={30}>30 phút</option>
        <option value={45}>45 phút</option>
        <option value={60}>60 phút</option>
      </select></label>
    </div>
    <h3>Chủ đề được phép</h3>
    {VOICEBOT_TOPICS.map((topic) => <label key={topic.id} className="v2-toggle">
      <input type="checkbox" disabled={busy || (snapshot.voicebotConfig.topics.length === 1 && snapshot.voicebotConfig.topics[0] === topic.id)}
        checked={snapshot.voicebotConfig.topics.includes(topic.id)}
        onChange={(event) => toggleTopic(topic.id, event.target.checked)} />{topic.label}
    </label>)}
    <h3>Bảo vệ bắt buộc — Không thể tắt</h3>
    <ul className="v2-list">{snapshot.mandatoryProtections.map((item) => <li key={item}>
      <label className="v2-toggle"><input type="checkbox" checked disabled readOnly />{item}</label>
    </li>)}</ul>

    <h2>Lịch sử nói chuyện</h2>
    <label className="v2-toggle"><input type="checkbox" disabled={busy} checked={snapshot.saveHistory}
      onChange={(event) => patch({ saveHistory: event.target.checked })} />Lưu chữ, giọng bé và sở thích trên máy</label>
    <label className="v2-toggle"><input type="checkbox" disabled={busy || (!snapshot.cloudSync && !snapshot.canSync)} checked={snapshot.cloudSync}
      onChange={(event) => patch({ cloudSync: event.target.checked })} />Đồng bộ bản ghi và ghi nhớ lên tài khoản phụ huynh</label>
    {!snapshot.canSync && <p>Đăng nhập trong Quyền riêng tư để đồng bộ.</p>}
    <p>{snapshot.onlineAi ? "EVE ưu tiên AI trực tuyến có kiểm duyệt và tự động chuyển Offline AI khi mất mạng." : "EVE xử lý hội thoại bằng bộ phản hồi ngoại tuyến."}</p>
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
