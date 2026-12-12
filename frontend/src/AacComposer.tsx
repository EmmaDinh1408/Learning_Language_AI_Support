import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronUp, CornerDownLeft,
  Eraser, Grid2X2, Heart, Layers, Redo2, Search, ShieldAlert, Sparkles, Square, Star,
  Trash2, Undo2, Volume2, X,
} from "lucide-react";
import { AacCard } from "./AacCard";
import type { Language } from "./api";
import type { EveAudioAccessibilityManager } from "./audioAccessibility";
import { cardVoice, TopicIcon } from "./ChildActivities";
import content from "./content.json";
import {
  CORE_GROUPS, CORE_VOCABULARY, ESSENTIAL_COMMUNICATION, PUNCTUATION_IDS,
  formatAacSentence, type CoreVocabCard,
} from "./coreVocabulary";
import {
  type AacAnalyzeResponse, type AacMode, type AacPhraseSuggestion, type AacSettings,
  type Card, type DeviceState, type TopicItem, defaultAacSettings, device,
} from "./deviceApi";
import { HorizontalScrollStrip } from "./UiHelpers";

type PlayVoice = (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void;
type VocabTab = "all" | "topics" | "core" | "favorites";

const PUNCTUATION_CARDS: Card[] = CORE_VOCABULARY
  .filter((c) => c.isPunctuation)
  .map((c) => ({
    id: c.id,
    vi: c.vi,
    en: c.en,
    category: c.category,
    kind: c.kind as Card["kind"],
    icon: c.icon,
    pos: c.pos,
    vocabTier: "core",
    coreGroup: c.coreGroup,
    isPunctuation: true,
  }));

function toCardFromCore(c: CoreVocabCard): Card {
  return {
    id: c.id,
    vi: c.vi,
    en: c.en,
    category: c.category,
    kind: c.kind as Card["kind"],
    icon: c.icon,
    pos: c.pos,
    vocabTier: "core",
    coreGroup: c.coreGroup,
    isPunctuation: c.isPunctuation,
  };
}

function cardLabel(card: Card, language: Language): string {
  return card[language] || card.vi;
}

function guidedCue(sentence: Card[], language: Language, level: AacSettings["guidedSupportLevel"]): string {
  const vi = language === "vi";
  const nonPunct = sentence.filter((c) => !PUNCTUATION_IDS.has(c.id));
  if (nonPunct.length === 0) {
    if (level === "detailed") {
      return vi
        ? "Gợi ý bước 1: Chọn người nói (ví dụ: Con) hoặc bấm ngay thẻ con cần."
        : "Step 1: Pick who is speaking (like I) or tap any card you want.";
    }
    return vi ? "Bước 1: Con muốn nói về ai hoặc bắt đầu bằng “Con” nhé." : "Step 1: Start with who is speaking (like “I”).";
  }
  const last = nonPunct[nonPunct.length - 1];
  if (last.kind === "pronoun" || last.pos === "pronoun") {
    return vi ? "Bước 2: Chọn điều con muốn làm hoặc cảm thấy (ví dụ: Muốn, Cần, Vui)." : "Step 2: Pick an action or feeling (like Want, Need, Happy).";
  }
  if (last.kind === "verb" || last.pos === "verb" || last.pos === "modal") {
    return vi ? "Bước 3: Chọn món đồ, người hoặc nơi con muốn nói tới." : "Step 3: Pick the thing, person, or place you mean.";
  }
  return vi ? "Con có thể bấm “Phát cả câu” hoặc thêm từ nối (Và, Vì, Nhưng) để kể tiếp!" : "Tap “Speak sentence” or add a connector (And, Because) to keep going!";
}

export function AacComposer({
  cards,
  topics,
  language,
  settings,
  aacSettings,
  play,
  stopVoice,
  audioManager,
  signedIn,
  day,
}: {
  cards: Card[];
  topics: TopicItem[];
  language: Language;
  settings: DeviceState["settings"];
  aacSettings?: AacSettings;
  play: PlayVoice;
  stopVoice: () => void;
  audioManager?: EveAudioAccessibilityManager;
  signedIn: boolean;
  day: string;
}) {
  const vi = language === "vi";
  const effectiveAac = aacSettings ?? defaultAacSettings;

  const [mode, setMode] = useState<AacMode>(effectiveAac.aacMode || "smart");
  const [vocabTab, setVocabTab] = useState<VocabTab>("all");
  const [category, setCategory] = useState("");
  const [coreGroup, setCoreGroup] = useState("pronouns");
  const [searchQuery, setSearchQuery] = useState("");
  const [essentialExpanded, setEssentialExpanded] = useState(false);
  const [moreSuggestions, setMoreSuggestions] = useState(false);

  // Preserve scroll position when switching between vocabulary tabs
  const tabScrollRef = useRef<Record<VocabTab, number>>({ all: 0, topics: 0, core: 0, favorites: 0 });
  const gridContainerRef = useRef<HTMLDivElement>(null);

  // Unlimited sentence state + Undo / Redo stacks
  const [sentence, setSentence] = useState<Card[]>([]);
  const [undoStack, setUndoStack] = useState<Card[][]>([]);
  const [redoStack, setRedoStack] = useState<Card[][]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [sentenceExpanded, setSentenceExpanded] = useState(effectiveAac.sentenceDisplay !== "compact");
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Pipeline B (Smart Suggestions) isolated state with strict revision guard
  const [analysis, setAnalysis] = useState<AacAnalyzeResponse | null>(null);
  const [previewPhrase, setPreviewPhrase] = useState<AacPhraseSuggestion | null>(null);
  const revisionRef = useRef(0);

  useEffect(() => {
    setMode(effectiveAac.aacMode || "smart");
    setSentenceExpanded(effectiveAac.sentenceDisplay !== "compact");
  }, [effectiveAac.aacMode, effectiveAac.sentenceDisplay]);

  const visibleTopics = useMemo(() => {
    if (topics.length > 0) {
      return topics
        .filter((t) => t.status === "active" && !t.hidden)
        .map((t) => {
          const legacy = content.categories.find((c) => c.id === t.id);
          return { ...t, builtInPrompt: legacy?.prompt };
        });
    }
    return content.categories.map((c) => ({ id: c.id, vi: c.vi, en: c.en, icon: undefined as string | undefined, color: undefined as string | undefined, builtInPrompt: c.prompt }));
  }, [topics]);

  const hiddenTopicIds = useMemo(
    () => new Set(topics.filter((t) => t.hidden || t.status !== "active").map((t) => t.id)),
    [topics],
  );

  // Merge legacy/custom/AI-published cards + Core Vocabulary (zero ID collisions)
  const coreCards = useMemo(() => CORE_VOCABULARY.map(toCardFromCore), []);
  const activeFringeCards = useMemo(
    () => cards.filter((card) => !card.hidden && !hiddenTopicIds.has(card.category) && Boolean(card[language] || card.vi)),
    [cards, hiddenTopicIds, language],
  );

  // Deduplicated aggregated vocabulary for the "Tất cả" / "All" tab (excludes hidden/archived/punctuation)
  const allAggregatedCards = useMemo(() => {
    const seen = new Set<string>();
    const out: Card[] = [];
    for (const card of activeFringeCards) {
      if (card.isPunctuation || seen.has(card.id)) continue;
      seen.add(card.id);
      out.push(card);
    }
    for (const card of coreCards) {
      if (card.isPunctuation || seen.has(card.id)) continue;
      seen.add(card.id);
      out.push(card);
    }
    return out;
  }, [activeFringeCards, coreCards]);

  const allCardMap = useMemo(() => {
    const map = new Map<string, Card>();
    for (const c of coreCards) map.set(c.id, c);
    for (const c of activeFringeCards) map.set(c.id, c);
    return map;
  }, [coreCards, activeFringeCards]);

  const switchVocabTab = (next: VocabTab, spokenLabel: string) => {
    tabScrollRef.current[vocabTab] = window.scrollY;
    setVocabTab(next);
    setSearchQuery("");
    audioManager?.speakText(spokenLabel, "tab");
    requestAnimationFrame(() => {
      const saved = tabScrollRef.current[next];
      if (saved > 0) window.scrollTo({ top: saved, behavior: "instant" as ScrollBehavior });
    });
  };

  // Helper: commit sentence change with bounded Undo history (40 states)
  const commitSentence = (next: Card[], nextSelected: number | null = null) => {
    setUndoStack((prev) => [...prev.slice(-39), sentence]);
    setRedoStack([]);
    setSentence(next);
    setSelectedIndex(nextSelected);
    setPreviewPhrase(null);
  };

  const handleUndo = () => {
    if (!undoStack.length) return;
    stopVoice();
    setIsSpeaking(false);
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-39), sentence]);
    setSentence(previous);
    setSelectedIndex(null);
    setPreviewPhrase(null);
    audioManager?.speakText(vi ? "Hoàn tác" : "Undo", "button");
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    stopVoice();
    setIsSpeaking(false);
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-39), sentence]);
    setSentence(next);
    setSelectedIndex(null);
    setPreviewPhrase(null);
    audioManager?.speakText(vi ? "Làm lại" : "Redo", "button");
  };

  const addCard = (card: Card) => {
    let next: Card[];
    let nextSel: number | null = null;
    if (selectedIndex !== null && selectedIndex >= 0 && selectedIndex < sentence.length) {
      next = [
        ...sentence.slice(0, selectedIndex + 1),
        card,
        ...sentence.slice(selectedIndex + 1),
      ];
      nextSel = selectedIndex + 1;
    } else {
      next = [...sentence, card];
    }
    commitSentence(next, nextSel);
    if (!PUNCTUATION_IDS.has(card.id)) {
      if (settings.autoRead) {
        if (audioManager) {
          audioManager.speak([cardVoice(card, language)], { kind: "card" });
        } else {
          play([cardVoice(card, language)]);
        }
      }
    }
  };

  const removeLast = () => {
    if (!sentence.length) return;
    stopVoice();
    setIsSpeaking(false);
    commitSentence(sentence.slice(0, -1), null);
    audioManager?.speakText(vi ? "Bỏ thẻ cuối" : "Backspace", "button");
  };

  const clearAll = () => {
    if (!sentence.length) return;
    stopVoice();
    setIsSpeaking(false);
    commitSentence([], null);
    audioManager?.speakText(vi ? "Xóa cả câu" : "Clear sentence", "button");
  };

  const removeAt = (idx: number) => {
    stopVoice();
    setIsSpeaking(false);
    const next = sentence.filter((_, i) => i !== idx);
    commitSentence(next, null);
  };

  const moveAt = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= sentence.length) return;
    const next = [...sentence];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitSentence(next, target);
  };

  // Pipeline B: fetch Intelligent AAC suggestions asynchronously (isolated from Pipeline A!)
  const suggestionsEnabled = mode !== "free" && effectiveAac.smartSuggestions;
  useEffect(() => {
    revisionRef.current += 1;
    const rev = revisionRef.current;
    setMoreSuggestions(false);
    setPreviewPhrase(null);
    if (!suggestionsEnabled) {
      setAnalysis(null);
      return;
    }
    const controller = new AbortController();
    void device
      .analyzeAac(
        {
          day,
          locale: language,
          prefix: sentence.map((c) => c.id),
          mode,
          revision: rev,
          topicId: vocabTab === "topics" ? category : "",
        },
        controller.signal,
      )
      .then((res) => {
        if (!controller.signal.aborted && res.revision === revisionRef.current) {
          setAnalysis(res);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && rev === revisionRef.current) {
          setAnalysis(null);
        }
      });
    return () => controller.abort();
  }, [sentence, language, mode, day, category, vocabTab, suggestionsEnabled]);

  const formattedSentence = useMemo(
    () => formatAacSentence(sentence.map((c) => ({ id: c.id, text: cardLabel(c, language) }))),
    [sentence, language],
  );

  // Speak full sentence (AAC_SENTENCE priority, never interrupted by UI prompts; keeps sentence on screen!)
  const speakFullSentence = () => {
    if (!sentence.length) return;
    const id = crypto.randomUUID();
    const parts = sentence.map((card) =>
      PUNCTUATION_IDS.has(card.id)
        ? { text: cardLabel(card, language) }
        : cardVoice(card, language),
    );
    setIsSpeaking(true);
    const onStart = () => {
      if (signedIn) {
        void device.event("aac", id, undefined, sentence.map((card) => card.id));
      }
    };
    if (audioManager) {
      audioManager.speak(parts, { kind: "aac_sentence", force: true, onStart });
    } else {
      play(parts, onStart);
    }
  };

  const handleStopVoice = () => {
    stopVoice();
    setIsSpeaking(false);
  };

  // Essential Communication: highest priority 1-tap immediate offline speech without altering sentence!
  const speakEssential = (phraseText: string) => {
    setIsSpeaking(true);
    if (audioManager) {
      audioManager.speakText(phraseText, "essential", { force: true });
    } else {
      play([{ text: phraseText }]);
    }
  };

  // Apply a previewed phrase/expansion/reformulation via Undo-able commit (NEVER silent)
  const applyPhraseSuggestion = (item: AacPhraseSuggestion) => {
    const resolved = item.cardIds
      .map((cid) => allCardMap.get(cid))
      .filter((c): c is Card => Boolean(c));
    if (!resolved.length) {
      play([{ text: item.text }]);
      setPreviewPhrase(null);
      return;
    }
    if (item.kind === "reformulation" || item.kind === "expansion" || item.kind === "completion") {
      let splitAt = -1;
      for (let i = sentence.length - 1; i >= 0; i -= 1) {
        if (sentence[i].id === "punct_period" || sentence[i].id === "punct_question" || sentence[i].id === "punct_exclaim" || sentence[i].id === "punct_newline") {
          splitAt = i;
          break;
        }
      }
      const keptHead = splitAt >= 0 ? sentence.slice(0, splitAt + 1) : [];
      commitSentence([...keptHead, ...resolved], null);
    } else {
      commitSentence([...sentence, ...resolved], null);
    }
    if (settings.autoRead) {
      play([{ text: item.text }]);
    }
  };

  const suggestedCards = useMemo(() => {
    if (!suggestionsEnabled || !analysis) return [];
    const seen = new Set<string>();
    const out: Card[] = [];
    for (const cid of analysis.cardIds || []) {
      if (seen.has(cid)) continue;
      const found = allCardMap.get(cid);
      if (found) {
        seen.add(cid);
        out.push(found);
      }
    }
    return out;
  }, [analysis, allCardMap, suggestionsEnabled]);

  const visibleSuggestedCards = moreSuggestions ? suggestedCards.slice(0, 6) : suggestedCards.slice(0, 3);

  const phraseSuggestions = useMemo(() => {
    if (!suggestionsEnabled || !effectiveAac.suggestedPhrases || !analysis) return [];
    const all: AacPhraseSuggestion[] = [
      ...(analysis.clarifications || []),
      ...(analysis.reformulations || []),
      ...(analysis.completions || []),
      ...(analysis.expansions || []),
      ...(analysis.phrases || []),
    ];
    const seen = new Set<string>();
    return all.filter((item) => {
      const key = item.text.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 3);
  }, [analysis, effectiveAac.suggestedPhrases, suggestionsEnabled]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const displayedCards = useMemo(() => {
    if (normalizedQuery) {
      return allAggregatedCards.filter((c) =>
        c.vi.toLowerCase().includes(normalizedQuery) || c.en.toLowerCase().includes(normalizedQuery),
      );
    }
    if (vocabTab === "all") {
      return allAggregatedCards;
    }
    if (vocabTab === "core") {
      return coreCards.filter((c) => c.coreGroup === coreGroup);
    }
    if (vocabTab === "favorites") {
      const favSet = new Set([
        ...(effectiveAac.favoriteCardIds || []),
        ...(effectiveAac.pinnedCoreIds || []),
      ]);
      const favs: Card[] = [];
      for (const id of favSet) {
        const card = allCardMap.get(id);
        if (card && !card.isPunctuation) favs.push(card);
      }
      return favs.length ? favs : activeFringeCards.slice(0, 12);
    }
    return activeFringeCards.filter((card) => !category || category === card.category);
  }, [normalizedQuery, vocabTab, coreGroup, category, allAggregatedCards, activeFringeCards, coreCards, effectiveAac, allCardMap]);

  const isLongSentence = sentence.length > 14;
  const visibleWindowStart = !sentenceExpanded && isLongSentence ? sentence.length - 12 : 0;
  const visibleChips = sentence.slice(visibleWindowStart);

  const primaryEssentials = essentialExpanded
    ? ESSENTIAL_COMMUNICATION
    : ESSENTIAL_COMMUNICATION.slice(0, 5);

  return (
    <section className="v2-board eve-aac-shell">
      <div className="eve-aac-header-row">
        <div>
          <p className="v2-kicker">{vi ? "Bảng giao tiếp thông minh" : "Intelligent AAC board"}</p>
          <h1>{vi ? "Hôm nay con muốn nói gì?" : "What would you like to say today?"}</h1>
        </div>
        <div className="eve-aac-mode-bar" role="radiogroup" aria-label={vi ? "Chế độ bảng giao tiếp" : "AAC Mode"}>
          {([
            ["free", vi ? "Tự do" : "Free"],
            ["smart", vi ? "Thông minh" : "Smart"],
            ["guided", vi ? "Hướng dẫn" : "Guided"],
          ] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              className={mode === m ? "eve-chip is-active" : "eve-chip"}
              onClick={() => {
                setMode(m);
                audioManager?.speakText(vi ? `Chế độ ${label}` : `${label} mode`, "button");
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Always-Accessible Essential Communication Strip (Never blocked by AI, never alters sentence) */}
      <section className="v2-panel eve-essential-strip" aria-label={vi ? "Nói nhanh khi cần" : "Essential phrases"}>
        <div className="eve-essential-head">
          <span className="eve-essential-label">
            <ShieldAlert aria-hidden="true" />
            {vi ? "Cần nói ngay (1 chạm)" : "Need to say now"}
          </span>
          <button
            type="button"
            className="eve-link-btn"
            aria-expanded={essentialExpanded}
            onClick={() => {
              const next = !essentialExpanded;
              setEssentialExpanded(next);
              audioManager?.speakText(next ? (vi ? "Xem thêm câu khẩn cấp" : "More essential phrases") : (vi ? "Thu gọn" : "Less"), "button");
            }}
          >
            {essentialExpanded
              ? <><ChevronUp aria-hidden="true" />{vi ? "Thu gọn" : "Less"}</>
              : <><ChevronDown aria-hidden="true" />{vi ? `Xem thêm (${ESSENTIAL_COMMUNICATION.length})` : `More (${ESSENTIAL_COMMUNICATION.length})`}</>}
          </button>
        </div>
        <div className="eve-essential-grid">
          {primaryEssentials.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`eve-essential-btn is-${item.priority}`}
              onClick={() => speakEssential(vi ? item.vi : item.en)}
            >
              <Volume2 aria-hidden="true" />
              <span>{vi ? item.vi : item.en}</span>
            </button>
          ))}
        </div>
      </section>

      {mode === "guided" && (
        <div className="eve-guided-banner" role="status">
          <Sparkles aria-hidden="true" />
          <p>{guidedCue(sentence, language, effectiveAac.guidedSupportLevel)}</p>
          <button type="button" onClick={() => {
            setMode("free");
            audioManager?.speakText(vi ? "Chế độ Tự do" : "Free mode", "button");
          }}>
            {vi ? "Chuyển sang Tự do" : "Switch to Free"}
          </button>
        </div>
      )}

      {/* Unlimited Sentence Composer (NO 5-card limit!) */}
      <div className="v2-panel v2-sentence eve-sentence-composer">
        <div className="v2-sentence-title">
          <h2>{vi ? "Câu của con" : "My sentence"}</h2>
          <div className="eve-sentence-meta">
            <span className="eve-badge" aria-live="polite">
              {sentence.length} {vi ? "thẻ" : sentence.length === 1 ? "card" : "cards"}
            </span>
            {isLongSentence && (
              <button
                type="button"
                className="eve-link-btn"
                aria-expanded={sentenceExpanded}
                onClick={() => setSentenceExpanded((v) => !v)}
              >
                {sentenceExpanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                {sentenceExpanded ? (vi ? "Thu gọn" : "Compact") : (vi ? "Xem tất cả" : "Show all")}
              </button>
            )}
          </div>
        </div>

        {formattedSentence && (
          <p className="eve-sentence-preview" role="status" aria-label={formattedSentence}>
            {formattedSentence}
          </p>
        )}

        <div className="v2-sentence-words eve-sentence-chips">
          {sentence.length === 0 ? (
            <span className="v2-note">
              {vi ? "Chạm thẻ bên dưới để ghép câu dài tùy ý." : "Tap cards below to build a sentence of any length."}
            </span>
          ) : (
            <>
              {visibleWindowStart > 0 && (
                <button
                  type="button"
                  className="eve-chip eve-ellipsis-chip"
                  onClick={() => setSentenceExpanded(true)}
                >
                  +{visibleWindowStart} {vi ? "thẻ trước" : "earlier"}
                </button>
              )}
              {visibleChips.map((card, offset) => {
                const realIdx = visibleWindowStart + offset;
                const isSelected = selectedIndex === realIdx;
                return (
                  <button
                    key={`${card.id}-${realIdx}`}
                    type="button"
                    className={`eve-sentence-chip word-${card.kind}${isSelected ? " is-selected" : ""}${card.isPunctuation ? " is-punct" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedIndex(isSelected ? null : realIdx);
                      if (!PUNCTUATION_IDS.has(card.id)) {
                        if (audioManager) {
                          audioManager.speak([cardVoice(card, language)], { kind: "card", force: true });
                        } else {
                          play([cardVoice(card, language)]);
                        }
                      }
                    }}
                  >
                    {cardLabel(card, language)}
                  </button>
                );
              })}
            </>
          )}
        </div>

        {selectedIndex !== null && sentence[selectedIndex] && (
          <div className="eve-chip-toolbar" role="toolbar" aria-label={vi ? "Chỉnh vị trí thẻ đã chọn" : "Edit selected card"}>
            <span className="v2-note">
              {vi ? `Đang chọn thẻ #${selectedIndex + 1}: “${cardLabel(sentence[selectedIndex], language)}”`
                : `Selected #${selectedIndex + 1}: “${cardLabel(sentence[selectedIndex], language)}”`}
            </span>
            <div className="v2-actions">
              <button
                type="button"
                disabled={selectedIndex === 0}
                aria-label={vi ? "Di chuyển thẻ sang trái" : "Move card left"}
                onClick={() => moveAt(selectedIndex, -1)}
              >
                <ArrowLeft aria-hidden="true" />{vi ? "Trái" : "Left"}
              </button>
              <button
                type="button"
                disabled={selectedIndex >= sentence.length - 1}
                aria-label={vi ? "Di chuyển thẻ sang phải" : "Move card right"}
                onClick={() => moveAt(selectedIndex, 1)}
              >
                <ArrowRight aria-hidden="true" />{vi ? "Phải" : "Right"}
              </button>
              <button
                type="button"
                aria-label={vi ? "Xóa thẻ này" : "Delete this card"}
                onClick={() => removeAt(selectedIndex)}
              >
                <Trash2 aria-hidden="true" />{vi ? "Xóa thẻ" : "Delete"}
              </button>
              <button type="button" onClick={() => setSelectedIndex(null)}>
                <X aria-hidden="true" />{vi ? "Xong" : "Done"}
              </button>
            </div>
          </div>
        )}

        <div className="eve-punct-row" role="group" aria-label={vi ? "Dấu câu và xuống dòng" : "Punctuation"}>
          {PUNCTUATION_CARDS.map((p) => {
            const label =
              p.id === "punct_newline" ? (vi ? "Xuống dòng" : "New paragraph")
                : p.id === "punct_comma" ? (vi ? "Dấu phẩy" : "Comma")
                  : p.id === "punct_period" ? (vi ? "Dấu chấm" : "Period")
                    : p.id === "punct_question" ? (vi ? "Dấu hỏi" : "Question mark")
                      : (vi ? "Dấu chấm than" : "Exclamation mark");
            return (
              <button
                key={p.id}
                type="button"
                className="eve-punct-btn"
                aria-label={label}
                onClick={() => {
                  addCard(p);
                  audioManager?.speakText(label, "button");
                }}
              >
                {p.id === "punct_newline" ? <CornerDownLeft aria-hidden="true" /> : p.vi}
              </button>
            );
          })}
        </div>

        <div className="v2-actions eve-composer-actions">
          <button
            type="button"
            disabled={!sentence.length}
            className="v2-primary"
            onClick={speakFullSentence}
          >
            <Volume2 aria-hidden="true" />{vi ? "Phát cả câu" : "Speak sentence"}
          </button>
          {isSpeaking && (
            <button type="button" onClick={handleStopVoice}>
              <Square aria-hidden="true" />{vi ? "Dừng đọc" : "Stop"}
            </button>
          )}
          <button type="button" disabled={!sentence.length} onClick={removeLast}>
            <Eraser aria-hidden="true" />{vi ? "Bỏ thẻ cuối" : "Backspace"}
          </button>
          <button type="button" disabled={!undoStack.length} onClick={handleUndo} aria-label={vi ? "Hoàn tác" : "Undo"}>
            <Undo2 aria-hidden="true" />{vi ? "Hoàn tác" : "Undo"}
          </button>
          <button type="button" disabled={!redoStack.length} onClick={handleRedo} aria-label={vi ? "Làm lại" : "Redo"}>
            <Redo2 aria-hidden="true" />{vi ? "Làm lại" : "Redo"}
          </button>
          <button type="button" disabled={!sentence.length} onClick={clearAll}>
            <Trash2 aria-hidden="true" />{vi ? "Xóa cả câu" : "Clear"}
          </button>
        </div>
      </div>

      {/* Fixed-Height Smart Suggestions Area (Uses Unified AacCard, Zero layout jump, hidden in Free mode) */}
      {suggestionsEnabled && (
        <section
          className="v2-panel v2-aac-suggestions eve-smart-strip"
          aria-labelledby="v2-aac-suggestions-title"
        >
          <div className="eve-smart-head">
            <h2 id="v2-aac-suggestions-title">
              <Sparkles aria-hidden="true" /> {vi ? "EVE gợi ý" : "EVE suggests"}
            </h2>
            {suggestedCards.length > 3 && (
              <button
                type="button"
                className="eve-link-btn"
                aria-expanded={moreSuggestions}
                onClick={() => setMoreSuggestions((v) => !v)}
              >
                {moreSuggestions ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                {moreSuggestions ? (vi ? "Ít hơn" : "Fewer") : (vi ? "Xem thêm" : "More")}
              </button>
            )}
          </div>

          <div className="eve-smart-slot">
            {visibleSuggestedCards.length > 0 ? (
              <div className="eve-suggested-grid">
                {visibleSuggestedCards.map((card) => (
                  <AacCard
                    key={card.id}
                    card={card}
                    language={language}
                    variant="compact"
                    onClick={() => addCard(card)}
                  />
                ))}
              </div>
            ) : (
              <p className="v2-note eve-smart-empty">
                {vi ? "Con cứ tự chọn thẻ con muốn bên dưới nhé." : "Choose any card you would like below."}
              </p>
            )}
          </div>

          {phraseSuggestions.length > 0 && (
            <div className="eve-phrase-row" aria-label={vi ? "Cụm câu gợi ý" : "Suggested phrases"}>
              {phraseSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={previewPhrase?.id === item.id ? "eve-phrase-pill is-selected" : "eve-phrase-pill"}
                  onClick={() => setPreviewPhrase(previewPhrase?.id === item.id ? null : item)}
                >
                  {item.text}
                </button>
              ))}
            </div>
          )}

          {previewPhrase && (
            <div className="eve-phrase-preview" role="region" aria-label={vi ? "Xem trước câu gợi ý" : "Preview suggestion"}>
              <p><strong>{previewPhrase.text}</strong></p>
              <div className="v2-actions">
                <button type="button" onClick={() => play([{ text: previewPhrase.text }])}>
                  <Volume2 aria-hidden="true" />{vi ? "Nghe thử" : "Listen"}
                </button>
                <button type="button" className="v2-primary" onClick={() => applyPhraseSuggestion(previewPhrase)}>
                  {vi ? "Dùng câu này" : "Use phrase"}
                </button>
                <button type="button" onClick={() => setPreviewPhrase(null)}>
                  {vi ? "Đóng" : "Close"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Vocabulary Tabs: Tất cả (Aggregated) / Chủ đề / Từ cốt lõi / Yêu thích + Quick Search */}
      <div className="eve-vocab-controls">
        <HorizontalScrollStrip ariaLabel={vi ? "Nhóm từ vựng" : "Vocabulary tabs"} role="tablist" className="eve-chip-row">
          <button
            type="button"
            role="tab"
            aria-selected={vocabTab === "all" && !normalizedQuery}
            className={vocabTab === "all" && !normalizedQuery ? "eve-chip is-active" : "eve-chip"}
            onClick={() => switchVocabTab("all", vi ? "Tất cả" : "All")}
          >
            <Grid2X2 aria-hidden="true" />
            {vi ? `Tất cả (${allAggregatedCards.length})` : `All (${allAggregatedCards.length})`}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={vocabTab === "topics" && !normalizedQuery}
            className={vocabTab === "topics" && !normalizedQuery ? "eve-chip is-active" : "eve-chip"}
            onClick={() => switchVocabTab("topics", vi ? "Chủ đề" : "Topics")}
          >
            <Layers aria-hidden="true" />{vi ? "Chủ đề" : "Topics"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={vocabTab === "core" && !normalizedQuery}
            className={vocabTab === "core" && !normalizedQuery ? "eve-chip is-active" : "eve-chip"}
            onClick={() => switchVocabTab("core", vi ? "Từ cốt lõi" : "Core words")}
          >
            <Star aria-hidden="true" />{vi ? "Từ cốt lõi" : "Core words"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={vocabTab === "favorites" && !normalizedQuery}
            className={vocabTab === "favorites" && !normalizedQuery ? "eve-chip is-active" : "eve-chip"}
            onClick={() => switchVocabTab("favorites", vi ? "Yêu thích" : "Favorites")}
          >
            <Heart aria-hidden="true" />{vi ? "Yêu thích" : "Favorites"}
          </button>
        </HorizontalScrollStrip>

        <label className="eve-vocab-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            placeholder={vi ? `Tìm trong ${allAggregatedCards.length} thẻ…` : `Search ${allAggregatedCards.length} cards…`}
            aria-label={vi ? "Tìm nhanh thẻ giao tiếp" : "Search cards"}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
      </div>

      {/* Topic filter strip with real interactive ChevronLeft / ChevronRight arrows */}
      {!normalizedQuery && vocabTab === "topics" && (
        <HorizontalScrollStrip ariaLabel={vi ? "Chủ đề thẻ" : "Card topics"} className="v2-topics">
          <button
            type="button"
            aria-pressed={!category}
            onClick={() => {
              setCategory("");
              audioManager?.speakText(vi ? "Tất cả chủ đề" : "All topics", "topic");
            }}
          >
            {vi ? `Tất cả chủ đề (${activeFringeCards.length})` : `All topics (${activeFringeCards.length})`}
          </button>
          {visibleTopics.map((group) => (
            <button
              type="button"
              key={group.id}
              aria-pressed={category === group.id}
              className={group.color ? `eve-topic-chip eve-color-${group.color}` : undefined}
              onClick={() => {
                setCategory(group.id);
                if (audioManager) {
                  if (group.builtInPrompt) {
                    audioManager.speakText(group.builtInPrompt[language], "topic", { clip: `category/${group.id}` });
                  } else {
                    audioManager.speakText(vi ? group.vi : (group.en || group.vi), "topic");
                  }
                } else if (settings.autoRead) {
                  if (group.builtInPrompt) play([{ text: group.builtInPrompt[language], clip: `category/${group.id}` }]);
                  else play([{ text: vi ? group.vi : (group.en || group.vi) }]);
                }
              }}
            >
              {group.icon && <TopicIcon name={group.icon} />}
              {vi ? group.vi : (group.en || group.vi)}
            </button>
          ))}
        </HorizontalScrollStrip>
      )}

      {/* Core Group filter strip with real interactive ChevronLeft / ChevronRight arrows */}
      {!normalizedQuery && vocabTab === "core" && (
        <HorizontalScrollStrip ariaLabel={vi ? "Nhóm từ cốt lõi" : "Core word groups"} className="v2-topics">
          {CORE_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={coreGroup === g.id}
              onClick={() => {
                setCoreGroup(g.id);
                audioManager?.speakText(vi ? g.vi : g.en, "topic");
              }}
            >
              {vi ? g.vi : g.en}
            </button>
          ))}
        </HorizontalScrollStrip>
      )}

      {/* Unified Card Grid (Consistent design for Default, Core, Topic, Personal, and AI-published cards!) */}
      <div ref={gridContainerRef} className={`v2-card-grid v2-columns-${settings.columns}`}>
        {displayedCards.map((card) => (
          <AacCard
            key={card.id}
            card={card}
            language={language}
            showTranslation={settings.translations}
            onClick={() => addCard(card)}
          />
        ))}
      </div>
      {displayedCards.length === 0 && (
        <p className="v2-note eve-empty-state" role="status">
          {vi ? "Không tìm thấy thẻ phù hợp. Con thử từ khóa khác hoặc bấm tab Tất cả nhé." : "No matching cards found. Try another search or tap All."}
        </p>
      )}
    </section>
  );
}
