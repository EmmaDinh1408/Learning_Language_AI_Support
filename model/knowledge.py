"""Retrieve curated bilingual answers with conservative, traceable phrase matching."""

import json
import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class KnowledgeAnswer:
    entry_id: str
    intent: str
    text: str
    source: str
    cards: tuple[str, ...]


def _tokens(text):
    return tuple(re.findall(r"[^\W_]+", unicodedata.normalize("NFC", text.casefold())))


_POLITE_PREFIXES = {"vi": (("eve", "ơi"), ("cho", "con", "hỏi")), "en": (("eve",), ("please",))}
_POLITE_SUFFIXES = {"vi": (("ạ",), ("nhỉ",), ("vậy",), ("eve", "ơi")), "en": (("please",),)}


def _question(text, locale):
    words = _tokens(text)
    for prefix in _POLITE_PREFIXES[locale]:
        if words[:len(prefix)] == prefix:
            words = words[len(prefix):]
    # Remove only conventional trailing discourse particles. Keep negation and content words.
    while words:
        suffix = next((ending for ending in _POLITE_SUFFIXES[locale] if words[-len(ending):] == ending), None)
        if suffix is None:
            break
        words = words[:-len(suffix)]
    return words


def _index(entries):
    phrases = {"vi": {}, "en": {}}
    for entry in entries:
        if entry["review_status"] != "approved":
            continue
        for locale in phrases:
            for phrase in entry["questions"][locale]:
                key = _question(phrase, locale)
                if not key or key in phrases[locale]:
                    raise ValueError(f"Empty or duplicate knowledge question: {phrase}")
                phrases[locale][key] = KnowledgeAnswer(entry["id"], entry["intent"], entry["answers"][locale],
                                                        entry["source"], tuple(entry["related_cards"]))
    return phrases


CATALOG = json.loads(Path(__file__).with_name("knowledge.json").read_text(encoding="utf-8"))
INDEX = _index(CATALOG["entries"])
_FACT_INTENTS = {"animal_fact", "animal_habitat", "animal_sound", "food_fact", "object_use",
                 "shape_fact", "colour_fact", "number_sequence", "simple_count", "nature_fact"}
_QUESTION_WORDS = {"vi": {"đâu", "sao", "gì", "mấy", "nào"}, "en": {"what", "where", "why", "how", "which"}}
_BLOCK_FUZZY = {"vi": {"không", "chẳng", "chưa"}, "en": {"no", "not", "never", "n", "t"}}


def _search_index(phrases):
    facts = [(set(tokens), answer) for tokens, answer in phrases.items() if answer.intent in _FACT_INTENTS]
    frequency = Counter(token for terms, _ in facts for token in terms)
    weights = {token: 1 + math.log((1 + len(facts)) / (1 + count)) for token, count in frequency.items()}
    return facts, weights


SEARCH = {locale: _search_index(phrases) for locale, phrases in INDEX.items()}


def retrieve(text, locale):
    """Return an approved answer for an explicit known phrasing, otherwise abstain."""
    phrases = INDEX.get(locale)
    if not phrases or len(text) > 500:
        return None
    question = _question(text, locale)
    exact = phrases.get(question)
    if exact:
        return exact
    query = set(question)
    facts, weights = SEARCH[locale]
    if (len(query) < 4 or not query & _QUESTION_WORDS[locale]
            or query & _BLOCK_FUZZY[locale] or query - weights.keys()):
        return None
    query_norm = math.sqrt(sum(weights[token] ** 2 for token in query))
    candidates = {}
    for terms, answer in facts:
        # An extra substantive term can change the meaning of a child's question.
        if query - terms or len(terms - query) > 1:
            continue
        norm = math.sqrt(sum(weights[token] ** 2 for token in terms))
        score = query_norm / norm
        if score > candidates.get(answer, 0):
            candidates[answer] = score
    ranked = sorted(candidates.items(), key=lambda item: item[1], reverse=True)
    if (ranked and ranked[0][1] >= 0.88
            and (len(ranked) == 1 or ranked[0][1] - ranked[1][1] >= 0.08)):
        return ranked[0][0]
    return None
