import { useEffect, useState } from "react";
import type { Language } from "./api";
import { AacSymbolGraphic } from "./aacSymbols";
import content from "./content.json";
import { CORE_VOCABULARY, ESSENTIAL_COMMUNICATION, PUNCTUATION_IDS } from "./coreVocabulary";
import type { Card } from "./deviceApi";

const BUILT_IN_PHOTO_IDS = new Set([
  ...(content.cards as Card[]).map((c) => c.id),
  ...CORE_VOCABULARY.filter((c) => !PUNCTUATION_IDS.has(c.id)).map((c) => c.id),
  ...ESSENTIAL_COMMUNICATION.map((c) => c.id),
]);

export function cardPhotoUrl(card?: Card): string | undefined {
  if (!card) return undefined;
  if (card.photo) return card.photo;
  if (BUILT_IN_PHOTO_IDS.has(card.id)) {
    return `${import.meta.env.BASE_URL}cards/${card.id}.jpg`;
  }
  return undefined;
}

export function AacVisual({
  card,
  size = "standard",
}: {
  card?: Card;
  size?: "compact" | "standard" | "hero";
}) {
  const photo = cardPhotoUrl(card);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photo]);

  if (photo && !failed) {
    return (
      <span className={`eve-aac-media-frame is-${size}`} aria-hidden="true">
        <img
          className="eve-aac-photo"
          src={photo}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      </span>
    );
  }
  return <AacSymbolGraphic card={card} size={size} />;
}

/**
 * Unified AAC Card Component (EVE 4.2.1).
 * Shared across Default, Core, Topic, Personal, AI-published, Suggestions, and Lesson views
 * so non-reading autistic children always see one consistent visual structure.
 */
export function AacCard({
  card,
  language,
  showTranslation = false,
  variant = "standard",
  selected = false,
  disabled = false,
  labelOverride,
  onClick,
}: {
  card: Card;
  language: Language;
  showTranslation?: boolean;
  variant?: "compact" | "standard" | "hero";
  selected?: boolean;
  disabled?: boolean;
  labelOverride?: string;
  onClick?: () => void;
}) {
  const vi = language === "vi";
  const primary = labelOverride ?? (card[language] || card.vi);
  const secondary = showTranslation ? card[vi ? "en" : "vi"] : undefined;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected || undefined}
      aria-label={secondary ? `${primary}, ${secondary}` : primary}
      className={`v2-card eve-aac-card is-${variant} word-${card.kind || "noun"}${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <AacVisual card={card} size={variant} />
      <strong className="eve-aac-card-label">{primary}</strong>
      {secondary && secondary !== primary && (
        <small className="eve-aac-card-sub">{secondary}</small>
      )}
    </button>
  );
}
