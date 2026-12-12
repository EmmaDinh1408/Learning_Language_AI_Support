import { type FormEvent, useEffect, useState } from "react";
import {
  BarChart3, BookMarked, Calendar, CheckCircle2, Compass, ArrowLeft, FolderHeart, HelpCircle,
  KeyRound, Lock, LogOut, MessageSquare, MessagesSquare, RefreshCw, Settings as SettingsIcon,
  Shield, Sliders, Sparkles, UserCog, Users, Volume2, Wand2, Wrench,
} from "lucide-react";
import { api } from "./api";
import type { Account, Language } from "./api";
import { CardImage, defaultCards } from "./ChildActivities";
import { ChatHistory } from "./ChatHistory";
import content from "./content.json";
import { ContentStudio } from "./ContentStudio";
import { CORE_VOCABULARY } from "./coreVocabulary";
import { DeviceAccount } from "./DeviceAccount";
import { LearningPathView } from "./LearningPathView";
import { ProfileManager } from "./ProfileManager";
import { ScenarioStudio } from "./ScenarioStudio";
import { ScenarioStudioV41 } from "./ScenarioStudioV41";
import { PracticeGuide, SystemStatus } from "./SystemStatus";
import { TopicManager } from "./TopicManager";
import { AccordionSection, HorizontalScrollStrip } from "./UiHelpers";
import { UnifiedPlanner } from "./UnifiedPlanner";
import { WeeklyPlan } from "./WeeklyPlan";
import {
  AUTO_LOCK_OPTIONS, SPEECH_RATES, type AacMode, type AacSettings, type Activity, type ActivityKind,
  type AudioFeedbackSettings, type AutoLockMinutes, type Card, type CardCounts, type GuidedSupportLevel,
  type LearningPlan, type ParentState, type SentenceDisplay, type Settings, type SpeechRate,
  type TopicItem, defaultAacSettings, defaultAudioFeedback, device, DeviceError, normalizeSpeechRate, post,
} from "./deviceApi";

type PrimaryTab = "progress" | "plan" | "settings";
type PlanSub = "path" | "schedule" | "cards" | "scenarios" | "studio";
type SettingsSub = "speech" | "security" | "voicebot" | "children" | "account" | "privacy" | "about";
type Save = (path: string, body: object, after?: () => void) => Promise<void>;

const PARENT_NAV_KEY = "eve_parent_nav_v41";
const CARD_DRAFT_KEY = "eve_card_draft_v41";

const parentText = (language: Language) => (vi: string, en: string) => language === "vi" ? vi : en;
const kinds = { noun: "Danh từ", verb: "Động từ", pronoun: "Đại từ", feeling: "Cảm xúc" };
const RATE_LABELS: Record<SpeechRate, string> = {
  0.5: "0,5× Rất chậm",
  0.75: "0,75× Chậm",
  1: "1,0× Chuẩn",
  1.25: "1,25× Hơi nhanh",
  1.5: "1,5× Nhanh",
};

const statusMessage = (error: unknown) => error instanceof DeviceError ? error.message : "Chưa kết nối được dữ liệu trên máy.";

function loadSavedNav(): { tab: PrimaryTab; planSub: PlanSub; settingsSub: SettingsSub } {
  try {
    const raw = sessionStorage.getItem(PARENT_NAV_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{ tab: PrimaryTab; planSub: PlanSub; settingsSub: SettingsSub }>;
      return {
        tab: parsed.tab === "plan" || parsed.tab === "settings" ? parsed.tab : "progress",
        planSub: parsed.planSub || "path",
        settingsSub: parsed.settingsSub || "speech",
      };
    }
  } catch { /* ignore */ }
  return { tab: "progress", planSub: "path", settingsSub: "speech" };
}

function saveNav(nav: { tab: PrimaryTab; planSub: PlanSub; settingsSub: SettingsSub }) {
  try { sessionStorage.setItem(PARENT_NAV_KEY, JSON.stringify(nav)); } catch { /* ignore */ }
}



