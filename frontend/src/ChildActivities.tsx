import { useEffect, useRef, useState } from "react";
import {
  Apple, BookOpen, CalendarDays, Car, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  Clock, Cookie, Gamepad2, GraduationCap, Heart, Home, Laugh, Leaf, Mic, Milk, Moon, Music, PawPrint,
  RotateCcw, Settings, Sparkles, Square, Star, Sun, UserRound, Utensils, Volume2,
} from "lucide-react";
import { AacCard, AacVisual } from "./AacCard";
import type { Language } from "./api";
import type { EveAudioAccessibilityManager } from "./audioAccessibility";
import content from "./content.json";
import {
  type Activity, type Card, type DayPlan, type Outcome, type PlanActivity,
  type Scenario, type ScenarioNodeV41, type ScenarioV41, type TopicItem, device, normalizedSpeech,
} from "./deviceApi";
import {
  type ActiveMicrophone, formatMicrophoneError, getNativeMicStatus, hasMicrophoneSupport, openAndroidAppSettings, startMicrophone,
} from "./deviceAudio";
import { HorizontalScrollStrip } from "./UiHelpers";

export const defaultCards: Card[] = content.cards as Card[];
const builtInCards = new Map(defaultCards.map((card) => [card.id, card]));
export const iconRegistry = {
  apple: Apple,
  book: BookOpen,
  car: Car,
  coffee: Utensils,
  cookie: Cookie,
  game: Gamepad2,
  heart: Heart,
  home: Home,
  laugh: Laugh,
  leaf: Leaf,
  milk: Milk,
  moon: Moon,
  music: Music,
  paw: PawPrint,
  person: UserRound,
  school: GraduationCap,
  sparkles: Sparkles,
  star: Star,
  sun: Sun,
};

export function TopicIcon({ name }: { name?: string }) {
  const Icon = name ? iconRegistry[name as keyof typeof iconRegistry] ?? BookOpen : BookOpen;
  return <Icon aria-hidden="true" />;
}

export function CardImage({ card, size = "standard" }: { card?: Card; size?: "compact" | "standard" | "hero" }) {
  if (!card) return <CalendarDays aria-hidden="true" />;
  return <AacVisual card={card} size={size} />;
}

export function cardVoice(card: Card, language: Language): { text: string; clip?: string } {
  const text = card[language] || card.vi;
  const builtIn = builtInCards.get(card.id);
  return { text, clip: builtIn?.[language] === text ? card.id : undefined };
}

