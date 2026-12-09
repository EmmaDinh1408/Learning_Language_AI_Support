import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import type { Language } from "./api";
import { CardImage, cardVoice, Practice } from "./ChildActivities";
import { type Card, type LearningPlan, device, DeviceError } from "./deviceApi";

type PracticeProps = Parameters<typeof Practice>[0];

export function PracticeArea({ language, day, cards, play, stopVoice }: PracticeProps & { day: string; cards: Card[] }) {
  const [vocabulary, setVocabulary] = useState(false);
  const vi = language === "vi";
  return <>
    <nav className="v2-topics" aria-label={vi ? "Kiểu luyện tập" : "Practice type"}>
      <button type="button" aria-pressed={!vocabulary} onClick={() => {
        if (vocabulary) { stopVoice(); setVocabulary(false); }
      }}>{vi ? "Luyện nói theo mẫu" : "Speaking practice"}</button>
      <button type="button" aria-pressed={vocabulary} onClick={() => {
        if (!vocabulary) { stopVoice(); setVocabulary(true); }
      }}>{vi ? "Ôn từ hôm nay" : "Today's word review"}</button>
    </nav>
    {vocabulary
      ? <VocabularyReview key={day} language={language} day={day} cards={cards} play={play} stopVoice={stopVoice} />
      : <Practice language={language} play={play} stopVoice={stopVoice} />}
  </>;
}

function VocabularyReview({ language, day, cards, play, stopVoice }: PracticeProps & { day: string; cards: Card[] }) {
  const vi = language === "vi";
  const [plan, setPlan] = useState<LearningPlan>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void device.learning(day, language, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPlan(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError(vi ? "Chưa mở được kế hoạch ôn từ." : "The review plan is unavailable.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [day, language, retry, vi]);

  const active = plan?.items.map((item) => ({ ...item, card: cards.find(({ id }) => id === item.cardId) }))
    .find(({ card }) => card?.[language]);
  const card = active?.card;
  const advance = async (rating: "again" | "remembered") => {
    if (!plan || !card || busy) return;
    stopVoice();
    setError("");
    if (!plan.personalized) {
      const remaining = plan.items.filter(({ cardId }) => cardId !== card.id);
      setPlan({ ...plan, completed: plan.completed + 1, items: remaining });
      return;
    }
    setBusy(true);
    try {
      const next = await device.review(day, language, card.id, rating);
      setPlan(next);
    } catch (reason) {
      setError(vi && reason instanceof DeviceError ? reason.message
        : vi ? "Chưa lưu được lượt ôn. Con có thể thử lại." : "The review couldn't be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return <section className="v2-panel v2-practice">
    <h1>{vi ? "Ôn từ hôm nay" : "Today's word review"}</h1>
    {loading && <p role="status">{vi ? "Đang chuẩn bị thẻ…" : "Getting the cards ready…"}</p>}
    {error && <p role="alert" className="v2-message">{error}</p>}
    {!loading && !plan && <button type="button" onClick={() => {
      setLoading(true); setError(""); setRetry((current) => current + 1);
    }}>{vi ? "Thử lại" : "Retry"}</button>}
    {plan && !plan.personalized && <p>{vi ? "Ôn thử với thẻ mẫu. Lượt ôn thử chỉ tính trong phiên này."
      : "Try a few sample cards. This practice counts for this session only."}</p>}
    {plan && card && <>
      <p role="status">{vi ? "Thẻ" : "Card"} {plan.completed + 1}/{plan.completed + plan.items.length}</p>
      <div className="v2-sample"><CardImage card={card} /><strong>{card[language]}</strong></div>
      <div className="v2-actions">
        <button type="button" onClick={() => play([cardVoice(card, language)])}>
          <Volume2 aria-hidden="true" />{vi ? "Nghe từ" : "Hear word"}
        </button>
        {plan.personalized
          ? <>
            <button type="button" disabled={busy} onClick={() => void advance("again")}>
              {vi ? "Ôn lại" : "Practice again"}
            </button>
            <button type="button" className="v2-primary" disabled={busy} onClick={() => void advance("remembered")}>
              {vi ? "Con nhớ rồi" : "I remember it"}
            </button>
          </>
          : <button type="button" className="v2-primary" onClick={() => void advance("remembered")}>
            {vi ? "Thẻ tiếp theo" : "Next card"}
          </button>}
      </div>
    </>}
    {plan && !card && <p role="status">{plan.completed
      ? vi ? "Con đã hoàn thành lượt ôn hôm nay." : "You finished today's review."
      : vi ? "Hôm nay chưa có thẻ cần ôn." : "No cards are due today."}</p>}
  </section>;
}