function ProgressDashboard({ state, day, language, onEnableHistory, onOpenChatHistory }: {
  state: ParentState;
  day: string;
  language: Language;
  onEnableHistory: () => Promise<void>;
  onOpenChatHistory: () => void;
}) {
  const t = parentText(language);
  const labels = { aac: t("Câu AAC", "AAC sentences"), practice: t("Luyện nói", "Speaking practice"), scenario: t("Tình huống", "Scenarios") };
  const [period, setPeriod] = useState<"today" | "week" | "month">("week");
  const [plan, setPlan] = useState<LearningPlan>();
  const [planError, setPlanError] = useState(false);

  const [enablingHistory, setEnablingHistory] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setPlan(undefined);
    setPlanError(false);
    void device.learning(day, language, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPlan(result);
    }).catch(() => {
      if (!controller.signal.aborted) setPlanError(true);
    });
    return () => controller.abort();
  }, [day, language, state]);



  const allDays30 = state.days30 ?? state.days;
  const allUsage30 = state.cardUsage30 ?? state.cardUsage;
  const days = period === "today"
    ? Object.entries(allDays30).filter(([date]) => date === day)
    : period === "week"
      ? Object.entries(state.days)
      : Object.entries(allDays30);
  const periodDateSet = new Set(days.map(([date]) => date));
  const activeUsageMap = period === "week" ? state.cardUsage : allUsage30;

  const columns = Object.keys(labels) as ActivityKind[];
  const periodTotals = columns.map((kind) => days.reduce((sum, [, counts]) => sum + counts[kind], 0));
  const coreCardEntries: Card[] = CORE_VOCABULARY.map((c) => ({
    id: c.id, vi: c.vi, en: c.en, category: c.category, kind: c.kind as Card["kind"], icon: c.icon,
  }));
  const cards = new Map([...coreCardEntries, ...defaultCards, ...state.cards].map((card) => [card.id, card]));
  const countUse = ({ aac, practice, review }: CardCounts) => aac + practice + review;
  const cardTotals = Object.entries(activeUsageMap).map(([id, usage]) => ({
    id,
    ...Object.entries(usage).filter(([date]) => periodDateSet.has(date))
      .reduce((sum, [, counts]) => ({
        aac: sum.aac + counts.aac, practice: sum.practice + counts.practice, review: sum.review + counts.review,
      }), { aac: 0, practice: 0, review: 0 }),
  })).filter((row) => countUse(row) > 0 && !cards.get(row.id)?.hidden)
    .sort((left, right) => countUse(right) - countUse(left));

  const topAAC = cardTotals.reduce<(typeof cardTotals)[number] | undefined>((top, row) =>
    row.aac > (top?.aac ?? 0) ? row : top, undefined);
  const dailyReviews = Object.fromEntries(days.map(([date]) => [date,
    Object.values(activeUsageMap).reduce((sum, records) => sum + (records[date]?.review ?? 0), 0)]));
  const totalReviews = Object.values(dailyReviews).reduce((sum, count) => sum + count, 0);

  const periodSummary = period === "today"
    ? state.summaryToday
    : period === "week"
      ? state.summary7
      : state.summary30;
  const summaryAac = periodSummary?.aac ?? periodTotals[0];
  const summaryPractice = periodSummary?.practice ?? periodTotals[1];
  const summaryScenario = periodSummary?.scenario ?? periodTotals[2];
  const summaryReviews = periodSummary?.reviews ?? totalReviews;
  const summaryLessons = periodSummary?.lessonsCompleted ?? 0;
  const summaryStars = periodSummary?.stars ?? 0;

  const startDate = periodSummary?.startDate ?? days[0]?.[0] ?? day;
  const endDate = periodSummary?.endDate ?? days[days.length - 1]?.[0] ?? day;
  const fmtDate = (iso: string) => iso.split("-").reverse().join("/");
  const rangeLabel = period === "today"
    ? `${t("Hôm nay", "Today")} (${fmtDate(day)})`
    : `${fmtDate(startDate)} – ${fmtDate(endDate)} (${days.length} ${t("ngày", "days")})`;

  const currentPeriodMetrics = {
    aac: summaryAac,
    distinct: cardTotals.filter((row) => row.aac > 0).length,
    reviews: summaryReviews,
  };
  const compareActiveDays = period === "month" ? (state.activeDays30 ?? state.activeDays) : state.activeDays;
  const comparePrevious = period === "month" ? (state.previousSummary30 ?? state.previousSummary) : state.previousSummary;
  const compareWindowLabel = period === "month" ? t("30 ngày", "30 days") : t("7 ngày", "7 days");

  const dailyTotals = days.map(([date, counts]) => {
    const lessonDone = state.lessonsByDay30?.[date]?.completed ?? 0;
    return {
      date,
      label: date.slice(8) + "/" + date.slice(5, 7),
      total: counts.aac + counts.practice + counts.scenario + (dailyReviews[date] ?? 0) + lessonDone,
      counts,
      reviews: dailyReviews[date] ?? 0,
      lessons: lessonDone,
    };
  });

  // For 30-day chart on mobile, aggregate cleanly into 5 readable 6-day buckets with exact date spans;
  // full 30-day row-by-row breakdown remains accessible in the detail table right below.
  const chartBars = period === "month" && dailyTotals.length > 10
    ? Array.from({ length: Math.ceil(dailyTotals.length / 6) }, (_, idx) => {
      const slice = dailyTotals.slice(idx * 6, idx * 6 + 6);
      const first = slice[0];
      const last = slice[slice.length - 1];
      return {
        key: `${first.date}_${last.date}`,
        label: `${first.label}–${last.label}`,
        total: slice.reduce((acc, item) => acc + item.total, 0),
      };
    })
    : dailyTotals.map((item) => ({ key: item.date, label: item.label, total: item.total }));
  const maxBarTotal = Math.max(1, ...chartBars.map((b) => b.total));
  const hasAnyActivity = summaryAac + summaryPractice + summaryScenario + summaryReviews + summaryLessons > 0;



  return <div className="eve-dashboard-stack">
    {/* Card 1: Header, Timeframe & Export */}
    <section className="eve-card-panel">
      <div className="eve-section-header">
        <div>
          <h2>{t(`Tiến độ của ${state.name || "bé"}`, `Progress for ${state.name || "your child"}`)}</h2>
          <p className="v2-note">{t("Khoảng thống kê:", "Reporting period:")} <strong>{rangeLabel}</strong> · {t("Tần suất giao tiếp và luyện tập hằng ngày.", "Daily communication and practice frequency.")}</p>
        </div>
        <div className="v2-actions">

          <button type="button" onClick={onOpenChatHistory}>
            <MessageSquare aria-hidden="true" />{t("Hội thoại của bé", "Child’s conversations")}
          </button>
        </div>
      </div>

      <div className="eve-chip-row" role="tablist" aria-label={t("Khoảng thời gian báo cáo", "Reporting period")}>
        {([["today", t("Hôm nay", "Today")], ["week", t("7 ngày qua", "Last 7 days")], ["month", t("30 ngày qua", "Last 30 days")]] as const).map(([id, title]) => (
          <button key={id} type="button" role="tab" aria-selected={period === id}
            className={period === id ? "eve-chip is-active" : "eve-chip"}
            onClick={() => setPeriod(id)}>{title}</button>
        ))}
      </div>



      {!state.history && (
        <div className="eve-overlap-banner" role="status">
          <div>
            <strong>{t("Đang tắt lưu lịch sử luyện tập trên máy", "Practice history is turned off on this device")}</strong>
            <p className="v2-note">{t("Bật lưu lịch sử giúp EVE ghi nhận thẻ bé hay dùng, hiển thị biểu đồ tiến độ và cá nhân hóa bài học theo từng ngày.", "Enable history to see frequently used cards, track progress and personalize daily lessons.")}</p>
          </div>
          <button type="button" className="v2-primary" disabled={enablingHistory} onClick={async () => {
            setEnablingHistory(true);
            try { await onEnableHistory(); } finally { setEnablingHistory(false); }
          }}>{enablingHistory ? t("Đang bật…", "Enabling…") : t("Bật lưu lịch sử ngay", "Enable history")}</button>
        </div>
      )}

      {/* Key Metric Cards — Strictly synced with selected period (Today / 7d / 30d), no Hidden Cards KPI */}
      <div className="eve-metric-grid">
        <div className="eve-metric-card"><span>{t("Câu AAC đã nói", "AAC sentences spoken")}</span><strong>{summaryAac}</strong></div>
        <div className="eve-metric-card"><span>{t("Lượt luyện nói", "Speaking attempts")}</span><strong>{summaryPractice}</strong></div>
        <div className="eve-metric-card"><span>{t("Tình huống xong", "Scenarios completed")}</span><strong>{summaryScenario}</strong></div>
        <div className="eve-metric-card"><span>{t("Lượt ôn từ", "Vocabulary reviews")}</span><strong>{summaryReviews}</strong></div>
        <div className="eve-metric-card"><span>{t("Bài học hoàn thành", "Completed lessons")}</span><strong>{summaryLessons}</strong></div>
        <div className="eve-metric-card"><span>{t("Sao khích lệ", "Encouragement stars")}</span><strong>{summaryStars}</strong></div>
      </div>
    </section>

    {/* Card 2: Visual Trend Chart & Breakdown */}
    <section className="eve-card-panel">
      <h3>{t("Xu hướng hoạt động", "Activity trends")} · {rangeLabel}</h3>
      {!hasAnyActivity ? (
        <div className="eve-empty-state">
          <p>{t(`Chưa có lượt sử dụng được ghi nhận trong khoảng ${rangeLabel}.`, `No activity recorded for ${rangeLabel}.`)}</p>
          <p className="v2-note">{t("Hãy cho bé chạm thẻ trên Bảng giao tiếp hoặc hoàn thành 1 Bài học hôm nay để bắt đầu theo dõi nhé.", "To get started, use a card on the AAC board or complete a daily lesson.")}</p>
        </div>
      ) : (
        <>
          <div className="eve-bar-chart" aria-label={`${t("Biểu đồ hoạt động", "Activity chart")} ${rangeLabel}`}>
            {chartBars.map((item) => (
              <div key={item.key} className="eve-bar-col">
                <span className="eve-bar-val">{item.total}</span>
                <div className="eve-bar-track">
                  <div className="eve-bar-fill" style={{ height: `${Math.max(8, Math.round((item.total / maxBarTotal) * 100))}%` }} />
                </div>
                <span className="eve-bar-label">{item.label}</span>
              </div>
            ))}
          </div>
          <AccordionSection title={`${t("Xem bảng số liệu chi tiết", "View detailed statistics")} (${days.length} ${t("ngày", "days")})`}>
            <div className="v2-table-wrap"><table>
              <thead><tr><th scope="col">{t("Ngày", "Date")}</th>{columns.map((key) => <th key={key} scope="col">{labels[key]}</th>)}<th scope="col">{t("Ôn từ", "Review")}</th><th scope="col">{t("Bài học", "Lessons")}</th></tr></thead>
              <tbody>{days.map(([date, counts]) => <tr key={date}><th scope="row">{fmtDate(date)}</th>
                {columns.map((key) => <td key={key}>{counts[key]}</td>)}<td>{dailyReviews[date] ?? 0}</td><td>{state.lessonsByDay30?.[date]?.completed ?? 0}</td>
              </tr>)}</tbody>
              <tfoot><tr><th scope="row">{t("Tổng", "Total")} ({days.length} {t("ngày", "days")})</th>{periodTotals.map((count, i) => <td key={columns[i]}>{count}</td>)}<td>{summaryReviews}</td><td>{summaryLessons}</td></tr></tfoot>
            </table></div>
          </AccordionSection>
        </>
      )}
    </section>

    {/* Card 3: Insights & Comparison */}
    <section className="eve-card-panel">
      <h3>{t("Nhận xét & Nhịp độ học tập", "Learning activity")} ({period === "today" ? t("Hôm nay", "Today") : compareWindowLabel})</h3>
      {period === "today" ? (
        <p>
          {t("Hôm nay", "Today")} ({fmtDate(day)}): <strong>{summaryAac + summaryPractice + summaryScenario + summaryReviews + summaryLessons} {t("hoạt động", "activities")}</strong>.
        </p>
      ) : (
        <p>
          {t("Số ngày có hoạt động trong kỳ", "Active days this period")} ({compareWindowLabel}): <strong>{compareActiveDays.current}</strong>
          ({t("kỳ trước", "previous period")}: <strong>{compareActiveDays.previous}</strong>).
        </p>
      )}
      {topAAC && cards.get(topAAC.id) && (
        <p>{t("Thẻ dùng nhiều nhất", "Most frequently used card")}: <strong>{cards.get(topAAC.id)?.[language] || cards.get(topAAC.id)?.vi}</strong> ({topAAC.aac} {t("lần trong câu AAC", "uses in AAC sentences")}).</p>
      )}
      {period !== "today" && comparePrevious && (
        <div className="v2-table-wrap"><table>
          <thead><tr><th scope="col">{t("Chỉ số", "Metric")}</th><th scope="col">{compareWindowLabel} ({t("hiện tại", "current")})</th><th scope="col">{compareWindowLabel} ({t("trước", "previous")})</th></tr></thead>
          <tbody>{([["aac", t("Câu AAC đã phát", "AAC sentences played")], ["distinct", t("Thẻ AAC khác nhau", "Distinct AAC cards")], ["reviews", t("Lượt ôn từ", "Vocabulary reviews")]] as const)
            .map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td>{currentPeriodMetrics[key]}</td><td>{comparePrevious?.[key] ?? 0}</td></tr>)}</tbody>
        </table></div>
      )}
    </section>

    {/* Card 4: Top Cards & Review Queue */}
    <div className="eve-two-col">
      <section className="eve-card-panel">
        <h3>{t("Thẻ bé sử dụng nhiều", "Frequently used cards")} ({period === "today" ? t("Hôm nay", "Today") : compareWindowLabel})</h3>
        {cardTotals.length ? (
          <ol className="v2-list">
            {cardTotals.slice(0, 8).map(({ id, aac, practice, review }) => (
              <li key={id}>
                <CardImage card={cards.get(id)} />
                <div className="eve-schedule-info">
                  <strong>{cards.get(id)?.[language] || cards.get(id)?.vi || id}</strong>
                  <span className="v2-note">AAC: {aac} · {t("Luyện nói", "Speaking")}: {practice} · {t("Ôn từ", "Review")}: {review}</span>
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="v2-note">{t(`Chưa có thống kê theo thẻ trong khoảng ${rangeLabel}.`, `No card statistics for ${rangeLabel}.`)}</p>}
      </section>

      <section className="eve-card-panel">
        <h3>{t("Danh sách thẻ cần ôn hôm nay", "Cards to review today")}</h3>
        {planError ? <p className="eve-feedback is-try" role="status">{t("Chưa tải được danh sách ôn từ.", "Could not load vocabulary review.")}</p>
          : !plan ? <p className="v2-note" role="status">{t("Đang tải danh sách ôn từ…", "Loading vocabulary review…")}</p>
            : <>
              <p className="v2-note">{plan.personalized ? t(`Đã ôn ${plan.completed}/${plan.completed + plan.items.length} thẻ hôm nay.`, `Reviewed ${plan.completed}/${plan.completed + plan.items.length} cards today.`)
                : t("Đang dùng bộ ôn mẫu. Bật lưu lịch sử để cá nhân hóa lịch ôn theo trí nhớ của bé.", "Using a sample set. Enable history for a personalized review schedule.")}</p>
              {plan.items.length ? <ol className="v2-list">{plan.items.map(({ cardId, reason }) => <li key={cardId}>
                <CardImage card={cards.get(cardId)} />
                <strong>{cards.get(cardId)?.[language] ?? cards.get(cardId)?.vi}</strong>
                <span className="eve-badge">{reason === "due" ? t("Đến lịch ôn", "Due") : reason === "familiar" ? t("Thẻ đã dùng", "Familiar") : t("Thẻ mới", "New")}</span>
              </li>)}</ol> : <p className="eve-feedback is-good"><CheckCircle2 aria-hidden="true" />{t(" Hôm nay bé đã ôn xong hết các thẻ đến lịch!", " All scheduled cards have been reviewed today!")}</p>}
            </>}
      </section>
    </div>
  </div>;
}

async function resizePhoto(file: File, language: Language): Promise<string> {
  if (!file.type.startsWith("image/") || file.size > 12 * 1024 * 1024) {
    throw new Error(language === "vi" ? "Chọn một ảnh không quá 12 MB." : "Choose an image no larger than 12 MB.");
  }
  const image = await createImageBitmap(file);
  try {
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(side, 384);
    const context = canvas.getContext("2d");
    if (!context) throw new Error(language === "vi" ? "Thiết bị chưa xử lý được ảnh." : "This device could not process the image.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    image.close();
  }
}

type CardDraft = {
  cardId: string | null;
  vi: string;
  en: string;
  category: string;
  kind: Card["kind"];
  photo: string | null;
};

function readCardDraft(): CardDraft | null {
  try {
    const raw = sessionStorage.getItem(CARD_DRAFT_KEY);
    return raw ? (JSON.parse(raw) as CardDraft) : null;
  } catch { return null; }
}

function writeCardDraft(draft: CardDraft | null) {
  try {
    if (!draft) sessionStorage.removeItem(CARD_DRAFT_KEY);
    else sessionStorage.setItem(CARD_DRAFT_KEY, JSON.stringify(draft));
  } catch { /* ignore quota */ }
}

function CardEditor({ card, topics, save, busy, close, language }: {
  card: Card | null;
  topics: TopicItem[];
  save: Save;
  busy: boolean;
  close: () => void;
  language: Language;
}) {
  const t = parentText(language);
  const activeTopics = topics.filter((t) => t.status === "active");
  const topicOptions = activeTopics.length > 0
    ? activeTopics.map((topic) => ({ id: topic.id, label: topic[language] || topic.vi }))
    : content.categories.map((category) => ({ id: category.id, label: category[language] || category.vi }));

  const restored = readCardDraft();
  const matchesDraft = restored && restored.cardId === (card?.id ?? null);

  const [photo, setPhoto] = useState<string | null>(matchesDraft ? restored.photo : (card?.photo ?? null));
  const [photoBusy, setPhotoBusy] = useState(false);
  const [visionBusy, setVisionBusy] = useState(false);
  const [suggestion, setSuggestion] = useState<Pick<Card, "vi" | "en" | "category" | "kind">>();
  const [visionMessage, setVisionMessage] = useState("");
  const [fields, setFields] = useState({
    vi: matchesDraft ? restored.vi : (card?.vi ?? ""),
    en: matchesDraft ? restored.en : (card?.en ?? ""),
    category: matchesDraft ? restored.category : (card?.category ?? topicOptions[0]?.id ?? "need"),
    kind: (matchesDraft ? restored.kind : (card?.kind ?? "noun")) as Card["kind"],
  });
  const [error, setError] = useState("");

  // BUG-002 FIX: Persist draft continuously in sessionStorage so Photo Picker / Camera / backgrounding never loses form data!
  useEffect(() => {
    writeCardDraft({ cardId: card?.id ?? null, ...fields, photo });
  }, [card?.id, fields, photo]);

  const notifyPickerOpening = () => {
    document.dispatchEvent(new CustomEvent("eve-picker-state", { detail: { active: true } }));
  };

  const pick = async (file?: File) => {
    document.dispatchEvent(new CustomEvent("eve-picker-state", { detail: { active: false } }));
    if (!file) return;
    setPhotoBusy(true); setError(""); setSuggestion(undefined); setVisionMessage("");
    try { setPhoto(await resizePhoto(file, language)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t("Ảnh không hợp lệ.", "The image is invalid.")); }
    finally { setPhotoBusy(false); }
  };

  const detect = async () => {
    if (!photo || visionBusy) return;
    setVisionBusy(true); setSuggestion(undefined); setVisionMessage("");
    try {
      const { suggestCardLabel } = await import("./cardVision");
      const next = await suggestCardLabel(photo);
      setSuggestion(next);
      if (!next) setVisionMessage(t("Chưa có gợi ý phù hợp. Bạn có thể tự nhập nhãn cho thẻ.", "No suitable suggestion was found. You can enter a label manually."));
    } catch {
      setVisionMessage(t("Chưa phân tích được ảnh trên thiết bị này. Bạn có thể tự nhập nhãn cho thẻ.", "This device could not analyze the image. You can enter a label manually."));
    } finally { setVisionBusy(false); }
  };

  return <form className="eve-subcard v2-form" onSubmit={(event) => {
    event.preventDefault();
    if (photoBusy) return;
    void save("card", {
      operation: "save", id: card?.id, vi: fields.vi, en: fields.en,
      category: fields.category, kind: fields.kind, photo,
    }, () => {
      writeCardDraft(null);
      close();
    });
  }}>
    <h3>{card ? t("Sửa thẻ giao tiếp", "Edit communication card") : t("Thêm thẻ giao tiếp mới", "Add communication card")}</h3>
    <div className="eve-form-grid">
      <label>{t("Nhãn tiếng Việt", "Vietnamese label")}
        <input name="vi" required maxLength={80} value={fields.vi}
          onChange={(event) => setFields({ ...fields, vi: event.target.value })} />
      </label>
      <label>{t("Nhãn tiếng Anh (tùy chọn)", "English label (optional)")}
        <input name="en" maxLength={80} value={fields.en}
          onChange={(event) => setFields({ ...fields, en: event.target.value })} />
      </label>
      <label>{t("Chủ đề", "Topic")}
        <select name="category" value={fields.category}
          onChange={(event) => setFields({ ...fields, category: event.target.value })}>
          {topicOptions.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
        </select>
      </label>
      <label>{t("Loại từ", "Part of speech")}
        <select name="kind" value={fields.kind}
          onChange={(event) => setFields({ ...fields, kind: event.target.value as Card["kind"] })}>
          {Object.entries(language === "vi" ? kinds : {
            noun: "Noun",
            verb: "Verb",
            pronoun: "Pronoun",
            feeling: "Feeling",
          }).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>
      <label>{t("Chọn ảnh từ thư viện", "Choose an image")}
        <input type="file" accept="image/*" disabled={photoBusy || visionBusy || busy}
          onClick={notifyPickerOpening}
          onChange={(event) => void pick(event.target.files?.[0])} />
      </label>
      <label>{t("Chụp ảnh mới", "Take a photo")}
        <input type="file" accept="image/*" capture="environment" disabled={photoBusy || visionBusy || busy}
          onClick={notifyPickerOpening}
          onChange={(event) => void pick(event.target.files?.[0])} />
      </label>
    </div>
    {photo && <div className="v2-actions"><img className="v2-card-image" src={photo} alt={t("Ảnh thẻ xem trước", "Card image preview")} />
      <button type="button" disabled={visionBusy || busy || photoBusy} onClick={() => void detect()}>
        {visionBusy ? t("Đang phân tích ảnh…", "Analyzing image…") : t("Gợi ý nhãn từ ảnh", "Suggest a label from the image")}
      </button>
      <button type="button" disabled={visionBusy || busy} onClick={() => {
        setPhoto(null); setSuggestion(undefined); setVisionMessage("");
      }}>{t("Bỏ ảnh", "Remove image")}</button></div>}
    {suggestion && <div className="v2-actions">
      <p role="status">{t("Gợi ý:", "Suggestion:")} {suggestion.vi} · {suggestion.en}</p>
      <button type="button" onClick={() => { setFields(suggestion); setSuggestion(undefined); }}>{t("Dùng gợi ý", "Use suggestion")}</button>
    </div>}
    {visionMessage && <p role="status">{visionMessage}</p>}
    {error && <p className="eve-feedback is-try" role="alert">{error}</p>}
    <div className="v2-actions">
      <button className="v2-primary" type="submit" disabled={photoBusy || busy}>{t("Lưu thẻ", "Save card")}</button>
      <button type="button" onClick={() => { writeCardDraft(null); close(); }}>{t("Hủy", "Cancel")}</button>
    </div>
  </form>;
}

function Cards({ state, save, busy, language }: { state: ParentState; save: Save; busy: boolean; language: Language }) {
  const t = parentText(language);
  const [editing, setEditing] = useState<Card | null | undefined>(() => {
    const draft = readCardDraft();
    if (!draft) return undefined;
    if (draft.cardId) return state.cards.find((c) => c.id === draft.cardId) ?? null;
    return null;
  });
  const [hide, setHide] = useState<string>();
  const [showHiddenOnly, setShowHiddenOnly] = useState(false);
  const topicMap = new Map((state.topics ?? []).map((topic) => [topic.id, topic[language] || topic.vi]));

  const coreNonPunctCount = CORE_VOCABULARY.filter((c) => !c.isPunctuation).length;
  const activePersonal = state.cards.filter((c) => !c.hidden);
  const hiddenPersonal = state.cards.filter((c) => c.hidden);
  const totalAvailableAac = new Set([
    ...defaultCards.map((c) => c.id),
    ...CORE_VOCABULARY.filter((c) => !c.isPunctuation).map((c) => c.id),
    ...activePersonal.map((c) => c.id),
  ]).size;
  const listedCards = showHiddenOnly ? hiddenPersonal : state.cards;

  return <section className="eve-card-panel">
    <div className="eve-section-header">
      <div>
        <h2>{t("Thư viện & Thẻ giao tiếp", "Library & communication cards")} ({totalAvailableAac} {t("thẻ khả dụng", "available cards")})</h2>
        <p className="v2-note">
          {t("Gồm", "Includes")} {defaultCards.length} {t("thẻ chủ đề mặc định +", "default topic cards +")} {coreNonPunctCount} {t("thẻ từ cốt lõi song ngữ +", "bilingual core vocabulary cards +")} {activePersonal.length} {t("thẻ riêng đang hiện", "visible personal cards")}
          {hiddenPersonal.length > 0 ? ` (${hiddenPersonal.length} ${t("thẻ riêng đang ẩn", "hidden personal cards")})` : ""}.
        </p>
      </div>
      <div className="v2-actions">
        {hiddenPersonal.length > 0 && (
          <button
            type="button"
            className={showHiddenOnly ? "eve-chip is-active" : "eve-chip"}
            aria-pressed={showHiddenOnly}
            onClick={() => setShowHiddenOnly((v) => !v)}
          >
            {showHiddenOnly ? `${t("Xem tất cả", "Show all")} (${state.cards.length})` : `${t("Thẻ đang ẩn", "Hidden cards")} (${hiddenPersonal.length})`}
          </button>
        )}
        <button type="button" className="v2-primary" onClick={() => { writeCardDraft(null); setEditing(null); }}>+ {t("Thêm thẻ mới", "Add card")}</button>
      </div>
    </div>
    {editing !== undefined && (
      <CardEditor
        key={editing?.id ?? "new"}
        card={editing}
        topics={state.topics ?? []}
        save={save}
        busy={busy}
        close={() => setEditing(undefined)}
        language={language}
      />
    )}
    {!listedCards.length && <p className="v2-note">{showHiddenOnly
      ? t("Không có thẻ nào đang ẩn.", "There are no hidden cards.")
      : t("Chưa có thẻ riêng. Bé đang dùng bộ thẻ song ngữ mặc định của EVE.", "There are no personal cards yet. Your child is using EVE's default bilingual set.")}</p>}
    <ul className="v2-list">{listedCards.map((card) => <li key={card.id}>
      <CardImage card={card} />
      <div className="eve-schedule-info">
        <strong>{card[language] || card.vi} {card.hidden && <small>({t("đã ẩn", "hidden")})</small>}</strong>
        <span className="v2-note">{topicMap.get(card.category) || card.category}{card.en ? ` · ${card.en}` : ""}</span>
      </div>
      <button type="button" disabled={busy} onClick={() => { writeCardDraft(null); setEditing(card); }}>{t("Sửa", "Edit")}</button>
      {hide === card.id ? <>
        <button type="button" disabled={busy} onClick={() => void save("card", { id: card.id, operation: "hide" }, () => setHide(undefined))}>{t("Xác nhận ẩn", "Confirm hide")}</button>
        <button type="button" onClick={() => setHide(undefined)}>{t("Hủy", "Cancel")}</button>
      </> : <button type="button" disabled={busy} onClick={() => {
        if (card.hidden) void save("card", { id: card.id, operation: "show" });
        else setHide(card.id);
      }}>{card.hidden ? t("Hiện lại", "Show") : t("Ẩn", "Hide")}</button>}
    </li>)}</ul>
  </section>;
}

function LegacyRecurringSchedule({ state, save, busy, language }: { state: ParentState; save: Save; busy: boolean; language: Language }) {
  const t = parentText(language);
  const [editing, setEditing] = useState<Activity | null>();
  const [steps, setSteps] = useState<NonNullable<Activity["steps"]>>([]);
  const [hide, setHide] = useState<string>();
  const cards = [...defaultCards, ...state.cards.filter((card) => !card.hidden || card.id === editing?.cardId)];
  const visible = state.schedule.filter((item) => !item.hidden);
  const edit = (item: Activity | null) => { setEditing(item); setSteps(item?.steps ?? []); };
  const stepCards = [...defaultCards, ...state.cards];
  return <AccordionSection title={`${t("Thói quen lặp lại hằng ngày", "Daily recurring routines")} (${state.schedule.length} ${t("mục", "items")})`}>
    <div className="v2-actions">
      <button type="button" onClick={() => edit(null)}>{t("Thêm thói quen hằng ngày", "Add daily routine")}</button>
    </div>
    {editing !== undefined && <form key={editing?.id ?? "new"} className="v2-form" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void save("schedule", {
        operation: "save", id: editing?.id, vi: fields.get("vi"),
        en: fields.get("en"), cardId: fields.get("card") || null, steps,
      }, () => setEditing(undefined));
    }}>
      <h4>{editing ? t("Sửa thói quen", "Edit routine") : t("Thêm thói quen", "Add routine")}</h4>
      <label>{t("Tên tiếng Việt", "Vietnamese name")}<input name="vi" required maxLength={80} defaultValue={editing?.vi} /></label>
      <label>{t("Tên tiếng Anh (tùy chọn)", "English name (optional)")}<input name="en" maxLength={80} defaultValue={editing?.en} /></label>
      <label>{t("Thẻ minh họa", "Illustration card")}<select name="card" defaultValue={editing?.cardId ?? ""}>
        <option value="">{t("Biểu tượng mặc định", "Default icon")}</option>
        {cards.map((card) => <option key={card.id} value={card.id}>{card[language] || card.vi}</option>)}
      </select></label>
      <fieldset>
        <legend>{t("Các bước trực quan (tùy chọn)", "Visual steps (optional)")}</legend>
        {steps.map((step, index) => <fieldset key={index}>
          <legend>{t("Bước", "Step")} {index + 1}</legend>
          <label>{t("Tiếng Việt", "Vietnamese")}<input required maxLength={80} value={step.vi} onChange={(event) => {
            const vi = event.target.value; setSteps((entries) => entries.map((value, at) => at === index ? { ...value, vi } : value));
          }} /></label>
          <label>{t("Tiếng Anh", "English")}<input maxLength={80} value={step.en} onChange={(event) => {
            const en = event.target.value; setSteps((entries) => entries.map((value, at) => at === index ? { ...value, en } : value));
          }} /></label>
          <label>{t("Thẻ minh họa bước", "Step illustration card")}<select value={step.cardId ?? ""} onChange={(event) => {
            const cardId = event.target.value || null;
            setSteps((entries) => entries.map((value, at) => at === index ? { ...value, cardId } : value));
          }}><option value="">{t("Biểu tượng mặc định", "Default icon")}</option>
            {stepCards.filter((card) => !card.hidden || step.cardId === card.id).map((card) => <option key={card.id} value={card.id}>{card[language] || card.vi}</option>)}
          </select></label>
          <div className="v2-actions">{([-1, 1] as const).map((offset) => <button key={offset} type="button"
            disabled={busy || index + offset < 0 || index + offset >= steps.length}
            onClick={() => setSteps((value) => {
              const next = [...value]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; return next;
            })}>{offset < 0 ? t("Lên", "Move up") : t("Xuống", "Move down")}</button>)}
            <button type="button" disabled={busy} onClick={() => setSteps((value) => value.filter((_, at) => at !== index))}>{t("Bỏ bước", "Remove step")}</button>
          </div>
        </fieldset>)}
        <button type="button" disabled={busy || steps.length >= 8}
          onClick={() => setSteps((value) => [...value, { vi: "", en: "", cardId: null }])}>{t("Thêm bước", "Add step")}</button>
      </fieldset>
      <div className="v2-actions"><button className="v2-primary" type="submit" disabled={busy}>{t("Lưu", "Save")}</button>
        <button type="button" onClick={() => setEditing(undefined)}>{t("Hủy", "Cancel")}</button></div>
    </form>}
    <ol className="v2-list">{state.schedule.map((item) => <li key={item.id}>
      <strong>{item[language] || item.vi} {item.hidden && <small>({t("đã ẩn", "hidden")})</small>}</strong>
      {Boolean(item.steps?.length) && <span>{item.steps?.length} {t("bước", "steps")}</span>}
      <button type="button" disabled={busy} onClick={() => edit(item)}>{t("Sửa", "Edit")}</button>
      {!item.hidden && <>
        <button type="button" disabled={busy || visible[0]?.id === item.id}
          onClick={() => void save("schedule", { id: item.id, operation: "up" })}>{t("Lên", "Move up")}</button>
        <button type="button" disabled={busy || visible[visible.length - 1]?.id === item.id}
          onClick={() => void save("schedule", { id: item.id, operation: "down" })}>{t("Xuống", "Move down")}</button>
      </>}
      {hide === item.id ? <>
        <button type="button" disabled={busy} onClick={() => void save("schedule", { id: item.id, operation: "hide" }, () => setHide(undefined))}>{t("Xác nhận ẩn", "Confirm hide")}</button>
        <button type="button" onClick={() => setHide(undefined)}>{t("Hủy", "Cancel")}</button>
      </> : <button type="button" disabled={busy} onClick={() => {
        if (item.hidden) void save("schedule", { id: item.id, operation: "show" });
        else setHide(item.id);
      }}>{item.hidden ? t("Hiện lại", "Show") : t("Ẩn", "Hide")}</button>}
    </li>)}</ol>
  </AccordionSection>;
}

function SpeechSettingsPanel({ settings, aacSettings, save, busy, language, changeLanguage, previewRate }: {
  settings: Settings; aacSettings?: AacSettings; save: Save; busy: boolean; language: Language;
  changeLanguage: (value: Language) => void; previewRate: (rate: SpeechRate) => void;
}) {
  const t = parentText(language);
  const [selectedLang, setSelectedLang] = useState<Language>(language);
  const [columns, setColumns] = useState<2 | 3>(settings.columns);
  const [rate, setRate] = useState<SpeechRate>(() => normalizeSpeechRate(settings.rate));
  const [autoRead, setAutoRead] = useState(settings.autoRead);
  const [translations, setTranslations] = useState(settings.translations);
  const [audioFeedback, setAudioFeedback] = useState<AudioFeedbackSettings>(() => ({
    ...defaultAudioFeedback,
    ...(aacSettings?.audioFeedback ?? {}),
  }));

  useEffect(() => {
    setColumns(settings.columns);
    setRate(normalizeSpeechRate(settings.rate));
    setAutoRead(settings.autoRead);
    setTranslations(settings.translations);
  }, [settings]);

  useEffect(() => {
    setAudioFeedback({
      ...defaultAudioFeedback,
      ...(aacSettings?.audioFeedback ?? {}),
    });
  }, [aacSettings]);

  const toggleAf = (key: keyof AudioFeedbackSettings) => {
    setAudioFeedback((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return <form className="eve-card-panel v2-form" onSubmit={(event) => {
    event.preventDefault();
    void save("settings", {
      columns,
      rate,
      autoRead,
      translations,
      aacSettings: { audioFeedback },
    }, () => changeLanguage(selectedLang));
  }}>
    <h2>{t("Giao tiếp & Hỗ trợ giọng đọc (Audio Accessibility)", "Communication and audio accessibility")}</h2>
    <div className="eve-form-grid">
      <label>{t("Ngôn ngữ hiển thị cho bé", "Display language")}
        <select value={selectedLang} onChange={(e) => setSelectedLang(e.target.value === "en" ? "en" : "vi")}>
          <option value="vi">Tiếng Việt (VIE)</option>
          <option value="en">English (EN)</option>
        </select>
      </label>
      <label>{t("Số cột thẻ trên màn hình", "Card columns")}
        <select value={columns} onChange={(e) => setColumns(Number(e.target.value) === 2 ? 2 : 3)}>
          <option value={2}>{t("2 cột (thẻ lớn, dễ chạm)", "2 columns (larger cards)")}</option>
          <option value={3}>{t("3 cột (hiển thị nhiều thẻ hơn)", "3 columns (more cards)")}</option>
        </select>
      </label>
    </div>

    <div className="eve-rate-picker">
      <span className="eve-field-label">{t("Tốc độ giọng đọc (giữ tự nhiên, không méo tiếng)", "Speech playback speed")}</span>
      <div className="eve-chip-row" role="radiogroup" aria-label={t("Tốc độ giọng đọc", "Speech rate")}>
        {SPEECH_RATES.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={rate === r}
            className={rate === r ? "eve-chip is-active" : "eve-chip"}
            onClick={() => setRate(r)}
          >
            {language === "vi" ? RATE_LABELS[r] : `${r}×`}
          </button>
        ))}
      </div>
    </div>

    <label className="v2-toggle"><input type="checkbox" checked={autoRead} onChange={(e) => setAutoRead(e.target.checked)} />{t("Tự động đọc khi bé chạm thẻ AAC", "Read AAC cards aloud when tapped")}</label>
    <label className="v2-toggle"><input type="checkbox" checked={translations} onChange={(e) => setTranslations(e.target.checked)} />{t("Hiển thị bản dịch song ngữ nhỏ dưới thẻ", "Show a translation under each card")}</label>

    <div className="eve-subcard">
      <h3>{t("Phản hồi giọng nói toàn ứng dụng (hỗ trợ trẻ chưa biết đọc)", "Spoken feedback for children learning to read")}</h3>
      <p className="v2-note">{t("Mọi giọng đọc đều chạy 100% ngoại tuyến bằng giọng cục bộ trên máy, ưu tiên lời nói khẩn cấp & câu AAC của bé.", "Audio is generated on the device. Essential messages and AAC sentences take priority.")}</p>
      <label className="v2-toggle"><input type="checkbox" checked={audioFeedback.readTabs} onChange={() => toggleAf("readTabs")} />{t("Đọc tên tab khi bé chuyển màn hình", "Read tab names when switching screens")}</label>
      <label className="v2-toggle"><input type="checkbox" checked={audioFeedback.readTopics} onChange={() => toggleAf("readTopics")} />{t("Đọc tên chủ đề và nhóm từ khi chạm", "Read topic and word group names when tapped")}</label>
      <label className="v2-toggle"><input type="checkbox" checked={audioFeedback.readButtons} onChange={() => toggleAf("readButtons")} />{t("Đọc tên nút thao tác (tiếp theo, quay lại, xóa, dừng…)", "Read button labels such as Next, Back, Delete and Stop")}</label>
      <label className="v2-toggle"><input type="checkbox" checked={audioFeedback.readSchedule} onChange={() => toggleAf("readSchedule")} />{t("Đọc tên hoạt động & từng bước trong Lịch hôm nay", "Read activity names and steps in today’s schedule")}</label>
      <label className="v2-toggle"><input type="checkbox" checked={audioFeedback.autoReadLessons} onChange={() => toggleAf("autoReadLessons")} />{t("Tự động đọc hướng dẫn bài học và tình huống", "Read lesson and scenario instructions aloud")}</label>
    </div>

    <div className="v2-actions">
      <button type="button" onClick={() => previewRate(rate)}>
        <Volume2 aria-hidden="true" />{t("Nghe thử ở mức", "Preview at")} {rate}×
      </button>
      <button className="v2-primary" type="submit" disabled={busy}>{t("Lưu cài đặt giọng đọc", "Save speech settings")}</button>
    </div>
  </form>;
}

function IntelligentAacSettingsPanel({
  aacSettings,
  historyEnabled,
  cards,
  save,
  busy,
  language,
}: {
  aacSettings?: AacSettings;
  historyEnabled: boolean;
  cards: Card[];
  save: Save;
  busy: boolean;
  language: Language;
}) {
  const t = parentText(language);
  const initial = aacSettings ?? defaultAacSettings;
  const [aacMode, setAacMode] = useState<AacMode>(initial.aacMode);
  const [smartSuggestions, setSmartSuggestions] = useState(initial.smartSuggestions);
  const [suggestedPhrases, setSuggestedPhrases] = useState(initial.suggestedPhrases);
  const [guidedSupportLevel, setGuidedSupportLevel] = useState<GuidedSupportLevel>(initial.guidedSupportLevel);
  const [sentenceDisplay, setSentenceDisplay] = useState<SentenceDisplay>(initial.sentenceDisplay);
  const [personalizeFromHistory, setPersonalizeFromHistory] = useState(initial.personalizeFromHistory);
  const [favoriteCardIds, setFavoriteCardIds] = useState<string[]>(initial.favoriteCardIds);

  useEffect(() => {
    const src = aacSettings ?? defaultAacSettings;
    setAacMode(src.aacMode);
    setSmartSuggestions(src.smartSuggestions);
    setSuggestedPhrases(src.suggestedPhrases);
    setGuidedSupportLevel(src.guidedSupportLevel);
    setSentenceDisplay(src.sentenceDisplay);
    setPersonalizeFromHistory(src.personalizeFromHistory);
    setFavoriteCardIds(src.favoriteCardIds);
  }, [aacSettings]);

  const toggleFav = (id: string) => {
    setFavoriteCardIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev.slice(-23), id],
    );
  };

  const pickableCards = cards.filter((c) => !c.hidden).slice(0, 18);

  return (
    <form
      className="eve-card-panel v2-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save("aac-settings", {
          aacMode,
          smartSuggestions,
          suggestedPhrases,
          guidedSupportLevel,
          sentenceDisplay,
          personalizeFromHistory,
          favoriteCardIds,
        });
      }}
    >
      <h2><Sparkles aria-hidden="true" /> {t("Cài đặt AAC thông minh (theo từng hồ sơ bé)", "Smart AAC settings (per child profile)")}</h2>
      <p className="v2-note">
        {t("Bé luôn có thể ghép câu dài không giới hạn và dùng các nút “Cần nói ngay” bất cứ lúc nào. Các tùy chọn dưới đây chỉ điều chỉnh mức độ gợi ý hỗ trợ cho bé.", "Children can always build sentences of any length and use “Need to say now” buttons at any time. These options only adjust the level of support suggestions.")}
      </p>

      <div className="eve-form-grid">
        <label>{t("Chế độ AAC mặc định khi mở bảng", "Default AAC mode when opening the board")}
          <select value={aacMode} onChange={(e) => setAacMode(e.target.value as AacMode)}>
            <option value="smart">{t("Thông minh (gợi ý nhẹ theo ngữ cảnh)", "Smart (light contextual suggestions)")}</option>
            <option value="free">{t("Tự do (không hiển thị gợi ý)", "Free (no suggestions)")}</option>
            <option value="guided">{t("Hướng dẫn (có nhắc bước nhẹ nhàng)", "Guided (gentle step prompts)")}</option>
          </select>
        </label>
        <label>{t("Mức hỗ trợ ở chế độ Hướng dẫn", "Guidance level in Guided mode")}
          <select
            value={guidedSupportLevel}
            onChange={(e) => setGuidedSupportLevel(e.target.value as GuidedSupportLevel)}
          >
            <option value="gentle">{t("Nhẹ nhàng (khuyên dùng)", "Gentle (recommended)")}</option>
            <option value="standard">{t("Tiêu chuẩn", "Standard")}</option>
            <option value="detailed">{t("Chi tiết từng bước", "Detailed, step by step")}</option>
          </select>
        </label>
        <label>{t("Hiển thị câu dài trên thanh ghép câu", "Long sentence display on the sentence bar")}
          <select
            value={sentenceDisplay}
            onChange={(e) => setSentenceDisplay(e.target.value as SentenceDisplay)}
          >
            <option value="expanded">{t("Mở rộng đầy đủ", "Expand fully")}</option>
            <option value="compact">{t("Thu gọn thông minh khi câu dài", "Smart compact view for long sentences")}</option>
          </select>
        </label>
      </div>

      <label className="v2-toggle">
        <input
          type="checkbox"
          checked={smartSuggestions}
          onChange={(e) => setSmartSuggestions(e.target.checked)}
        />
        {t("Hiển thị tối đa 3 thẻ gợi ý tiếp theo (EVE gợi ý)", "Show up to 3 suggested next cards (EVE suggestions)")}
      </label>

      <label className="v2-toggle">
        <input
          type="checkbox"
          checked={suggestedPhrases}
          onChange={(e) => setSuggestedPhrases(e.target.checked)}
        />
        {t("Hiển thị cụm câu gợi ý (bé xem trước rồi mới chọn, không tự đổi câu của bé)", "Show suggested phrases (children preview before choosing; their sentence is never changed automatically)")}
      </label>

      <label className="v2-toggle">
        <input
          type="checkbox"
          disabled={!historyEnabled}
          checked={historyEnabled && personalizeFromHistory}
          onChange={(e) => setPersonalizeFromHistory(e.target.checked)}
        />
        {t("Cá nhân hóa gợi ý từ lịch sử giao tiếp của hồ sơ này", "Personalize suggestions using this profile's communication history")}
      </label>
      {!historyEnabled && (
        <p className="v2-note">
          {t("Đang tắt lưu lịch sử trên máy — bật trong mục Quyền riêng tư nếu muốn cá nhân hóa gợi ý theo thói quen của bé.", "On-device history is off. Turn it on under Privacy to personalize suggestions based on the child's habits.")}
        </p>
      )}

      <div>
        <span className="eve-field-label">{t("Thẻ yêu thích ghim sẵn cho bé", "Favorite cards pinned for the child")} ({favoriteCardIds.length} {t("đã chọn", "selected")})</span>
        <div className="eve-chip-row" style={{ marginTop: "0.45rem" }}>
          {pickableCards.map((c) => {
            const picked = favoriteCardIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={picked}
                className={picked ? "eve-chip is-active" : "eve-chip"}
                onClick={() => toggleFav(c.id)}
              >
                {c[language] || c.vi}
              </button>
            );
          })}
        </div>
      </div>

      <div className="v2-actions">
        <button className="v2-primary" type="submit" disabled={busy}>
          {t("Lưu cài đặt AAC thông minh", "Save smart AAC settings")}
        </button>
      </div>
    </form>
  );
}

