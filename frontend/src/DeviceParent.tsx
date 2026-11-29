import { type FormEvent, useEffect, useState } from "react";
import type { Language } from "./api";
import { CardImage, defaultCards } from "./ChildActivities";
import content from "./content.json";
import { ChatHistory } from "./ChatHistory";
import { type Activity, type ActivityKind, type Card, type ParentState, type Settings, device, DeviceError, post } from "./deviceApi";

type Section = "progress" | "cards" | "schedule" | "settings" | "privacy" | "history";
type Save = (path: string, body: object, after?: () => void) => Promise<void>;
const labels: Record<ActivityKind, string> = { aac: "Giao tiếp AAC", practice: "Luyện nói", scenario: "Tình huống" };
const kinds = { noun: "Danh từ", verb: "Động từ", pronoun: "Đại từ", feeling: "Cảm xúc" };
const tabs = [
  ["progress", "Tiến độ"], ["cards", "Thẻ của bé"], ["schedule", "Quản lý lịch"],
  ["settings", "Cài đặt"], ["privacy", "Quyền riêng tư"],
  ["history", "Hội thoại"],
] as const;

const statusMessage = (error: unknown) => error instanceof DeviceError ? error.message : "Chưa kết nối được dữ liệu trên máy.";

function Progress({ state, day }: { state: ParentState; day: string }) {
  const [period, setPeriod] = useState("week");
  const days = Object.entries(state.days).filter(([date]) => period === "week" || date === day);
  const columns = Object.keys(labels) as ActivityKind[];
  const total = columns.map((kind) => days.reduce((sum, [, counts]) => sum + counts[kind], 0));
  return <section>
    <h2>Tiến độ sử dụng</h2>
    {!state.history && <p role="status">Lưu lịch sử đang tắt. Chỉ hiển thị dữ liệu đã lưu trước đây, nếu có.</p>}
    <label>Khoảng thời gian<select value={period} onChange={(event) => setPeriod(event.target.value)}>
      <option value="today">Hôm nay</option><option value="week">7 ngày lịch</option>
    </select></label>
    {total.every((count) => !count) ? <p role="status">Chưa có lượt sử dụng trong khoảng này.</p> :
      <div className="v2-table-wrap"><table>
        <thead><tr><th scope="col">Ngày</th>{columns.map((key) => <th key={key} scope="col">{labels[key]}</th>)}</tr></thead>
        <tbody>{days.map(([date, counts]) => <tr key={date}><th scope="row">{date.split("-").reverse().join("/")}</th>
          {columns.map((key) => <td key={key}>{counts[key]}</td>)}
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Tổng</th>{total.map((count, i) => <td key={columns[i]}>{count}</td>)}</tr></tfoot>
      </table></div>}
    <p>Số lượt phản ánh tần suất sử dụng. EVE không chấm điểm phát âm.</p>
  </section>;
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

function CardEditor({ card, save, busy, close }: { card: Card | null; save: Save; busy: boolean; close: () => void }) {
  const [photo, setPhoto] = useState(card?.photo ?? null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = async (file?: File) => {
    if (!file) return;
    setPhotoBusy(true); setError("");
    try { setPhoto(await resizePhoto(file)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Ảnh không hợp lệ."); }
    finally { setPhotoBusy(false); }
  };
  return <form className="v2-form" onSubmit={(event) => {
    event.preventDefault();
    if (photoBusy) return;
    const fields = new FormData(event.currentTarget);
    void save("card", {
      operation: "save", id: card?.id, vi: fields.get("vi"), en: fields.get("en"),
      category: fields.get("category"), kind: fields.get("kind"), photo,
    }, close);
  }}>
    <h3>{card ? "Sửa thẻ" : "Thêm thẻ"}</h3>
    <label>Nhãn tiếng Việt<input name="vi" required maxLength={80} defaultValue={card?.vi} /></label>
    <label>Nhãn tiếng Anh (tùy chọn)<input name="en" maxLength={80} defaultValue={card?.en} /></label>
    <label>Chủ đề<select name="category" defaultValue={card?.category}>
      {content.categories.map((category) => <option key={category.id} value={category.id}>{category.vi}</option>)}
    </select></label>
    <label>Loại thẻ<select name="kind" defaultValue={card?.kind}>
      {Object.entries(kinds).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <label>Chọn ảnh<input type="file" accept="image/*" disabled={photoBusy || busy} onChange={(event) => void pick(event.target.files?.[0])} /></label>
    <label>Chụp ảnh<input type="file" accept="image/*" capture="environment" disabled={photoBusy || busy} onChange={(event) => void pick(event.target.files?.[0])} /></label>
    {photo && <div className="v2-actions"><img className="v2-card-image" src={photo} alt="Ảnh thẻ xem trước" />
      <button type="button" onClick={() => setPhoto(null)}>Bỏ ảnh</button></div>}
    {error && <p role="alert">{error}</p>}
    <div className="v2-actions"><button className="v2-primary" type="submit" disabled={photoBusy || busy}>Lưu thẻ</button>
      <button type="button" onClick={close}>Hủy</button></div>
  </form>;
}

function Cards({ state, save, busy }: { state: ParentState; save: Save; busy: boolean }) {
  const [editing, setEditing] = useState<Card | null>();
  const [hide, setHide] = useState<string>();
  return <section>
    <h2>Thẻ của bé</h2>
    <button type="button" onClick={() => setEditing(null)}>Thêm thẻ</button>
    {editing !== undefined && <CardEditor key={editing?.id ?? "new"} card={editing} save={save} busy={busy} close={() => setEditing(undefined)} />}
    {!state.cards.length && <p>Chưa có thẻ riêng.</p>}
    <ul className="v2-list">{state.cards.map((card) => <li key={card.id}>
      <CardImage card={card} /><strong>{card.vi} {card.hidden && <small>(đã ẩn)</small>}</strong>
      <button type="button" disabled={busy} onClick={() => setEditing(card)}>Sửa</button>
      {hide === card.id ? <>
        <button type="button" disabled={busy} onClick={() => void save("card", { id: card.id, operation: "hide" }, () => setHide(undefined))}>Xác nhận ẩn</button>
        <button type="button" onClick={() => setHide(undefined)}>Hủy</button>
      </> : <button type="button" disabled={busy} onClick={() => {
        if (card.hidden) void save("card", { id: card.id, operation: "show" });
        else setHide(card.id);
      }}>{card.hidden ? "Hiện lại" : "Ẩn"}</button>}
    </li>)}</ul>
  </section>;
}

function Schedule({ state, save, busy }: { state: ParentState; save: Save; busy: boolean }) {
  const [editing, setEditing] = useState<Activity | null>();
  const [hide, setHide] = useState<string>();
  const cards = [...defaultCards, ...state.cards.filter((card) => !card.hidden || card.id === editing?.cardId)];
  const visible = state.schedule.filter((item) => !item.hidden);
  return <section>
    <h2>Quản lý lịch hằng ngày</h2>
    <button type="button" onClick={() => setEditing(null)}>Thêm hoạt động</button>
    {editing !== undefined && <form key={editing?.id ?? "new"} className="v2-form" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void save("schedule", { operation: "save", id: editing?.id, vi: fields.get("vi"),
        en: fields.get("en"), cardId: fields.get("card") || null }, () => setEditing(undefined));
    }}>
      <h3>{editing ? "Sửa hoạt động" : "Thêm hoạt động"}</h3>
      <label>Tên tiếng Việt<input name="vi" required maxLength={80} defaultValue={editing?.vi} /></label>
      <label>Tên tiếng Anh (tùy chọn)<input name="en" maxLength={80} defaultValue={editing?.en} /></label>
      <label>Thẻ minh họa<select name="card" defaultValue={editing?.cardId ?? ""}>
        <option value="">Biểu tượng mặc định</option>
        {cards.map((card) => <option key={card.id} value={card.id}>{card.vi}</option>)}
      </select></label>
      <div className="v2-actions"><button className="v2-primary" type="submit" disabled={busy}>Lưu hoạt động</button>
        <button type="button" onClick={() => setEditing(undefined)}>Hủy</button></div>
    </form>}
    <ol className="v2-list">{state.schedule.map((item) => <li key={item.id}>
      <strong>{item.vi} {item.hidden && <small>(đã ẩn)</small>}</strong>
      <button type="button" disabled={busy} onClick={() => setEditing(item)}>Sửa</button>
      {!item.hidden && <>
        <button type="button" disabled={busy || visible[0]?.id === item.id}
          aria-label={`Đưa ${item.vi} lên`} onClick={() => void save("schedule", { id: item.id, operation: "up" })}>Lên</button>
        <button type="button" disabled={busy || visible[visible.length - 1]?.id === item.id}
          aria-label={`Đưa ${item.vi} xuống`} onClick={() => void save("schedule", { id: item.id, operation: "down" })}>Xuống</button>
      </>}
      {hide === item.id ? <>
        <button type="button" disabled={busy} onClick={() => void save("schedule", { id: item.id, operation: "hide" }, () => setHide(undefined))}>Xác nhận ẩn</button>
        <button type="button" onClick={() => setHide(undefined)}>Hủy</button>
      </> : <button type="button" disabled={busy} onClick={() => {
        if (item.hidden) void save("schedule", { id: item.id, operation: "show" });
        else setHide(item.id);
      }}>{item.hidden ? "Hiện lại" : "Ẩn"}</button>}
    </li>)}</ol>
  </section>;
}

function Privacy({ state, save, busy, erased }: { state: ParentState; save: Save; busy: boolean; erased: () => void }) {
  const [action, setAction] = useState<"history" | "all" | "disconnect">();
  return <section>
    <h2>Quyền riêng tư</h2>
    <label className="v2-toggle"><input type="checkbox" disabled={busy} checked={state.history}
      onChange={(event) => void save("privacy", { history: event.target.checked, ai: state.ai })} />Lưu lịch sử sử dụng</label>
    <p>Lịch sử lưu loại lượt, thời điểm và kết quả đối sánh cho lượt luyện. Âm thanh và văn bản nhận dạng được xử lý trong bộ nhớ.</p>
    <label className="v2-toggle"><input type="checkbox" disabled={busy || !state.connected} checked={state.ai}
      onChange={(event) => void save("privacy", { history: state.history, ai: event.target.checked })} />Cho phép AI chọn nhánh tình huống</label>
    <p>Dịch vụ chỉ nhận mã tình huống, lượt, thẻ và ngôn ngữ. Âm thanh, biệt danh và câu nói của trẻ được xử lý trên máy.</p>
    <h3>Tài khoản demo</h3>
    <p role="status">{state.connected ? "Đã kết nối" : state.canConnect ? "Chưa kết nối" : "Chưa cấu hình Supabase cho bản này."}</p>
    {state.connected ? <button type="button" disabled={busy} onClick={() => setAction("disconnect")}>Ngắt kết nối</button> :
      state.canConnect && <form className="v2-form" onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void save("connect", { email: fields.get("email"), password: fields.get("password") });
      }}>
        <label>Email demo<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
        <label>Mật khẩu demo<input type="password" name="password" autoComplete="current-password" required maxLength={200} /></label>
        <button type="submit" className="v2-primary" disabled={busy}>Kết nối</button>
      </form>}
    {action === "disconnect" && <div className="v2-form">
      <p>Phiên tài khoản trên máy sẽ bị xóa và AI sẽ tắt. Hồ sơ của con vẫn dùng được.</p>
      <div className="v2-actions">
        <button type="button" disabled={busy} onClick={() => void save("disconnect", {}, () => setAction(undefined))}>Xác nhận ngắt kết nối</button>
        <button type="button" onClick={() => setAction(undefined)}>Hủy</button>
      </div>
    </div>}
    <h3>Xóa dữ liệu</h3>
    <div className="v2-actions">
      <button type="button" disabled={busy} onClick={() => setAction("history")}>Xóa lịch sử</button>
      <button type="button" disabled={busy} onClick={() => setAction("all")}>Đặt lại EVE</button>
    </div>
    {(action === "history" || action === "all") && <form key={action} className="v2-form" onSubmit={(event) => {
      event.preventDefault();
      const pin = new FormData(event.currentTarget).get("pin");
      void save("erase", { pin, scope: action }, () => { setAction(undefined); if (action === "all") erased(); });
    }}>
      <p>{action === "history" ? "Xóa toàn bộ lượt sử dụng Version 2 và giữ hồ sơ." :
        "Xóa hồ sơ Version 2, thẻ và ảnh riêng, lịch, tùy chọn, lịch sử và phiên. EVE sẽ trở về bảng AAC mẫu."}</p>
      <label>Xác nhận PIN<input type="password" name="pin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
      <div className="v2-actions"><button type="submit" disabled={busy}>Xác nhận xóa</button>
        <button type="button" onClick={() => setAction(undefined)}>Hủy</button></div>
    </form>}
  </section>;
}

function SettingsPanel({ settings, save, busy, language, changeLanguage, previewRate }: {
  settings: Settings; save: Save; busy: boolean; language: Language;
  changeLanguage: (value: Language) => void; previewRate: (rate: Settings["rate"]) => void;
}) {
  return <form className="v2-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void save("settings", { columns: Number(fields.get("columns")), rate: Number(fields.get("rate")),
      autoRead: fields.has("autoRead"), translations: fields.has("translations") },
      () => changeLanguage(fields.get("language") === "en" ? "en" : "vi"));
  }}>
    <h2>Cài đặt giao tiếp</h2>
    <label>Ngôn ngữ<select name="language" defaultValue={language}>
      <option value="vi">Tiếng Việt</option><option value="en">English</option>
    </select></label>
    <label>Số cột tối đa<select name="columns" defaultValue={settings.columns}>
      <option value="2">2 cột</option><option value="3">3 cột</option>
    </select></label>
    <label>Tốc độ giọng đọc<select name="rate" defaultValue={settings.rate}>
      <option value="0.8">0,8×</option><option value="1">1×</option>
    </select></label>
    <label className="v2-toggle"><input type="checkbox" name="autoRead" defaultChecked={settings.autoRead} />Đọc khi chạm thẻ</label>
    <label className="v2-toggle"><input type="checkbox" name="translations" defaultChecked={settings.translations} />Hiện bản dịch trên thẻ</label>
    <div className="v2-actions">
      <button type="button" onClick={(event) => previewRate(Number(new FormData(event.currentTarget.form!).get("rate")) === 0.8 ? 0.8 : 1)}>Nghe thử</button>
      <button className="v2-primary" type="submit" disabled={busy}>Lưu cài đặt</button>
    </div>
  </form>;
}

