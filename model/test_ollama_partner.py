import io
import json
import os
import unittest
import urllib.error
from unittest.mock import patch

from model.local_assistant import AssistantConfigurationError, reply_for_child
from model.ollama_partner import (
    OllamaModelMissing,
    OllamaResponseError,
    OllamaUnavailable,
    reply_with_ollama,
)


class FakeResponse:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def read(self):
        return self.payload


class OllamaPartnerTests(unittest.TestCase):
    def test_sends_one_local_turn_and_validates_structured_reply(self):
        payload = {
            "message": {
                "content": json.dumps(
                    {"text": "Con muốn chơi cùng ai?", "suggestions": ["Con muốn chơi", "Con muốn nghỉ"]}
                )
            }
        }
        with patch("model.ollama_partner.urllib.request.urlopen", return_value=FakeResponse(payload)) as urlopen:
            with patch.dict(os.environ, {"EVE_OLLAMA_MODEL": "qwen3.5:2b"}):
                reply = reply_with_ollama("Con muốn chơi", "vi")

        request = urlopen.call_args.args[0]
        request_payload = json.loads(request.data)
        self.assertEqual(request.full_url, "http://127.0.0.1:11434/api/chat")
        self.assertEqual(request_payload["model"], "qwen3.5:2b")
        self.assertFalse(request_payload["stream"])
        self.assertEqual(len(request_payload["messages"]), 2)
        self.assertEqual(request_payload["messages"][1]["content"], "Con muốn chơi")
        self.assertEqual(reply.text, "Con muốn chơi cùng ai?")
        self.assertEqual(reply.intent, "conversation")

    def test_missing_model_and_unavailable_runtime_are_distinguished(self):
        missing_model = urllib.error.HTTPError(
            "http://127.0.0.1:11434/api/chat", 404, "not found", None, io.BytesIO()
        )
        with patch("model.ollama_partner.urllib.request.urlopen", side_effect=missing_model):
            with self.assertRaises(OllamaModelMissing):
                reply_with_ollama("Hello", "en")

        with patch(
            "model.ollama_partner.urllib.request.urlopen",
            side_effect=urllib.error.URLError("connection refused"),
        ):
            with self.assertRaises(OllamaUnavailable):
                reply_with_ollama("Hello", "en")

    def test_invalid_model_output_is_rejected(self):
        payload = {"message": {"content": '{"text": "", "suggestions": []}'}}
        with patch("model.ollama_partner.urllib.request.urlopen", return_value=FakeResponse(payload)):
            with self.assertRaises(OllamaResponseError):
                reply_with_ollama("Hello", "en")

    def test_auto_mode_uses_explicit_offline_fallback_when_ollama_is_missing(self):
        with patch.dict(os.environ, {"EVE_AI_PROVIDER": "auto"}):
            with patch("model.local_assistant.reply_with_ollama", side_effect=OllamaUnavailable):
                reply, provider, notice = reply_for_child("I want to play", "en")

        self.assertEqual(provider, "rules")
        self.assertEqual(reply.intent, "request")
        self.assertIn("Ollama is not running", notice)

    def test_explicit_ollama_mode_does_not_hide_runtime_failures(self):
        with patch.dict(os.environ, {"EVE_AI_PROVIDER": "ollama"}):
            with patch("model.local_assistant.reply_with_ollama", side_effect=OllamaUnavailable):
                with self.assertRaises(OllamaUnavailable):
                    reply_for_child("I want to play", "en")

    def test_safeguard_turns_stay_with_curated_responses(self):
        with patch.dict(os.environ, {"EVE_AI_PROVIDER": "auto"}):
            with patch("model.local_assistant.reply_with_ollama") as ollama:
                for phrase, expected_intent in (
                    ("I feel sad", "support"),
                    ("Help me", "help"),
                    ("No", "choice"),
                ):
                    with self.subTest(phrase=phrase):
                        reply, provider, notice = reply_for_child(phrase, "en")
                        self.assertEqual(reply.intent, expected_intent)
                        self.assertEqual(provider, "rules")
                        self.assertIsNone(notice)

        ollama.assert_not_called()

    def test_invalid_provider_configuration_is_reported(self):
        with patch.dict(os.environ, {"EVE_AI_PROVIDER": "remote"}):
            with self.assertRaises(AssistantConfigurationError):
                reply_for_child("Hello", "en")

if __name__ == "__main__":
    unittest.main()
