import { useState } from "react";
import { Archive, ArrowDown, ArrowUp, Copy, Eye, EyeOff, FolderPlus, Pencil, Trash2 } from "lucide-react";
import type { Language } from "./api";
import { TopicIcon } from "./ChildActivities";
import { type Card, type TopicItem, post } from "./deviceApi";

const COLORS = [
  { id: "sky", label: "Xanh dịu" },
  { id: "mint", label: "Xanh bạc hà" },
  { id: "amber", label: "Vàng ấm" },
  { id: "lavender", label: "Tím nhạt" },
  { id: "coral", label: "San hô nhẹ" },
  { id: "teal", label: "Ngọc lam" },
  { id: "sage", label: "Xanh lá non" },
  { id: "rose", label: "Hồng phấn" },
];
const COLOR_LABELS_EN: Record<string, string> = {
  sky: "Soft blue",
  mint: "Mint green",
  amber: "Warm yellow",
  lavender: "Light purple",
  coral: "Soft coral",
  teal: "Teal",
  sage: "Sage green",
  rose: "Dusty pink",
};

const ICONS = [
  "sparkles", "heart", "apple", "milk", "coffee", "laugh", "game", "moon",
  "sun", "person", "leaf", "book", "music", "home", "school", "star", "paw", "car",
];

type TopicForm = {
  id?: string;
  vi: string;
  en: string;
  icon: string;
  color: string;
  description: string;
};

const blankTopic = (): TopicForm => ({ vi: "", en: "", icon: "sparkles", color: "sky", description: "" });