function SecurityPinPanel({ autoLockMinutes, save, busy, lockNow, language }: {
  autoLockMinutes: AutoLockMinutes;
  save: Save;
  busy: boolean;
  lockNow: () => void;
  language: Language;
}) {
  const t = parentText(language);
  const [pinError, setPinError] = useState("");
  const [pinNotice, setPinNotice] = useState("");

  const changePin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPin = String(data.get("currentPin") ?? "");
    const newPin = String(data.get("newPin") ?? "");
    const confirmation = String(data.get("confirmation") ?? "");
    setPinError("");
    setPinNotice("");
    if (newPin !== confirmation) {
      setPinError(t("PIN mới và PIN nhập lại chưa khớp.", "The new PINs do not match."));
      return;
    }
    await save("change-pin", { currentPin, newPin, confirmation }, () => {
      form.reset();
      setPinNotice(t("Đã đổi mã PIN phụ huynh thành công.", "Parent PIN updated."));
    });
  };

  return <div className="eve-dashboard-stack">
    <section className="eve-card-panel">
      <h2><Shield aria-hidden="true" /> {t("Phiên phụ huynh & Tự khóa", "Parent session & auto-lock")}</h2>
      <p className="v2-note">
        {t("Khi bạn chuyển nhanh sang ứng dụng khác hoặc chọn ảnh cho thẻ, EVE sẽ không thoát chế độ phụ huynh. Phiên chỉ tự khóa sau khoảng thời gian bạn chọn bên dưới hoặc khi màn hình máy bị khóa.", "Switching apps or choosing a card image will not exit parent mode. The session only locks after the selected time or when the device screen is locked.")}
      </p>
      <div className="eve-chip-row" role="radiogroup" aria-label={t("Thời gian tự khóa", "Auto-lock duration")}>
        {AUTO_LOCK_OPTIONS.map((mins) => (
          <button
            key={mins}
            type="button"
            role="radio"
            aria-checked={autoLockMinutes === mins}
            disabled={busy}
            className={autoLockMinutes === mins ? "eve-chip is-active" : "eve-chip"}
            onClick={() => void save("session-policy", { autoLockMinutes: mins })}
          >
            {mins} {t("phút", "min")}
          </button>
        ))}
      </div>
      <div className="v2-actions" style={{ marginTop: "0.9rem" }}>
        <button type="button" onClick={lockNow}><Lock aria-hidden="true" />{t("Khóa ngay & Về chế độ trẻ", "Lock now & return to child mode")}</button>
      </div>
    </section>

    <form className="eve-card-panel v2-form" onSubmit={(e) => void changePin(e)}>
      <h3><KeyRound aria-hidden="true" /> {t("Đổi mã PIN phụ huynh (6 số)", "Change parent PIN (6 digits)")}</h3>
      {pinError && <p className="eve-feedback is-try" role="alert">{pinError}</p>}
      {pinNotice && <p className="eve-feedback is-good" role="status">{pinNotice}</p>}
      <label>{t("Mã PIN hiện tại", "Current PIN")}
        <input type="password" name="currentPin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
      </label>
      <label>{t("Mã PIN mới (6 số)", "New PIN (6 digits)")}
        <input type="password" name="newPin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
      </label>
      <label>{t("Nhập lại mã PIN mới", "Confirm new PIN")}
        <input type="password" name="confirmation" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
      </label>
      <button type="submit" className="v2-primary" disabled={busy}>{t("Cập nhật mã PIN", "Update PIN")}</button>
    </form>
  </div>;
}

