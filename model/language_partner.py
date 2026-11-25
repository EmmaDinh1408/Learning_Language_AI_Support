"""A small, deterministic bilingual conversation partner for child-led practice."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class Reply:
    text: str
    intent: str
    suggestions: tuple[str, ...]


REPLIES = {
    "vi": {
        "greeting": Reply("Chào con! Hôm nay con muốn làm gì?", "greeting", ("Con muốn chơi", "Con muốn nghỉ")),
        "happy": Reply("Con đang vui. Cảm ơn con đã chia sẻ!", "feeling", ("Con vui", "Con muốn chơi")),
        "sad": Reply("Mình ở đây với con. Con muốn nghỉ hay gọi người thân?", "support", ("Con buồn", "Con muốn nghỉ", "Gọi mẹ")),
        "help": Reply("Được chứ. Con có thể nhờ người lớn giúp nhé.", "help", ("Giúp con", "Gọi mẹ", "Gọi bố")),
        "play": Reply("Con muốn chơi. Con thích trò nào?", "request", ("Con muốn chơi", "Con muốn bóng")),
        "drink": Reply("Con muốn uống. Con muốn uống gì?", "request", ("Con muốn uống", "Con muốn sữa")),
        "eat": Reply("Con muốn ăn. Con muốn món nào?", "request", ("Con muốn ăn", "Con muốn táo")),
        "rest": Reply("Con muốn nghỉ. Mình nghỉ một chút nhé.", "request", ("Con muốn nghỉ", "Con mệt")),
        "no": Reply("Được, con có thể nói không. Con muốn chọn cách khác không?", "choice", ("Không", "Con muốn nghỉ")),
        "unknown": Reply("Mình đang lắng nghe. Con có thể chọn một điều con muốn nhé.", "open", ("Con muốn chơi", "Con muốn nghỉ", "Giúp con")),
    },
    "en": {
        "greeting": Reply("Hi! What would you like to do today?", "greeting", ("I want to play", "I want to rest")),
        "happy": Reply("You feel happy. Thanks for telling me!", "feeling", ("I feel happy", "I want to play")),
        "sad": Reply("I’m here with you. Would you like a rest or a trusted grown-up?", "support", ("I feel sad", "I want to rest", "Call my grown-up")),
        "help": Reply("Of course. You can ask a grown-up you trust for help.", "help", ("Help me", "Call my grown-up")),
        "play": Reply("You want to play. What would you like to play with?", "request", ("I want to play", "I want the ball")),
        "drink": Reply("You want a drink. What would you like?", "request", ("I want a drink", "I want milk")),
        "eat": Reply("You want to eat. What would you like?", "request", ("I want to eat", "I want an apple")),
        "rest": Reply("You want to rest. Let’s take a little break.", "request", ("I want to rest", "I feel tired")),
        "no": Reply("Okay, you can say no. Would you like another choice?", "choice", ("No", "I want to rest")),
        "unknown": Reply("I’m listening. You can choose something you would like.", "open", ("I want to play", "I want to rest", "Help me")),
    },
}
INTENT_PATTERNS = {
    "vi": (
        ("help", r"\b(giup|cuu|ho tro)\b"),
        ("sad", r"\b(buon|so|lo lang|dau|met qua)\b"),
        ("happy", r"\b(vui|hanh phuc|thich)\b"),
        ("no", r"\b(khong|khong muon|dung lai)\b"),
        ("drink", r"\b(uong|nuoc|sua)\b"),
        ("eat", r"\b(an|do an|tao|banh)\b"),
        ("play", r"\b(choi|bong|do choi)\b"),
        ("rest", r"\b(nghi|ngu|met)\b"),
        ("greeting", r"\b(chao|xin chao|hello)\b"),
    ),
    "en": (
        ("help", r"\b(help|hurt|unsafe|scared)\b"),
        ("sad", r"\b(sad|scared|afraid|worried|hurt)\b"),
        ("happy", r"\b(happy|glad|excited)\b"),
        ("no", r"\b(no|stop|dont|don't|do not)\b"),
        ("drink", r"\b(drink|thirsty|milk|water)\b"),
        ("eat", r"\b(eat|hungry|apple|cookie|food)\b"),
        ("play", r"\b(play|toy|ball|game)\b"),
        ("rest", r"\b(rest|sleep|tired|break)\b"),
        ("greeting", r"\b(hi|hello|hey)\b"),
    ),
}
SUPPORTED_LANGUAGES = frozenset(REPLIES.keys() & INTENT_PATTERNS.keys())


def _normalize(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in folded if not unicodedata.combining(char))


def _intent(text: str, language: str) -> str:
    normalized = _normalize(text)
    for intent, pattern in INTENT_PATTERNS[language]:
        if re.search(pattern, normalized):
            return intent
    return "unknown"


def reply_to(text: str, language: str) -> Reply:
    """Return one curated, child-friendly response without retaining the input."""
    if language not in SUPPORTED_LANGUAGES:
        raise ValueError(f"language must be one of {', '.join(sorted(SUPPORTED_LANGUAGES))}")
    if not isinstance(text, str) or not text.strip():
        raise ValueError("text must not be empty")

    return REPLIES[language][_intent(text[:1000], language)]