type Play = (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void;
type Localized = { language: Language };

export function PracticeMicrophone({ language, stopVoice, target, cardIds, variants = [] }: Localized & {
  stopVoice: () => void; target: string; cardIds: string[]; variants?: string[];
}) {
  const vi = language === "vi";
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "recording" | "recognizing">("idle");
  const [outcome, setOutcome] = useState<Outcome>();
  const [error, setError] = useState("");
  const [canOpenSettings, setCanOpenSettings] = useState(false);
  const turn = useRef<AbortController | null>(null);
  const recorder = useRef<ActiveMicrophone | null>(null);

  const cancel = () => {
    turn.current?.abort();
    turn.current = null;
    recorder.current?.stop();
    recorder.current = null;
  };

  useEffect(() => {
    let latestAvailability: Record<"vi" | "en", boolean> | null = null;
    const capability = new AbortController();
    const recompute = () => {
      if (!capability.signal.aborted && latestAvailability) {
        setSupported(latestAvailability[language] && hasMicrophoneSupport());
      }
    };
    const refreshLiveMic = () => {
      recompute();
      const live = getNativeMicStatus();
      if (live?.granted && !live.muted) {
        setCanOpenSettings(false);
        setError("");
      }
    };
    void device.availability(capability.signal)
      .then((value) => { latestAvailability = value; recompute(); })
      .catch(() => { if (!capability.signal.aborted) setSupported(false); });
    const visibility = (event: Event) => {
      if (document.hidden || event.type === "eve-pause" || event.type === "eve-audio-stop") {
        cancel();
        setPhase("idle");
      }
    };
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("eve-pause", visibility);
    document.addEventListener("eve-audio-stop", visibility);
    document.addEventListener("eve-android-ready", refreshLiveMic);
    document.addEventListener("eve-native-mic-status", refreshLiveMic);
    document.addEventListener("eve-app-resume", refreshLiveMic);
    return () => {
      capability.abort(); cancel();
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("eve-pause", visibility);
      document.removeEventListener("eve-audio-stop", visibility);
      document.removeEventListener("eve-android-ready", refreshLiveMic);
      document.removeEventListener("eve-native-mic-status", refreshLiveMic);
      document.removeEventListener("eve-app-resume", refreshLiveMic);
    };
  }, [language]);

  const record = async () => {
    if (turn.current) return;
    stopVoice();
    setError("");
    setCanOpenSettings(false);
    setOutcome(undefined);
    const controller = new AbortController();
    turn.current = controller;
    const id = crypto.randomUUID();
    const finish = async () => {
      const current = recorder.current;
      if (!current || controller.signal.aborted) return;
      recorder.current = null;
      setPhase("recognizing");
      let result: Outcome = "unavailable";
      try {
        const text = normalizedSpeech(await current.recognize(language), language);
        if (text) result = [target, ...variants].some(candidate => text === normalizedSpeech(candidate, language)) ? "matched" : "other";
      } catch (reason) {
        if (!controller.signal.aborted) {
          const formatted = formatMicrophoneError(reason, language);
          setCanOpenSettings(formatted.canOpenSettings);
          setError(reason instanceof Error && reason.name === "NativeAudioError"
            ? formatted.message
            : (vi ? "Nhận dạng hiện chưa sẵn sàng." : "Speech recognition is unavailable."));
        }
      }
      if (controller.signal.aborted) return;
      setOutcome(result);
      void device.event("practice", id, result, cardIds, () => {
        if (!controller.signal.aborted) setError(vi ? "Chưa lưu được kết quả." : "Could not save the result.");
      });
      turn.current = null;
      setPhase("idle");
    };
    finishTurn.current = finish;
    setPhase("opening");
    try {
      recorder.current = await startMicrophone(controller.signal, () => void finish());
      if (!controller.signal.aborted) setPhase("recording");
    } catch (reason) {
      if (controller.signal.aborted) return;
      turn.current = null;
      setPhase("idle");
      const formatted = formatMicrophoneError(reason, language);
      setCanOpenSettings(formatted.canOpenSettings);
      setError(formatted.message);
    }
  };
  const finishTurn = useRef<(() => Promise<void>) | undefined>(undefined);
  const feedback = outcome && {
    matched: vi ? "EVE nghe được đúng mẫu. Tuyệt vời lắm!" : "EVE heard the sample. Great job!",
    other: vi ? "Mình cùng nghe lại và thử thêm lần nữa nhé." : "Let's listen again and try once more.",
    unavailable: vi ? "EVE chưa nghe rõ. Con nói gần máy hơn một chút nhé." : "EVE didn't hear clearly. Try speaking a bit closer.",
  }[outcome];
  return <>
        <button type="button" className="v2-primary" disabled={!supported || phase === "opening" || phase === "recognizing"}
          onClick={() => { if (phase === "recording") void finishTurn.current?.(); else void record(); }}>
          <Mic aria-hidden="true" />{phase === "recording" ? vi ? "Dừng và nghe kết quả" : "Stop and check" : vi ? "Bắt đầu nói" : "Start speaking"}
        </button>
      <p role="status">{phase === "opening" ? vi ? "Đang mở micro…" : "Opening microphone…" :
        phase === "recording" ? vi ? "EVE đang nghe. Tối đa 8 giây." : "Listening for up to 8 seconds." :
        phase === "recognizing" ? vi ? "Đang nhận dạng…" : "Recognizing…" : feedback ??
        (supported === false ? vi ? "Nhận dạng cục bộ chưa sẵn sàng. Con vẫn có thể nghe mẫu." : "Local recognition is unavailable. You can still listen." : "")}</p>
      {error && <div className="eve-inline-alert" role="alert">
        <p>{error}</p>
        {canOpenSettings && <button type="button" onClick={() => openAndroidAppSettings()}>
          <Settings aria-hidden="true" />{vi ? "Mở Cài đặt quyền Micro" : "Open Mic Settings"}
        </button>}
      </div>}
  </>;
}

export function Scenarios({ language, play, stopVoice, audioManager, cards, scenarios, scenariosV41 = [], topics = [] }: Localized & {
  play: Play; stopVoice: () => void; audioManager?: EveAudioAccessibilityManager;
  cards: Card[]; scenarios: Scenario[]; scenariosV41?: ScenarioV41[]; topics?: TopicItem[];
}) {
  const vi = language === "vi";
  const [topicFilter, setTopicFilter] = useState("all");
  const [storyId, setStoryId] = useState<string>();
  const [nodeId, setNodeId] = useState<string>();
  const [turnCount, setTurnCount] = useState(1);
  const [replyText, setReplyText] = useState("");
  const run = useRef("");
  const completed = useRef(false);

  const cardById = new Map(cards.filter((c) => !c.hidden).map((c) => [c.id, c]));
  const stories: ScenarioV41[] = scenariosV41.length > 0
    ? scenariosV41.filter((s) => s.published !== false && (s[language] || s.vi))
    : [...content.scenarios, ...scenarios].map((legacy) => ({
      id: legacy.id,
      version: 2 as const,
      vi: legacy.vi,
      en: legacy.en,
      topicId: "need",
      difficulty: 1,
      entryNodeId: "q1",
      published: true,
      builtIn: content.scenarios.some((b) => b.id === legacy.id),
      nodes: [
        {
          id: "q1", kind: "prompt" as const, vi: legacy.question.vi, en: legacy.question.en, segment: "Bắt đầu",
          options: legacy.options.map((o, idx) => ({
            id: `o_${idx}`, cardId: o.id, vi: cardById.get(o.id)?.vi || o.id, en: cardById.get(o.id)?.en || o.id,
            replyVi: o.branches[0]?.vi || "", replyEn: o.branches[0]?.en || "", nextNodeId: "q2",
          })),
        },
        {
          id: "q2", kind: "prompt" as const, vi: legacy.followup.vi, en: legacy.followup.en, segment: "Tiếp theo",
          options: legacy.end.map((cid, idx) => ({
            id: `e_${idx}`, cardId: cid, vi: cardById.get(cid)?.vi || cid, en: cardById.get(cid)?.en || cid,
            replyVi: "Tuyệt vời!", replyEn: "Great!", nextNodeId: "end",
          })),
        },
        { id: "end", kind: "ending" as const, vi: "Con đã hoàn thành tình huống!", en: "You finished the situation!", segment: "Kết thúc", options: [] },
      ],
    }));

  const availableTopics = Array.from(new Set(stories.map((s) => s.topicId || "need")));
  const filteredStories = topicFilter === "all" ? stories : stories.filter((s) => (s.topicId || "need") === topicFilter);
  const story = stories.find((s) => s.id === storyId);
  const nodeMap = new Map<string, ScenarioNodeV41>((story?.nodes || []).map((n) => [n.id, n]));
  const currentNode = story ? nodeMap.get(nodeId || story.entryNodeId) : undefined;
  const totalPrompts = story ? Math.max(1, story.nodes.filter((n) => n.kind !== "ending").length) : 1;

  const startStory = (next?: ScenarioV41) => {
    stopVoice();
    run.current = next ? crypto.randomUUID() : "";
    completed.current = false;
    setReplyText("");
    setTurnCount(1);
    setStoryId(next?.id);
    setNodeId(next?.entryNodeId);
    if (next) {
      const entry = next.nodes.find((n) => n.id === next.entryNodeId);
      if (entry) {
        const line = vi ? entry.vi : (entry.en || entry.vi);
        if (audioManager) audioManager.speakText(line, "lesson", { force: true });
        else play([{ text: line }]);
      }
    }
  };

  const pickOption = (opt: ScenarioNodeV41["options"][number]) => {
    if (!story) return;
    const reply = vi ? opt.replyVi : (opt.replyEn || opt.replyVi);
    const nextNode = nodeMap.get(opt.nextNodeId);
    setReplyText(reply);
    setNodeId(opt.nextNodeId);
    setTurnCount((c) => c + 1);
    if (nextNode) {
      const parts: { text: string }[] = [];
      if (reply) parts.push({ text: reply });
      parts.push({ text: vi ? nextNode.vi : (nextNode.en || nextNode.vi) });
      if (audioManager) audioManager.speak(parts, { kind: "lesson", force: true });
      else play(parts);
      if (nextNode.kind === "ending" && !completed.current) {
        completed.current = true;
        void device.event("scenario", run.current || story.id);
      }
    }
  };

  const topicLabel = (id: string) => {
    const found = topics.find((t) => t.id === id);
    if (found) return vi ? found.vi : (found.en || found.vi);
    const fallback: Record<string, [string, string]> = {
      need: ["Con cần", "Needs"],
      food: ["Ăn uống", "Food"],
      feeling: ["Cảm xúc", "Feelings"],
      activity: ["Hoạt động", "Activities"],
      people: ["Người & Nơi", "People"],
    };
    return (fallback[id] || [id, id])[vi ? 0 : 1];
  };

  return (
    <section className="v2-panel">
      <div className="eve-section-header">
        <div>
          <h1>{vi ? "Tình huống giao tiếp" : "Communication scenarios"}</h1>
          <p className="v2-note">
            {vi
              ? `${stories.length} tình huống đời sống gần gũi giúp bé tập trả lời theo lượt.`
              : `${stories.length} everyday multi-turn stories to practice turn-taking.`}
          </p>
        </div>
      </div>

      {!story && <>
        {availableTopics.length > 1 && (
          <HorizontalScrollStrip ariaLabel={vi ? "Lọc theo chủ đề" : "Filter by topic"} role="tablist" className="eve-chip-row">
            <button
              type="button"
              role="tab"
              aria-selected={topicFilter === "all"}
              className={topicFilter === "all" ? "eve-chip is-active" : "eve-chip"}
              onClick={() => {
                setTopicFilter("all");
                audioManager?.speakText(vi ? "Tất cả tình huống" : "All scenarios", "topic");
              }}
            >
              {vi ? `Tất cả (${stories.length})` : `All (${stories.length})`}
            </button>
            {availableTopics.map((tid) => (
              <button
                key={tid}
                type="button"
                role="tab"
                aria-selected={topicFilter === tid}
                className={topicFilter === tid ? "eve-chip is-active" : "eve-chip"}
                onClick={() => {
                  setTopicFilter(tid);
                  audioManager?.speakText(topicLabel(tid), "topic");
                }}
              >
                {topicLabel(tid)}
              </button>
            ))}
          </HorizontalScrollStrip>
        )}
        <div className="eve-scenario-grid">
          {filteredStories.map((item) => {
            const firstNode = item.nodes.find((n) => n.id === item.entryNodeId) || item.nodes[0];
            const previewCard = firstNode?.cardId ? cardById.get(firstNode.cardId) : undefined;
            const turns = Math.max(1, item.nodes.filter((n) => n.kind !== "ending").length);
            return <button className="eve-scenario-card" type="button" key={item.id} onClick={() => startStory(item)}>
              <div className="eve-scenario-thumb"><CardImage card={previewCard} size="compact" /></div>
              <div className="eve-scenario-meta">
                <strong>{vi ? item.vi : (item.en || item.vi)}</strong>
                <span>{topicLabel(item.topicId || "need")} · {turns} {vi ? "lượt" : "turns"}</span>
              </div>
              <ChevronRight className="eve-row-chevron" aria-hidden="true" />
            </button>;
          })}
        </div>
      </>}

      {story && currentNode && <div className="eve-story-stage">
        <div className="eve-story-bar">
          <h2>{vi ? story.vi : (story.en || story.vi)}</h2>
          <span className="eve-badge">
            {currentNode.segment || (currentNode.kind === "ending" ? (vi ? "Hoàn thành" : "Finished") : `${vi ? "Lượt" : "Turn"} ${Math.min(turnCount, totalPrompts)}/${totalPrompts}`)}
          </span>
        </div>

        {replyText && (
          <div className="eve-story-reply" role="status">
            <span>{replyText}</span>
            <div className="v2-actions" style={{ marginTop: 8 }}>
              <button
                type="button"
                onClick={() => {
                  if (audioManager) audioManager.speakText(replyText, "conversation", { force: true, source: "scenario_reply_replay" });
                  else play([{ text: replyText }]);
                }}
              >
                <Volume2 aria-hidden="true" />{vi ? "Nghe phản hồi" : "Hear reply"}
              </button>
              <button type="button" onClick={() => stopVoice()}>
                <Square aria-hidden="true" />{vi ? "Dừng" : "Stop"}
              </button>
            </div>
          </div>
        )}

        <div className="eve-story-prompt">
          {currentNode.cardId && cardById.get(currentNode.cardId) && (
            <div className="eve-story-visual"><CardImage card={cardById.get(currentNode.cardId)} size="hero" /></div>
          )}
          <p className="eve-story-text">{vi ? currentNode.vi : (currentNode.en || currentNode.vi)}</p>
          <div className="v2-actions">
            <button type="button" onClick={() => {
              const text = vi ? currentNode.vi : (currentNode.en || currentNode.vi);
              if (audioManager) audioManager.speakText(text, "lesson", { force: true, source: "scenario_prompt_replay" });
              else play([{ text }]);
            }}>
              <Volume2 aria-hidden="true" />{vi ? "Nghe lại câu này" : "Listen again"}
            </button>
            <button type="button" onClick={() => stopVoice()}>
              <Square aria-hidden="true" />{vi ? "Dừng" : "Stop"}
            </button>
          </div>
        </div>

        {currentNode.kind === "ending" ? (
          <div className="eve-celebration" role="status">
            <Star aria-hidden="true" />
            <strong>{vi ? "Con đã hoàn thành tình huống thật giỏi!" : "You finished the story wonderfully!"}</strong>
          </div>
        ) : (
          <div className="v2-choice-grid">
            {currentNode.options.map((opt) => {
              const linkedCard = opt.cardId ? cardById.get(opt.cardId) : undefined;
              const fallbackCard: Card = linkedCard ?? {
                id: opt.cardId || opt.id,
                vi: opt.vi,
                en: opt.en || opt.vi,
                category: story.topicId || "need",
                kind: "noun",
                icon: "sparkles",
              };
              const optLabel = vi ? (opt.vi || fallbackCard.vi) : (opt.en || fallbackCard.en || opt.vi);
              return (
                <AacCard
                  key={opt.id}
                  card={fallbackCard}
                  language={language}
                  labelOverride={optLabel}
                  onClick={() => pickOption(opt)}
                />
              );
            })}
          </div>
        )}

        <div className="v2-actions">
          <button type="button" onClick={() => startStory(story)}>
            <RotateCcw aria-hidden="true" />{vi ? "Tập lại từ đầu" : "Start over"}
          </button>
          <button type="button" onClick={() => {
            audioManager?.speakText(vi ? "Chọn tình huống khác" : "Choose another story", "button");
            startStory();
          }}>
            <ChevronLeft aria-hidden="true" />{vi ? "Chọn tình huống khác" : "Choose another story"}
          </button>
        </div>
      </div>}
    </section>
  );
}

const PLAN_TYPE_LABEL: Record<string, [string, string]> = {
  aac: ["Thẻ giao tiếp", "AAC"],
  lesson: ["Bài học ngắn", "Lesson"],
  scenario: ["Tình huống", "Scenario"],
  practice: ["Luyện nói", "Speaking"],
  routine: ["Sinh hoạt", "Routine"],
  freeplay: ["Vui chơi", "Free play"],
};

export function Today({ language, items, todayPlan, cards, audioManager, onMark, onMarkPlan }: Localized & {
  items: Activity[];
  todayPlan?: DayPlan;
  cards: Card[];
  audioManager?: EveAudioAccessibilityManager;
  onMark: (item: Activity) => Promise<void>;
  onMarkPlan?: (item: PlanActivity) => Promise<void>;
}) {
  const vi = language === "vi";
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ id: string; at: number }>();

  const datedItems = todayPlan?.items ?? [];
  const totalCount = datedItems.length + items.length;
  const doneCount = datedItems.filter((i) => i.done).length + items.filter((i) => i.done).length;

  const speakScheduleText = (text: string, force = false) => {
    if (!text.trim()) return;
    audioManager?.speakText(text, "schedule", { force });
  };

  return <section className="v2-panel">
    <div className="eve-section-header">
      <div>
        <h1>{vi ? "Lịch hôm nay" : "Today's schedule"}</h1>
        <p className="v2-note">
          {doneCount}/{totalCount} {vi ? "hoạt động đã hoàn thành" : "activities completed"} ·{" "}
          {vi ? "Chạm vào hình hoặc tên hoạt động để nghe đọc." : "Tap the picture or title to hear it read aloud."}
        </p>
      </div>
    </div>
    {totalCount === 0 && <p>{vi ? "Hôm nay chưa có lịch cố định. Con có thể vào Bài học hôm nay hoặc Bảng giao tiếp nhé!" : "No scheduled activities today. Try Today's Lessons or the AAC Board!"}</p>}

    {datedItems.length > 0 && <>
      <h2>{vi ? "Kế hoạch theo khung giờ hôm nay" : "Today's timed plan"}</h2>
      <ol className="v2-list eve-schedule-list">
        {datedItems.map((item) => {
          const title = vi ? item.titleVi : (item.titleEn || item.titleVi);
          const spoken = item.notes ? `${title}. ${item.notes}` : title;
          const card = cards.find(({ id }) => id === item.cardId);
          return (
            <li key={item.id} className={item.done ? "eve-schedule-item is-done" : "eve-schedule-item"}>
              {/* Tapping image or title ALWAYS speaks the activity WITHOUT toggling done! */}
              <button
                type="button"
                className="eve-schedule-speak-area"
                aria-label={vi ? `Nghe hoạt động: ${title}` : `Listen to activity: ${title}`}
                onClick={() => speakScheduleText(spoken, true)}
              >
                <CardImage card={card} size="compact" />
                <div className="eve-schedule-info">
                  <div className="eve-schedule-meta">
                    {item.startTime && <span className="eve-time-pill"><Clock aria-hidden="true" /> {item.startTime}{item.endTime ? `–${item.endTime}` : ""}</span>}
                    <span className="eve-badge">{(PLAN_TYPE_LABEL[item.activityType] || ["Hoạt động", "Activity"])[vi ? 0 : 1]}</span>
                  </div>
                  <strong>{title}</strong>
                  {item.notes && <span className="v2-note">{item.notes}</span>}
                </div>
              </button>
              <div className="eve-schedule-actions">
                <button
                  type="button"
                  className="eve-schedule-listen-btn"
                  aria-label={vi ? `Đọc to ${title}` : `Read aloud ${title}`}
                  onClick={() => speakScheduleText(spoken, true)}
                >
                  <Volume2 aria-hidden="true" />{vi ? "Nghe" : "Listen"}
                </button>
                {onMarkPlan && (
                  <button
                    type="button"
                    className={item.done ? "eve-schedule-done-btn is-done" : "v2-primary eve-schedule-done-btn"}
                    aria-pressed={item.done}
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(item.id); setError("");
                      try {
                        const nextDone = !item.done;
                        await onMarkPlan(item);
                        audioManager?.speakText(
                          nextDone ? (vi ? `Đã hoàn thành ${title}` : `Completed ${title}`) : (vi ? "Đã hoàn tác" : "Undone"),
                          "button",
                        );
                      } catch {
                        setError(vi ? "Chưa lưu được thay đổi." : "Could not save change.");
                      } finally {
                        setBusy(undefined);
                      }
                    }}
                  >
                    <CheckCircle2 aria-hidden="true" />
                    {item.done ? (vi ? "Đã xong · Hoàn tác" : "Done · Undo") : (vi ? "Hoàn thành" : "Done")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </>}

    {items.length > 0 && <>
      {datedItems.length > 0 && <h2>{vi ? "Thói quen lặp lại hằng ngày" : "Daily routines"}</h2>}
      <ol className="v2-list eve-schedule-list">
        {items.map((item) => {
          const title = item[language] || item.vi;
          const card = cards.find(({ id }) => id === item.cardId);
          const isOpen = open?.id === item.id;
          const currentStep = isOpen && open ? item.steps?.[open.at] : undefined;
          const stepTitle = currentStep ? (currentStep[language] || currentStep.vi) : "";
          return (
            <li key={item.id} className={item.done ? "eve-schedule-item is-done" : "eve-schedule-item"}>
              <button
                type="button"
                className="eve-schedule-speak-area"
                aria-label={vi ? `Nghe hoạt động: ${title}` : `Listen to routine: ${title}`}
                onClick={() => speakScheduleText(title, true)}
              >
                <CardImage card={card} size="compact" />
                <div className="eve-schedule-info">
                  <strong>{title}</strong>
                  {Boolean(item.steps?.length) && (
                    <span className="v2-note">{item.steps!.length} {vi ? "bước nhỏ" : "steps"}</span>
                  )}
                </div>
              </button>
              <div className="eve-schedule-actions">
                <button
                  type="button"
                  className="eve-schedule-listen-btn"
                  aria-label={vi ? `Đọc to ${title}` : `Read aloud ${title}`}
                  onClick={() => speakScheduleText(title, true)}
                >
                  <Volume2 aria-hidden="true" />{vi ? "Nghe" : "Listen"}
                </button>
                {Boolean(item.steps?.length) && (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      if (isOpen) {
                        setOpen(undefined);
                        audioManager?.speakText(vi ? "Đóng các bước" : "Close steps", "button");
                      } else {
                        setOpen({ id: item.id, at: 0 });
                        const firstStep = item.steps?.[0];
                        if (firstStep) {
                          const sText = firstStep[language] || firstStep.vi;
                          speakScheduleText(`${vi ? "Bước 1" : "Step 1"}: ${sText}`, true);
                        }
                      }
                    }}
                  >
                    {isOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                    {isOpen ? (vi ? "Ẩn bước" : "Hide steps") : (vi ? "Xem các bước" : "Show steps")}
                  </button>
                )}
                <button
                  type="button"
                  className={item.done ? "eve-schedule-done-btn is-done" : "v2-primary eve-schedule-done-btn"}
                  aria-pressed={Boolean(item.done)}
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy(item.id); setError("");
                    try {
                      const nextDone = !item.done;
                      await onMark(item);
                      audioManager?.speakText(
                        nextDone ? (vi ? `Đã hoàn thành ${title}` : `Completed ${title}`) : (vi ? "Đã hoàn tác" : "Undone"),
                        "button",
                      );
                    } catch {
                      setError(vi ? "Chưa lưu được thay đổi." : "The change could not be saved.");
                    } finally {
                      setBusy(undefined);
                    }
                  }}
                >
                  <CheckCircle2 aria-hidden="true" />
                  {item.done ? (vi ? "Đã xong · Hoàn tác" : "Done · Undo") : (vi ? "Hoàn thành" : "Done")}
                </button>
              </div>
              {isOpen && open && currentStep && (
                <section className="v2-panel eve-step-card" aria-label={vi ? "Bước hiện tại" : "Current step"}>
                  <button
                    type="button"
                    className="eve-schedule-speak-area"
                    onClick={() => speakScheduleText(`${vi ? "Bước" : "Step"} ${open.at + 1}: ${stepTitle}`, true)}
                  >
                    <CardImage card={cards.find(({ id }) => id === currentStep.cardId)} size="standard" />
                    <div className="eve-schedule-info">
                      <span className="eve-badge">{vi ? "Bước" : "Step"} {open.at + 1}/{item.steps!.length}</span>
                      <strong role="status">{stepTitle}</strong>
                    </div>
                  </button>
                  <div className="v2-actions">
                    <button
                      type="button"
                      onClick={() => speakScheduleText(`${vi ? "Bước" : "Step"} ${open.at + 1}: ${stepTitle}`, true)}
                    >
                      <Volume2 aria-hidden="true" />{vi ? "Nghe bước này" : "Listen to step"}
                    </button>
                    <button
                      type="button"
                      disabled={open.at === 0}
                      onClick={() => {
                        const prevIdx = open.at - 1;
                        setOpen({ id: item.id, at: prevIdx });
                        const prevStep = item.steps?.[prevIdx];
                        if (prevStep) speakScheduleText(`${vi ? "Bước" : "Step"} ${prevIdx + 1}: ${prevStep[language] || prevStep.vi}`, true);
                      }}
                    >
                      <ChevronLeft aria-hidden="true" />{vi ? "Bước trước" : "Previous"}
                    </button>
                    <button
                      type="button"
                      disabled={open.at + 1 === item.steps!.length}
                      onClick={() => {
                        const nextIdx = open.at + 1;
                        setOpen({ id: item.id, at: nextIdx });
                        const nextStep = item.steps?.[nextIdx];
                        if (nextStep) speakScheduleText(`${vi ? "Bước" : "Step"} ${nextIdx + 1}: ${nextStep[language] || nextStep.vi}`, true);
                      }}
                    >
                      {vi ? "Bước tiếp" : "Next"}<ChevronRight aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => setOpen(undefined)}>
                      {vi ? "Đóng" : "Close"}
                    </button>
                  </div>
                </section>
              )}
            </li>
          );
        })}
      </ol>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