function PrivacyPanel({ state, save, busy, erased, manageAccount, language }: {
  state: ParentState; save: Save; busy: boolean; erased: () => void; manageAccount: () => void; language: Language;
}) {
  const t = parentText(language);
  const [action, setAction] = useState<"history" | "all">();
  return <section className="eve-card-panel">
    <h2>{t("Quyền riêng tư & Dữ liệu trên máy", "Privacy & on-device data")}</h2>
    <label className="v2-toggle"><input type="checkbox" disabled={busy} checked={state.history}
      onChange={(event) => void save("privacy", { history: event.target.checked, ai: false })} />{t("Lưu lịch sử luyện tập trên máy", "Save practice history on this device")}</label>
    <p className="v2-note">{t("Giúp hiển thị tiến độ, thống kê theo thẻ và tự động điều chỉnh bài học theo tốc độ của bé. Âm thanh luyện nói được xử lý trực tiếp trên máy.", "Used to show progress and card statistics and adapt lessons to the child's pace. Speaking audio is processed on this device.")}</p>
    <label className="v2-toggle"><input type="checkbox" disabled={busy || (!state.workspaceSync && !state.connected)} checked={state.workspaceSync}
      onChange={(event) => void save("workspace-sync", { enabled: event.target.checked })} />{t("Đồng bộ hồ sơ, thẻ, lịch và tiến độ lên tài khoản gia đình", "Sync profiles, cards, schedule, and progress to the family account")}</label>
    <div className="v2-actions">
      <button type="button" onClick={manageAccount}>{state.connected ? t("Quản lý tài khoản đồng bộ", "Manage sync account") : t("Kết nối tài khoản đồng bộ", "Connect sync account")}</button>
    </div>
    {state.workspaceSync && <p className="v2-note" role="status">
      {state.syncConflict ? t("Có xung đột đồng bộ giữa máy này và dữ liệu đám mây.", "This device and cloud data have a sync conflict.")
        : state.pendingSync ? t("Có thay đổi mới sẽ tự đồng bộ khi có mạng.", "New changes will sync automatically when online.")
          : state.lastSynced ? `${t("Đồng bộ lần cuối:", "Last synced:")} ${new Date(state.lastSynced).toLocaleString(language === "vi" ? "vi-VN" : "en-US")}.` : t("Chưa đồng bộ lần nào.", "Not synced yet.")}
    </p>}
    {state.syncConflict && <div className="v2-actions">
      <button type="button" disabled={busy} onClick={() => void save("sync-conflict", { choice: "local" })}>{t("Giữ dữ liệu trên máy này", "Keep this device's data")}</button>
      <button type="button" disabled={busy} onClick={() => void save("sync-conflict", { choice: "cloud" })}>{t("Dùng dữ liệu từ Cloud", "Use cloud data")}</button>
    </div>}

    <h3>{t("Xóa dữ liệu (yêu cầu xác nhận PIN)", "Delete data (PIN confirmation required)")}</h3>
    <div className="v2-actions">
      <button type="button" disabled={busy} onClick={() => setAction("history")}>{t("Xóa lịch sử luyện tập", "Delete practice history")}</button>
      <button type="button" disabled={busy} onClick={() => setAction("all")}>{t("Đặt lại toàn bộ EVE", "Reset all EVE data")}</button>
    </div>
    {(action === "history" || action === "all") && <form key={action} className="eve-subcard v2-form" onSubmit={(event) => {
      event.preventDefault();
      const pin = new FormData(event.currentTarget).get("pin");
      void save("erase", { pin, scope: action }, () => { setAction(undefined); if (action === "all") erased(); });
    }}>
      <p>{action === "history" ? t("Xóa lượt sử dụng, lịch ôn và hội thoại đã lưu trên máy nhưng vẫn giữ nguyên hồ sơ và thẻ tự tạo.", "Delete on-device usage, review schedule, and saved conversations while keeping profiles and custom cards.") :
        t("Xóa toàn bộ thẻ tự tạo, ảnh, lịch học, tiến độ và đưa EVE về trạng thái ban đầu.", "Delete all custom cards, images, schedule, and progress, and reset EVE.")}</p>
      <label>{t("Xác nhận PIN (6 số)", "Confirm PIN (6 digits)")}<input type="password" name="pin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
      <div className="v2-actions"><button type="submit" className="v2-primary" disabled={busy}>{t("Xác nhận xóa", "Confirm deletion")}</button>
        <button type="button" onClick={() => setAction(undefined)}>{t("Hủy", "Cancel")}</button></div>
    </form>}
  </section>;
}

