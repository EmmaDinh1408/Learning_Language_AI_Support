"""Contextual voice replies from a local model or an opted-in online model."""

import json
import os
import re
from dataclasses import dataclass
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .language_partner import reply_to
from .ollama_partner import DEFAULT_MODEL


class CompanionUnavailable(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(NoRedirect())
SAFEGUARD = re.compile(r"(?:tự tử|tự làm đau|muốn chết|đánh con|đánh cháu|bị đánh|bị xâm hại|kill myself|hurt myself|want to die|someone hit me|being abused)", re.IGNORECASE)
PREFERENCE = re.compile(r"^(?:con|em|mình|tớ) thích (.+?)\s*[.!]?$|^I like (.+?)\s*[.!]?$", re.IGNORECASE)
PRIVATE = re.compile(r"\d|@|https?://|\b(?:địa chỉ|tên thật|số điện thoại|password|address|phone)\b", re.IGNORECASE)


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
    request = Request(url, json.dumps(payload).encode("utf-8"),
                      {"Content-Type": "application/json", **(headers or {})}, method="POST")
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


def _local(messages):
    endpoint = os.getenv("EVE_LOCAL_CHAT_URL", "http://127.0.0.1:11434/api/chat")
    parsed = urlparse(endpoint)
    if (parsed.scheme != "http" or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}
            or parsed.username or parsed.password or parsed.query or parsed.fragment):
        raise CompanionUnavailable("Local chat URL must be loopback")
    model = os.getenv("EVE_LOCAL_CHAT_MODEL", os.getenv("EVE_OLLAMA_MODEL", DEFAULT_MODEL))
    try:
        if parsed.path == "/api/chat":
            result = _post(endpoint, {"model": model, "messages": messages, "stream": False, "think": False,
                                      "options": {"temperature": 0.25, "num_ctx": 3072, "num_predict": 128}}, 35)
            value = result["message"]["content"]
        elif parsed.path == "/v1/chat/completions":
            result = _post(endpoint, {"model": model, "messages": messages, "stream": False,
                                      "temperature": 0.25, "max_tokens": 128,
                                      "chat_template_kwargs": {"enable_thinking": False}}, 35)
            value = result["choices"][0]["message"]["content"]
        else:
            raise CompanionUnavailable("Unsupported local chat path")
        return CompanionReply(_extract(value), "local")
    except (KeyError, IndexError, TypeError) as exc:
        raise CompanionUnavailable("Invalid local model response") from exc


def online_configured():
    return bool(os.getenv("EVE_GEMINI_API_KEY") and re.fullmatch(r"[a-zA-Z0-9.-]+", os.getenv("EVE_ONLINE_MODEL", "")))


def _online(instruction, history, text):
    model = os.environ["EVE_ONLINE_MODEL"]
    contents = [{"role": "model" if item["role"] == "assistant" else "user",
                 "parts": [{"text": item["content"]}]} for item in history]
    contents.append({"role": "user", "parts": [{"text": text}]})
    try:
        response = _post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", {
            "systemInstruction": {"parts": [{"text": instruction}]}, "contents": contents,
            "generationConfig": {"temperature": 0.4, "maxOutputTokens": 160},
        }, 12, {"x-goog-api-key": os.environ["EVE_GEMINI_API_KEY"]})
        parts = response["candidates"][0]["content"]["parts"]
        value = " ".join(part["text"] for part in parts if "text" in part and not part.get("thought"))
        return CompanionReply(_extract(value), "gemini")
    except (KeyError, IndexError, TypeError) as exc:
        raise CompanionUnavailable("Invalid Gemini response") from exc


def reply(text, locale, history, memories, allow_online=False, gateway=None):
    if SAFEGUARD.search(text):
        return CompanionReply(
            "Con hãy nói ngay với một người lớn mà con tin tưởng ở gần nhé." if locale == "vi"
            else "Please tell a grown-up you trust nearby right now.", "safeguard"
        )
    instruction = _instruction(locale, memories)
    if allow_online and online_configured():
        try:
            return _online(instruction, history, text)
        except CompanionUnavailable:
            pass
    if allow_online and gateway is not None:
        try:
            return CompanionReply(_extract(gateway(text, locale, history, memories)), "gemini")
        except CompanionUnavailable:
            pass
    try:
        return _local([{"role": "system", "content": instruction}, *history, {"role": "user", "content": text}])
    except CompanionUnavailable:
        return CompanionReply(reply_to(text, locale).text, "fallback")
