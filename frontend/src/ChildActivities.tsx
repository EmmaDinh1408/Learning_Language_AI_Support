import { useEffect, useRef, useState } from "react";
import { Apple, CalendarDays, Cookie, Gamepad2, Heart, Laugh, Leaf, Milk, Moon, Sparkles, UserRound, Utensils } from "lucide-react";
import type { Language } from "./api";
import content from "./content.json";
import { type Activity, type Card, type Outcome, device, normalizedSpeech, post } from "./deviceApi";
import { startMicrophone } from "./deviceAudio";

export const defaultCards: Card[] = content.cards as Card[];
const builtInIds = new Set(defaultCards.map((card) => card.id));
const icons = { apple: Apple, cookie: Cookie, game: Gamepad2, heart: Heart, laugh: Laugh, leaf: Leaf, milk: Milk, moon: Moon, person: UserRound, coffee: Utensils, sparkles: Sparkles };

export function CardImage({ card }: { card?: Card }) {
  const photo = card?.photo ?? (card && builtInIds.has(card.id)
    ? `${import.meta.env.BASE_URL}cards/${card.id}.jpg`
    : undefined);
  if (photo) return <img className="v2-card-image" src={photo} alt="" loading="lazy" decoding="async" />;
  const Icon = card ? icons[card.icon as keyof typeof icons] ?? Sparkles : CalendarDays;
  return <Icon aria-hidden="true" />;
}

export function cardVoice(card: Card, language: Language): { text: string; clip?: string } {
  return { text: card[language], clip: builtInIds.has(card.id) ? card.id : undefined };
}

type Play = (parts: ReturnType<typeof cardVoice>[], onStart?: () => void) => void;
type Localized = { language: Language };

