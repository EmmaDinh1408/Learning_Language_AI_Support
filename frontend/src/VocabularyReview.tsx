import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, RotateCcw, Square, Volume2 } from "lucide-react";
import type { EveAudioAccessibilityManager } from "./audioAccessibility";
import { CardImage, cardVoice, PracticeMicrophone } from "./ChildActivities";
import {
  type Card,
  type LearningPlan,
  type OperationalLearningSession,
  type SentencePatternItem,
  device,
  DeviceError,
  normalizedSpeech,
} from "./deviceApi";

type PracticeProps = Pick<Parameters<typeof PracticeMicrophone>[0], "language" | "stopVoice"> & {
  play: (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void;
};
type PracticeSubTab = "vocabulary" | "sentence_patterns";

const SUBTAB_STORAGE_KEY = "eve_practice_subtab_v422";

function readInitialSubTab(): PracticeSubTab {
  try {
    const saved = sessionStorage.getItem(SUBTAB_STORAGE_KEY);
    if (saved === "vocabulary" || saved === "sentence_patterns") return saved;
  } catch {
    /* ignore storage restrictions */
  }
  return "vocabulary";
}

function deterministicShuffle(items: string[], seedText: string): string[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function PracticeArea({ language, day, cards, play, stopVoice, audioManager }: PracticeProps & {
  day: string; cards: Card[]; audioManager?: EveAudioAccessibilityManager;
}) {
  const [subTab, setSubTab] = useState<PracticeSubTab>(readInitialSubTab);
  const vi = language === "vi";

  const switchSubTab = (next: PracticeSubTab) => {
    setSubTab(next);
    try {
      sessionStorage.setItem(SUBTAB_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    const label = next === "vocabulary"
      ? (vi ? "Từ vựng" : "Vocabulary")
      : (vi ? "Mẫu câu" : "Sentence patterns");
    if (audioManager) {
      audioManager.speak([{ text: label }], { kind: "tab", language, source: `practice-tab-${next}` });
    } else {
      play([{ text: label }]);
    }
  };

  return <>
    <nav className="v2-topics" aria-label={vi ? "Kiểu luyện tập" : "Practice type"}>
      <button
        type="button"
        aria-pressed={subTab === "vocabulary"}
        onClick={() => switchSubTab("vocabulary")}
      >
        {vi ? "Từ vựng" : "Vocabulary"}
      </button>
      <button
        type="button"
        aria-pressed={subTab === "sentence_patterns"}
        onClick={() => switchSubTab("sentence_patterns")}
      >
        {vi ? "Mẫu câu" : "Sentence patterns"}
      </button>
    </nav>
    {subTab === "vocabulary"
      ? <VocabularyReview
          key={`vocab-${day}-${language}`}
          language={language}
          day={day}
          cards={cards}
          play={play}
          stopVoice={stopVoice}
          audioManager={audioManager}
        />
      : <SentencePatternsPractice
          key={`patterns-${day}-${language}`}
          language={language}
          day={day}
          play={play}
          stopVoice={stopVoice}
          audioManager={audioManager}
        />}
  </>;
}

function VocabularyReview({ language, day, cards, play, stopVoice, audioManager }: PracticeProps & {
  day: string; cards: Card[]; audioManager?: EveAudioAccessibilityManager;
}) {
  const vi = language === "vi";
  const [plan, setPlan] = useState<LearningPlan>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const lastAutoReadCardRef = useRef<string>("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void device.learning(day, language, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPlan(result);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError(vi ? "Chưa mở được bài ôn từ vựng." : "Vocabulary review is unavailable.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [day, language, retry, vi]);

  const active = plan?.items.map((item) => ({ ...item, card: cards.find(({ id }) => id === item.cardId) }))
    .find(({ card }) => card?.[language]);
  const card = active?.card;

  const speakWord = (target: Card) => {
    const text = target[language];
    if (!text) return;
    if (audioManager) {
      audioManager.speak([cardVoice(target, language)], { kind: "vocabulary", language, source: `vocab-${target.id}` });
    } else {
      play([cardVoice(target, language)]);
    }
  };

  useEffect(() => {
    if (!card || lastAutoReadCardRef.current === `${day}:${language}:${card.id}`) return;
    lastAutoReadCardRef.current = `${day}:${language}:${card.id}`;
    if (audioManager) {
      audioManager.speak([cardVoice(card, language)], { kind: "vocabulary", language, onlyWhenIdle: true, source: `vocab-auto-${card.id}` });
    }
  }, [card, day, language, audioManager]);

  const advance = async (rating: "again" | "remembered") => {
    if (!plan || !card || busy) return;
    stopVoice();
    setError("");
    setBusy(true);
    try {
      if (!plan.personalized) {
        const remaining = plan.items.filter(({ cardId }) => cardId !== card.id);
        const nextCompleted = plan.completed + 1;
        await device.saveLearningSession({
          day,
          locale: language,
          activityType: "vocabulary",
          completedItemId: card.id,
          currentStep: nextCompleted,
          status: remaining.length === 0 ? "COMPLETED" : "IN_PROGRESS",
          state: { lastRating: rating, lastCardId: card.id },
        });
        setPlan({ ...plan, completed: nextCompleted, items: remaining });
        return;
      }
      const next = await device.review(day, language, card.id, rating);
      setPlan(next);
    } catch (reason) {
      setError(vi && reason instanceof DeviceError ? reason.message
        : vi ? "Chưa lưu được tiến độ từ vựng. Con có thể thử lại." : "Progress couldn't be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const totalCount = plan ? plan.completed + plan.items.length : 0;

  return <section className="v2-panel v2-practice">
    <h1>{vi ? "Từ vựng hôm nay" : "Today's vocabulary"}</h1>
    {loading && <p role="status">{vi ? "Đang chuẩn bị thẻ từ vựng…" : "Getting vocabulary cards ready…"}</p>}
    {error && <p role="alert" className="v2-message">{error}</p>}
    {!loading && !plan && <button type="button" onClick={() => {
      setLoading(true); setError(""); setRetry((current) => current + 1);
    }}>{vi ? "Thử lại" : "Retry"}</button>}
    {plan && !plan.personalized && <p className="v2-note">
      {vi
        ? "Chế độ riêng tư đang tắt lịch sử dài hạn — tiến độ trong phiên vẫn được giữ khi con chuyển tab."
        : "Long-term history is off — session progress is still preserved when switching tabs."}
    </p>}
    {plan && card && <>
      <p role="status">
        {vi ? "Từ vựng" : "Word"} <strong>{plan.completed + 1}/{totalCount}</strong>
      </p>
      <div className="v2-sample" onClick={() => speakWord(card)} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); speakWord(card); } }}>
        <CardImage card={card} />
        <strong>{card[language]}</strong>
      </div>
      <div className="v2-actions">
        <PracticeMicrophone key={card.id} language={language} target={card[language]} cardIds={[card.id]} stopVoice={stopVoice} />
        <button type="button" onClick={() => speakWord(card)}>
          <Volume2 aria-hidden="true" />{vi ? "Nghe từ" : "Hear word"}
        </button>
        <button type="button" onClick={() => { audioManager ? audioManager.stop() : stopVoice(); }}>
          <Square aria-hidden="true" />{vi ? "Dừng" : "Stop"}
        </button>
        <button type="button" disabled={busy} onClick={() => void advance("again")}>
          {vi ? "Ôn lại" : "Practice again"}
        </button>
        <button type="button" className="v2-primary" disabled={busy} onClick={() => void advance("remembered")}>
          <CheckCircle2 aria-hidden="true" />{vi ? "Con nhớ rồi" : "I remember it"}
        </button>
      </div>
    </>}
    {plan && !card && <div className="v2-message" role="status">
      <p>{plan.completed
        ? vi ? `Tuyệt vời! Con đã hoàn thành ${plan.completed} từ vựng hôm nay.` : `Great job! You completed ${plan.completed} vocabulary words today.`
        : vi ? "Hôm nay chưa có thẻ từ vựng cần ôn." : "No vocabulary cards are due today."}</p>
    </div>}
  </section>;
}

function SentencePatternsPractice({ language, day, play, stopVoice, audioManager }: PracticeProps & {
  day: string; audioManager?: EveAudioAccessibilityManager;
}) {
  const vi = language === "vi";
  const [patterns, setPatterns] = useState<SentencePatternItem[]>([]);
  const [session, setSession] = useState<OperationalLearningSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedTokens, setSelectedTokens] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ kind: "good" | "try"; text: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void device.sentencePatterns(day, language, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setPatterns(res.items);
      setSession(res.session);
      setSelectedTokens([]);
      setFeedback(null);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setError(vi ? "Chưa tải được bài luyện mẫu câu." : "Sentence patterns are unavailable.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [day, language, retry, vi]);

  const completedSet = useMemo(() => new Set(session?.completedItems ?? []), [session]);
  const activePattern = useMemo(
    () => patterns.find((p) => !completedSet.has(p.id)) ?? null,
    [patterns, completedSet],
  );

  const targetSentence = activePattern
    ? (vi ? activePattern.patternVi : (activePattern.patternEn || activePattern.patternVi))
    : "";
  const targetTokens = useMemo(() => {
    if (!activePattern) return [];
    const tokens = vi ? activePattern.tokensVi : (activePattern.tokensEn.length ? activePattern.tokensEn : activePattern.tokensVi);
    return tokens.length ? tokens : targetSentence.split(/\s+/).filter(Boolean);
  }, [activePattern, vi, targetSentence]);

  const wordBank = useMemo(() => {
    if (!activePattern) return [];
    const distractors = vi
      ? (activePattern.distractorsVi ?? []).slice(0, 2)
      : (activePattern.distractorsEn ?? []).slice(0, 2);
    const merged = Array.from(new Set([...targetTokens, ...distractors]));
    return deterministicShuffle(merged, `${activePattern.id}:${language}`);
  }, [activePattern, targetTokens, vi, language]);

  const acceptedNormalized = useMemo(() => {
    if (!activePattern) return new Set<string>();
    const rawList = vi
      ? [activePattern.patternVi, ...(activePattern.acceptedVariantsVi ?? [])]
      : [activePattern.patternEn || activePattern.patternVi, ...(activePattern.acceptedVariantsEn ?? [])];
    return new Set(rawList.filter(Boolean).map((s) => normalizedSpeech(s, language)));
  }, [activePattern, vi, language]);

  const speakSentence = (text: string) => {
    if (!text) return;
    if (audioManager) {
      audioManager.speak([{ text }], { kind: "sentence_pattern", language, source: activePattern?.id ?? "sentence-pattern" });
    } else {
      play([{ text }]);
    }
  };

  const speakToken = (token: string) => {
    if (audioManager) {
      audioManager.speak([{ text: token }], { kind: "vocabulary", language, source: `sp-tok-${token}` });
    } else {
      play([{ text: token }]);
    }
  };

  const addToken = (token: string) => {
    if (busy || selectedTokens.length >= 8) return;
    setFeedback(null);
    setSelectedTokens((prev) => [...prev, token]);
    speakToken(token);
  };

  const removeTokenAt = (index: number) => {
    if (busy) return;
    setFeedback(null);
    setSelectedTokens((prev) => prev.filter((_, idx) => idx !== index));
  };

  const markCompleted = async (pattern: SentencePatternItem, builtText: string) => {
    setBusy(true);
    setError("");
    try {
      const nextCount = completedSet.has(pattern.id) ? completedSet.size : completedSet.size + 1;
      const updated = await device.saveLearningSession({
        day,
        locale: language,
        activityType: "sentence_patterns",
        completedItemId: pattern.id,
        currentStep: nextCount,
        status: nextCount >= patterns.length ? "COMPLETED" : "IN_PROGRESS",
        state: { lastPatternId: pattern.id, lastBuilt: builtText },
      });
      setSession(updated);
      setSelectedTokens([]);
      setFeedback(null);
    } catch (reason) {
      setError(vi && reason instanceof DeviceError ? reason.message
        : vi ? "Chưa lưu được tiến độ mẫu câu." : "Could not save sentence pattern progress.");
    } finally {
      setBusy(false);
    }
  };

  const checkSentence = async () => {
    if (!activePattern || !selectedTokens.length || busy) return;
    const built = selectedTokens.join(" ");
    const normBuilt = normalizedSpeech(built, language);
    const isExactOrVariant = acceptedNormalized.has(normBuilt);
    const containsCoreTokens = targetTokens.length >= 2 && targetTokens.every((tok) =>
      normBuilt.includes(normalizedSpeech(tok, language)),
    );

    if (isExactOrVariant || containsCoreTokens) {
      const praise = vi ? `Giỏi quá! ${built}` : `Great job! ${built}`;
      setFeedback({ kind: "good", text: praise });
      speakSentence(built);
      await markCompleted(activePattern, built);
    } else {
      const hint = vi
        ? `Thử xếp lại nhé! Gợi ý mẫu câu: “${targetSentence}”.`
        : `Let's try again! Pattern hint: “${targetSentence}”.`;
      setFeedback({ kind: "try", text: hint });
      speakSentence(targetSentence);
    }
  };

  const completedCount = completedSet.size;

  return <section className="v2-panel v2-practice">
    <h1>{vi ? "Luyện mẫu câu" : "Sentence patterns"}</h1>
    <p className="v2-note">
      {vi
        ? "Nghe câu mẫu rồi chạm các thẻ từ theo đúng thứ tự để ghép thành câu giao tiếp hoàn chỉnh."
        : "Listen to the model sentence, then tap the word cards in order to build a complete sentence."}
    </p>
    {loading && <p role="status">{vi ? "Đang tải bộ mẫu câu…" : "Loading sentence patterns…"}</p>}
    {error && <p role="alert" className="v2-message">{error}</p>}
    {!loading && patterns.length === 0 && <button type="button" onClick={() => setRetry((n) => n + 1)}>
      {vi ? "Thử lại" : "Retry"}
    </button>}

    {!loading && activePattern && <>
      <p role="status">
        {vi ? "Mẫu câu" : "Pattern"} <strong>{completedCount + 1}/{patterns.length}</strong>
        {activePattern.source !== "builtin" && (
          <span className="v2-note"> · {vi ? "Từ học liệu phụ huynh" : "From parent studio"}</span>
        )}
      </p>

      <div className="v2-sample">
        <strong style={{ fontSize: "1.35rem" }}>{targetSentence}</strong>
        {vi && activePattern.patternEn && <span className="v2-note">{activePattern.patternEn}</span>}
      </div>

      <div className="v2-actions">
        <PracticeMicrophone key={activePattern.id} language={language} target={targetSentence} cardIds={[]}
          variants={vi ? activePattern.acceptedVariantsVi : activePattern.acceptedVariantsEn} stopVoice={stopVoice} />
        <button type="button" onClick={() => speakSentence(targetSentence)}>
          <Volume2 aria-hidden="true" />{vi ? "Nghe mẫu câu" : "Hear sentence"}
        </button>
        <button type="button" onClick={() => { audioManager ? audioManager.stop() : stopVoice(); }}>
          <Square aria-hidden="true" />{vi ? "Dừng" : "Stop"}
        </button>
      </div>

      {/* Assembled Sentence Strip */}
      <div className="eve-subcard" aria-label={vi ? "Câu bé đang ghép" : "Sentence being built"}>
        <p className="v2-note" style={{ marginBottom: 8 }}>
          {vi ? "Câu bé đang ghép (chạm vào từ để bỏ):" : "Your sentence (tap a word to remove):"}
        </p>
        <div className="v2-actions" style={{ minHeight: 44, flexWrap: "wrap" }}>
          {selectedTokens.length === 0 ? (
            <span className="v2-note">{vi ? "Chạm các thẻ từ bên dưới để ghép câu…" : "Tap word tiles below to build…"}</span>
          ) : (
            selectedTokens.map((tok, idx) => (
              <button
                key={`${tok}-${idx}`}
                type="button"
                className="v2-primary"
                onClick={() => removeTokenAt(idx)}
              >
                {tok}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Word Bank */}
      <div className="v2-actions" style={{ flexWrap: "wrap", marginTop: 10 }} aria-label={vi ? "Thẻ từ để ghép câu" : "Word tiles"}>
        {wordBank.map((tok) => (
          <button
            key={tok}
            type="button"
            disabled={busy}
            onClick={() => addToken(tok)}
          >
            {tok}
          </button>
        ))}
      </div>

      {feedback && (
        <p className={`eve-feedback ${feedback.kind === "good" ? "is-good" : "is-try"}`} role="status">
          {feedback.text}
        </p>
      )}

      <div className="v2-actions" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="v2-primary"
          disabled={busy || selectedTokens.length === 0}
          onClick={() => void checkSentence()}
        >
          <CheckCircle2 aria-hidden="true" />{vi ? "Kiểm tra & Hoàn thành" : "Check & Complete"}
        </button>
        <button type="button" disabled={busy || selectedTokens.length === 0} onClick={() => { setSelectedTokens([]); setFeedback(null); }}>
          <RotateCcw aria-hidden="true" />{vi ? "Xóa câu" : "Clear"}
        </button>
        <button type="button" disabled={busy} onClick={() => void markCompleted(activePattern, targetSentence)}>
          {vi ? "Câu tiếp theo" : "Next pattern"}
        </button>
      </div>
    </>}

    {!loading && patterns.length > 0 && !activePattern && (
      <div className="v2-message" role="status">
        <p>
          {vi
            ? `Chúc mừng bé! Con đã hoàn thành tất cả ${completedCount}/${patterns.length} mẫu câu hôm nay.`
            : `Awesome! You completed all ${completedCount}/${patterns.length} sentence patterns today.`}
        </p>
      </div>
    )}
  </section>;
}
