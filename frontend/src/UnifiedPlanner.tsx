import { useEffect, useState } from "react";
import {
  AlertTriangle, Calendar, Check, ChevronLeft, ChevronRight, Clock, Copy, History, Plus, Save, Sparkles, Trash2,
} from "lucide-react";
import type { Language } from "./api";
import { CardImage } from "./ChildActivities";
import {
  type Card, type DayPlan, type PlanActivity, type PlanActivityType, type TopicItem, type WeekPlanV41,
  dayKey, device, post,
} from "./deviceApi";

const WEEKDAY_SHORT: Record<Language, string[]> = {
  vi: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};
const WEEKDAY_FULL: Record<Language, string[]> = {
  vi: ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"],
  en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};
const ACTIVITY_TYPE_OPTIONS: { value: PlanActivityType; vi: string; en: string }[] = [
  { value: "aac", vi: "Ôn thẻ giao tiếp (AAC)", en: "Communication cards (AAC)" },
  { value: "lesson", vi: "Bài học ngắn", en: "Short lesson" },
  { value: "scenario", vi: "Tình huống giao tiếp", en: "Communication scenario" },
  { value: "practice", vi: "Luyện nói nhẹ", en: "Gentle speaking practice" },
  { value: "routine", vi: "Sinh hoạt hằng ngày", en: "Daily routine" },
  { value: "freeplay", vi: "Vui chơi tự do", en: "Free play" },
];

function formatDate(iso: string, language: Language): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(language === "vi" ? "vi-VN" : "en-US", {
    day: "numeric", month: "short", year: "numeric",
  }).format(new Date(y, m - 1, d));
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return dayKey(dt);
}

type DraftForm = {
  id?: string;
  startTime: string;
  endTime: string;
  durationMin: number;
  titleVi: string;
  titleEn: string;
  activityType: PlanActivityType;
  cardId: string;
  topicId: string;
  notes: string;
  repeatWeekly: boolean;
};

const emptyForm = (): DraftForm => ({
  startTime: "08:00",
  endTime: "08:20",
  durationMin: 20,
  titleVi: "",
  titleEn: "",
  activityType: "aac",
  cardId: "",
  topicId: "",
  notes: "",
  repeatWeekly: false,
});

