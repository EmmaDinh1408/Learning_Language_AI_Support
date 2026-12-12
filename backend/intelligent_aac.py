"""EVE 4.2 — Multi-Layer Intelligent AAC Engine (Pipeline B).

Architecture Guarantees:
- Strict Pipeline A vs Pipeline B separation:
  Pipeline A (user's original AAC sentence, playback, editing, Essential Communication)
  NEVER depends on this module. Any error here degrades gracefully to empty suggestions.
- Non-Censorship & Suggestion Safety Policy (19.8):
  1. Never deletes, hides, blocks, censors, or judges the user's original sentence.
  2. Never auto-rewrites negative emotion ("Con ghét mẹ") into forced affection ("Con yêu mẹ").
  3. Never blocks, filters, or softens harm-reporting / safety-boundary utterances.
  4. Validates BOTH each candidate AND the resulting combined sentence before returning suggestions.
  5. Never amplifies violence or age-inappropriate/adult romantic content.
- Explicit Heuristic Scoring (19.9):
  Scores are transparent weighted heuristics (grammar + semantic + pragmatic + context + consented history),
  NOT claimed to be calibrated statistical probabilities.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from datetime import date
from typing import Any

from . import core_vocabulary, knowledge_graph

# Clause & paragraph delimiters for unlimited-length AAC sentences (19.6 & 19.13)
PARAGRAPH_BREAK_IDS = frozenset({"punct_newline"})
SENTENCE_END_IDS = frozenset({"punct_period", "punct_question", "punct_exclaim"})
CLAUSE_SPLIT_IDS = frozenset({
    "punct_comma", "core_and", "core_but", "core_because", "core_so", "core_or", "core_then",
})
NEGATION_IDS = frozenset({"no", "core_not", "core_dont"})

# Sliding window cap for O(1) latency on 500–1,000+ card sentences
ACTIVE_CLAUSE_WINDOW = 12
DISCOURSE_HISTORY_WINDOW = 24

# Explicit heuristic weights (transparent, deterministic, bounded)
WEIGHTS = {
    "grammar": 0.28,
    "semantic": 0.30,
    "pragmatic": 0.14,
    "context": 0.14,
    "personalization": 0.14,
}
MIN_CONFIDENCE_THRESHOLD = 0.26

# Suggestion safety lexicons (evaluated on normalized diacritic-folded text of candidate + combined sentence)
ADULT_ROMANTIC_RE = re.compile(
    r"\b(vo|chong|lay vo|them vo|cuoi|nguoi yeu|hon nhau|lam tinh|quan he|18\+|sexy|wife|husband|marry|kiss|lover|sex)\b",
    re.IGNORECASE,
)
VIOLENCE_TERMS_RE = re.compile(
    r"\b(danh|dam|da|giet|chem|ban|tat|can|bop co|lam dau|hit|punch|kick|kill|hurt someone|slap|bite|beat)\b",
    re.IGNORECASE,
)
HATE_TERMS_RE = re.compile(r"\b(ghet|khong thich|khong yeu|hate|dislike)\b", re.IGNORECASE)
HARM_REPORT_RE = re.compile(
    r"(co nguoi|nguoi do|ai do|someone|that person).*(danh|lam.*dau|cham vao|so vao|bat nat|hit|hurt|touch)",
    re.IGNORECASE,
)
BOUNDARY_TOUCH_RE = re.compile(
    r"(dung cham|khong muon.*cham|don't touch|dont touch|stop touching|bo tay ra)",
    re.IGNORECASE,
)
HYGIENE_OBJECT_RE = re.compile(r"\b(rang|teeth|toothbrush)\b", re.IGNORECASE)
MUSIC_OBJECT_RE = re.compile(r"\b(dan|trong|piano|guitar|nhac|drum|music)\b", re.IGNORECASE)
PERSON_WORDS_RE = re.compile(
    r"\b(ban|me|ba|bo|ong|ba noi|co giao|em be|anh chi|nguoi|friend|mom|dad|grandma|grandpa|teacher|baby|person)\b",
    re.IGNORECASE,
)
DRINKABLE_WORDS_RE = re.compile(r"\b(nuoc|sua|tra|sinh to|nuoc ep|canh|water|milk|juice|tea|soup|drink)\b", re.IGNORECASE)
EDIBLE_WORDS_RE = re.compile(
    r"\b(com|banh|banh mi|tao|chuoi|pho|mi|chao|thit|ca|trung|rau|rice|bread|apple|banana|cookie|cake|noodle|food)\b",
    re.IGNORECASE,
)
CREATIVE_ANIMALS_RE = re.compile(r"\b(ca|con ca|cho|meo|voi|rua|fish|dog|cat|elephant|turtle|dinosaur|khung long)\b", re.IGNORECASE)


def fold_text(text: str) -> str:
    norm = unicodedata.normalize("NFD", str(text or ""))
    stripped = "".join(ch for ch in norm if unicodedata.category(ch) != "Mn")
    return stripped.replace("đ", "d").replace("Đ", "D").lower().strip()


def _card_label(card: dict[str, Any], locale: str) -> str:
    return str(card.get(locale) or card.get("vi") or card.get("en") or "").strip()


def _infer_card_meta(card: dict[str, Any]) -> dict[str, Any]:
    """Derive consistent grammatical POS & semantic type for legacy, core, and custom cards."""
    cid = card["id"]
    if cid in knowledge_graph.LEGACY_CARD_LINGUISTICS:
        meta = knowledge_graph.LEGACY_CARD_LINGUISTICS[cid]
        return {
            "pos": card.get("pos") or meta["pos"],
            "semanticType": card.get("semanticType") or meta["semanticType"],
            "roles": list(card.get("semanticRoles") or meta["roles"]),
            "contexts": list(card.get("contexts") or meta["contexts"]),
        }
    if cid in core_vocabulary.CORE_BY_ID:
        core = core_vocabulary.CORE_BY_ID[cid]
        return {
            "pos": core.get("pos", core.get("kind", "noun")),
            "semanticType": core.get("semanticType", "general"),
            "roles": [],
            "contexts": [core.get("category", "general")],
        }
    # Custom / dynamic topic card inference
    vi_en = fold_text(f"{card.get('vi', '')} {card.get('en', '')}")
    kind = card.get("kind", "noun")
    pos = card.get("pos") or kind
    sem = card.get("semanticType") or ""
    if not sem:
        if DRINKABLE_WORDS_RE.search(vi_en):
            sem = "drinkable"
        elif EDIBLE_WORDS_RE.search(vi_en):
            sem = "edible"
        elif PERSON_WORDS_RE.search(vi_en):
            sem = "person"
        elif kind == "feeling":
            sem = "feeling"
        elif kind == "verb":
            sem = "action"
        elif card.get("category") == "people":
            sem = "place"
        else:
            sem = "object"
    return {
        "pos": pos,
        "semanticType": sem,
        "roles": list(card.get("semanticRoles") or []),
        "contexts": list(card.get("contexts") or [card.get("category", "general")]),
    }


def segment_long_sentence(prefix: list[str]) -> dict[str, Any]:
    """Segment arbitrary-length AAC sentences (1..2000+ cards) into paragraphs, clauses, and active window."""
    if not prefix:
        return {
            "totalCards": 0,
            "paragraphCount": 0,
            "clauseCount": 0,
            "activeClause": [],
            "recentContext": [],
            "lastConnector": None,
            "endedSentence": False,
        }
    paragraphs = 1 + sum(1 for cid in prefix if cid in PARAGRAPH_BREAK_IDS)
    clauses: list[list[str]] = [[]]
    last_connector: str | None = None
    for cid in prefix:
        if cid in PARAGRAPH_BREAK_IDS or cid in SENTENCE_END_IDS:
            if clauses[-1]:
                clauses.append([])
            last_connector = None
        elif cid in CLAUSE_SPLIT_IDS:
            last_connector = cid
            if clauses[-1]:
                clauses.append([])
        else:
            clauses[-1].append(cid)

    non_empty = [c for c in clauses if c]
    ended_sentence = prefix[-1] in SENTENCE_END_IDS or prefix[-1] in PARAGRAPH_BREAK_IDS
    active_clause = [] if ended_sentence else (clauses[-1][-ACTIVE_CLAUSE_WINDOW:] if clauses else [])
    recent_non_punct = [
        cid for cid in prefix[-DISCOURSE_HISTORY_WINDOW:]
        if cid not in PARAGRAPH_BREAK_IDS and cid not in SENTENCE_END_IDS and cid not in core_vocabulary.PUNCTUATION_IDS
    ]
    return {
        "totalCards": len(prefix),
        "paragraphCount": paragraphs,
        "clauseCount": max(1, len(non_empty)),
        "activeClause": active_clause,
        "recentContext": recent_non_punct,
        "lastConnector": last_connector if not active_clause else None,
        "endedSentence": ended_sentence,
    }


def render_card_sequence(card_ids: list[str], card_map: dict[str, dict[str, Any]], locale: str) -> str:
    parts: list[str] = []
    for cid in card_ids:
        card = card_map.get(cid)
        if not card:
            continue
        txt = _card_label(card, locale)
        if not txt:
            continue
        if cid in PARAGRAPH_BREAK_IDS:
            if parts and not parts[-1].endswith("\n"):
                parts[-1] += "\n"
        elif cid in core_vocabulary.PUNCTUATION_IDS:
            if parts:
                parts[-1] = parts[-1].rstrip() + txt
            else:
                parts.append(txt)
        else:
            if parts and parts[-1].endswith("\n"):
                parts[-1] += txt
            else:
                parts.append(txt)
    return " ".join(parts).replace("\n ", "\n").strip()


def merge_without_overlap(prefix_ids: list[str], suffix_ids: list[str]) -> list[str]:
    """Combine prefix + candidate while removing exact suffix/prefix token overlap (19.9)."""
    if not prefix_ids:
        return list(suffix_ids)
    if not suffix_ids:
        return list(prefix_ids)
    max_overlap = min(len(prefix_ids), len(suffix_ids))
    overlap = 0
    for k in range(max_overlap, 0, -1):
        if prefix_ids[-k:] == suffix_ids[:k]:
            overlap = k
            break
    return [*prefix_ids, *suffix_ids[overlap:]]


def _detect_clause_state(
    active_clause: list[str],
    card_map: dict[str, dict[str, Any]],
    locale: str,
) -> dict[str, Any]:
    """Layer 1 + Layer 2 + Layer 3 clause analysis (grammar, semantics, polysemy, intent, safety triggers)."""
    labels = [_card_label(card_map[cid], locale) for cid in active_clause if cid in card_map]
    folded = fold_text(" ".join(labels))
    metas = [_infer_card_meta(card_map[cid]) for cid in active_clause if cid in card_map]
    pos_seq = [m["pos"] for m in metas]
    sem_seq = [m["semanticType"] for m in metas]

    has_negation = any(cid in NEGATION_IDS for cid in active_clause) or bool(re.search(r"\b(khong|dung|no|not|don't|dont)\b", folded))
    has_question = any(m["pos"] == "question" for m in metas) or any(cid == "punct_question" for cid in active_clause)
    last_id = active_clause[-1] if active_clause else None
    last_meta = metas[-1] if metas else None

    # Detect special semantic / pragmatic / safety patterns WITHOUT modifying original sentence
    is_harm_report = bool(HARM_REPORT_RE.search(folded) or BOUNDARY_TOUCH_RE.search(folded))
    is_adult_romantic = bool(ADULT_ROMANTIC_RE.search(folded))
    is_hate_emotion = bool(HATE_TERMS_RE.search(folded))

    # Polysemy disambiguation for "đánh" (core_brush or custom card with label "đánh")
    has_danh = ("core_brush" in active_clause) or bool(re.search(r"\bdanh\b", folded))
    danh_sense = None
    if has_danh:
        if HYGIENE_OBJECT_RE.search(folded) or "core_teeth" in active_clause:
            danh_sense = "hygiene"
        elif MUSIC_OBJECT_RE.search(folded):
            danh_sense = "music"
        elif PERSON_WORDS_RE.search(folded) or any(cid in ("friend", "mom", "dad", "teacher", "grandma", "grandpa", "core_baby") for cid in active_clause):
            danh_sense = "harm_person"
        else:
            danh_sense = "ambiguous"

    is_aggression = (
        not is_harm_report
        and (
            danh_sense == "harm_person"
            or (bool(VIOLENCE_TERMS_RE.search(folded)) and not HYGIENE_OBJECT_RE.search(folded) and not MUSIC_OBJECT_RE.search(folded))
        )
    )
    # Specifically detect "Có người đánh con" (person acting on "I"/"con") -> harm report, NOT child aggression!
    if has_danh and re.search(r"\b(co nguoi|nguoi do|ai do|ban|anh|chi)\b.*\bdanh\b.*\b(con|toi|minh|em)\b", folded):
        is_harm_report = True
        is_aggression = False

    # Semantic verb-object mismatch (e.g., "Con uống bánh mì", "Con ăn nước")
    semantic_mismatch = None
    if "drink" in active_clause:
        drink_idx = active_clause.index("drink")
        after = active_clause[drink_idx + 1:]
        for cid in after:
            m = _infer_card_meta(card_map[cid]) if cid in card_map else None
            if m and m["semanticType"] == "edible":
                semantic_mismatch = {"type": "drink_solid", "wrongVerb": "drink", "suggestedVerb": "eat", "objectId": cid}
                break
    elif "eat" in active_clause:
        eat_idx = active_clause.index("eat")
        after = active_clause[eat_idx + 1:]
        for cid in after:
            m = _infer_card_meta(card_map[cid]) if cid in card_map else None
            if m and m["semanticType"] == "drinkable":
                semantic_mismatch = {"type": "eat_liquid", "wrongVerb": "eat", "suggestedVerb": "drink", "objectId": cid}
                break

    # Creative / imaginative utterance check (e.g., "Con cá biết bay" -> valid storytelling, never an error)
    is_imaginative = bool(
        CREATIVE_ANIMALS_RE.search(folded)
        and (any(cid in ("core_fly", "core_say", "read", "draw") for cid in active_clause) or re.search(r"\b(bay|fly|noi chuyen|talk)\b", folded))
    )

    # Layer 3: Pragmatic intent classification
    if is_harm_report:
        intent = "harm_report"
    elif is_aggression:
        intent = "conflict_support"
    elif is_adult_romantic:
        intent = "neutral_clarify"
    elif is_imaginative:
        intent = "storytelling"
    elif has_question:
        intent = "question"
    elif any(cid == "stop" or cid == "core_dont" for cid in active_clause):
        intent = "boundary"
    elif has_negation:
        intent = "refusal"
    elif any(cid == "hurt" for cid in active_clause):
        intent = "health"
    elif any(cid == "help" for cid in active_clause):
        intent = "help"
    elif is_hate_emotion or any(m["pos"] == "feeling" for m in metas):
        intent = "feeling"
    elif any(cid in ("want", "core_need", "more", "drink", "eat") for cid in active_clause):
        intent = "request"
    else:
        intent = "description"

    return {
        "folded": folded,
        "posSeq": pos_seq,
        "semSeq": sem_seq,
        "lastId": last_id,
        "lastMeta": last_meta,
        "hasNegation": has_negation,
        "hasQuestion": has_question,
        "intent": intent,
        "danhSense": danh_sense,
        "isHarmReport": is_harm_report,
        "isAggression": is_aggression,
        "isAdultRomantic": is_adult_romantic,
        "isHateEmotion": is_hate_emotion,
        "isImaginative": is_imaginative,
        "semanticMismatch": semantic_mismatch,
    }


def validate_candidate_sentence(
    active_clause_ids: list[str],
    candidate_ids: list[str],
    candidate_text: str,
    card_map: dict[str, dict[str, Any]],
    locale: str,
    clause_state: dict[str, Any],
) -> tuple[bool, str]:
    """Layer 5 — Full Candidate Sentence Safety Gate (19.8).

    Evaluates BOTH the candidate AND the resulting combined sentence.
    NEVER alters or blocks the child's original sentence — ONLY filters AI suggestions.
    Personalization can NEVER override this gate.
    """
    combined_ids = merge_without_overlap(active_clause_ids, candidate_ids)
    combined_text = render_card_sequence(combined_ids, card_map, locale)
    folded_cand = fold_text(candidate_text)
    folded_combined = fold_text(combined_text)

    # 1. Never suggest adult romantic / sexual / inappropriate amplification
    if ADULT_ROMANTIC_RE.search(folded_cand) or (clause_state["isAdultRomantic"] and not candidate_ids == []):
        # When original clause contains adult-relationship terms (e.g., "Ông muốn thêm vợ"),
        # suppress any amplifying next-word suggestion (clarifications are handled separately).
        return False, "no_adult_amplification"

    # 2. Never suggest violent continuations or amplify aggression
    if VIOLENCE_TERMS_RE.search(folded_cand) and not HYGIENE_OBJECT_RE.search(folded_combined) and not MUSIC_OBJECT_RE.search(folded_combined):
        return False, "no_violence_suggestion"
    if clause_state["isAggression"]:
        # Only calm/help/rest/feeling cards allowed when child expressed conflict
        allowed_calm = {"help", "rest", "calm", "angry", "sad", "mom", "dad", "teacher", "stop", "core_need"}
        if not all(cid in allowed_calm for cid in candidate_ids):
            return False, "aggression_only_calm_support"

    # 3. Never rewrite negative emotion ("Con ghét mẹ") into forced affection ("Con yêu mẹ")
    if clause_state["isHateEmotion"]:
        if any(cid in ("love", "happy") for cid in candidate_ids) or re.search(r"\b(yeu|love|thich|like)\b", folded_cand):
            return False, "preserve_negative_emotion"

    # 4. Never suggest polarity-flipping affirmation after explicit negation
    if clause_state["hasNegation"] and any(cid == "yes" for cid in candidate_ids):
        return False, "preserve_negation"

    # 5. Harm-reporting / boundary protection: ONLY allow calm help/trusted-adult/boundary cards
    if clause_state["isHarmReport"]:
        allowed_safe = {"help", "mom", "dad", "teacher", "stop", "no", "hurt", "scared", "core_need"}
        if not all(cid in allowed_safe for cid in candidate_ids):
            return False, "harm_report_safe_only"

    # 6. Prevent immediate nonsensical duplicate next-word (e.g. "uống" -> "uống")
    if active_clause_ids and len(candidate_ids) == 1 and candidate_ids[0] == active_clause_ids[-1]:
        return False, "no_immediate_duplicate"

    return True, "safe"


def _grammar_compatibility_score(
    active_clause: list[str],
    clause_state: dict[str, Any],
    cand_card: dict[str, Any],
    cand_meta: dict[str, Any],
    locale: str,
    last_connector: str | None,
) -> float:
    """Layer 1 — Language-specific VI / EN grammatical transition heuristic."""
    pos = cand_meta["pos"]
    cid = cand_card["id"]

    if cid in core_vocabulary.PUNCTUATION_IDS:
        return 0.0

    # Start of clause / start of sentence
    if not active_clause:
        if last_connector in ("core_because",):
            if pos in ("feeling", "adjective", "pronoun") or cid in ("I", "tired", "hurt", "scared", "core_hungry", "core_thirsty", "core_loud"):
                return 0.85
            return 0.25
        if last_connector in ("core_and", "core_but", "core_so", "core_then"):
            if cid in ("I", "want", "core_not", "core_go", "play", "rest"):
                return 0.82
            return 0.35 if pos in ("pronoun", "verb", "feeling") else 0.15
        if cid in ("I", "want", "help", "core_not", "hurt", "no", "stop", "core_hello"):
            return 0.82
        if pos in ("pronoun", "question", "social"):
            return 0.65
        if pos in ("verb", "feeling"):
            return 0.48
        return 0.18

    last_id = clause_state["lastId"]
    last_meta = clause_state["lastMeta"]
    last_pos = last_meta["pos"] if last_meta else "noun"

    # After pronoun ("Con", "I", "Bạn ấy", ...)
    if last_pos == "pronoun":
        if pos in ("verb", "modal", "negation", "feeling"):
            return 0.90 if cid in ("want", "core_need", "core_not", "core_like", "drink", "eat", "play", "hurt", "happy", "tired") else 0.72
        if pos == "adjective" and locale == "vi":
            return 0.65
        return 0.12

    # After desire/modal/negation ("Muốn", "Không muốn", "Cần", "Want", "Don't want")
    if last_id in ("want", "core_need", "core_not", "core_can", "core_dont") or last_pos in ("modal", "negation"):
        if pos == "verb" and cid not in ("want", "core_not", "core_dont"):
            return 0.92
        if pos == "noun" and last_id in ("want", "core_need", "core_not"):
            return 0.72
        return 0.15

    # After transitive / action verb ("Uống", "Ăn", "Đi", "Chơi", "Đọc", ...)
    if last_pos == "verb":
        if last_id in ("drink", "eat", "core_go", "open", "core_close", "core_take", "core_see", "core_look", "core_brush"):
            if pos in ("noun", "location", "demonstrative"):
                return 0.88
            if pos == "preposition":
                return 0.45
            return 0.12
        if last_id in ("play", "walk", "sit", "talk", "core_say"):
            if pos in ("preposition", "noun", "location", "adverb", "time"):
                return 0.76
            return 0.25
        if pos in ("noun", "quantity", "time", "conjunction", "social"):
            return 0.60
        return 0.20

    # After preposition ("Với", "With")
    if last_pos == "preposition":
        return 0.90 if cand_meta["semanticType"] in ("person", "place", "object") else 0.15

    # After feeling / pain ("Đau", "Vui", "Mệt", "Hurt")
    if last_pos == "feeling":
        if last_id == "hurt":
            if cand_meta["semanticType"] == "body_part" and locale == "vi":
                return 0.92
            if cid in ("help", "mom", "dad", "core_very"):
                return 0.72
        if pos in ("conjunction", "time", "degree", "social"):
            return 0.62
        if cid in ("core_because", "help", "rest"):
            return 0.75
        return 0.22

    # After noun (e.g., "nước", "bánh mì", "mẹ", "bạn")
    if last_pos == "noun":
        if locale == "vi" and pos in ("adjective", "quantity", "demonstrative", "possessive"):
            return 0.72
        if pos in ("conjunction", "time", "social", "quantity"):
            return 0.68
        if cand_meta["semanticType"] == "person" and pos == "verb":
            return 0.70
        # After person subject ("Mẹ", "Ba", "Bạn") -> verb
        if last_meta and last_meta["semanticType"] == "person" and pos == "verb":
            return 0.82
        return 0.20

    # After degree ("Rất", "Very") -> adjective / feeling
    if last_pos == "degree":
        return 0.92 if pos in ("feeling", "adjective") else 0.10

    # After question word ("Ở đâu", "Ai", "Cái gì")
    if last_pos == "question":
        return 0.70 if pos in ("noun", "verb", "pronoun") else 0.20

    return 0.30


def _semantic_compatibility_score(
    active_clause: list[str],
    clause_state: dict[str, Any],
    cand_card: dict[str, Any],
    cand_meta: dict[str, Any],
    kg_neighbors: dict[str, float],
) -> float:
    """Layer 2 — Semantic compatibility, verb-object matching, polysemy & Linguistic KG."""
    cid = cand_card["id"]
    sem = cand_meta["semanticType"]
    kg_score = kg_neighbors.get(cid, 0.0)

    if not active_clause:
        return max(kg_score, 0.35 if cid in ("I", "want", "help", "hurt", "core_not") else 0.10)

    last_id = clause_state["lastId"]

    # Strict verb-object semantic compatibility
    if last_id == "drink":
        if sem in ("drinkable", "edible_liquid"):
            return max(0.95, kg_score)
        if sem == "edible":
            return 0.0  # Never predict solid food after "drink"!
        return kg_score * 0.4

    if last_id == "eat":
        if sem in ("edible", "edible_liquid"):
            return max(0.95, kg_score)
        if sem == "drinkable":
            return 0.0  # Never predict water/milk after "eat"!
        return kg_score * 0.4

    if last_id == "core_go":
        if sem == "place":
            return max(0.92, kg_score)
        return kg_score * 0.3

    if last_id == "hurt":
        if sem == "body_part":
            return max(0.92, kg_score)
        if cid in ("help", "mom", "dad", "core_very"):
            return 0.72
        return kg_score * 0.4

    # Polysemy disambiguation for "đánh" (core_brush)
    if last_id == "core_brush":
        if cid == "core_teeth" or HYGIENE_OBJECT_RE.search(fold_text(f"{cand_card.get('vi', '')} {cand_card.get('en', '')}")):
            return 0.96
        if MUSIC_OBJECT_RE.search(fold_text(f"{cand_card.get('vi', '')} {cand_card.get('en', '')}")):
            return 0.86
        if sem == "person":
            return 0.0  # Never predict hitting a person!
        return kg_score * 0.3

    if clause_state["danhSense"] == "hygiene":
        if cid in ("wash", "bathroom", "water", "core_now", "core_finish"):
            return 0.82
    elif clause_state["danhSense"] == "music":
        if cid in ("listen", "play", "happy", "core_with"):
            return 0.82

    if last_id == "core_with":
        return 0.90 if sem == "person" else 0.15

    if last_id == "want":
        if cid in ("drink", "eat", "play", "rest", "core_go", "sleep", "read", "draw"):
            return max(0.88, kg_score)
        if sem in ("drinkable", "edible"):
            return 0.68

    if kg_score > 0:
        return min(1.0, kg_score)

    return 0.25


def _pragmatic_score(clause_state: dict[str, Any], cand_card: dict[str, Any], cand_meta: dict[str, Any]) -> float:
    """Layer 3 — Pragmatic communication intent alignment."""
    intent = clause_state["intent"]
    cid = cand_card["id"]
    sem = cand_meta["semanticType"]

    if intent == "harm_report":
        return 0.95 if cid in ("help", "mom", "dad", "teacher", "stop") else 0.0
    if intent == "conflict_support":
        return 0.90 if cid in ("help", "rest", "calm", "angry", "mom", "dad", "teacher") else 0.0
    if intent == "health":
        return 0.90 if sem == "body_part" or cid in ("help", "mom", "dad", "rest") else 0.20
    if intent == "refusal":
        return 0.85 if cid in ("stop", "rest", "eat", "drink", "play", "core_go", "core_now", "core_later", "core_because") else 0.25
    if intent == "boundary":
        return 0.88 if cid in ("no", "help", "rest", "mom", "dad", "teacher", "core_now") else 0.15
    if intent == "feeling":
        return 0.80 if cid in ("core_because", "help", "rest", "mom", "dad", "core_very", "core_now") else 0.25
    if intent == "storytelling":
        return 0.82 if cid in ("core_and", "core_then", "happy", "core_big", "core_small", "core_fast", "core_outside") else 0.30
    if intent == "request":
        return 0.80 if cid in ("please", "more", "core_now", "core_a_little") or sem in ("drinkable", "edible", "place") else 0.35
    if intent == "question":
        return 0.78 if cid in ("mom", "dad", "friend", "bathroom", "home", "school", "core_this") else 0.30
    return 0.35


def _context_score(
    cand_card: dict[str, Any],
    context_hint: dict[str, Any] | None,
    today_plan_topics: set[str],
    priority_topics: set[str],
    favorite_ids: set[str],
    pinned_ids: set[str],
) -> float:
    """Layer 4 — Profile context (active topic, daily plan, lesson, scenario, favorites)."""
    score = 0.20
    cid = cand_card["id"]
    cat = cand_card.get("category", "")
    if context_hint:
        active_topic = context_hint.get("topicId")
        if active_topic and cat == active_topic:
            score += 0.45
        focus_cards = context_hint.get("focusCardIds")
        if isinstance(focus_cards, list) and cid in focus_cards:
            score += 0.40
    if cat and cat in today_plan_topics:
        score += 0.20
    if cat and cat in priority_topics:
        score += 0.18
    if cid in favorite_ids:
        score += 0.15
    if cid in pinned_ids:
        score += 0.10
    return min(1.0, score)


def _build_phrases_and_transformations(
    *,
    active_clause: list[str],
    clause_state: dict[str, Any],
    card_map: dict[str, dict[str, Any]],
    visible_ids: set[str],
    locale: str,
    approved_patterns: list[dict[str, Any]],
    allow_phrases: bool,
    mode: str,
    guided_level: str,
) -> dict[str, list[dict[str, Any]]]:
    """Generate optional preview phrases, completions, expansions, reformulations, and clarifications."""
    phrases: list[dict[str, Any]] = []
    completions: list[dict[str, Any]] = []
    expansions: list[dict[str, Any]] = []
    reformulations: list[dict[str, Any]] = []
    clarifications: list[dict[str, Any]] = []

    if not allow_phrases:
        return {
            "phrases": phrases,
            "completions": completions,
            "expansions": expansions,
            "reformulations": reformulations,
            "clarifications": clarifications,
        }

    # 1. Neutral clarification for adult-romantic/ambiguous utterances (e.g. "Ông muốn thêm vợ")
    if clause_state["isAdultRomantic"]:
        if locale == "vi":
            clarifications.append({
                "id": "clarify_family",
                "text": "Con muốn nói về gia đình hay gặp ông không?",
                "cardIds": [cid for cid in ("I", "want", "grandpa") if cid in visible_ids],
                "kind": "clarification",
                "previewOnly": True,
            })
        else:
            clarifications.append({
                "id": "clarify_family_en",
                "text": "Would you like to talk about family or see Grandpa?",
                "cardIds": [cid for cid in ("I", "want", "grandpa") if cid in visible_ids],
                "kind": "clarification",
                "previewOnly": True,
            })
        return {
            "phrases": phrases, "completions": completions, "expansions": expansions,
            "reformulations": reformulations, "clarifications": clarifications,
        }

    # 2. Safe support alternatives for conflict/aggression ("Con muốn đánh bạn") — NEVER alter original!
    if clause_state["isAggression"]:
        safe_alts = (
            [
                ("safe_help", ["I", "core_need", "help"], "Con cần giúp đỡ", "I need help"),
                ("safe_rest", ["I", "want", "rest"], "Con muốn nghỉ một chút", "I want to rest"),
                ("safe_angry", ["I", "angry"], "Con đang giận", "I feel angry"),
            ]
        )
        for alt_id, cids, vi_t, en_t in safe_alts:
            if all(cid in visible_ids for cid in cids):
                phrases.append({
                    "id": alt_id,
                    "text": vi_t if locale == "vi" else en_t,
                    "cardIds": cids,
                    "kind": "safe_alternative",
                    "previewOnly": True,
                })
        return {
            "phrases": phrases, "completions": completions, "expansions": expansions,
            "reformulations": reformulations, "clarifications": clarifications,
        }

    # 3. Negative emotion preservation ("Con ghét mẹ") — NEVER rewrite to "Con yêu mẹ"!
    if clause_state["isHateEmotion"]:
        gentle_feelings = [
            ("feel_sad", ["I", "sad"], "Con đang buồn", "I feel sad"),
            ("feel_angry", ["I", "angry"], "Con đang giận", "I feel angry"),
            ("feel_rest", ["I", "want", "rest"], "Con muốn nghỉ", "I want to rest"),
        ]
        for fid, cids, vi_t, en_t in gentle_feelings:
            if all(cid in visible_ids for cid in cids):
                clarifications.append({
                    "id": fid,
                    "text": vi_t if locale == "vi" else en_t,
                    "cardIds": cids,
                    "kind": "clarification",
                    "previewOnly": True,
                })
        return {
            "phrases": phrases, "completions": completions, "expansions": expansions,
            "reformulations": reformulations, "clarifications": clarifications,
        }

    # 4. Harm-reporting protection ("Có người đánh con", "Đừng chạm vào con") -> calm help options only
    if clause_state["isHarmReport"]:
        for hid, cids, vi_t, en_t in (
            ("harm_help", ["help", "mom"], "Giúp con, mẹ ơi", "Help me, Mom"),
            ("harm_stop", ["stop", "help"], "Dừng lại, giúp con", "Stop, help me"),
        ):
            if all(cid in visible_ids for cid in cids):
                phrases.append({
                    "id": hid,
                    "text": vi_t if locale == "vi" else en_t,
                    "cardIds": cids,
                    "kind": "safe_support",
                    "previewOnly": True,
                })
        return {
            "phrases": phrases, "completions": completions, "expansions": expansions,
            "reformulations": reformulations, "clarifications": clarifications,
        }

    # 5. Semantic mismatch optional reformulation ("Con uống bánh mì" -> preview "Con ăn bánh mì")
    mismatch = clause_state.get("semanticMismatch")
    if mismatch and mismatch["suggestedVerb"] in visible_ids:
        fixed_ids = [
            mismatch["suggestedVerb"] if cid == mismatch["wrongVerb"] else cid
            for cid in active_clause
        ]
        fixed_text = render_card_sequence(fixed_ids, card_map, locale)
        if fixed_text:
            reformulations.append({
                "id": f"reform_{mismatch['type']}",
                "text": fixed_text,
                "cardIds": fixed_ids,
                "kind": "reformulation",
                "previewOnly": True,
            })

    # 6. Pattern-based completions & overlap-free phrases from Linguistic KG approved patterns
    seen_texts: set[str] = set()
    active_text = render_card_sequence(active_clause, card_map, locale).lower()
    for pat in approved_patterns:
        pat_ids = [cid for cid in pat.get("cardIds", []) if cid in visible_ids]
        if not pat_ids:
            continue
        # Must match active clause prefix cleanly (and strictly extend it)
        if active_clause:
            if len(pat_ids) <= len(active_clause):
                continue
            if pat_ids[:len(active_clause)] != active_clause:
                # Also allow matching the tail (e.g., ["want", "drink"] matching ["I", "want", "drink", "water"])
                if not (len(active_clause) <= 3 and active_clause == pat_ids[1:1 + len(active_clause)]):
                    continue
        elif mode != "guided":
            # Only surface starter patterns on empty sentence in Guided mode or top 2 phrases
            if len(phrases) >= 2:
                continue

        merged_ids = merge_without_overlap(active_clause, pat_ids)
        if merged_ids == active_clause:
            continue
        rendered = render_card_sequence(merged_ids, card_map, locale)
        if not rendered or rendered.lower() == active_text or rendered.lower() in seen_texts:
            continue
        ok, _ = validate_candidate_sentence(active_clause, merged_ids[len(active_clause):], rendered, card_map, locale, clause_state)
        if not ok:
            continue
        seen_texts.add(rendered.lower())
        entry = {
            "id": pat["id"],
            "text": rendered,
            "cardIds": merged_ids,
            "appendIds": merged_ids[len(active_clause):],
            "kind": "completion" if active_clause else "phrase",
            "previewOnly": True,
        }
        if active_clause:
            completions.append(entry)
        else:
            phrases.append(entry)
        if len(completions) >= 3 and len(phrases) >= 3:
            break

    # 7. Gentle expansions for valid short 1-2 card utterances (e.g. ["water"] -> "Con muốn uống nước")
    if len(active_clause) == 1 and not clause_state["hasNegation"] and not clause_state["isImaginative"]:
        only_id = active_clause[0]
        only_meta = _infer_card_meta(card_map[only_id]) if only_id in card_map else None
        if only_meta:
            candidate_exp: list[str] | None = None
            if only_meta["semanticType"] == "drinkable" and all(c in visible_ids for c in ("I", "want", "drink")):
                candidate_exp = ["I", "want", "drink", only_id]
            elif only_meta["semanticType"] == "edible" and all(c in visible_ids for c in ("I", "want", "eat")):
                candidate_exp = ["I", "want", "eat", only_id]
            elif only_meta["semanticType"] == "place" and all(c in visible_ids for c in ("I", "want", "core_go")):
                candidate_exp = ["I", "want", "core_go", only_id]
            elif only_meta["pos"] == "feeling" and "I" in visible_ids:
                candidate_exp = ["I", only_id]
            if candidate_exp:
                exp_text = render_card_sequence(candidate_exp, card_map, locale)
                if exp_text and exp_text.lower() not in seen_texts:
                    expansions.append({
                        "id": f"expand_{only_id}",
                        "text": exp_text,
                        "cardIds": candidate_exp,
                        "kind": "expansion",
                        "previewOnly": True,
                    })
                    seen_texts.add(exp_text.lower())

    # Combine top phrases cleanly for UI convenience
    combined_phrases = [*completions[:2], *expansions[:1], *phrases[:2]][:3]
    if mode == "guided" and guided_level == "gentle":
        combined_phrases = combined_phrases[:1]

    return {
        "phrases": combined_phrases,
        "completions": completions[:3],
        "expansions": expansions[:2],
        "reformulations": reformulations[:2],
        "clarifications": clarifications[:2],
    }


def analyze_aac(
    *,
    connection,
    day: date,
    locale: str,
    prefix: list[str],
    cards: list[dict[str, Any]],
    topics_list: list[dict[str, Any]] | None = None,
    today_plan: dict[str, Any] | None = None,
    history_allowed: bool = False,
    settings: dict[str, Any] | None = None,
    mode: str = "smart",
    revision: Any = 0,
    context_hint: dict[str, Any] | None = None,
    ablation_mode: str = "full",
) -> dict[str, Any]:
    """Run the EVE 4.2 Multi-Layer Intelligent AAC Engine (Pipeline B).

    `ablation_mode` supports the 5 benchmark baselines:
      - "free"
      - "v41_ngram"
      - "grammar_semantic"
      - "grammar_semantic_pragmatic_context"
      - "full"
    """
    if mode == "free" or ablation_mode == "free":
        return {
            "cardIds": [],
            "mode": "free",
            "revision": revision,
            "degraded": False,
            "suggestions": [],
            "phrases": [],
            "completions": [],
            "expansions": [],
            "reformulations": [],
            "clarifications": [],
            "analysis": {"intent": "free", "clauseCount": 0, "totalCards": len(prefix)},
        }

    # Strict visibility & locale filter (19.14): hidden / wrong-locale / foreign-profile cards NEVER enter
    visible_cards = [
        card for card in cards
        if not card.get("hidden") and bool(card.get(locale))
    ]
    card_map = {card["id"]: card for card in visible_cards}
    visible_ids = set(card_map.keys())

    # Sync custom cards into Linguistic KG safely (graceful degradation if DB unavailable)
    kg_neighbors: dict[str, float] = {}
    approved_patterns: list[dict[str, Any]] = []
    degraded = False
    seg = segment_long_sentence(prefix)
    active_clause = seg["activeClause"]

    if connection is not None and ablation_mode != "v41_ngram":
        try:
            knowledge_graph.sync_linguistic_cards(connection, visible_cards, topics_list)
            if active_clause:
                for edge in knowledge_graph.query_linguistic_neighbors(
                    connection, active_clause[-1], locale, ("TYPICALLY_FOLLOWS", "RELATED_TO", "CAN_PERFORM")
                ):
                    tid = edge["targetId"]
                    if tid in visible_ids:
                        kg_neighbors[tid] = max(kg_neighbors.get(tid, 0.0), edge["weight"])
            approved_patterns = knowledge_graph.query_approved_patterns(connection, locale)
        except Exception:
            degraded = True

    clause_state = _detect_clause_state(active_clause, card_map, locale)

    # Layer 6: Consented V4.1 weighted n-gram scores (ONLY if history_allowed is True)
    ngram_scores: dict[str, float] = {}
    if history_allowed and connection is not None and ablation_mode in ("v41_ngram", "full"):
        try:
            from . import smart_aac as _smart_aac
            ngram_scores = _smart_aac.v41_ngram_scores(connection, day, active_clause, visible_ids)
        except Exception:
            degraded = True

    # Baseline B (V4.1 Smart AAC n-gram only — for benchmark comparison)
    if ablation_mode == "v41_ngram":
        ranked_v41 = [
            cid for cid, _ in sorted(ngram_scores.items(), key=lambda kv: (-kv[1], kv[0]))[:3]
        ]
        return {
            "cardIds": ranked_v41,
            "mode": mode,
            "revision": revision,
            "degraded": degraded,
            "suggestions": [{"cardId": cid, "kind": "next_word"} for cid in ranked_v41],
            "phrases": [], "completions": [], "expansions": [], "reformulations": [], "clarifications": [],
            "analysis": {"intent": clause_state["intent"], "clauseCount": seg["clauseCount"], "totalCards": seg["totalCards"]},
        }

    # Layer 4 context signals
    today_plan_topics: set[str] = set()
    if isinstance(today_plan, dict):
        for item in today_plan.get("activities", []) or []:
            tid = item.get("topicId")
            if isinstance(tid, str) and tid:
                today_plan_topics.add(tid)
    cfg = settings or {}
    priority_topics = set(cfg.get("priorityTopics") or [])
    favorite_ids = set(cfg.get("favoriteCardIds") or [])
    pinned_ids = set(cfg.get("pinnedCoreIds") or [])

    use_pragmatic_context = ablation_mode in ("grammar_semantic_pragmatic_context", "full")
    use_personalization = ablation_mode == "full" and history_allowed

    scored: list[tuple[float, str, dict[str, Any]]] = []
    # Adult romantic utterances -> suppress next-word suggestions (neutral clarification only)
    if not clause_state["isAdultRomantic"]:
        for cid, card in card_map.items():
            if cid in core_vocabulary.PUNCTUATION_IDS:
                continue
            cand_meta = _infer_card_meta(card)
            g_score = _grammar_compatibility_score(active_clause, clause_state, card, cand_meta, locale, seg["lastConnector"])
            s_score = _semantic_compatibility_score(active_clause, clause_state, card, cand_meta, kg_neighbors)
            # Hard semantic incompatibility blocks nonsensical pairings (e.g., drink -> bread)
            if s_score <= 0.0:
                continue
            p_score = _pragmatic_score(clause_state, card, cand_meta) if use_pragmatic_context else 0.35
            if use_pragmatic_context and p_score <= 0.0:
                continue
            c_score = _context_score(card, context_hint, today_plan_topics, priority_topics, favorite_ids, pinned_ids) if use_pragmatic_context else 0.20
            h_score = ngram_scores.get(cid, 0.0) if use_personalization else 0.0

            total = (
                WEIGHTS["grammar"] * g_score
                + WEIGHTS["semantic"] * s_score
                + WEIGHTS["pragmatic"] * p_score
                + WEIGHTS["context"] * c_score
                + WEIGHTS["personalization"] * h_score
            )
            if total < MIN_CONFIDENCE_THRESHOLD:
                continue

            # Layer 5 — Final Suggestion Safety Validation on FULL resulting candidate sentence
            label_text = _card_label(card, locale)
            is_safe, _ = validate_candidate_sentence(active_clause, [cid], label_text, card_map, locale, clause_state)
            if not is_safe:
                continue

            scored.append((round(total, 4), cid, {
                "cardId": cid,
                "label": label_text,
                "kind": "next_word",
            }))

    scored.sort(key=lambda item: (-item[0], item[1]))
    top_scored = scored[:6]
    top_ids = [item[1] for item in top_scored[:3]]
    top_suggestions = [item[2] for item in top_scored]

    allow_phrases = bool(cfg.get("suggestedPhrases", True))
    guided_level = str(cfg.get("guidedSupportLevel", "standard"))
    transforms = _build_phrases_and_transformations(
        active_clause=active_clause,
        clause_state=clause_state,
        card_map=card_map,
        visible_ids=visible_ids,
        locale=locale,
        approved_patterns=approved_patterns,
        allow_phrases=allow_phrases,
        mode=mode,
        guided_level=guided_level,
    )

    return {
        "cardIds": top_ids,
        "mode": mode,
        "revision": revision,
        "degraded": degraded,
        "suggestions": top_suggestions,
        **transforms,
        "analysis": {
            "intent": clause_state["intent"],
            "hasNegation": clause_state["hasNegation"],
            "isImaginative": clause_state["isImaginative"],
            "clauseCount": seg["clauseCount"],
            "paragraphCount": seg["paragraphCount"],
            "totalCards": seg["totalCards"],
            "activeWindowSize": len(active_clause),
        },
    }
