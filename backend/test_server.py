import io
import http.cookiejar
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import uuid
import wave
from pathlib import Path
from unittest.mock import patch

from backend.server import Database, EveHandler, EveServer
from model.ollama_partner import OllamaModelMissing
from model.speech_recognition import SpeechRuntimeUnavailable
from model.speech_synthesis import SpeechSynthesisRuntimeUnavailable


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        database = Database(Path(cls.temp_dir.name) / "eve-test.sqlite3")
        cls.server = EveServer(("127.0.0.1", 0), EveHandler, database)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = "http://127.0.0.1:{}".format(cls.server.server_address[1])

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=3)
        cls.temp_dir.cleanup()

    def setUp(self):
        self.provider_mode = patch.dict("os.environ", {"EVE_AI_PROVIDER": "rules"})
        self.provider_mode.start()
        self.cookies = http.cookiejar.CookieJar()
        self.client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookies))
        request = self.request(
            "/api/auth/register",
            {
                "name": "Parent",
                "email": "{}@example.test".format(uuid.uuid4().hex),
                "password": "safe-password-123",
                "childName": "Bo",
            },
        )
        self.assertEqual(request[0], 201)

    def tearDown(self):
        self.provider_mode.stop()

    def request(self, path, body=None, method=None):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(
            self.base_url + path,
            data=data,
            headers={"Content-Type": "application/json"} if data is not None else {},
            method=method,
        )
        try:
            response = self.client.open(request, timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        return response.status, json.loads(response.read().decode())

    def request_audio(self, audio, language="vi", content_type="audio/wav"):
        request = urllib.request.Request(
            self.base_url + "/api/speech/transcribe",
            data=audio,
            headers={"Content-Type": content_type, "X-Speech-Language": language},
            method="POST",
        )
        try:
            response = self.client.open(request, timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        return response.status, json.loads(response.read().decode())

    def request_synthesis(self, body):
        data = json.dumps(body).encode()
        request = urllib.request.Request(
            self.base_url + "/api/speech/synthesize",
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            response = self.client.open(request, timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        return response.status, response.headers, response.read()

    @staticmethod
    def short_wav():
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(16_000)
            wav.writeframes(b"\0\0" * 8_000)
        return buffer.getvalue()

    def test_bilingual_assistant_and_non_persistent_message_text(self):
        status, reply = self.request(
            "/api/assistant/reply",
            {"text": "Con muốn chơi", "language": "vi"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(reply["intent"], "request")
        self.assertTrue(reply["suggestions"])
        self.assertEqual(reply["provider"], "rules")
        self.assertIsNone(reply["notice"])
        self.assertNotIn("Con muốn chơi", json.dumps(reply))
        with EveHandler.database.connect() as connection:
            event = connection.execute("SELECT * FROM events ORDER BY id DESC LIMIT 1").fetchone()
        self.assertEqual(set(event.keys()), {"id", "user_id", "kind", "created_at"})
        status, progress = self.request("/api/progress")
        self.assertEqual(status, 200)
        self.assertEqual(progress["conversations"], 1)

    def test_auto_assistant_reports_offline_fallback_when_qwen_is_missing(self):
        with patch.dict("os.environ", {"EVE_AI_PROVIDER": "auto"}):
            with patch("model.local_assistant.reply_with_ollama", side_effect=OllamaModelMissing):
                status, reply = self.request(
                    "/api/assistant/reply",
                    {"text": "I want to play", "language": "en"},
                )

        self.assertEqual(status, 200)
        self.assertEqual(reply["provider"], "rules")
        self.assertIn("Qwen was not found", reply["notice"])

    def test_speech_audio_is_sent_only_to_local_transcriber_and_not_persisted(self):
        audio = self.short_wav()
        with patch("backend.server.transcribe_wav", return_value="Con muốn chơi") as transcribe:
            status, result = self.request_audio(audio)

        self.assertEqual(status, 200)
        self.assertEqual(result, {"text": "Con muốn chơi"})
        transcribe.assert_called_once_with(audio, "vi")
        with EveHandler.database.connect() as connection:
            events = connection.execute(
                "SELECT COUNT(*) FROM events WHERE user_id = ?", (self.request("/api/auth/session")[1]["user"]["id"],)
            ).fetchone()[0]
        self.assertEqual(events, 0)

    def test_speech_endpoint_rejects_bad_content_type_language_and_unavailable_runtime(self):
        audio = self.short_wav()
        self.assertEqual(self.request_audio(audio, content_type="application/json")[0], 415)
        self.assertEqual(self.request_audio(audio, language="fr")[0], 400)

        with patch(
            "backend.server.transcribe_wav",
            side_effect=SpeechRuntimeUnavailable("Vosk is not installed"),
        ):
            status, error = self.request_audio(audio)
        self.assertEqual(status, 503)
        self.assertIn("chưa được cài đặt", error["error"].lower())

    def test_vietnamese_synthesis_returns_uncached_local_wav(self):
        phrase = "Con muốn uống sữa"
        audio = self.short_wav()
        with patch("backend.server.synthesize_vietnamese", return_value=audio) as synthesize:
            status, headers, body = self.request_synthesis({"text": phrase})

        self.assertEqual(status, 200)
        self.assertEqual(headers.get_content_type(), "audio/wav")
        self.assertEqual(body, audio)
        synthesize.assert_called_once_with(phrase)
        with EveHandler.database.connect() as connection:
            events = connection.execute(
                "SELECT COUNT(*) FROM events WHERE user_id = ?",
                (self.request("/api/auth/session")[1]["user"]["id"],),
            ).fetchone()[0]
        self.assertEqual(events, 0)

    def test_vietnamese_synthesis_reports_missing_runtime_and_invalid_text(self):
        with patch(
            "backend.server.synthesize_vietnamese",
            side_effect=SpeechSynthesisRuntimeUnavailable("Piper is not installed"),
        ):
            status, _, body = self.request_synthesis({"text": "Con muốn uống sữa"})
        self.assertEqual(status, 503)
        self.assertIn("Piper", json.loads(body)["error"])

        status, _, body = self.request_synthesis({"text": ""})
        self.assertEqual(status, 400)
        self.assertIn("text", json.loads(body)["error"])

    def test_cards_schedule_and_usage_are_persisted_for_account(self):
        status, cards = self.request("/api/cards")
        self.assertEqual(status, 200)
        self.assertEqual(len(cards["cards"]), 12)

        status, created = self.request(
            "/api/cards",
            {
                "translations": {"vi": "Quả cam", "en": "Orange"},
                "kind": "noun",
                "category": "Thẻ của bé",
            },
        )
        self.assertEqual(status, 201)
        self.assertEqual(created["card"]["translations"]["en"], "Orange")
        self.assertEqual(self.request("/api/usage", {"kind": "aac"})[0], 201)

        self.assertEqual(self.request("/api/schedule/practice", {"done": True}, "PATCH")[0], 200)
        _, schedule = self.request("/api/schedule")
        self.assertTrue(next(item for item in schedule["items"] if item["id"] == "practice")["done"])

        _, progress = self.request("/api/progress")
        self.assertEqual(progress["aacUses"], 1)
        self.assertEqual(progress["cardCount"], 13)
        card_id = created["card"]["id"]
        self.assertEqual(self.request("/api/cards/" + card_id, method="DELETE")[0], 200)
        self.assertEqual(self.request("/api/progress")[1]["cardCount"], 12)

    def test_authentication_and_input_validation(self):
        self.assertEqual(self.request("/api/auth/session")[0], 200)
        self.assertEqual(
            self.request("/api/assistant/reply", {"text": "Hi", "language": "fr"})[0],
            400,
        )
        self.assertEqual(
            self.request("/api/assistant/reply", {"text": "Hi", "language": []})[0],
            400,
        )
        self.assertEqual(
            self.request(
                "/api/cards",
                {
                    "translations": {"vi": "Thẻ", "en": "Card"},
                    "kind": [],
                    "category": "Thẻ của bé",
                },
            )[0],
            400,
        )
        self.assertEqual(self.request("/api/auth/logout", {}, "POST")[0], 200)
        self.assertEqual(self.request("/api/cards")[0], 401)
        self.assertEqual(self.request("/api/auth/session"), (200, {"user": None}))

    def test_preferences_and_language_are_persisted(self):
        status, response = self.request("/api/preferences")
        self.assertEqual(status, 200)
        self.assertTrue(response["preferences"]["sound"])

        updated = {
            "grid": "2 × 2",
            "showTranslations": False,
            "rate": "0.75×",
            "sound": False,
        }
        self.assertEqual(self.request("/api/preferences", updated, "PATCH")[0], 200)
        self.assertEqual(self.request("/api/preferences")[1]["preferences"], updated)

        status, profile = self.request("/api/profile", {"language": "en"}, "PATCH")
        self.assertEqual(status, 200)
        self.assertEqual(profile["user"]["language"], "en")

    def test_parent_gate_rechecks_authenticated_parent_password(self):
        self.assertEqual(self.request("/api/auth/verify", {"password": "safe-password-123"})[0], 200)
        self.assertEqual(self.request("/api/auth/verify", {"password": "wrong-password"})[0], 401)


if __name__ == "__main__":
    unittest.main()
