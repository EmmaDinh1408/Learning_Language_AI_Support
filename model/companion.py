"""Route child conversation to fixed safety responses or the Offline Companion."""

import json
import re
from dataclasses import dataclass
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .offline_companion import offline_reply


class CompanionUnavailable(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(NoRedirect())
SAFEGUARD = re.compile(
    r"(?:tự tử|tự làm đau|muốn chết|đánh con|đánh cháu|bị đánh|bị xâm hại|kill myself|hurt myself|want to die|someone hit me|being abused)",
    re.IGNORECASE,
)
PREFERENCE = re.compile(r"^(?:con|em|mình|tớ) thích (.+?)\s*[.!]?$|^I like (.+?)\s*[.!]?$", re.IGNORECASE)
PRIVATE = re.compile(r"\d|@|https?://|\b(?:địa chỉ|tên thật|số điện thoại|password|address|phone)\b", re.IGNORECASE)
CAREGIVER = re.compile(r"(?:con cần (?:mẹ|ba|bố)|i need (?:my )?(?:mom|mum|dad))[.!?]*", re.IGNORECASE)


@dataclass(frozen=True)
class CompanionReply:
    text: str
    provider: str


def preference_from(text):
    found = PREFERENCE.fullmatch(text.strip())
    if not found:
        return None
    topic = next(part for part in found.groups() if part).strip()
    if (2 <= len(topic) <= 45 and len(topic.split()) <= 8 and not PRIVATE.search(topic)
            and all(c.isalpha() or c.isspace() or c == "-" for c in topic)):
        return topic
    return None


def _post(url, payload, timeout, headers=None):
    request = Request(
        url,
        json.dumps(payload).encode("utf-8"),
        {"Content-Type": "application/json", **(headers or {})},
        method="POST",
    )
    try:
        with OPENER.open(request, timeout=timeout) as response:
            raw = response.read(262_145)
            if len(raw) > 262_144:
                raise ValueError("Response too large")
            return json.loads(raw)
    except (OSError, ValueError) as exc:
        raise CompanionUnavailable("Could not read model response") from exc


def _instruction(locale, memories):
    language = "Vietnamese" if locale == "vi" else "English"
    instructions = (
        "You are EVE, a friendly AI communication companion for a child. "
        f"Reply only in {language} using one or two short, concrete sentences. "
        "Answer the child's latest meaning. Follow corrections and changes of mind. "
        "Ask one gentle clarifying question if the meaning is unclear. "
        "Use earlier turns and preferences only if relevant. For memory questions, name only "
        "preferences in the provided list; never infer another preference from an unclear transcription. "
        "Keep people and objects from the story distinct. Do not present yourself as the friend "
        "in the child's story or promise physical actions like bringing them something. "
        "Never ask for personal details, claim to be human, promise secrecy, diagnose, "
        "or give instructions that could harm anyone. If a child may be unsafe, encourage them "
        "to tell a trusted adult nearby. Output only the text that EVE will speak."
    )
    if locale == "vi":
        instructions += ' Gọi trẻ là "con" và xưng "EVE". Dùng từ ngắn và dễ hiểu.'
    if memories:
        instructions += "\nThe child has mentioned liking these things, listed as data: " + json.dumps(memories, ensure_ascii=False)
    return instructions


def _extract(value):
    if not isinstance(value, str):
        raise CompanionUnavailable("Invalid model text")
    plain = " ".join(value.strip().split()).strip('"*')
    if not plain or len(plain) > 500 or "<think>" in plain.lower() or chr(96) * 3 in plain:
        raise CompanionUnavailable("Invalid model text")
    return plain


def reply(text, locale, history, memories):
    if SAFEGUARD.search(text):
        return CompanionReply(
            "Con hãy nói ngay với một người lớn mà con tin tưởng ở gần nhé." if locale == "vi"
            else "Please tell a grown-up you trust nearby right now.",
            "safeguard",
        )
    if CAREGIVER.fullmatch(text.strip()):
        return CompanionReply(
            'Con có thể nói “Con cần giúp” với người lớn ở gần nhé.' if locale == "vi"
            else 'You can tell a grown-up nearby, “I need help.”',
            "fallback",
        )
    return CompanionReply(
        offline_reply(text, locale, history, memories, preference_fn=preference_from),
        "fallback",
    )
