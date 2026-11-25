"""Select the local Qwen assistant or the curated offline response set."""

from __future__ import annotations

import os

from .language_partner import Reply, reply_to
from .ollama_partner import OllamaModelMissing, OllamaUnavailable, reply_with_ollama

SAFEGUARD_INTENTS = frozenset({"help", "support", "choice"})


class AssistantConfigurationError(Exception):
    """The configured local assistant provider is invalid."""


def reply_for_child(text: str, language: str) -> tuple[Reply, str, str | None]:
    fallback = reply_to(text, language)
    provider_mode = os.environ.get("EVE_AI_PROVIDER", "auto").strip().lower()
    if provider_mode not in {"auto", "ollama", "rules"}:
        raise AssistantConfigurationError("EVE_AI_PROVIDER must be auto, ollama, or rules.")
    if provider_mode == "rules" or fallback.intent in SAFEGUARD_INTENTS:
        return fallback, "rules", None

    try:
        return reply_with_ollama(text, language), "qwen", None
    except (OllamaUnavailable, OllamaModelMissing) as exc:
        if provider_mode == "ollama":
            raise
        if isinstance(exc, OllamaModelMissing):
            notice = (
                "Chưa tìm thấy model Qwen trong Ollama; EVE đang dùng phản hồi dự phòng."
                if language == "vi"
                else "Qwen was not found in Ollama; EVE is using offline replies."
            )
        else:
            notice = (
                "Ollama chưa chạy; EVE đang dùng phản hồi dự phòng."
                if language == "vi"
                else "Ollama is not running; EVE is using offline replies."
            )
        return fallback, "rules", notice