export function TopicManager({ token, topics, cards, language, onChanged }: {
  token: string;
  topics: TopicItem[];
  cards: Card[];
  language: Language;
  onChanged: () => void;
}) {
  const label = (vi: string, en: string) => language === "vi" ? vi : en;
  const [form, setForm] = useState<TopicForm>(blankTopic);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ topic: TopicItem; mode: "archive" | "delete" } | null>(null);
  const [moveToTopicId, setMoveToTopicId] = useState("");

  const activeTopics = topics.filter((t) => t.status === "active");
  const cardCountByTopic = new Map<string, number>();
  for (const c of cards) {
    cardCountByTopic.set(c.category, (cardCountByTopic.get(c.category) ?? 0) + 1);
  }

  const run = async (body: object, okText: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post("parent/topic", body, { token });
      setNotice(okText);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Chưa cập nhật được chủ đề.", "Could not update the topic."));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vi.trim()) {
      setError(label("Hãy nhập tên chủ đề tiếng Việt.", "Enter a Vietnamese topic name."));
      return;
    }
    await run(
      {
        operation: "save",
        id: form.id,
        vi: form.vi.trim(),
        en: form.en.trim(),
        icon: form.icon,
        color: form.color,
        description: form.description.trim(),
      },
      form.id ? label("Đã lưu chỉnh sửa chủ đề.", "Topic changes saved.") : label("Đã tạo chủ đề mới cho bé.", "New topic created."),
    );
    setEditing(false);
    setForm(blankTopic());
  };

  return (
    <section className="eve-card-panel">
      <div className="eve-section-header">
        <div>
          <h2>{label("Quản lý chủ đề giao tiếp & học tập", "Manage communication and learning topics")}</h2>
          <p className="v2-note">{label("Thêm chủ đề riêng theo sở thích của bé (Động vật, Phương tiện, Lớp học...), sắp xếp lại thứ tự hoặc ẩn bớt chủ đề chưa dùng.", "Add topics based on your child's interests (animals, vehicles, school), reorder them, or hide unused topics.")}</p>
        </div>
        <button type="button" className="v2-primary" disabled={busy} onClick={() => { setForm(blankTopic()); setEditing(true); setError(""); }}>
          <FolderPlus aria-hidden="true" />{label("Tạo chủ đề mới", "Create topic")}
        </button>
      </div>

      {notice && <p className="eve-feedback is-good" role="status">{notice}</p>}
      {error && <p className="eve-feedback is-try" role="alert">{error}</p>}

      {editing && (
        <form className="eve-subcard v2-form" onSubmit={(e) => void submit(e)}>
          <h3>{form.id ? label("Chỉnh sửa chủ đề", "Edit topic") : label("Tạo chủ đề mới", "Create topic")}</h3>
          <div className="eve-form-grid">
            <label>{label("Tên chủ đề (Tiếng Việt)", "Topic name (Vietnamese)")}
              <input value={form.vi} maxLength={40} required placeholder={label("Ví dụ: Động vật, Phương tiện", "Example: Animals, Vehicles")}
                onChange={(e) => setForm({ ...form, vi: e.target.value })} />
            </label>
            <label>{label("Tên tiếng Anh (tùy chọn)", "English name (optional)")}
              <input value={form.en} maxLength={40} placeholder={label("Ví dụ: Animals, Vehicles", "Example: Animals, Vehicles")}
                onChange={(e) => setForm({ ...form, en: e.target.value })} />
            </label>
            <label>{label("Màu thẻ chủ đề", "Topic color")}
              <select value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })}>
                {COLORS.map((c) => <option key={c.id} value={c.id}>{language === "vi" ? c.label : COLOR_LABELS_EN[c.id] ?? c.label}</option>)}
              </select>
            </label>
            <label>{label("Biểu tượng", "Icon")}
              <select value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })}>
                {ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
              </select>
            </label>
          </div>
          <label>{label("Mô tả ngắn", "Short description")}
            <input value={form.description} maxLength={160} placeholder={label("Giúp bé gọi tên những đồ vật hoặc con vật bé thích", "Help your child name objects or animals they like")}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <div className="v2-actions">
            <button type="submit" className="v2-primary" disabled={busy}>{label("Lưu chủ đề", "Save topic")}</button>
            <button type="button" onClick={() => setEditing(false)}>{label("Hủy", "Cancel")}</button>
          </div>
        </form>
      )}

      {deleteTarget && (
        <div className="eve-subcard" role="dialog" aria-label={label("Xác nhận lưu trữ hoặc xóa chủ đề", "Confirm archive or delete topic")}>
          <h4>{deleteTarget.mode === "delete" ? label("Xóa chủ đề", "Delete topic") : label("Lưu trữ chủ đề", "Archive topic")}: {deleteTarget.topic[language] || deleteTarget.topic.vi}</h4>
          <p className="v2-note">
            {label("Chủ đề này đang có", "This topic has")} <strong>{cardCountByTopic.get(deleteTarget.topic.id) ?? 0}</strong> {label("thẻ.", "cards.")}
            {(cardCountByTopic.get(deleteTarget.topic.id) ?? 0) > 0
              ? ` ${label("Hãy chọn chủ đề đích để chuyển toàn bộ thẻ sang an toàn trước khi hoàn tất.", "Choose a destination topic to safely move all cards before continuing.")}`
              : ` ${label("Bạn có chắc chắn muốn thực hiện thao tác này?", "Are you sure you want to continue?")}`}
          </p>
          {(cardCountByTopic.get(deleteTarget.topic.id) ?? 0) > 0 && (
            <label>{label("Chuyển thẻ sang chủ đề", "Move cards to topic")}
              <select value={moveToTopicId} onChange={(e) => setMoveToTopicId(e.target.value)}>
                <option value="">-- {label("Chọn chủ đề đích", "Choose destination topic")} --</option>
                {activeTopics.filter((t) => t.id !== deleteTarget.topic.id).map((t) => (
                  <option key={t.id} value={t.id}>{t[language] || t.vi}</option>
                ))}
              </select>
            </label>
          )}
          <div className="v2-actions">
            <button
              type="button"
              className="v2-primary"
              disabled={busy || ((cardCountByTopic.get(deleteTarget.topic.id) ?? 0) > 0 && !moveToTopicId)}
              onClick={async () => {
                await run(
                  { operation: deleteTarget.mode, id: deleteTarget.topic.id, moveToTopicId: moveToTopicId || undefined },
                  deleteTarget.mode === "delete" ? label("Đã xóa chủ đề an toàn.", "Topic safely deleted.") : label("Đã lưu trữ chủ đề.", "Topic archived."),
                );
                setDeleteTarget(null);
                setMoveToTopicId("");
              }}
            >{label("Xác nhận", "Confirm")}</button>
            <button type="button" onClick={() => { setDeleteTarget(null); setMoveToTopicId(""); }}>{label("Hủy", "Cancel")}</button>
          </div>
        </div>
      )}

      <ol className="v2-list">
        {activeTopics.map((topic, index) => (
          <li key={topic.id} className={`eve-topic-row eve-color-${topic.color}`}>
            <span className="eve-topic-icon"><TopicIcon name={topic.icon} /></span>
            <div className="eve-schedule-info">
              <strong>{topic[language] || topic.vi}</strong>
              <span className="v2-note">
                {cardCountByTopic.get(topic.id) ?? 0} {label("thẻ", "cards")}
                {topic.builtIn ? ` · ${label("Mặc định", "Built-in")}` : ` · ${label("Tự tạo", "Custom")}`}
                {topic.hidden ? ` · ${label("Đang ẩn với bé", "Hidden from child")}` : ""}
              </span>
              {topic.description && <span className="v2-note">{topic.description}</span>}
            </div>
            <div className="v2-actions">
              <button type="button" aria-label={label("Đưa lên", "Move up")} disabled={busy || index === 0}
                onClick={() => void run({ operation: "up", id: topic.id }, label("Đã đổi thứ tự chủ đề.", "Topic order updated."))}>
                <ArrowUp aria-hidden="true" />
              </button>
              <button type="button" aria-label={label("Đưa xuống", "Move down")} disabled={busy || index === activeTopics.length - 1}
                onClick={() => void run({ operation: "down", id: topic.id }, label("Đã đổi thứ tự chủ đề.", "Topic order updated."))}>
                <ArrowDown aria-hidden="true" />
              </button>
              <button type="button" disabled={busy} onClick={() => {
                setForm({ id: topic.id, vi: topic.vi, en: topic.en, icon: topic.icon, color: topic.color, description: topic.description });
                setEditing(true);
              }}>
                <Pencil aria-hidden="true" />{label("Sửa", "Edit")}
              </button>
              <button type="button" disabled={busy} onClick={() => void run(
                { operation: topic.hidden ? "show" : "hide", id: topic.id },
                topic.hidden ? label("Đã hiện lại chủ đề với bé.", "Topic is visible to the child again.") : label("Đã ẩn chủ đề khỏi màn hình bé.", "Topic hidden from the child's screen."),
              )}>
                {topic.hidden ? <><Eye aria-hidden="true" />{label("Hiện", "Show")}</> : <><EyeOff aria-hidden="true" />{label("Ẩn", "Hide")}</>}
              </button>
              <button type="button" disabled={busy} onClick={() => void run(
                { operation: "duplicate", id: topic.id, includeCards: false },
                label("Đã nhân bản chủ đề.", "Topic duplicated."),
              )}>
                <Copy aria-hidden="true" />{label("Nhân bản", "Duplicate")}
              </button>
              {!topic.builtIn && (
                <>
                  <button type="button" disabled={busy} onClick={() => { setDeleteTarget({ topic, mode: "archive" }); setMoveToTopicId(""); }}>
                    <Archive aria-hidden="true" />{label("Lưu trữ", "Archive")}
                  </button>
                  <button type="button" disabled={busy} onClick={() => { setDeleteTarget({ topic, mode: "delete" }); setMoveToTopicId(""); }}>
                    <Trash2 aria-hidden="true" />{label("Xóa", "Delete")}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
