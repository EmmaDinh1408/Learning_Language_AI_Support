import { useEffect, useState } from "react";
import type { Language } from "./api";
import { CardImage, defaultCards } from "./ChildActivities";
import { dayKey, device, DeviceError, post, type Card, type Goal, type WeekDay, type WeekPlan } from "./deviceApi";

const goals: Record<Goal, [string, string]> = {
  needs: ["Nhu cầu hằng ngày", "Everyday needs"], feelings: ["Cảm xúc", "Feelings"],
  review: ["Ôn từ", "Word review"], routines: ["Sinh hoạt", "Daily routines"], help: ["Nhờ giúp đỡ", "Asking for help"],
  choice: ["Hoạt động tự chọn", "Choose an activity"], rest: ["Nghỉ", "Take a break"],
};
const reasons: Record<Language, Record<string, string>> = {
  vi: { due: "Đến lịch ôn", familiar: "Thẻ đã dùng", new: "Thẻ chưa ôn", goal: "Theo mục tiêu ngày" },
  en: { due: "Due for review", familiar: "Previously used", new: "Not yet reviewed", goal: "Daily goal" },
};

function offset(day: string, days: number) {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

export function WeeklyPlan({ day, token, language, cards, onChange, onLock }: {
  day: string; token: string; language: Language; cards: Card[]; onChange: () => void; onLock: () => void;
}) {
  const label = (vi: string, en: string) => language === "vi" ? vi : en;
  const [selected, setSelected] = useState(day);
  const [plan, setPlan] = useState<WeekPlan>();
  const [draft, setDraft] = useState<WeekDay[]>([]);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const available = [...defaultCards, ...cards].filter((card) => !card.hidden && card[language]);
  const weekday = new Intl.DateTimeFormat(language === "vi" ? "vi-VN" : "en-US", { weekday: "long", day: "numeric", month: "numeric" });
  useEffect(() => {
    const request = new AbortController();
    setPlan(undefined);
    setError("");
    void device.week(selected, language, token, request.signal).then((result) => {
      if (request.signal.aborted) return;
      setPlan(result);
      setDraft(result.draft ?? result.suggestion);
    }).catch((reason) => {
      if (request.signal.aborted) return;
      if (reason instanceof DeviceError && reason.status === 403) onLock();
      else setError(label("Chưa tải được kế hoạch tuần.", "Could not load the weekly plan."));
    });
    return () => request.abort();
  }, [language, selected, token, onLock, reload]);

  const update = (index: number, item: WeekDay) => setDraft((rows) => rows.map((value, at) => at === index ? item : value));
  const save = async (operation: "save" | "approve" | "withdraw") => {
    if (!plan || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await post("parent/week", {
        operation, locale: language, week: plan.week, revision: plan.revision,
        days: draft.map(({ goal, cards }) => ({ goal, cards: cards.map(({ id }) => id) })),
      }, { token });
      const refreshed = await device.week(selected, language, token);
      setPlan(refreshed);
      setDraft(refreshed.draft ?? refreshed.suggestion);
      setMessage(operation === "approve" ? label("Kế hoạch đã hiện trong Lịch hôm nay của trẻ.", "The plan is now shown in the child's Today schedule.")
        : operation === "withdraw" ? label("Đã ngừng hiển thị kế hoạch với trẻ.", "The plan is no longer shown to the child.") : label("Đã lưu bản nháp.", "Draft saved."));
      onChange();
    } catch (reason) {
      if (reason instanceof DeviceError && reason.status === 403) onLock();
      else setError(reason instanceof DeviceError ? reason.message : label("Chưa lưu được kế hoạch.", "Could not save the plan."));
    } finally { setBusy(false); }
  };
  return <section>
    <h2>{label("Kế hoạch học theo tuần", "Weekly learning plan")}</h2>
    <label>{label("Chọn ngày trong tuần", "Select a date in the week")}<input type="date" value={selected} disabled={busy}
      onChange={(event) => { if (event.target.value) { setSelected(event.target.value); setMessage(""); } }} /></label>
    {error && <div><p role="alert">{error}</p>
      <button type="button" disabled={busy} onClick={() => setReload((value) => value + 1)}>{label("Tải lại kế hoạch", "Reload plan")}</button>
    </div>}
    {message && <p role="status">{message}</p>}
    {plan && <>
      <p>{plan.week} – {offset(plan.week, 6)} · {language === "vi" ? "Tiếng Việt" : "English"}</p>
      <p>{plan.approved ? label("Đã có kế hoạch duyệt. Bản nháp chỉ áp dụng khi bấm Duyệt cho trẻ.", "An approved plan is active. The draft takes effect only after you approve it for the child.")
        : label("Trẻ sẽ thấy kế hoạch sau khi phụ huynh duyệt.", "The child will see the plan after you approve it.")}</p>
      <button type="button" disabled={busy} onClick={() => setDraft(plan.suggestion)}>{label("Dùng gợi ý của EVE", "Use EVE's suggestion")}</button>
      {draft.map((item, index) => <fieldset className="v2-form" key={index} disabled={busy}>
        <legend>{weekday.format(new Date(offset(plan.week, index) + "T12:00:00"))}</legend>
        <label>{label("Mục tiêu", "Goal")}<select value={item.goal} onChange={(event) =>
          update(index, { ...item, goal: event.target.value as Goal })}>
          {Object.entries(goals).map(([id, [vi, en]]) => <option key={id} value={id}>{language === "vi" ? vi : en}</option>)}
        </select></label>
        <ul className="v2-list">{item.cards.map(({ id, reason }) => <li key={id}>
          <span>{available.find((card) => card.id === id)?.[language] ?? label("Thẻ đã ẩn", "Hidden card")}{reasons[language][reason] ? ` · ${reasons[language][reason]}` : ""}</span>
          <button type="button" onClick={() => update(index, { ...item, cards: item.cards.filter((card) => card.id !== id) })}>{label("Bỏ thẻ", "Remove card")}</button>
        </li>)}</ul>
        <label>{label("Thêm thẻ", "Add card")}<select value="" disabled={item.cards.length >= 5} onChange={(event) => {
          if (event.target.value) update(index, { ...item, cards: [...item.cards, { id: event.target.value, reason: "parent" }] });
        }}><option value="">{label("Chọn thẻ", "Select a card")}</option>{available.filter(({ id }) => !item.cards.some((card) => card.id === id))
            .map((card) => <option key={card.id} value={card.id}>{card[language]}</option>)}</select></label>
      </fieldset>)}
      <div className="v2-actions">
        <button type="button" disabled={busy} onClick={() => void save("save")}>{label("Lưu bản nháp", "Save draft")}</button>
        <button type="button" className="v2-primary" disabled={busy} onClick={() => void save("approve")}>{label("Duyệt cho trẻ", "Approve for child")}</button>
        {plan.approved && <button type="button" disabled={busy} onClick={() => void save("withdraw")}>{label("Ngừng áp dụng", "Withdraw plan")}</button>}
      </div>
    </>}
  </section>;
}

export function ApprovedDay({ day, cards, language, openBoard }: { day: WeekDay; cards: Card[]; language: Language; openBoard: () => void }) {
  const vi = language === "vi";
  return <section className="v2-panel">
    <h2>{vi ? "Gợi ý học hôm nay" : "Today's learning ideas"}</h2>
    <p>{goals[day.goal][vi ? 0 : 1]}</p>
    <ul className="v2-list">{day.cards.map(({ id }) => {
      const card = cards.find((value) => value.id === id);
      return card ? <li key={id}><CardImage card={card} /><span>{card[language]}</span></li> : null;
    })}</ul>
    <p>{vi ? "Con có thể chọn, nghỉ hoặc dùng bất kỳ thẻ nào." : "You can choose, take a break, or use any card."}</p>
    <button type="button" onClick={openBoard}>{vi ? "Mở bảng giao tiếp" : "Open communication board"}</button>
  </section>;
}
