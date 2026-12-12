import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Mic, Pause, Play, RotateCcw, Settings, SkipForward, Sparkles, Star, Volume2 } from "lucide-react";
import { AacCard } from "./AacCard";
import type { Language } from "./api";
import type { EveAudioAccessibilityManager } from "./audioAccessibility";
import { CardImage, cardVoice } from "./ChildActivities";
import {
  type Card, type DailyLesson, type DailyLessonsResponse, type LessonStep, dayKey, device, normalizedSpeech,
} from "./deviceApi";
import {
  type ActiveMicrophone, formatMicrophoneError, getNativeMicStatus,
  hasMicrophoneSupport, openAndroidAppSettings, startMicrophone,
} from "./deviceAudio";

type PlayVoice = (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void;

export function DailyLessons({ language, cards, play, stopVoice, audioManager, onOpenAac }: {
  language: Language;
  cards: Card[];
  play: PlayVoice;
  stopVoice: () => void;
  audioManager?: EveAudioAccessibilityManager;
  onOpenAac?: () => void;
}) {
  const vi = language === "vi";
  const [data, setData] = useState<DailyLessonsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeLesson, setActiveLesson] = useState<DailyLesson | null>(null);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedSeq, setSelectedSeq] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ tone: "good" | "try" | "info"; text: string } | null>(null);
  const [finishedStars, setFinishedStars] = useState<number | null>(null);
  const [micPhase, setMicPhase] = useState<"idle" | "opening" | "recording" | "checking">("idle");
  const [micAvailable, setMicAvailable] = useState(false);
  const [canOpenMicSettings, setCanOpenMicSettings] = useState(false);

  const micTurn = useRef<AbortController | null>(null);
  const micRec = useRef<ActiveMicrophone | null>(null);

  const cardById = new Map(cards.map((c) => [c.id, c]));

  const stopMic = () => {
    micTurn.current?.abort();
    micTurn.current = null;
    micRec.current?.stop();
    micRec.current = null;
    setMicPhase("idle");
  };

  const loadLessons = async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const res = await device.lessons(dayKey(), language, signal);
      if (!signal?.aborted) setData(res);
    } catch {
      if (!signal?.aborted) setError(vi ? "Chưa tải được bài học hôm nay." : "Could not load today's lessons.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    let latestAvail: Record<"vi" | "en", boolean> | null = null;
    const controller = new AbortController();
    const recompute = () => {
      if (!controller.signal.aborted && latestAvail) {
        setMicAvailable(latestAvail[language] && hasMicrophoneSupport());
      }
    };
    const refreshLiveMic = () => {
      recompute();
      const live = getNativeMicStatus();
      if (live?.granted && !live.muted) {
        setCanOpenMicSettings(false);
      }
    };
    void loadLessons(controller.signal);
    void device.availability(controller.signal)
      .then((avail) => { latestAvail = avail; recompute(); })
      .catch(() => { if (!controller.signal.aborted) setMicAvailable(false); });
    const onStop = () => stopMic();
    document.addEventListener("eve-audio-stop", onStop);
    document.addEventListener("eve-android-ready", refreshLiveMic);
    document.addEventListener("eve-native-mic-status", refreshLiveMic);
    document.addEventListener("eve-app-resume", refreshLiveMic);
    return () => {
      controller.abort();
      stopMic();
      document.removeEventListener("eve-audio-stop", onStop);
      document.removeEventListener("eve-android-ready", refreshLiveMic);
      document.removeEventListener("eve-native-mic-status", refreshLiveMic);
      document.removeEventListener("eve-app-resume", refreshLiveMic);
    };
  }, [language]);

  const speakStep = (step: LessonStep, force = false) => {
    const target = step.targetCardId ? cardById.get(step.targetCardId) : undefined;
    if (step.kind === "listen_and_pick" && target) {
      if (audioManager) audioManager.speak([cardVoice(target, language)], { kind: "lesson", force });
      else play([cardVoice(target, language)]);
      return;
    }
    const prompt = vi ? step.promptVi : (step.promptEn || step.promptVi);
    if (audioManager) audioManager.speakText(prompt, "lesson", { force });
    else play([{ text: prompt }]);
  };

  const openLesson = async (lesson: DailyLesson) => {
    stopVoice();
    stopMic();
    const resumeAt = lesson.session && lesson.session.status !== "completed"
      ? Math.min(lesson.session.currentStep, Math.max(0, lesson.steps.length - 1))
      : 0;
    setActiveLesson(lesson);
    setSessionId(lesson.session?.sessionId);
    setStepIndex(resumeAt);
    setSelectedSeq([]);
    setFeedback(null);
    setFinishedStars(null);
    try {
      const sess = await device.lessonProgress({
        lessonId: lesson.id,
        sessionId: lesson.session?.sessionId,
        day: dayKey(),
        stepIndex: resumeAt,
        totalSteps: lesson.steps.length,
        action: "start",
      });
      setSessionId(sess.sessionId);
    } catch { /* offline-safe */ }
    const first = lesson.steps[resumeAt];
    if (first) speakStep(first);
  };

  const pauseAndExit = async () => {
    stopVoice();
    stopMic();
    if (activeLesson && finishedStars === null) {
      await device.lessonProgress({
        lessonId: activeLesson.id,
        sessionId,
        day: dayKey(),
        stepIndex,
        totalSteps: activeLesson.steps.length,
        action: "pause",
      }).catch(() => undefined);
    }
    setActiveLesson(null);
    setFinishedStars(null);
    setFeedback(null);
    void loadLessons();
  };

  const completeCurrentStep = async (action: "complete_step" | "skip_step" = "complete_step") => {
    if (!activeLesson) return;
    stopMic();
    const total = activeLesson.steps.length;
    try {
      const sess = await device.lessonProgress({
        lessonId: activeLesson.id,
        sessionId,
        day: dayKey(),
        stepIndex,
        totalSteps: total,
        action,
      });
      setSessionId(sess.sessionId);
      if (stepIndex + 1 >= total || sess.status === "completed") {
        setFinishedStars(Math.max(1, sess.stars || 3));
        play([{ text: vi ? "Tuyệt vời quá! Con đã hoàn thành bài học hôm nay!" : "Wonderful! You finished today's lesson!" }]);
        void loadLessons();
        return;
      }
    } catch {
      if (stepIndex + 1 >= total) {
        setFinishedStars(3);
        return;
      }
    }
    const nextIdx = stepIndex + 1;
    setStepIndex(nextIdx);
    setSelectedSeq([]);
    setFeedback(null);
    const nextStep = activeLesson.steps[nextIdx];
    if (nextStep) speakStep(nextStep);
  };

  const handleCardPick = (step: LessonStep, cardId: string) => {
    const picked = cardById.get(cardId);
    if (picked) play([cardVoice(picked, language)]);

    if (step.kind === "sentence_building" || step.kind === "sequence_ordering") {
      const expected = step.expectedSequence || [];
      const nextSeq = [...selectedSeq, cardId];

      // Guided AAC (19.12): accept multiple semantically valid sequences for sentence_building
      // (e.g. ["I", "want", "drink", "water"] OR ["want", "drink", "water"] OR ["drink", "water"])
      if (step.kind === "sentence_building" && expected.length >= 2) {
        const validVariants: string[][] = [expected];
        if (expected.length >= 3 && expected[0] === "I") {
          validVariants.push(expected.slice(1));
        }
        if (expected.length >= 3 && (expected[0] === "I" || expected[0] === "want")) {
          validVariants.push(expected.slice(-2));
        }
        const matchesExact = validVariants.some(
          (v) => v.length === nextSeq.length && v.every((id, i) => id === nextSeq[i]),
        );
        const matchesPrefix = validVariants.some(
          (v) => nextSeq.length <= v.length && nextSeq.every((id, i) => id === v[i]),
        );
        if (matchesExact) {
          setSelectedSeq(nextSeq);
          setFeedback({ tone: "good", text: vi ? "Câu hay quá! Con ghép rất tự nhiên!" : "Great sentence! That sounds natural!" });
          window.setTimeout(() => void completeCurrentStep("complete_step"), 700);
          return;
        }
        if (matchesPrefix) {
          setSelectedSeq(nextSeq);
          setFeedback(null);
          return;
        }
        setFeedback({
          tone: "try",
          text: vi ? "Gần đúng rồi! Con có thể chọn lại nhẹ nhàng hoặc chạm “Chuyển sang AAC tự do” bất cứ lúc nào." : "Almost! Try gently again, or switch to Free AAC anytime.",
        });
        setSelectedSeq([]);
        return;
      }

      const pos = nextSeq.length - 1;
      if (expected[pos] && expected[pos] !== cardId) {
        setFeedback({
          tone: "try",
          text: vi ? "Gần đúng rồi! Mình thử chọn lại bước đầu tiên nhé." : "Almost! Let's try picking in order gently.",
        });
        setSelectedSeq([]);
        return;
      }
      setSelectedSeq(nextSeq);
      if (nextSeq.length >= expected.length && expected.length > 0) {
        setFeedback({ tone: "good", text: vi ? "Đúng thứ tự rồi! Giỏi quá!" : "Perfect order! Great job!" });
        window.setTimeout(() => void completeCurrentStep("complete_step"), 700);
      }
      return;
    }

    if (step.acceptAnyOption || !step.targetCardId || cardId === step.targetCardId) {
      setFeedback({ tone: "good", text: vi ? "Đúng rồi! Con làm tốt lắm!" : "That's right! Great job!" });
      window.setTimeout(() => void completeCurrentStep("complete_step"), 650);
    } else {
      // Gentle, non-punitive feedback for autistic learners
      setFeedback({
        tone: "try",
        text: vi ? "Mình cùng nghe lại và thử chạm hình khác nhé!" : "Let's listen again and try another picture!",
      });
    }
  };

  const handleSpeakPractice = async (step: LessonStep) => {
    const target = step.targetCardId ? cardById.get(step.targetCardId) : undefined;
    if (micPhase === "recording" && micRec.current && micTurn.current) {
      const rec = micRec.current;
      const ctrl = micTurn.current;
      micRec.current = null;
      setMicPhase("checking");
      try {
        const spoken = normalizedSpeech(await rec.recognize(language), language);
        if (ctrl.signal.aborted) return;
        const expected = target ? normalizedSpeech(target[language] || target.vi, language) : "";
        if (spoken && (!expected || spoken.includes(expected) || expected.includes(spoken))) {
          setFeedback({ tone: "good", text: vi ? "EVE nghe rõ rồi! Tuyệt vời!" : "EVE heard you clearly! Awesome!" });
          window.setTimeout(() => void completeCurrentStep("complete_step"), 700);
        } else {
          setFeedback({
            tone: "try",
            text: vi
              ? "Con đã cố gắng nói rất tốt! Con có thể thử lại hoặc bấm “Bỏ qua bước nói” để đi tiếp."
              : "Nice try! You can try again or tap “Skip speaking” to continue.",
          });
        }
      } catch (reason) {
        if (!ctrl.signal.aborted) {
          const formatted = formatMicrophoneError(reason, language);
          setCanOpenMicSettings(formatted.canOpenSettings);
          setFeedback({ tone: "info", text: formatted.message });
        }
      } finally {
        micTurn.current = null;
        setMicPhase("idle");
      }
      return;
    }

    stopVoice();
    setFeedback(null);
    setCanOpenMicSettings(false);
    const ctrl = new AbortController();
    micTurn.current = ctrl;
    setMicPhase("opening");
    try {
      const rec = await startMicrophone(ctrl.signal, () => void handleSpeakPractice(step));
      if (ctrl.signal.aborted) return;
      micRec.current = rec;
      setMicPhase("recording");
    } catch (reason) {
      if (!ctrl.signal.aborted) {
        micTurn.current = null;
        setMicPhase("idle");
        const formatted = formatMicrophoneError(reason, language);
        setCanOpenMicSettings(formatted.canOpenSettings);
        setFeedback({ tone: "info", text: formatted.message });
      }
    }
  };

  if (activeLesson) {
    const step = activeLesson.steps[stepIndex];
    const labelMap = data?.activityLabels?.[language] ?? {};
    const stepKindLabel = step ? (labelMap[step.kind] || step.kind) : "";
    const targetCard = step?.targetCardId ? cardById.get(step.targetCardId) : undefined;
    const optionCards = (step?.optionCardIds || [])
      .map((id) => cardById.get(id))
      .filter((c): c is Card => Boolean(c));

    return (
      <section className="v2-panel eve-lesson-runner">
        <div className="eve-lesson-topbar">
          <div className="v2-actions">
            <button type="button" onClick={() => void pauseAndExit()}>
              <Pause aria-hidden="true" />{vi ? "Tạm dừng & lưu" : "Pause & save"}
            </button>
            {onOpenAac && (
              <button type="button" onClick={() => { stopVoice(); stopMic(); onOpenAac(); }}>
                {vi ? "Mở AAC tự do" : "Free AAC"}
              </button>
            )}
          </div>
          <span className="eve-badge">
            {vi ? "Bước" : "Step"} {Math.min(stepIndex + 1, activeLesson.steps.length)}/{activeLesson.steps.length}
          </span>
        </div>

        <div className="eve-progress-track" role="progressbar" aria-valuenow={stepIndex + (finishedStars ? 1 : 0)} aria-valuemax={activeLesson.steps.length}>
          <div className="eve-progress-fill" style={{ width: `${Math.round(((finishedStars ? activeLesson.steps.length : stepIndex) / Math.max(1, activeLesson.steps.length)) * 100)}%` }} />
        </div>

        {finishedStars !== null ? (
          <div className="eve-celebration-card">
            <div className="eve-stars-row" aria-label={`${finishedStars} sao`}>
              {Array.from({ length: finishedStars }).map((_, i) => <Star key={i} className="is-filled" aria-hidden="true" />)}
            </div>
            <h2>{vi ? "Con đã hoàn thành bài học!" : "Lesson complete!"}</h2>
            <p>{vi ? activeLesson.titleVi : (activeLesson.titleEn || activeLesson.titleVi)}</p>
            <div className="v2-actions">
              <button type="button" className="v2-primary" onClick={() => { setActiveLesson(null); setFinishedStars(null); }}>
                <ArrowLeft aria-hidden="true" />{vi ? "Về danh sách bài học" : "Back to lessons"}
              </button>
              <button type="button" onClick={() => void openLesson({ ...activeLesson, session: null })}>
                <RotateCcw aria-hidden="true" />{vi ? "Học lại bài này" : "Practice again"}
              </button>
            </div>
          </div>
        ) : step && (
          <div className="eve-step-stage">
            <span className="eve-step-pill">{stepKindLabel}</span>
            <h2 className="eve-step-prompt">{vi ? step.promptVi : (step.promptEn || step.promptVi)}</h2>

            <div className="v2-actions">
              <button type="button" onClick={() => speakStep(step, true)}>
                <Volume2 aria-hidden="true" />{vi ? "Nghe hướng dẫn" : "Listen"}
              </button>
              {targetCard && step.kind !== "listen_and_pick" && (
                <button type="button" onClick={() => play([cardVoice(targetCard, language)])}>
                  <Volume2 aria-hidden="true" />{vi ? `Nghe từ “${targetCard.vi}”` : `Hear “${targetCard.en || targetCard.vi}”`}
                </button>
              )}
            </div>

            {step.kind === "listen_new_word" || step.kind === "aac_card_review" ? (
              <div className="eve-focus-card-stage">
                {targetCard && (
                  <AacCard
                    card={targetCard}
                    language={language}
                    variant="hero"
                    onClick={() => play([cardVoice(targetCard, language)])}
                  />
                )}
                <div className="v2-actions">
                  <button type="button" className="v2-primary" onClick={() => {
                    audioManager?.speakText(vi ? "Bước tiếp" : "Next step", "button");
                    void completeCurrentStep("complete_step");
                  }}>
                    <CheckCircle2 aria-hidden="true" />{vi ? "Con đã nghe rõ · Bước tiếp" : "I heard it · Next"}
                  </button>
                </div>
              </div>
            ) : step.kind === "speaking_practice" ? (
              <div className="eve-focus-card-stage">
                {targetCard && (
                  <div className={`v2-sample word-${targetCard.kind}`}>
                    <CardImage card={targetCard} size="hero" />
                    <strong>{vi ? targetCard.vi : (targetCard.en || targetCard.vi)}</strong>
                  </div>
                )}
                <div className="v2-actions">
                  <button
                    type="button"
                    className="v2-primary"
                    disabled={!micAvailable || micPhase === "opening" || micPhase === "checking"}
                    onClick={() => void handleSpeakPractice(step)}
                  >
                    <Mic aria-hidden="true" />
                    {micPhase === "recording" ? (vi ? "Dừng & kiểm tra" : "Stop & check")
                      : micPhase === "checking" ? (vi ? "Đang nghe…" : "Checking…")
                        : (vi ? "Thử nói" : "Try speaking")}
                  </button>
                  {canOpenMicSettings && (
                    <button type="button" onClick={() => openAndroidAppSettings()}>
                      <Settings aria-hidden="true" />{vi ? "Mở Cài đặt quyền Micro" : "Open Mic Settings"}
                    </button>
                  )}
                  <button type="button" onClick={() => void completeCurrentStep("skip_step")}>
                    <SkipForward aria-hidden="true" />{vi ? "Bỏ qua bước nói" : "Skip speaking"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {(step.kind === "sentence_building" || step.kind === "sequence_ordering") && (
                  <div className="eve-sequence-strip" aria-live="polite">
                    {(step.expectedSequence || []).map((_, idx) => {
                      const chosen = selectedSeq[idx] ? cardById.get(selectedSeq[idx]) : undefined;
                      return (
                        <span key={idx} className={chosen ? "eve-slot is-filled" : "eve-slot"}>
                          {chosen ? (vi ? chosen.vi : (chosen.en || chosen.vi)) : `${idx + 1}. ...`}
                        </span>
                      );
                    })}
                    {selectedSeq.length > 0 && (
                      <button type="button" onClick={() => setSelectedSeq([])}>
                        <RotateCcw aria-hidden="true" />{vi ? "Chọn lại" : "Reset"}
                      </button>
                    )}
                  </div>
                )}

                <div className="v2-choice-grid">
                  {optionCards.map((card) => (
                    <AacCard
                      key={card.id}
                      card={card}
                      language={language}
                      onClick={() => handleCardPick(step, card.id)}
                    />
                  ))}
                </div>
              </>
            )}

            {feedback && (
              <p className={`eve-feedback is-${feedback.tone}`} role="status">{feedback.text}</p>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="v2-panel">
      <div className="eve-section-header">
        <div>
          <h1>{vi ? "Bài học hôm nay" : "Today's Lessons"}</h1>
          <p className="v2-note">
            {vi
              ? "Các bài học ngắn 2–4 phút được chọn riêng cho con, nhẹ nhàng và không gây áp lực."
              : "Gentle 2–4 minute lessons tailored to your child's pace."}
          </p>
        </div>
        {data && (
          <div className="eve-lesson-stats">
            <span className="eve-stat-pill"><CheckCircle2 aria-hidden="true" /> {data.completedToday} {vi ? "bài xong" : "done"}</span>
            <span className="eve-stat-pill is-star"><Star aria-hidden="true" /> {data.starsToday} {vi ? "sao" : "stars"}</span>
          </div>
        )}
      </div>

      {loading && <p className="v2-note" role="status">{vi ? "Đang chuẩn bị bài học…" : "Preparing lessons…"}</p>}
      {error && <div className="eve-inline-alert" role="alert">
        <p>{error}</p>
        <button type="button" onClick={() => void loadLessons()}>{vi ? "Thử lại" : "Retry"}</button>
      </div>}

      {data && (
        <div className="eve-lesson-grid">
          {data.lessons.map((lesson) => {
            const status = lesson.session?.status;
            const doneSteps = lesson.session?.completedSteps?.length ?? 0;
            return (
              <article key={lesson.id} className={`eve-lesson-card ${status === "completed" ? "is-done" : ""}`}>
                <div className="eve-lesson-card-top">
                  <span className="eve-badge">
                    <Sparkles aria-hidden="true" /> {lesson.estimatedMin} {vi ? "phút" : "min"} · {lesson.steps.length} {vi ? "bước" : "steps"}
                  </span>
                  {status === "completed" && <span className="eve-status-done"><CheckCircle2 aria-hidden="true" /> {vi ? "Đã xong" : "Done"}</span>}
                  {status === "paused" && <span className="eve-status-paused">{vi ? `Đang học (${doneSteps}/${lesson.steps.length})` : `Paused (${doneSteps}/${lesson.steps.length})`}</span>}
                </div>
                <h2>{vi ? lesson.titleVi : (lesson.titleEn || lesson.titleVi)}</h2>
                <p className="v2-note">{vi ? lesson.summaryVi : (lesson.summaryEn || lesson.summaryVi)}</p>
                <div className="v2-actions">
                  <button type="button" className="v2-primary" onClick={() => void openLesson(lesson)}>
                    <Play aria-hidden="true" />
                    {status === "paused" ? (vi ? "Học tiếp" : "Resume")
                      : status === "completed" ? (vi ? "Học lại" : "Replay")
                        : (vi ? "Bắt đầu bài học" : "Start lesson")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