export function Practice({ language, play, stopVoice }: Localized & { play: Play; stopVoice: () => void }) {
  const vi = language === "vi";
  const [index, setIndex] = useState(0);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "recording" | "recognizing">("idle");
  const [outcome, setOutcome] = useState<Outcome>();
  const [error, setError] = useState("");
  const sample = defaultCards[index];
  const turn = useRef<AbortController | null>(null);
  const recorder = useRef<Awaited<ReturnType<typeof startMicrophone>> | null>(null);

  const cancel = () => {
    turn.current?.abort();
    turn.current = null;
    recorder.current?.stop();
    recorder.current = null;
  };

  useEffect(() => {
    const capability = new AbortController();
    void device.availability(capability.signal)
      .then((value) => { if (!capability.signal.aborted) setSupported(value[language] && Boolean(navigator.mediaDevices?.getUserMedia)); })
      .catch(() => { if (!capability.signal.aborted) setSupported(false); });
    const visibility = (event: Event) => {
      if (document.hidden || event.type === "eve-pause") { cancel(); setPhase("idle"); }
    };
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("eve-pause", visibility);
    return () => {
      capability.abort(); cancel();
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("eve-pause", visibility);
    };
  }, [language]);

  const select = (next: number) => {
    cancel();
    stopVoice();
    setPhase("idle");
    setIndex(next);
    setOutcome(undefined);
    setError("");
  };

  const record = async () => {
    if (turn.current) return;
    stopVoice();
    setError("");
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
        if (text) result = text === normalizedSpeech(sample[language], language) ? "matched" : "other";
      } catch {
        if (!controller.signal.aborted) setError(vi ? "Nhận dạng hiện chưa sẵn sàng." : "Speech recognition is unavailable.");
      }
      if (controller.signal.aborted) return;
      setOutcome(result);
      void device.event("practice", id, result);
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
      setError(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? vi ? "Chưa có quyền micro. Con vẫn có thể nghe hoặc đổi mẫu." : "Microphone permission is off. You can still listen or change the sample."
        : vi ? "Chưa mở được micro." : "Could not open the microphone.");
    }
  };
  const finishTurn = useRef<(() => Promise<void>) | undefined>(undefined);
  const feedback = outcome && {
    matched: vi ? "EVE nghe được từ mẫu." : "EVE heard the sample word.",
    other: vi ? "Mình có thể nghe lại." : "Let's listen again.",
    unavailable: vi ? "EVE chưa nghe được." : "EVE didn't hear a word.",
  }[outcome];
  return (
    <section className="v2-panel v2-practice">
      <h1>{vi ? "Luyện nói theo mẫu" : "Practice a word"}</h1>
      <label>{vi ? "Từ mẫu" : "Sample word"}
        <select value={index} onChange={(event) => select(Number(event.target.value))}>
          {defaultCards.map((card, i) => <option key={card.id} value={i}>{card[language]}</option>)}
        </select>
      </label>
      <div className={`v2-sample word-${sample.kind}`}><CardImage card={sample} /><strong>{sample[language]}</strong></div>
      <div className="v2-actions">
        <button type="button" disabled={phase !== "idle"} onClick={() => play([cardVoice(sample, language)])}>{vi ? "Nghe mẫu" : "Listen"}</button>
        <button type="button" className="v2-primary" disabled={!supported || phase === "opening" || phase === "recognizing"}
          onClick={() => { if (phase === "recording") void finishTurn.current?.(); else void record(); }}>
          {phase === "recording" ? vi ? "Dừng và nghe kết quả" : "Stop and check" : vi ? "Bắt đầu nói" : "Start speaking"}
        </button>
        <button type="button" onClick={() => select((index + 1) % defaultCards.length)}>{vi ? "Mẫu tiếp theo" : "Next word"}</button>
      </div>
      <p role="status">{phase === "opening" ? vi ? "Đang mở micro…" : "Opening microphone…" :
        phase === "recording" ? vi ? "EVE đang nghe. Tối đa 8 giây." : "Listening for up to 8 seconds." :
        phase === "recognizing" ? vi ? "Đang nhận dạng…" : "Recognizing…" : feedback ??
        (supported === false ? vi ? "Nhận dạng cục bộ chưa sẵn sàng. Con vẫn có thể nghe mẫu." : "Local recognition is unavailable. You can still listen." : "")}</p>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

type Story = typeof content.scenarios[number];

export function Scenarios({ language, enabled, play, stopVoice }: Localized & { enabled: boolean; play: Play; stopVoice: () => void }) {
  const vi = language === "vi";
  const [story, setStory] = useState<Story>();
  const [reply, setReply] = useState<Story["options"][number]["branches"][number]>();
  const [complete, setComplete] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const request = useRef<AbortController | null>(null);
  const run = useRef("");
  const completed = useRef(false);

  useEffect(() => {
    const onHidden = (event: Event) => {
      if (document.hidden || event.type === "eve-pause") {
        request.current?.abort();
        request.current = null;
        setWaiting(false);
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    document.addEventListener("eve-pause", onHidden);
    return () => {
      request.current?.abort();
      document.removeEventListener("visibilitychange", onHidden);
      document.removeEventListener("eve-pause", onHidden);
    };
  }, []);

  const reset = (next?: Story) => {
    request.current?.abort();
    request.current = null;
    stopVoice();
    run.current = next ? crypto.randomUUID() : "";
    completed.current = false;
    setWaiting(false);
    setReply(undefined);
    setComplete(false);
    setStory(next);
  };

  const choose = async (option: Story["options"][number]) => {
    if (!story || request.current) return;
    const fallback = option.branches[0];
    if (!enabled) { setReply(fallback); return; }
    const controller = new AbortController();
    request.current = controller;
    setWaiting(true);
    let timeout: number;
    const deadline = new Promise<null>((resolve) => {
      timeout = window.setTimeout(() => { controller.abort(); resolve(null); }, 3000);
    });
    try {
      const result = await Promise.race([
        post<{ branchId: string | null }>("branch", { scenarioId: story.id, turnId: "start", optionId: option.id, locale: language }, { signal: controller.signal }).catch(() => null),
        deadline,
      ]);
      if (request.current === controller) setReply(option.branches.find(({ id }) => id === result?.branchId) ?? fallback);
    } finally {
      window.clearTimeout(timeout!);
      if (request.current === controller) { request.current = null; setWaiting(false); }
    }
  };
  const finish = () => {
    if (completed.current) return;
    completed.current = true;
    setComplete(true);
    void device.event("scenario", run.current);
  };
  const choiceButton = (id: string, action: () => void) => {
    const card = defaultCards.find((item) => item.id === id)!;
    return <button type="button" className={`v2-card word-${card.kind}`} key={id} disabled={waiting} onClick={action}>
      <CardImage card={card} /><strong>{card[language]}</strong>
    </button>;
  };
  return (
    <section className="v2-panel">
      <h1>{vi ? "Tập tình huống" : "Practice situations"}</h1>
      {!story && <div className="v2-actions">{content.scenarios.map((item) =>
        <button className="v2-primary" type="button" key={item.id} onClick={() => reset(item)}>{item[language]}</button>)}</div>}
      {story && <>
        <h2>{story[language]}</h2>
        {complete ? <p role="status">{vi ? "Con đã hoàn thành tình huống." : "You finished the situation."}</p> : <>
          {reply && <p role="status">{reply[language]}</p>}
          <p>{reply ? story.followup[language] : story.question[language]}</p>
          <button type="button" onClick={() => play([
            ...(reply ? [{ text: reply[language], clip: `${story.id}/${reply.id}` }] : []),
            { text: (reply ? story.followup : story.question)[language], clip: `${story.id}/${reply ? "followup" : "question"}` },
          ])}>{vi ? "Nghe câu hỏi" : "Listen to the question"}</button>
          <div className="v2-choice-grid">{reply
            ? story.end.map((id) => choiceButton(id, finish))
            : story.options.map((option) => choiceButton(option.id, () => void choose(option)))}</div>
          {waiting && <p role="status">{vi ? "Đang chuẩn bị lượt tiếp theo…" : "Preparing the next turn…"}</p>}
        </>}
        <div className="v2-actions">
          {complete && <button type="button" onClick={() => reset(story)}>{vi ? "Tập lại" : "Try again"}</button>}
          <button type="button" onClick={() => reset()}>{vi ? "Chọn tình huống khác" : "Choose another situation"}</button>
        </div>
      </>}
    </section>
  );
}

export function Today({ language, items, cards, onMark }: Localized & {
  items: Activity[]; cards: Card[]; onMark: (item: Activity) => Promise<void>;
}) {
  const vi = language === "vi";
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  return <section className="v2-panel">
    <h1>{vi ? "Lịch hôm nay" : "Today's schedule"}</h1>
    <p>{items.filter((item) => item.done).length}/{items.length} {vi ? "việc đã xong" : "activities done"}</p>
    {!items.length && <p>{vi ? "Chưa có hoạt động." : "There are no activities yet."}</p>}
    <ol className="v2-list">{items.map((item) => <li key={item.id}>
      <CardImage card={cards.find(({ id }) => id === item.cardId)} />
      <strong>{item[language] || item.vi}</strong>
      <button type="button" aria-pressed={Boolean(item.done)} disabled={!!busy} onClick={async () => {
        setBusy(item.id); setError("");
        try { await onMark(item); } catch { setError(vi ? "Chưa lưu được thay đổi." : "The change could not be saved."); }
        finally { setBusy(undefined); }
      }}>{item.done ? vi ? "Đã xong · Hoàn tác" : "Done · Undo" : vi ? "Đánh dấu hoàn thành" : "Mark done"}</button>
    </li>)}</ol>
    {error && <p role="alert">{error}</p>}
  </section>;
}