export function UnifiedPlanner({ token, cards, topics, language, onChanged }: {
  token: string;
  cards: Card[];
  topics: TopicItem[];
  language: Language;
  onChanged: () => void;
}) {
  const label = (vi: string, en: string) => language === "vi" ? vi : en;
  const [selectedDate, setSelectedDate] = useState(() => dayKey());
  const [week, setWeek] = useState<WeekPlanV41 | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<DraftForm>(emptyForm);
  const [showCopy, setShowCopy] = useState(false);
  const [copyTargets, setCopyTargets] = useState<string[]>([]);
  const [showVersions, setShowVersions] = useState(false);

  const loadWeek = async (anchor = selectedDate, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const data = await device.planV41(anchor, token, signal);
      if (!signal?.aborted) setWeek(data);
    } catch {
      if (!signal?.aborted) setError(label("Chưa tải được lịch học theo tuần.", "Could not load the weekly schedule."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const ctrl = new AbortController();
    void loadWeek(selectedDate, ctrl.signal);
    return () => ctrl.abort();
  }, [selectedDate, token]);

  const activeDay: DayPlan | undefined = week?.days.find((d) => d.date === selectedDate) ?? week?.days[0];
  const dayLabel = activeDay ? `${WEEKDAY_FULL[language][activeDay.weekday]} (${formatDate(activeDay.date, language)})` : formatDate(selectedDate, language);

  const runAction = async (body: object, successText: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post("parent/plan", body, { token });
      setNotice(successText);
      await loadWeek(selectedDate);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : label("Chưa lưu được thay đổi lịch học.", "Could not save schedule changes."));
    } finally {
      setBusy(false);
    }
  };

  const openAdd = () => {
    setForm(emptyForm());
    setEditorOpen(true);
    setError("");
  };

  const openEdit = (item: PlanActivity) => {
    setForm({
      id: item.id,
      startTime: item.startTime || "",
      endTime: item.endTime || "",
      durationMin: item.durationMin || 15,
      titleVi: item.titleVi,
      titleEn: item.titleEn || "",
      activityType: item.activityType,
      cardId: item.cardId || "",
      topicId: item.topicId || "",
      notes: item.notes || "",
      repeatWeekly: item.repeatWeekly,
    });
    setEditorOpen(true);
    setError("");
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titleVi.trim()) {
      setError(label("Hãy nhập tên hoạt động.", "Enter an activity name."));
      return;
    }
    await runAction(
      {
        operation: "save",
        id: form.id,
        planDate: selectedDate,
        startTime: form.startTime,
        endTime: form.endTime,
        durationMin: form.durationMin,
        titleVi: form.titleVi.trim(),
        titleEn: form.titleEn.trim(),
        activityType: form.activityType,
        cardId: form.cardId || null,
        topicId: form.topicId || null,
        notes: form.notes.trim(),
        repeatWeekly: form.repeatWeekly,
      },
      form.id ? label(`Đã cập nhật hoạt động cho ${dayLabel}.`, `Activity updated for ${dayLabel}.`) : label(`Đã thêm hoạt động vào ${dayLabel}.`, `Activity added to ${dayLabel}.`),
    );
    setEditorOpen(false);
    setForm(emptyForm());
  };

  const cardById = new Map(cards.map((c) => [c.id, c]));

  return (
    <section className="eve-card-panel">
      <div className="eve-section-header">
        <div>
          <h2><Calendar aria-hidden="true" /> {label("Lịch học & Kế hoạch theo ngày", "Schedule & daily plan")}</h2>
          <p className="v2-note">{label("Chọn đúng ngày trong tuần để thêm hoạt động. Các ngày khác luôn được tách biệt rõ ràng.", "Select a day of the week to add activities. Each day is managed separately.")}</p>
        </div>
        <div className="v2-actions">
          <button type="button" onClick={() => setSelectedDate(shiftIsoDate(selectedDate, -7))}>
            <ChevronLeft aria-hidden="true" />{label("Tuần trước", "Previous week")}
          </button>
          <button type="button" onClick={() => setSelectedDate(dayKey())}>{label("Hôm nay", "Today")}</button>
          <button type="button" onClick={() => setSelectedDate(shiftIsoDate(selectedDate, 7))}>
            {label("Tuần sau", "Next week")}<ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 7-day strip */}
      {week && (
        <div className="eve-day-strip" role="tablist" aria-label={label("Chọn ngày trong tuần", "Select day of the week")}>
          {week.days.map((d) => {
            const isSelected = d.date === selectedDate;
            const isToday = d.date === dayKey();
            return (
              <button
                key={d.date}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`eve-day-pill ${isSelected ? "is-selected" : ""} ${isToday ? "is-today" : ""}`}
                onClick={() => { setSelectedDate(d.date); setEditorOpen(false); setShowCopy(false); }}
              >
                <span className="eve-day-short">{WEEKDAY_SHORT[language][d.weekday]}</span>
                <strong>{d.date.slice(8)}/{d.date.slice(5, 7)}</strong>
                <span className="eve-day-count">
                  {d.items.length > 0 ? `${d.items.length} ${label("việc", "activities")}` : label("Trống", "Empty")}
                </span>
                {d.overlaps.length > 0 && <span className="eve-dot-warn" title={label("Có khung giờ trùng", "Time conflict")} />}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Day Header + Actions */}
      <div className="eve-day-detail-head">
        <div>
          <h3>{dayLabel}</h3>
          <p className="v2-note">
            {activeDay ? `${activeDay.items.length} ${label("hoạt động", "activities")}` : label("Đang tải…", "Loading…")}
            {week ? ` · ${label("Tuần", "Week")} ${formatDate(week.weekStart, language)} – ${formatDate(week.weekEnd, language)}` : ""}
          </p>
        </div>
        <div className="v2-actions">
          <button type="button" className="v2-primary" disabled={busy} onClick={openAdd}>
            <Plus aria-hidden="true" />{label("Thêm hoạt động", "Add activity")} — {WEEKDAY_SHORT[language][activeDay?.weekday ?? 0]}, {formatDate(selectedDate, language)}
          </button>
          <button type="button" disabled={busy || !activeDay?.items.length} onClick={() => { setShowCopy((v) => !v); setCopyTargets([]); }}>
            <Copy aria-hidden="true" />{label("Sao chép ngày", "Copy day")}
          </button>
          <button type="button" disabled={busy || !week} onClick={() => week && void runAction(
            { operation: "publish-week", weekStart: week.weekStart, summary: label(`Xuất bản tuần ${formatDate(week.weekStart, language)}`, `Published week of ${formatDate(week.weekStart, language)}`) },
            label("Đã xuất bản kế hoạch tuần và lưu vào lịch sử phiên bản.", "Weekly plan published and saved to version history."),
          )}>
            <Save aria-hidden="true" />{label("Xuất bản tuần", "Publish week")}
          </button>
          <button type="button" onClick={() => setShowVersions((v) => !v)}>
            <History aria-hidden="true" />{label("Phiên bản", "Versions")} ({week?.versions.length ?? 0})
          </button>
        </div>
      </div>

      {notice && <p className="eve-feedback is-good" role="status">{notice}</p>}
      {error && <p className="eve-feedback is-try" role="alert">{error}</p>}

      {/* Overlap Warning Banner */}
      {activeDay && activeDay.overlaps.length > 0 && (
        <div className="eve-overlap-banner" role="alert">
          <AlertTriangle aria-hidden="true" />
          <div>
            <strong>{label(`Cảnh báo trùng khung giờ trong ${dayLabel}:`, `Time conflict on ${dayLabel}:`)}</strong>
            <ul>
              {activeDay.overlaps.map((o, idx) => <li key={idx}>{o[language === "vi" ? "messageVi" : "messageEn"]}</li>)}
            </ul>
          </div>
        </div>
      )}

      {/* Copy Day Panel */}
      {showCopy && week && (
        <div className="eve-subcard">
          <h4>{label(`Sao chép lịch từ ${dayLabel} sang các ngày khác:`, `Copy the schedule from ${dayLabel} to other days:`)}</h4>
          <div className="eve-chip-row">
            {week.days.filter((d) => d.date !== selectedDate).map((d) => {
              const checked = copyTargets.includes(d.date);
              return (
                <button
                  key={d.date}
                  type="button"
                  className={checked ? "eve-chip is-active" : "eve-chip"}
                  onClick={() => setCopyTargets((prev) => checked ? prev.filter((x) => x !== d.date) : [...prev, d.date])}
                >
                  {checked && <Check aria-hidden="true" />} {WEEKDAY_SHORT[language][d.weekday]} ({formatDate(d.date, language)})
                </button>
              );
            })}
          </div>
          <div className="v2-actions">
            <button type="button" className="v2-primary" disabled={busy || !copyTargets.length} onClick={async () => {
              await runAction({ operation: "copy-day", sourceDate: selectedDate, targetDates: copyTargets, replace: false },
                label(`Đã sao chép sang ${copyTargets.length} ngày.`, `Copied to ${copyTargets.length} days.`));
              setShowCopy(false);
            }}>{label("Xác nhận sao chép", "Confirm copy")}</button>
            <button type="button" onClick={() => setShowCopy(false)}>{label("Đóng", "Close")}</button>
          </div>
        </div>
      )}

      {/* Add / Edit Activity Form */}
      {editorOpen && (
        <form className="eve-subcard v2-form" onSubmit={(e) => void submitForm(e)}>
          <h4>{form.id ? label(`Chỉnh sửa hoạt động — ${dayLabel}`, `Edit activity — ${dayLabel}`) : label(`Thêm hoạt động mới — ${dayLabel}`, `Add activity — ${dayLabel}`)}</h4>
          <div className="eve-form-grid">
            <label>{label("Tên hoạt động (Tiếng Việt)", "Activity name (Vietnamese)")}
              <input value={form.titleVi} maxLength={80} required placeholder={label("Ví dụ: Ôn thẻ Đồ ăn sáng", "Example: Breakfast food cards")}
                onChange={(e) => setForm({ ...form, titleVi: e.target.value })} />
            </label>
            <label>{label("Tên tiếng Anh (tùy chọn)", "English name (optional)")}
              <input value={form.titleEn} maxLength={80} placeholder="Example: Morning food cards"
                onChange={(e) => setForm({ ...form, titleEn: e.target.value })} />
            </label>
            <label>{label("Giờ bắt đầu", "Start time")}
              <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            </label>
            <label>{label("Giờ kết thúc", "End time")}
              <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            </label>
            <label>{label("Loại hoạt động", "Activity type")}
              <select value={form.activityType} onChange={(e) => setForm({ ...form, activityType: e.target.value as PlanActivityType })}>
                {ACTIVITY_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o[language]}</option>)}
              </select>
            </label>
            <label>{label("Thẻ hình minh họa", "Illustration card")}
              <select value={form.cardId} onChange={(e) => setForm({ ...form, cardId: e.target.value })}>
                <option value="">{label("Không gắn thẻ", "No card")}</option>
                {cards.filter((c) => !c.hidden).map((c) => <option key={c.id} value={c.id}>{c[language] || c.vi}</option>)}
              </select>
            </label>
            <label>{label("Chủ đề liên quan", "Related topic")}
              <select value={form.topicId} onChange={(e) => setForm({ ...form, topicId: e.target.value })}>
                <option value="">{label("Không chọn", "None")}</option>
                {topics.filter((t) => t.status === "active").map((t) => <option key={t.id} value={t.id}>{t[language] || t.vi}</option>)}
              </select>
            </label>
            <label>{label("Ghi chú cho phụ huynh", "Parent notes")}
              <input value={form.notes} maxLength={240} placeholder={label("Gợi ý nhẹ nhàng khi đồng hành cùng con", "Gentle suggestions for supporting your child")}
                onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
          </div>
          <label className="v2-check">
            <input type="checkbox" checked={form.repeatWeekly} onChange={(e) => setForm({ ...form, repeatWeekly: e.target.checked })} />
            {label("Lặp lại vào cùng thứ này tuần sau", "Repeat on this weekday next week")}
          </label>
          <div className="v2-actions">
            <button type="submit" className="v2-primary" disabled={busy}>{label("Lưu hoạt động", "Save activity")}</button>
            <button type="button" onClick={() => setEditorOpen(false)}>{label("Hủy", "Cancel")}</button>
          </div>
        </form>
      )}

      {/* Selected Day Activities */}
      {loading && !week ? (
        <p className="v2-note">{label("Đang tải kế hoạch…", "Loading plan…")}</p>
      ) : activeDay && activeDay.items.length > 0 ? (
        <ol className="v2-list">
          {activeDay.items.map((item) => (
            <li key={item.id} className={item.done ? "is-done" : ""}>
              <CardImage card={item.cardId ? cardById.get(item.cardId) : undefined} />
              <div className="eve-schedule-info">
                <div className="eve-schedule-meta">
                  {item.startTime && <span className="eve-time-pill"><Clock aria-hidden="true" /> {item.startTime}{item.endTime ? `–${item.endTime}` : ""}</span>}
                  <span className="eve-badge">{ACTIVITY_TYPE_OPTIONS.find((o) => o.value === item.activityType)?.[language] || item.activityType}</span>
                  {item.done && <span className="eve-status-done">{label("Bé đã xong", "Completed")}</span>}
                </div>
                <strong>{language === "en" && item.titleEn ? item.titleEn : item.titleVi}</strong>
                {item.notes && <span className="v2-note">{item.notes}</span>}
              </div>
              <div className="v2-actions">
                <button type="button" disabled={busy} onClick={() => openEdit(item)}>{label("Sửa", "Edit")}</button>
                <button type="button" disabled={busy} onClick={() => void runAction(
                  { operation: "delete", id: item.id },
                  label(`Đã xóa “${item.titleVi}” khỏi ${dayLabel}.`, `Removed “${item.titleEn || item.titleVi}” from ${dayLabel}.`),
                )}>
                  <Trash2 aria-hidden="true" />{label("Xóa", "Delete")}
                </button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="eve-empty-state">
          <p>{label("Chưa có hoạt động nào cho", "No activities for")} <strong>{dayLabel}</strong>.</p>
          <p className="v2-note">{label("Bạn có thể thêm từng hoạt động hoặc áp dụng nhanh một mẫu lịch gợi ý bên dưới.", "Add an activity or quickly apply a suggested schedule template below.")}</p>
        </div>
      )}

      {/* Quick Built-in Templates */}
      {week && week.templates.length > 0 && (
        <div className="eve-subcard">
          <h4><Sparkles aria-hidden="true" /> {label(`Áp dụng nhanh mẫu lịch cho ${dayLabel}`, `Quickly apply a schedule template for ${dayLabel}`)}</h4>
          <div className="v2-actions">
            {week.templates.map((tpl) => (
              <button key={tpl.id} type="button" disabled={busy} onClick={() => void runAction(
                { operation: "apply-template", templateId: tpl.id, planDate: selectedDate, replace: false },
                label(`Đã áp dụng mẫu “${tpl.vi}” vào ${dayLabel}.`, `Applied the “${tpl.en || tpl.vi}” template to ${dayLabel}.`),
              )}>
                + {language === "en" ? tpl.en || tpl.vi : tpl.vi} ({tpl.count} {label("hoạt động", "activities")})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Version History & Restore */}
      {showVersions && week && (
        <div className="eve-subcard">
          <h4>{label("Lịch sử phiên bản đã xuất bản của tuần này", "Published version history for this week")}</h4>
          {week.versions.length === 0 ? (
            <p className="v2-note">{label("Chưa có phiên bản nào. Nhấn “Xuất bản tuần” để lưu mốc khôi phục.", "No versions yet. Select “Publish week” to save a restore point.")}</p>
          ) : (
            <ol className="v2-list">
              {week.versions.map((ver) => (
                <li key={ver.id}>
                  <div>
                    <strong>{ver.summary}</strong>
                    <span className="v2-note"> · {new Date(ver.createdAt).toLocaleString(language === "vi" ? "vi-VN" : "en-US")}</span>
                  </div>
                  <button type="button" disabled={busy} onClick={() => void runAction(
                    { operation: "restore-version", versionId: ver.id },
                    label("Đã khôi phục kế hoạch tuần từ phiên bản đã lưu.", "Weekly plan restored from the saved version."),
                  )}>{label("Khôi phục", "Restore")}</button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
