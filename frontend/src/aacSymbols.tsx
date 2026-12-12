import type { ReactNode } from "react";
import type { Card } from "./deviceApi";

type SymbolTheme = {
  bg: string;
  accent: string;
  stroke: string;
};

const THEMES: Record<string, SymbolTheme> = {
  pronoun: { bg: "#EDE4FF", accent: "#7C3AED", stroke: "#4C1D95" },
  verb: { bg: "#DCFCE7", accent: "#16A34A", stroke: "#14532D" },
  feeling: { bg: "#DBEAFE", accent: "#2563EB", stroke: "#1E3A8A" },
  noun: { bg: "#FEF3C7", accent: "#D97706", stroke: "#78350F" },
  essential: { bg: "#FFE4E6", accent: "#E11D48", stroke: "#881337" },
  time: { bg: "#E0F2FE", accent: "#0284C7", stroke: "#0C4A6E" },
  connector: { bg: "#F3E8FF", accent: "#9333EA", stroke: "#581C87" },
  question: { bg: "#FEF9C3", accent: "#CA8A04", stroke: "#713F12" },
  food: { bg: "#FFEDD5", accent: "#EA580C", stroke: "#7C2D12" },
  nature: { bg: "#DCFCE7", accent: "#15803D", stroke: "#14532D" },
};

function themeForCard(card?: Partial<Card>): SymbolTheme {
  if (!card) return THEMES.noun;
  if (card.vocabTier === "essential" || card.id?.startsWith("ess_")) return THEMES.essential;
  if (card.pos === "conjunction" || card.pos === "preposition") return THEMES.connector;
  if (card.pos === "question") return THEMES.question;
  if (card.pos === "time") return THEMES.time;
  if (card.category === "food") return THEMES.food;
  if (card.kind && THEMES[card.kind]) return THEMES[card.kind];
  return THEMES.noun;
}

/**
 * Child-friendly, high-contrast inline SVG AAC symbols for every core, topic,
 * personal, AI-generated, and essential card — eliminating generic Sparkles placeholders.
 */