export function DeviceParent({ token, day, close, eraseDevice, reloadChild, language, changeLanguage, previewRate, voiceError, replay }: {
  token: string; day: string; close: (notify?: boolean) => void; eraseDevice: () => void; reloadChild: () => Promise<void>;
  language: Language; changeLanguage: (value: Language) => void; previewRate: (rate: Settings["rate"]) => void; voiceError: string;
  replay: (audio: Blob) => void;
}) {
  const [section, setSection] = useState<Section>("progress");
  const [state, setState] = useState<ParentState>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void device.parent(day, token).then((updated) => { if (active) setState(updated); }).catch((reason: unknown) => {
      if (!active) return;
      if (reason instanceof DeviceError && reason.status === 403) close(false);
      else setError(statusMessage(reason));
    });
    return () => { active = false; };
  }, [close, day, token]);
  const save: Save = async (path, body, after) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await post(`parent/${path}`, body, { token });
      if (path === "erase" && "scope" in body && body.scope === "all") { after?.(); return; }
      setState(await device.parent(day, token));
      setNotice(path === "erase" ? "Đã xóa lịch sử." : "Đã lưu thay đổi.");
      after?.();
      void reloadChild();
    } catch (reason) {
      if (reason instanceof DeviceError && reason.status === 403 && reason.message.startsWith("Góc phụ huynh")) close(false);
      else setError(statusMessage(reason));
    } finally { setBusy(false); }
  };
  return <div className="v2-shell">
    <header className="v2-header"><span className="v2-brand">EVE · Góc phụ huynh</span>
      <button type="button" onClick={() => close()}>Về chế độ trẻ</button></header>
    <main className="v2-main">
      <h1>Góc phụ huynh</h1>
      <nav className="v2-topics" aria-label="Quản lý EVE">{tabs.map(([id, title]) =>
        <button type="button" key={id} aria-current={section === id ? "page" : undefined} onClick={() => {
          setSection(id); setNotice(""); setError("");
        }}>{title}</button>)}</nav>
      {(error || voiceError) && <p role="alert" className="v2-message">{error || voiceError}</p>}
      {notice && <p role="status" className="v2-message">{notice}</p>}
      {!state && !error && <p role="status">Đang tải dữ liệu…</p>}
      {state && <div className="v2-panel">
        {section === "progress" && <Progress state={state} day={day} />}
        {section === "cards" && <Cards state={state} save={save} busy={busy} />}
        {section === "schedule" && <Schedule state={state} save={save} busy={busy} />}
        {section === "settings" && <SettingsPanel settings={state.settings} save={save} busy={busy} language={language}
          changeLanguage={changeLanguage} previewRate={previewRate} />}
        {section === "privacy" && <Privacy state={state} save={save} busy={busy} erased={eraseDevice} />}
        {section === "history" && <ChatHistory token={token} replay={replay} close={() => close(false)} />}
      </div>}
    </main>
  </div>;
}