function AccountProfile({ account, onUpdate, manageSync, connected, language }: {
  account: Account;
  onUpdate: (updated: Account) => void;
  manageSync: () => void;
  connected: boolean;
  language: Language;
}) {
  const t = parentText(language);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const updateProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setError(""); setNotice("");
    try {
      const { user } = await api.updateProfile({
        name: String(fields.get("name")),
        childName: String(fields.get("childName")),
        language: fields.get("language") === "en" ? "en" : "vi",
      });
      onUpdate(user);
      setNotice(t("Đã lưu thông tin tài khoản.", "Account details saved."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Không thể lưu hồ sơ.", "Could not save the profile."));
    } finally { setBusy(false); }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const newPassword = String(fields.get("newPassword"));
    if (newPassword !== fields.get("confirmPassword")) {
      setError(t("Mật khẩu xác nhận chưa khớp.", "The passwords do not match."));
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      await api.changePassword(String(fields.get("currentPassword")), newPassword);
      form.reset();
      setNotice(t("Đã đổi mật khẩu.", "Password changed."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Không thể đổi mật khẩu.", "Could not change the password."));
    } finally { setBusy(false); }
  };

  return <div className="eve-dashboard-stack">
    <section className="eve-card-panel">
      <h2>{t("Tài khoản & Đồng bộ gia đình", "Family account & sync")}</h2>
      <p className="v2-note">{t("Liên kết tài khoản Cloud để sao lưu dữ liệu giữa các thiết bị của gia đình và kích hoạt AI tạo học liệu trực tuyến.", "Connect a cloud account to back up family data across devices and use online AI learning materials.")}</p>
      <div className="v2-actions">
        <button type="button" className="v2-primary" onClick={manageSync}>
          {connected ? t("Quản lý kết nối đám mây", "Manage cloud connection") : t("Kết nối tài khoản đám mây", "Connect cloud account")}
        </button>
      </div>
      {error && <p className="eve-feedback is-try" role="alert">{error}</p>}
      {notice && <p className="eve-feedback is-good" role="status">{notice}</p>}
      <form className="v2-form" onSubmit={(event) => void updateProfile(event)}>
        <div className="eve-form-grid">
          <label>{t("Họ tên phụ huynh", "Parent name")}<input name="name" required maxLength={80} defaultValue={account.name} /></label>
          <label>{t("Email đăng nhập", "Login email")}<input type="email" value={account.email} readOnly /></label>
          <label>{t("Tên hồ sơ chính", "Primary profile name")}<input name="childName" required maxLength={40} defaultValue={account.childName} /></label>
          <label>{t("Ngôn ngữ mặc định", "Default language")}<select name="language" defaultValue={account.language}>
            <option value="vi">Tiếng Việt</option><option value="en">English</option>
          </select></label>
        </div>
        <button className="v2-primary" type="submit" disabled={busy}>{t("Lưu thông tin", "Save details")}</button>
      </form>
    </section>

    <form className="eve-card-panel v2-form" onSubmit={(event) => void changePassword(event)}>
      <h3>{t("Đổi mật khẩu đăng nhập", "Change login password")}</h3>
      <label>{t("Mật khẩu hiện tại", "Current password")}<input type="password" name="currentPassword" autoComplete="current-password" required maxLength={200} /></label>
      <label>{t("Mật khẩu mới", "New password")}<input type="password" name="newPassword" autoComplete="new-password" required minLength={8} maxLength={200} /></label>
      <label>{t("Nhập lại mật khẩu mới", "Confirm new password")}<input type="password" name="confirmPassword" autoComplete="new-password" required minLength={8} maxLength={200} /></label>
      <button className="v2-primary" type="submit" disabled={busy}>{t("Cập nhật mật khẩu", "Update password")}</button>
    </form>
  </div>;
}

export function DeviceParent({
  token, day, close, eraseDevice, reloadChild, language, changeLanguage,
  previewRate, speakTextSimple, voiceError, replay, account, onAccountUpdate, onLogout,
}: {
  token: string;
  day: string;
  close: (notify?: boolean) => void;
  eraseDevice: () => void;
  reloadChild: () => Promise<void>;
  language: Language;
  changeLanguage: (value: Language) => void;
  previewRate: (rate: SpeechRate) => void;
  speakTextSimple?: (text: string) => void;
  voiceError: string;
  replay: (audio: Blob) => void;
  account: Account;
  onAccountUpdate: (updated: Account) => void;
  onLogout: () => void;
}) {
  const initialNav = loadSavedNav();
  const t = parentText(language);
  const appVersion = navigator.userAgent.match(/\bEVEAndroid\/([\d.]+)/)?.[1];
  const [tab, setTab] = useState<PrimaryTab>(initialNav.tab);
  const [planSub, setPlanSub] = useState<PlanSub>(initialNav.planSub);
  const [settingsSub, setSettingsSub] = useState<SettingsSub>(initialNav.settingsSub);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);

  const [state, setState] = useState<ParentState>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    saveNav({ tab, planSub, settingsSub });
  }, [tab, planSub, settingsSub]);

  const refreshParentState = async () => {
    const updated = await device.parent(day, token);
    setState(updated);
    void reloadChild();
  };

  useEffect(() => {
    let active = true;
    const loadParent = async () => {
      const updated = await device.parent(day, token);
      if (active) setState(updated);
      if (active && navigator.onLine) {
        void post<{ changed?: boolean }>("sync").then(async (result) => {
          if (!active || !result.changed) return;
          const refreshed = await device.parent(day, token);
          if (active) setState(refreshed);
        }).catch(() => undefined);
      }
    };
    void loadParent().catch((reason: unknown) => {
      if (!active) return;
      if (reason instanceof DeviceError && reason.status === 403) close(false);
      else setError(statusMessage(reason));
    });
    return () => { active = false; };
  }, [close, day, token]);

  const syncNow = async () => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await post<{ status: string }>("sync");
      setState(await device.parent(day, token));
      void reloadChild();
      setNotice(result.status === "conflict" ? "Hồ sơ có thay đổi ở thiết bị khác. Hãy chọn bản muốn giữ trong Cài đặt → Quyền riêng tư."
        : result.status === "signin" ? "Phiên đám mây đã hết hạn. Hãy đăng nhập lại trong Cài đặt → Tài khoản."
          : result.status === "synced" ? "Đã đồng bộ dữ liệu mới nhất."
            : result.status === "off" ? "Bật đồng bộ hồ sơ trong Cài đặt → Quyền riêng tư để tiếp tục."
              : "Sẽ tự đồng bộ lại khi thiết bị có mạng.");
    } catch (reason) {
      if (reason instanceof DeviceError && reason.status === 403) close(false);
      else setError(statusMessage(reason));
    } finally { setBusy(false); }
  };

  const save: Save = async (path, body, after) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await post(`parent/${path}`, body, { token });
      if (path === "erase" && "scope" in body && body.scope === "all") { after?.(); return; }
      if (navigator.onLine) void post("sync").catch(() => undefined);
      setState(await device.parent(day, token));
      setNotice(path === "erase" ? "Đã xóa lịch sử." : "Đã lưu thay đổi.");
      after?.();
      void reloadChild();
    } catch (reason) {
      if (reason instanceof DeviceError && reason.status === 403 && reason.message.startsWith("Góc phụ huynh")) close(false);
      else setError(statusMessage(reason));
    } finally { setBusy(false); }
  };

  if (syncDrawerOpen && state) {
    return <DeviceAccount
      connected={state.connected}
      language={language}
      backLabel={t("Quay lại Cài đặt", "Back to settings")}
      close={() => setSyncDrawerOpen(false)}
      openHistory={() => { setSyncDrawerOpen(false); setTab("settings"); setSettingsSub("voicebot"); }}
      onChanged={(connected) => {
        setState((current) => current && { ...current, connected, workspaceSync: false });
        void reloadChild();
      }}
    />;
  }

  const primaryTabs: { id: PrimaryTab; label: string; icon: typeof BarChart3 }[] = [
    { id: "progress", label: language === "vi" ? "Tiến độ của trẻ" : "Child progress", icon: BarChart3 },
    { id: "plan", label: language === "vi" ? "Kế hoạch học tập" : "Learning plan", icon: BookMarked },
    { id: "settings", label: language === "vi" ? "Cài đặt" : "Settings", icon: SettingsIcon },
  ];

  const planItems: { id: PlanSub; label: string; icon: typeof Compass }[] = [
    { id: "path", label: language === "vi" ? "Lộ trình" : "Learning path", icon: Compass },
    { id: "schedule", label: language === "vi" ? "Lịch học" : "Schedule", icon: Calendar },
    { id: "cards", label: language === "vi" ? "Chủ đề & Thẻ" : "Topics & cards", icon: FolderHeart },
    { id: "scenarios", label: language === "vi" ? "Tình huống" : "Scenarios", icon: MessagesSquare },
    { id: "studio", label: language === "vi" ? "AI tạo học liệu" : "AI learning materials", icon: Wand2 },
  ];

  const settingsItems: { id: SettingsSub; label: string; icon: typeof Sliders }[] = [
    { id: "speech", label: language === "vi" ? "Giọng đọc & Thẻ" : "Voice & cards", icon: Sliders },
    { id: "security", label: language === "vi" ? "Bảo mật & PIN" : "Security & PIN", icon: Shield },
    { id: "voicebot", label: language === "vi" ? "Trò chuyện & VoiceBot" : "Conversation & VoiceBot", icon: MessageSquare },
    { id: "children", label: language === "vi" ? "Hồ sơ của trẻ" : "Child profiles", icon: Users },
    { id: "account", label: language === "vi" ? "Tài khoản & Đồng bộ" : "Account & sync", icon: UserCog },
    { id: "privacy", label: language === "vi" ? "Quyền riêng tư" : "Privacy", icon: Lock },
    { id: "about", label: language === "vi" ? "Trợ giúp & Giới thiệu" : "Help & about", icon: HelpCircle },
  ];

  return <div className="v2-shell eve-parent-shell">
    <header className="v2-header eve-parent-header">
      <div className="eve-parent-brand-group">
        <span className="v2-brand">EVE</span>
        {state?.name && <span className="v2-profile-name">{language === "vi" ? "Bé" : "Child"}: {state.name}</span>}
      </div>
      <div className="v2-header-actions">
        {state?.workspaceSync && (
          <button type="button" disabled={busy} onClick={() => void syncNow()}>
            <RefreshCw aria-hidden="true" />{language === "vi" ? "Đồng bộ" : "Sync"}
          </button>
        )}
        <button type="button" className="eve-icon-only-btn" style={{ minWidth: 48, minHeight: 48 }} onClick={() => close(true)}
          aria-label={language === "vi" ? "Về chế độ trẻ" : "Return to child mode"}>
          <ArrowLeft aria-hidden="true" />
        </button>
        <button
          type="button"
          className="eve-icon-only-btn"
          aria-label={t("Đăng xuất", "Sign out")}
          title={t("Đăng xuất", "Sign out")}
          onClick={() => {
            if (window.confirm(t("Bạn có chắc muốn đăng xuất khỏi tài khoản trên máy này?", "Sign out of the account on this device?"))) {
              onLogout();
            }
          }}
        >
          <LogOut aria-hidden="true" />
        </button>
      </div>
    </header>

    <div className="eve-parent-layout">
      {/* Adaptive Nav Rail (desktop/tablet >= 840px) / Bottom Nav (mobile < 840px) */}
      <nav className="eve-parent-nav" aria-label={language === "vi" ? "Điều hướng Góc phụ huynh" : "Parent navigation"}>
        {primaryTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            className={tab === id ? "eve-nav-item is-active" : "eve-nav-item"}
            onClick={() => { setTab(id); setError(""); setNotice(""); }}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <main className="v2-main eve-parent-main">
        {(error || voiceError) && <p role="alert" className="eve-feedback is-try">{error || voiceError}</p>}
        {notice && <p role="status" className="eve-feedback is-good">{notice}</p>}
        {!state && !error && <p role="status" className="v2-note">{t("Đang tải dữ liệu góc phụ huynh…", "Loading parent data…")}</p>}

        {/* TAB 1: TIẾN ĐỘ CỦA TRẺ */}
        {state && tab === "progress" && (
          <ProgressDashboard
            state={state}
            day={day}
            language={language}
            onEnableHistory={() => save("privacy", { history: true, ai: false })}
            onOpenChatHistory={() => { setTab("settings"); setSettingsSub("voicebot"); }}
          />
        )}

        {/* TAB 2: KẾ HOẠCH HỌC TẬP */}
        {state && tab === "plan" && (
          <div className="eve-dashboard-stack">
            <HorizontalScrollStrip ariaLabel={t("Mục con Kế hoạch học tập", "Learning plan sections")} className="eve-subnav">
              {planItems.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={planSub === id ? "page" : undefined}
                  className={planSub === id ? "eve-chip is-active" : "eve-chip"}
                  onClick={() => { setPlanSub(id); setError(""); setNotice(""); }}
                >
                  <Icon aria-hidden="true" />{label}
                </button>
              ))}
            </HorizontalScrollStrip>

            {planSub === "path" && (
              <LearningPathView
                token={token}
                language={language}
                onEnableHistory={() => { setTab("settings"); setSettingsSub("privacy"); }}
              />
            )}

            {planSub === "schedule" && (
              <>
                <UnifiedPlanner
                  token={token}
                  cards={[...defaultCards, ...state.cards]}
                  topics={state.topics ?? []}
                  language={language}
                  onChanged={() => void refreshParentState()}
                />
                <LegacyRecurringSchedule state={state} save={save} busy={busy} language={language} />
                <AccordionSection title="Kế hoạch mục tiêu tuần & Gợi ý đồng hành nâng cao">
                  <PracticeGuide token={token} locale={language} />
                  <WeeklyPlan day={day} token={token} language={language} cards={state.cards} onChange={reloadChild} onLock={() => close(true)} />
                </AccordionSection>
              </>
            )}

            {planSub === "cards" && (
              <>
                <TopicManager
                  token={token}
                  topics={state.topics ?? []}
                  cards={[...defaultCards, ...state.cards]}
                  language={language}
                  onChanged={() => void refreshParentState()}
                />
                <Cards state={state} save={save} busy={busy} language={language} />
              </>
            )}

            {planSub === "scenarios" && (
              <>
                <ScenarioStudioV41
                  token={token}
                  scenariosV41={state.scenariosV41 ?? []}
                  cards={[...defaultCards, ...state.cards]}
                  topics={state.topics ?? []}
                  language={language}
                  onChanged={() => void refreshParentState()}
                  onSpeak={speakTextSimple}
                />
                <AccordionSection title="Trình soạn tình huống 2 bước cũ (tương thích ngược)">
                  <ScenarioStudio state={state} save={save} busy={busy} />
                </AccordionSection>
              </>
            )}

            {planSub === "studio" && (
              <ContentStudio
                language={language}
                token={token}
                onPublished={() => void refreshParentState()}
              />
            )}
          </div>
        )}

        {/* TAB 3: CÀI ĐẶT */}
        {state && tab === "settings" && (
          <div className="eve-dashboard-stack">
            <HorizontalScrollStrip ariaLabel="Nhóm cài đặt" className="eve-subnav">
              {settingsItems.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={settingsSub === id ? "page" : undefined}
                  className={settingsSub === id ? "eve-chip is-active" : "eve-chip"}
                  onClick={() => { setSettingsSub(id); setError(""); setNotice(""); }}
                >
                  <Icon aria-hidden="true" />{label}
                </button>
              ))}
            </HorizontalScrollStrip>

            {settingsSub === "speech" && (
              <>
                <SpeechSettingsPanel
                  settings={state.settings}
                  aacSettings={state.aacSettings}
                  save={save}
                  busy={busy}
                  language={language}
                  changeLanguage={changeLanguage}
                  previewRate={previewRate}
                />
                <IntelligentAacSettingsPanel
                  aacSettings={state.aacSettings}
                  historyEnabled={state.history}
                  cards={[...defaultCards, ...state.cards]}
                  save={save}
                  busy={busy}
                  language={language}
                />
              </>
            )}

            {settingsSub === "security" && (
              <SecurityPinPanel
                autoLockMinutes={state.autoLockMinutes ?? 5}
                save={save}
                busy={busy}
                lockNow={() => close(true)}
                language={language}
              />
            )}

            {settingsSub === "voicebot" && (
              <div className="eve-card-panel">
                <ChatHistory token={token} replay={replay} close={() => close(false)} />
              </div>
            )}

            {settingsSub === "children" && <ProfileManager token={token} language={language} />}

            {settingsSub === "account" && (
              <AccountProfile
                account={account}
                connected={state.connected}
                language={language}
                manageSync={() => setSyncDrawerOpen(true)}
                onUpdate={(updated) => {
                  onAccountUpdate(updated);
                  if (updated.language !== language) changeLanguage(updated.language);
                }}
              />
            )}

            {settingsSub === "privacy" && (
              <PrivacyPanel
                state={state}
                save={save}
                busy={busy}
                erased={eraseDevice}
                manageAccount={() => setSyncDrawerOpen(true)}
                language={language}
              />
            )}

            {settingsSub === "about" && (
              <div className="eve-dashboard-stack">
                <section className="eve-card-panel">
                  <h2>EVE{appVersion && ` ${appVersion}`}</h2>
                  <p>
                    {t("Bảng giao tiếp AAC, luyện nói và hội thoại hỗ trợ bé giao tiếp theo nhịp riêng.", "The AAC board, speaking practice and conversations help children communicate at their own pace.")}
                  </p>
                  <ul className="v2-list">
                    <li>{t("Trên Android, nhận dạng và tổng hợp giọng nói chạy trên thiết bị.", "On Android, speech recognition and synthesis run on the device.")}</li>
                    <li>{t("Hồ sơ được lưu trên thiết bị. Mã PIN 6 số bảo vệ Góc phụ huynh.", "Profiles are stored on the device. A six-digit PIN protects the parent area.")}</li>
                  </ul>
                </section>

                {/* Technical Diagnostics tucked cleanly away from parents' daily flow */}
                <AccordionSection
                  title={t("Chẩn đoán kỹ thuật (Dành cho hỗ trợ / Nhà phát triển)", "Technical diagnostics (support and development)")}
                  icon={<Wrench aria-hidden="true" />}
                  className="eve-card-panel eve-dev-diagnostics"
                >
                  <SystemStatus token={token} />
                </AccordionSection>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  </div>;
}