function renderSymbolBody(id: string, icon: string, pos: string, category: string, theme: SymbolTheme): ReactNode {
  const { accent, stroke } = theme;

  // Punctuation badges
  if (id === "punct_comma") {
    return <text x="32" y="44" textAnchor="middle" fontSize="34" fontWeight="800" fill={stroke}>,</text>;
  }
  if (id === "punct_period") {
    return <circle cx="32" cy="40" r="6" fill={stroke} />;
  }
  if (id === "punct_question") {
    return <text x="32" y="45" textAnchor="middle" fontSize="34" fontWeight="800" fill={stroke}>?</text>;
  }
  if (id === "punct_exclaim") {
    return <text x="32" y="45" textAnchor="middle" fontSize="34" fontWeight="800" fill={stroke}>!</text>;
  }
  if (id === "punct_newline") {
    return (
      <g fill="none" stroke={stroke} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M44 18v16H20" />
        <path d="M27 27l-8 7 8 7" />
      </g>
    );
  }

  // Specific concept illustrations (high recognizability for non-reading autistic children)
  switch (id) {
    case "core_you":
    case "core_he_she":
      return (
        <g>
          <circle cx="26" cy="22" r="9" fill={accent} />
          <path d="M14 48c0-8 5-13 12-13s12 5 12 13" fill={accent} />
          <path d="M40 31h12m-4-5 5 5-5 5" fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "core_we":
    case "core_they":
      return (
        <g>
          <circle cx="22" cy="23" r="7" fill={accent} />
          <circle cx="42" cy="23" r="7" fill={stroke} />
          <path d="M12 48c0-7 4-11 10-11s10 4 10 11" fill={accent} />
          <path d="M32 48c0-7 4-11 10-11s10 4 10 11" fill={stroke} />
        </g>
      );
    case "core_older_sib":
      return (
        <g>
          <circle cx="22" cy="20" r="8" fill={accent} />
          <path d="M12 49c0-9 4-14 10-14s10 5 10 14" fill={accent} />
          <circle cx="43" cy="27" r="6" fill={stroke} />
          <path d="M35 49c0-6 3-10 8-10s8 4 8 10" fill={stroke} />
        </g>
      );
    case "core_baby":
      return (
        <g>
          <circle cx="32" cy="28" r="13" fill="#FDE68A" stroke={stroke} strokeWidth="2.5" />
          <path d="M30 15c2-4 6-3 5 1" fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="27" cy="27" r="2" fill={stroke} />
          <circle cx="37" cy="27" r="2" fill={stroke} />
          <circle cx="32" cy="34" r="3.5" fill={accent} />
        </g>
      );
    case "core_my":
    case "core_yours":
      return (
        <g>
          <circle cx="32" cy="20" r="8" fill={accent} />
          <path d="M18 47c2-9 7-13 14-13s12 4 14 13" fill={accent} />
          <path d="M32 35l-4-4a3 3 0 1 1 4-4 3 3 0 1 1 4 4z" fill="#FFFFFF" />
        </g>
      );
    case "core_this":
    case "core_that":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="14" y="24" width="16" height="16" rx="4" fill={accent} stroke="none" />
          <path d={id === "core_this" ? "M48 32H34m5-5-5 5 5 5" : "M34 32h16m-5-5 5 5-5 5"} />
        </g>
      );

    // Core verbs & actions
    case "core_go":
    case "core_run":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="36" cy="16" r="5" fill={accent} stroke="none" />
          <path d="M34 23l-5 12 10 5 3 9M29 35l-9 5-4 8M26 26l14 2" />
        </g>
      );
    case "core_come":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M48 32H18" />
          <path d="M27 22l-10 10 10 10" />
          <circle cx="14" cy="32" r="3" fill={accent} stroke="none" />
        </g>
      );
    case "core_give":
    case "core_take":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="23" y="16" width="18" height="14" rx="3" fill={accent} stroke="none" />
          <path d="M14 42c6 0 9-4 15-4h17c3 0 4 4 0 5l-12 3H14z" fill="#FFFFFF" />
        </g>
      );
    case "core_look":
    case "core_see":
    case "core_eye":
      return (
        <g>
          <path d="M10 32s9-13 22-13 22 13 22 13-9 13-22 13S10 32 10 32z" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
          <circle cx="32" cy="32" r="7" fill={accent} />
          <circle cx="34" cy="30" r="2.2" fill="#FFFFFF" />
        </g>
      );
    case "core_make":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="16" y="34" width="14" height="14" rx="3" fill={accent} />
          <rect x="34" y="34" width="14" height="14" rx="3" fill="#FFFFFF" />
          <rect x="25" y="16" width="14" height="14" rx="3" fill={accent} />
        </g>
      );
    case "core_say":
    case "core_hello":
    case "core_bye":
      return (
        <g>
          <path d="M14 20h36a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H28l-10 7v-7h-4a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4z" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
          <circle cx="24" cy="32" r="2.6" fill={accent} />
          <circle cx="32" cy="32" r="2.6" fill={accent} />
          <circle cx="40" cy="32" r="2.6" fill={accent} />
        </g>
      );
    case "core_close":
      return (
        <g>
          <rect x="17" y="12" width="30" height="40" rx="4" fill={accent} stroke={stroke} strokeWidth="3" />
          <circle cx="40" cy="33" r="3" fill="#FFFFFF" />
        </g>
      );
    case "core_wait":
      return (
        <g>
          <circle cx="32" cy="32" r="18" fill="#FFFFFF" stroke={stroke} strokeWidth="3.2" />
          <path d="M32 21v11l8 5" fill="none" stroke={accent} strokeWidth="3.6" strokeLinecap="round" />
        </g>
      );
    case "core_finish":
    case "core_good":
    case "core_can":
      return (
        <g>
          <circle cx="32" cy="32" r="18" fill={accent} />
          <path d="M22 32l7 7 14-14" fill="none" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "core_brush":
    case "core_teeth":
      return (
        <g>
          <path d="M20 22c0-5 5-8 12-8s12 3 12 8c0 9-3 24-7 24-2 0-3-7-5-7s-3 7-5 7c-4 0-7-15-7-24z" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
          <path d="M26 24h12" stroke={accent} strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case "core_touch":
    case "core_hand":
      return (
        <g fill="#FDE68A" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round">
          <path d="M21 34V20a2.5 2.5 0 0 1 5 0v10V16a2.5 2.5 0 0 1 5 0v14V18a2.5 2.5 0 0 1 5 0v12V22a2.5 2.5 0 0 1 5 0v17c0 7-5 12-12 12-6 0-11-4-11-11v-5a2.5 2.5 0 0 1 3-1z" />
        </g>
      );
    case "core_fly":
    case "core_bird":
      return (
        <g>
          <path d="M12 36c6-14 16-18 26-14 5-6 10-6 14-4-3 5-5 10-9 13 3 5 1 11-5 14-9 4-19 0-26-9z" fill={accent} stroke={stroke} strokeWidth="2.5" />
          <circle cx="41" cy="24" r="2" fill="#FFFFFF" />
        </g>
      );

    // Adjectives, sensations & body
    case "core_big":
      return <circle cx="32" cy="32" r="20" fill={accent} stroke={stroke} strokeWidth="3" />;
    case "core_small":
      return <circle cx="32" cy="32" r="8" fill={accent} stroke={stroke} strokeWidth="3" />;
    case "core_hot":
    case "core_sun_sky":
      return (
        <g>
          <circle cx="32" cy="32" r="11" fill="#F59E0B" stroke="#B45309" strokeWidth="2.5" />
          <g stroke="#D97706" strokeWidth="3" strokeLinecap="round">
            <path d="M32 10v6M32 48v6M10 32h6M48 32h6M16 16l4 4M44 44l4 4M48 16l-4 4M20 44l-4 4" />
          </g>
        </g>
      );
    case "core_cold":
      return (
        <g stroke="#0284C7" strokeWidth="3.5" strokeLinecap="round">
          <path d="M32 12v40M14 22l36 20M50 22 14 42" />
          <circle cx="32" cy="32" r="4" fill="#E0F2FE" />
        </g>
      );
    case "core_loud":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 26h8l11-9v30l-11-9h-8z" fill={accent} />
          <path d="M40 24c4 4 4 12 0 16M46 19c7 7 7 19 0 26" />
        </g>
      );
    case "core_quiet":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 26h8l11-9v30l-11-9h-8z" fill={accent} />
          <path d="M41 26l11 12M52 26 41 38" stroke="#E11D48" />
        </g>
      );
    case "core_fast":
    case "core_slow":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 32h34" />
          <path d="M39 23l9 9-9 9" />
          {id === "core_fast" && <path d="M27 23l9 9-9 9" stroke={accent} />}
        </g>
      );
    case "core_hungry":
    case "core_noodle":
    case "core_egg":
      return (
        <g>
          <path d="M12 31h40c0 12-8 19-20 19S12 43 12 31z" fill={accent} stroke={stroke} strokeWidth="2.8" />
          <path d="M22 25c0-4 3-5 3-9M32 25c0-4 3-5 3-9M42 25c0-4 3-5 3-9" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );
    case "core_thirsty":
    case "core_juice":
    case "core_cup":
      return (
        <g>
          <path d="M20 18h24l-4 32H24z" fill="#38BDF8" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
          <path d="M36 10l-4 18" stroke="#EA580C" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );
    case "core_orange":
      return (
        <g>
          <circle cx="32" cy="35" r="15" fill="#F97316" stroke="#9A3412" strokeWidth="2.5" />
          <path d="M32 19c4-6 10-6 12-2-4 3-8 4-12 2z" fill="#16A34A" />
        </g>
      );
    case "core_cake":
      return (
        <g>
          <rect x="14" y="28" width="36" height="20" rx="4" fill="#F472B6" stroke={stroke} strokeWidth="2.6" />
          <path d="M14 35h36" stroke="#FFFFFF" strokeWidth="3.5" />
          <path d="M32 16v12" stroke="#D97706" strokeWidth="3" />
          <circle cx="32" cy="13" r="3.5" fill="#F59E0B" />
        </g>
      );
    case "core_icecream":
      return (
        <g>
          <path d="M22 32h20L32 54z" fill="#F59E0B" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="32" cy="24" r="11" fill="#F472B6" stroke={stroke} strokeWidth="2.5" />
        </g>
      );
    case "core_spoon":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round">
          <ellipse cx="32" cy="20" rx="8" ry="10" fill="#CBD5E1" />
          <path d="M32 30v22" />
        </g>
      );
    case "core_candy":
      return (
        <g>
          <circle cx="32" cy="32" r="11" fill="#EC4899" stroke={stroke} strokeWidth="2.6" />
          <path d="M21 32l-9-7v14zM43 32l9-7v14z" fill="#F472B6" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
        </g>
      );
    case "core_vegetables":
      return (
        <g>
          <circle cx="24" cy="24" r="9" fill="#22C55E" />
          <circle cx="40" cy="24" r="9" fill="#16A34A" />
          <circle cx="32" cy="19" r="9" fill="#4ADE80" />
          <path d="M28 31h8l-2 19h-4z" fill="#15803D" />
        </g>
      );
    case "core_shower":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3" strokeLinecap="round">
          <path d="M18 16h18c4 0 7 3 7 7v3H26c0-5 4-10 10-10z" fill={accent} />
          <path d="M26 33v6M34 33v8M42 33v6M30 44v6M38 44v6" stroke="#0284C7" />
        </g>
      );
    case "core_clothes":
      return (
        <path d="M22 14h20l10 10-6 7-4-4v23H22V27l-4 4-6-7z" fill={accent} stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
      );
    case "core_shoes":
      return (
        <path d="M12 42h40v6H12zm4-16 8 10h16c6 0 10 2 12 6H14V26z" fill={accent} stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
      );
    case "core_hat":
      return (
        <g>
          <path d="M18 36c0-11 6-18 14-18s14 7 14 18z" fill={accent} stroke={stroke} strokeWidth="2.8" />
          <rect x="10" y="36" width="44" height="7" rx="3.5" fill={stroke} />
        </g>
      );
    case "core_ear":
      return (
        <path d="M38 18c-8-4-18 2-18 13 0 8 4 17 11 17 5 0 7-4 7-8 0-4-4-5-4-9s3-7 6-7" fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" />
      );
    case "core_nose":
      return (
        <path d="M32 16v22c0 4 6 5 6 10 0 3-4 4-6 3-3 1-7 0-7-3" fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      );
    case "core_belly":
    case "core_head":
    case "core_sick":
    case "core_sleepy":
      return (
        <g>
          <circle cx="32" cy="32" r="17" fill="#FDE68A" stroke={stroke} strokeWidth="2.8" />
          <path d="M24 29h5M35 29h5" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
          <path d={id === "core_sleepy" ? "M28 40c2-2 6-2 8 0" : "M25 41c4-4 10-4 14 0"} fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );
    case "core_hug":
    case "core_sorry":
    case "core_need":
    case "core_like":
    case "core_with":
      return (
        <path d="M32 50S13 38 13 24a10 10 0 0 1 19-4 10 10 0 0 1 19 4c0 14-19 26-19 26z" fill={accent} stroke={stroke} strokeWidth="2.6" />
      );

    // Negation, stop, boundary
    case "core_not":
    case "core_dont":
    case "ess_no":
    case "ess_dont_want":
    case "ess_stop":
    case "ess_dont_touch":
      return (
        <g>
          <circle cx="32" cy="32" r="18" fill="#FFFFFF" stroke="#E11D48" strokeWidth="4" />
          <path d="M20 20l24 24" stroke="#E11D48" strokeWidth="4.2" strokeLinecap="round" />
        </g>
      );
    case "ess_hurt":
    case "ess_someone_hurt":
    case "ess_scared":
    case "ess_help":
      return (
        <g>
          <path d="M32 11l21 38H11z" fill="#FEF08A" stroke="#DC2626" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M32 24v12" stroke="#DC2626" strokeWidth="4" strokeLinecap="round" />
          <circle cx="32" cy="43" r="2.6" fill="#DC2626" />
        </g>
      );

    // Time & Quantity
    case "core_now":
    case "core_today":
    case "core_tomorrow":
    case "core_yesterday":
    case "core_later":
      return (
        <g>
          <rect x="13" y="16" width="38" height="34" rx="5" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
          <path d="M13 26h38" stroke={stroke} strokeWidth="3" />
          <path d="M23 11v8M41 11v8" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="32" cy="38" r="5" fill={accent} />
        </g>
      );
    case "core_very":
    case "core_all":
    case "core_many":
    case "core_a_little":
    case "core_again":
      return (
        <g>
          <circle cx="20" cy="36" r="6" fill={accent} />
          <circle cx="32" cy="24" r="7" fill={stroke} />
          <circle cx="44" cy="36" r="6" fill={accent} />
        </g>
      );

    // Connectors
    case "core_and":
    case "core_but":
    case "core_because":
    case "core_so":
    case "core_or":
    case "core_then":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="20" cy="32" r="8" fill="#FFFFFF" />
          <circle cx="44" cy="32" r="8" fill={accent} />
          <path d="M28 32h8" />
        </g>
      );

    // Question words
    case "core_who":
    case "core_what":
    case "core_where":
    case "core_why":
    case "core_how_many":
      return (
        <g>
          <circle cx="32" cy="32" r="19" fill="#FFFFFF" stroke={accent} strokeWidth="3.5" />
          <text x="32" y="42" textAnchor="middle" fontSize="28" fontWeight="800" fill={stroke}>?</text>
        </g>
      );

    // Animals & Nature
    case "core_dog":
      return (
        <g>
          <ellipse cx="18" cy="28" rx="6" ry="12" fill="#92400E" />
          <ellipse cx="46" cy="28" rx="6" ry="12" fill="#92400E" />
          <circle cx="32" cy="32" r="14" fill="#D97706" />
          <circle cx="27" cy="30" r="2.2" fill="#FFFFFF" />
          <circle cx="37" cy="30" r="2.2" fill="#FFFFFF" />
          <ellipse cx="32" cy="36" rx="4" ry="3" fill="#451A03" />
        </g>
      );
    case "core_cat":
      return (
        <g>
          <path d="M16 14l8 10h16l8-10v22c0 9-7 16-16 16s-16-7-16-16z" fill="#F59E0B" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="26" cy="32" r="2.2" fill={stroke} />
          <circle cx="38" cy="32" r="2.2" fill={stroke} />
          <path d="M29 38l3 2 3-2" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case "core_fish":
      return (
        <g>
          <ellipse cx="29" cy="32" rx="15" ry="10" fill="#0EA5E9" stroke={stroke} strokeWidth="2.5" />
          <path d="M43 32l10-9v18z" fill="#0284C7" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="22" cy="30" r="2.3" fill="#FFFFFF" />
        </g>
      );
    case "core_butterfly":
      return (
        <g>
          <ellipse cx="22" cy="26" rx="10" ry="8" fill="#A855F7" />
          <ellipse cx="42" cy="26" rx="10" ry="8" fill="#A855F7" />
          <ellipse cx="23" cy="39" rx="8" ry="6" fill="#EC4899" />
          <ellipse cx="41" cy="39" rx="8" ry="6" fill="#EC4899" />
          <rect x="30" y="18" width="4" height="28" rx="2" fill={stroke} />
        </g>
      );
    case "core_flower":
      return (
        <g>
          <circle cx="32" cy="18" r="7" fill="#F472B6" />
          <circle cx="44" cy="28" r="7" fill="#F472B6" />
          <circle cx="39" cy="41" r="7" fill="#F472B6" />
          <circle cx="25" cy="41" r="7" fill="#F472B6" />
          <circle cx="20" cy="28" r="7" fill="#F472B6" />
          <circle cx="32" cy="31" r="7" fill="#FACC15" />
        </g>
      );
    case "core_tree":
    case "core_park":
      return (
        <g>
          <rect x="28" y="36" width="8" height="16" rx="2" fill="#92400E" />
          <circle cx="32" cy="24" r="14" fill="#16A34A" />
          <circle cx="22" cy="30" r="9" fill="#22C55E" />
          <circle cx="42" cy="30" r="9" fill="#22C55E" />
        </g>
      );
    case "core_rain":
      return (
        <g>
          <path d="M18 33h28a8 8 0 0 0 0-16 12 12 0 0 0-23-2 9 9 0 0 0-5 18z" fill="#94A3B8" stroke={stroke} strokeWidth="2.4" />
          <path d="M22 40l-2 8M32 40l-2 8M42 40l-2 8" stroke="#0284C7" strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );

    // School, Toys & Home
    case "core_book":
      return (
        <g>
          <path d="M12 18c8-3 14-2 20 2 6-4 12-5 20-2v28c-8-3-14-2-20 2-6-4-12-5-20-2z" fill="#FFFFFF" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M32 20v28" stroke={accent} strokeWidth="2.8" />
        </g>
      );
    case "core_pen":
      return (
        <g>
          <path d="M44 14l6 6-24 24-10 4 4-10z" fill={accent} stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
        </g>
      );
    case "core_ball":
      return (
        <g>
          <circle cx="32" cy="32" r="17" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
          <path d="M16 27c10 4 22 4 32 0M25 16c-2 10-2 22 0 32M39 16c2 10 2 22 0 32" fill="none" stroke={accent} strokeWidth="2.6" />
        </g>
      );
    case "core_toy":
      return (
        <g>
          <rect x="14" y="28" width="16" height="18" rx="3" fill="#EF4444" stroke={stroke} strokeWidth="2.4" />
          <rect x="34" y="28" width="16" height="18" rx="3" fill="#3B82F6" stroke={stroke} strokeWidth="2.4" />
          <path d="M22 28l10-15 10 15z" fill="#FACC15" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
        </g>
      );
    case "core_car":
      return (
        <g>
          <path d="M12 36l5-12h30l5 12v8H12z" fill={accent} stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
          <circle cx="21" cy="45" r="5" fill={stroke} />
          <circle cx="43" cy="45" r="5" fill={stroke} />
        </g>
      );
    case "core_bike":
      return (
        <g fill="none" stroke={stroke} strokeWidth="3">
          <circle cx="18" cy="41" r="8" />
          <circle cx="46" cy="41" r="8" />
          <path d="M18 41l12-16h12l4 16M30 25l8 16H18" stroke={accent} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "core_music":
      return (
        <g>
          <path d="M26 42V18l20-4v24" fill="none" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="22" cy="43" r="5.5" fill={accent} />
          <circle cx="42" cy="39" r="5.5" fill={accent} />
        </g>
      );
    case "core_phone":
      return (
        <g>
          <rect x="20" y="11" width="24" height="42" rx="5" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
          <rect x="24" y="17" width="16" height="25" rx="2" fill={accent} />
          <circle cx="32" cy="47" r="2.2" fill={stroke} />
        </g>
      );
    case "core_bed":
      return (
        <g>
          <path d="M12 24v24M52 32v16M12 38h40" stroke={stroke} strokeWidth="3.5" strokeLinecap="round" />
          <rect x="16" y="28" width="12" height="8" rx="3" fill="#FFFFFF" stroke={stroke} strokeWidth="2.2" />
          <rect x="28" y="30" width="22" height="8" rx="2" fill={accent} />
        </g>
      );
    case "core_chair":
      return (
        <path d="M22 14v36M22 32h20v18M42 32v-4" fill="none" stroke={stroke} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      );
    case "core_table":
      return (
        <g stroke={stroke} strokeWidth="3.8" strokeLinecap="round">
          <path d="M11 26h42" strokeWidth="5" />
          <path d="M18 28v20M46 28v20" />
        </g>
      );
    case "core_here":
    case "core_there":
    case "core_inside":
    case "core_outside":
    case "ess_bathroom":
      return (
        <g>
          <path d="M14 31L32 14l18 17v18H14z" fill="#FFFFFF" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
          <rect x="27" y="34" width="10" height="15" rx="2" fill={accent} />
        </g>
      );
    default:
      break;
  }

  // Fallback by semantic icon / category / POS (clean pictorial symbol, NEVER Sparkles)
  if (icon === "person" || category === "people" || pos === "pronoun") {
    return (
      <g>
        <circle cx="32" cy="22" r="9" fill={accent} />
        <path d="M16 49c0-9 7-15 16-15s16 6 16 15" fill={accent} />
      </g>
    );
  }
  if (icon === "apple" || icon === "milk" || icon === "coffee" || icon === "cookie" || category === "food") {
    return (
      <g>
        <circle cx="32" cy="35" r="14" fill="#F97316" stroke={stroke} strokeWidth="2.6" />
        <path d="M32 20c2-5 6-7 10-5" fill="none" stroke="#16A34A" strokeWidth="3.2" strokeLinecap="round" />
      </g>
    );
  }
  if (icon === "heart" || icon === "laugh" || category === "feeling") {
    return (
      <g>
        <circle cx="32" cy="32" r="17" fill="#FDE68A" stroke={stroke} strokeWidth="2.8" />
        <circle cx="26" cy="28" r="2.2" fill={stroke} />
        <circle cx="38" cy="28" r="2.2" fill={stroke} />
        <path d="M24 37c4 5 12 5 16 0" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
      </g>
    );
  }
  if (icon === "home") {
    return (
      <g>
        <path d="M14 31L32 14l18 17v18H14z" fill="#FFFFFF" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
        <rect x="27" y="34" width="10" height="15" rx="2" fill={accent} />
      </g>
    );
  }
  if (icon === "car") {
    return (
      <g>
        <path d="M12 36l5-12h30l5 12v8H12z" fill={accent} stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" />
        <circle cx="21" cy="45" r="5" fill={stroke} />
        <circle cx="43" cy="45" r="5" fill={stroke} />
      </g>
    );
  }
  if (icon === "book" || icon === "school") {
    return (
      <g>
        <path d="M12 18c8-3 14-2 20 2 6-4 12-5 20-2v28c-8-3-14-2-20 2-6-4-12-5-20-2z" fill="#FFFFFF" stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M32 20v28" stroke={accent} strokeWidth="2.8" />
      </g>
    );
  }
  if (icon === "sun" || icon === "moon" || icon === "leaf") {
    return (
      <g>
        <circle cx="32" cy="32" r="13" fill={accent} />
        <path d="M22 35c5-9 14-12 20-12-2 10-9 18-20 12z" fill="#FFFFFF" opacity="0.65" />
      </g>
    );
  }
  if (icon === "game" || icon === "music" || category === "activity") {
    return (
      <g>
        <rect x="13" y="23" width="38" height="20" rx="10" fill={accent} stroke={stroke} strokeWidth="2.6" />
        <path d="M24 29v8M20 33h8" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        <circle cx="41" cy="31" r="2.2" fill="#FFFFFF" />
        <circle cx="45" cy="35" r="2.2" fill="#FFFFFF" />
      </g>
    );
  }
  // Clean speech-card badge fallback
  return (
    <g>
      <path d="M14 20h36a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H28l-10 7v-7h-4a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4z" fill="#FFFFFF" stroke={stroke} strokeWidth="3" />
      <path d="M22 30h20M22 37h13" stroke={accent} strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

export function AacSymbolGraphic({
  card,
  size = "standard",
}: {
  card?: Partial<Card>;
  size?: "compact" | "standard" | "hero";
}) {
  const theme = themeForCard(card);
  const id = card?.id ?? "";
  const icon = card?.icon ?? "";
  const pos = card?.pos ?? "";
  const category = card?.category ?? "";

  return (
    <span className={`eve-symbol-frame is-${size}`} style={{ backgroundColor: theme.bg }} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="eve-symbol-svg" focusable="false">
        {renderSymbolBody(id, icon, pos, category, theme)}
      </svg>
    </span>
  );
}
