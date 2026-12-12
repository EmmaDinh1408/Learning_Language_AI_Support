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
from types import SimpleNamespace
from unittest.mock import patch

from backend.server import ApiError, Database, EveHandler, EveServer
from backend.scenario_account import ScenarioServiceError, Session
from model.speech_recognition import SpeechRuntimeUnavailable
from model.speech_synthesis import SpeechSynthesisRuntimeUnavailable


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        database = Database(Path(cls.temp_dir.name) / "eve-test.sqlite3")
        cls.database = database
        cls.server = EveServer(("127.0.0.1", 0), EveHandler, database)
        cls.server.identity.url = ""
        cls.server.identity.key = ""
        cls.server.workspace.account.url = ""
        cls.server.workspace.account.key = ""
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

    def request(self, path, body=None, method=None, headers=None):
        data = json.dumps(body).encode() if body is not None else None
        request_headers = {"Content-Type": "application/json"} if data is not None else {}
        request_headers.update(headers or {})
        request = urllib.request.Request(
            self.base_url + path,
            data=data,
            headers=request_headers,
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

    def _cloud_session(self, email, name="Parent", child="Bo"):
        external_id = str(uuid.uuid4())
        return Session("cloud-access-token", external_id, "cloud-refresh-token", {
            "id": external_id, "email": email,
            "user_metadata": {"name": name, "child_name": child, "language": "vi"},
        })

    def _standalone_cloud(self):
        identity = self.server.identity
        return (patch.object(self.server, "standalone", True, create=True),
                patch.object(identity, "url", "https://demo.example.test"),
                patch.object(identity, "key", "synthetic-publishable-key"),
                patch.object(identity, "remote_logout"))

    def tearDown(self):
        self.server.identity.detach()
        self.server.workspace.account.detach()
        self.database.delete_all_sessions()

    def test_standalone_register_uses_supabase_and_never_creates_local_only_account(self):
        credentials = {"email": f"{uuid.uuid4().hex}@example.test", "password": "safe-password-123"}
        session = self._cloud_session(credentials["email"], "Demo adult", "Demo")
        identity = self.server.identity
        patches = self._standalone_cloud()
        with patches[0], patches[1], patches[2], patches[3], \
                patch.object(identity, "register", return_value=session) as cloud_register:
            status, result = self.request("/api/auth/register", {
                **credentials, "name": "Demo adult", "childName": "Demo",
            })
        self.assertEqual(status, 201)
        cloud_register.assert_called_once()
        self.assertEqual(result["user"]["authProvider"], "supabase")
        self.assertEqual(result["user"]["externalId"], session.owner_id)
        self.assertFalse(self.database.has_local_account(credentials["email"]))

    def test_unconfigured_phone_cannot_report_local_signup_as_success(self):
        email = f"{uuid.uuid4().hex}@example.test"
        with patch.object(self.server, "standalone", True, create=True), patch.object(self.server.identity, "key", ""):
            status, _ = self.request("/api/auth/register", {
                "email": email, "password": "safe-password-123", "name": "Demo", "childName": "Demo",
            })
        self.assertEqual(status, 503)
        self.assertFalse(self.database.has_local_account(email))

    def test_standalone_register_offline_reports_error_and_creates_no_local_account(self):
        from backend.scenario_account import ScenarioServiceError
        credentials = {"email": f"{uuid.uuid4().hex}@example.test", "password": "safe-password-123"}
        identity = self.server.identity
        patches = self._standalone_cloud()
        with patches[0], patches[1], patches[2], patches[3], \
                patch.object(identity, "register", side_effect=ScenarioServiceError(503, "offline")):
            status, _ = self.request("/api/auth/register", {
                **credentials, "name": "Demo adult", "childName": "Demo",
            })
        self.assertEqual(status, 503)
        self.assertFalse(self.database.has_local_account(credentials["email"]))
        with self.database.connect() as connection:
            self.assertIsNone(connection.execute(
                "SELECT 1 FROM users WHERE email = ?", (credentials["email"],)).fetchone())

    def test_standalone_login_migrates_legacy_local_account_and_keeps_its_data(self):
        email = f"{uuid.uuid4().hex}@example.test"
        legacy = self.database.create_user("Old parent", email, "local-password-123", "Old child")
        session = self._cloud_session(email, "Old parent", "Old child")
        from backend.scenario_account import ScenarioServiceError
        identity = self.server.identity
        patches = self._standalone_cloud()
        with patches[0], patches[1], patches[2], patches[3], \
                patch.object(identity, "login", side_effect=ScenarioServiceError(400, "invalid")), \
                patch.object(identity, "register", return_value=session) as cloud_register:
            status, result = self.request("/api/auth/login", {"email": email, "password": "local-password-123"})
        self.assertEqual(status, 200)
        cloud_register.assert_called_once()
        self.assertTrue(result["migrated"])
        self.assertEqual(result["user"]["id"], legacy["id"])
        self.assertEqual(result["user"]["authProvider"], "supabase")
        self.assertEqual(result["user"]["externalId"], session.owner_id)

    def test_standalone_login_keeps_legacy_account_usable_when_cloud_migration_fails(self):
        from backend.scenario_account import ScenarioServiceError
        email = f"{uuid.uuid4().hex}@example.test"
        legacy = self.database.create_user("Old parent", email, "local-password-123", "Old child")
        identity = self.server.identity
        patches = self._standalone_cloud()
        with patches[0], patches[1], patches[2], patches[3], \
                patch.object(identity, "login", side_effect=ScenarioServiceError(400, "invalid")), \
                patch.object(identity, "register", side_effect=ScenarioServiceError(503, "offline")):
            status, result = self.request("/api/auth/login", {"email": email, "password": "local-password-123"})
            wrong, _ = self.request("/api/auth/login", {"email": email, "password": "wrong-password-123"})
        self.assertEqual(status, 200)
        self.assertEqual(result["user"]["id"], legacy["id"])
        self.assertTrue(result["cloudPending"])
        self.assertEqual(wrong, 401)

    def test_standalone_offline_login_uses_verifier_of_a_previously_signed_in_account(self):
        from backend.scenario_account import ScenarioServiceError
        email = f"{uuid.uuid4().hex}@example.test"
        session = self._cloud_session(email)
        identity = self.server.identity
        patches = self._standalone_cloud()
        with patches[0], patches[1], patches[2], patches[3]:
            with patch.object(identity, "login", return_value=session):
                self.assertEqual(self.request(
                    "/api/auth/login", {"email": email, "password": "safe-password-123"})[0], 200)
            identity.detach()
            self.database.delete_all_sessions()
            with patch.object(identity, "login", side_effect=ScenarioServiceError(503, "offline")):
                ok, result = self.request("/api/auth/login", {"email": email, "password": "safe-password-123"})
                bad, _ = self.request("/api/auth/login", {"email": email, "password": "another-password-1"})
                session_status, current = self.request("/api/auth/session")
        self.assertEqual(ok, 200)
        self.assertTrue(result["offline"])
        self.assertEqual(bad, 503)
        self.assertEqual(current["user"]["email"], email)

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

    def test_account_profile_and_password_can_be_managed(self):
        status, profile = self.request("/api/profile", {
            "name": "Parent Updated",
            "childName": "Bo Updated",
            "language": "en",
        }, "PATCH")
        self.assertEqual(status, 200)
        self.assertEqual(profile["user"]["name"], "Parent Updated")
        self.assertEqual(profile["user"]["childName"], "Bo Updated")
        self.assertEqual(profile["user"]["language"], "en")

        self.assertEqual(self.request("/api/auth/password", {
            "currentPassword": "wrong-password",
            "newPassword": "new-safe-password-456",
        })[0], 401)
        self.assertEqual(self.request("/api/auth/password", {
            "currentPassword": "safe-password-123",
            "newPassword": "new-safe-password-456",
        })[0], 200)
        self.assertEqual(self.request("/api/auth/verify", {"password": "new-safe-password-456"})[0], 200)

    def test_mobile_auth_emails_send_the_same_android_redirect_to_supabase(self):
        identity = self.server.identity
        callback = "vn.eve.language://auth/callback"
        encoded = "?redirect_to=vn.eve.language%3A%2F%2Fauth%2Fcallback"
        with patch.object(identity, "redirect_url", callback), patch.object(identity, "_post", return_value={}) as send:
            with self.assertRaises(ScenarioServiceError) as pending:
                identity.register("parent@example.test", "test-only-password", "Parent", "Child")
            self.assertEqual(pending.exception.code, "email_confirmation_required")
            identity.resend_confirmation("parent@example.test")
            identity.recover("parent@example.test")
        self.assertEqual(
            [call.args[0] for call in send.call_args_list],
            ["/auth/v1/signup" + encoded, "/auth/v1/resend" + encoded, "/auth/v1/recover" + encoded],
        )

    def test_password_recovery_requires_valid_session_and_hides_account_existence(self):
        identity = self.server.identity
        unknown_email = f"{uuid.uuid4().hex}@example.test"
        with patch.object(identity, "url", "https://project.example"), \
                patch.object(identity, "key", "publishable-key"), \
                patch.object(identity, "recover", side_effect=ScenarioServiceError(404, "Not found", "user_not_found")):
            status, response = self.request("/api/auth/recover", {"email": unknown_email, "language": "en"})
        self.assertEqual(status, 200)
        self.assertIn("If this address needs", response["message"])
        self.assertIn(self.request("/api/auth/recovery/password", {
            "newPassword": "recovered-password-789",
        })[0], {401, 403})

        external_id = str(uuid.uuid4())
        email = f"{uuid.uuid4().hex}@example.test"
        session = Session("recovery-access", external_id, "recovery-refresh", {
            "id": external_id,
            "email": email,
            "user_metadata": {"name": "Parent", "child_name": "Bo", "language": "vi"},
        }, recovery=True)
        with patch.object(identity, "url", "https://project.example"), \
                patch.object(identity, "key", "publishable-key"), \
                patch.object(identity, "callback_session", return_value=session), \
                patch.object(identity, "update_user", return_value={}), \
                patch.object(identity, "remote_logout"):
            status, _ = self.request("/api/auth/recovery/session", {
                "accessToken": "recovery-access", "refreshToken": "recovery-refresh", "type": "recovery",
            })
            self.assertEqual(status, 200)
            status, _ = self.request("/api/auth/recovery/password", {
                "newPassword": "recovered-password-789",
            })
        self.assertEqual(status, 200)
        self.assertEqual(self.database.authenticate_offline(email, "recovered-password-789")["email"], email)
        with self.assertRaises(ApiError):
            self.database.authenticate_offline(email, "old-password")

    def test_cloud_password_change_updates_offline_verifier(self):
        identity = self.server.identity
        external_id = str(uuid.uuid4())
        email = f"{uuid.uuid4().hex}@example.test"
        session = Session("cloud-access", external_id, "cloud-refresh", {
            "id": external_id,
            "email": email,
            "user_metadata": {"name": "Parent", "child_name": "Bo", "language": "vi"},
        })
        with patch.object(identity, "url", "https://project.example"), \
                patch.object(identity, "key", "publishable-key"), \
                patch.object(identity, "login", return_value=session), \
                patch.object(identity, "update_user", return_value={}), \
                patch.object(identity, "remote_logout"):
            status, _ = self.request("/api/auth/login", {"email": email, "password": "old-password-123"})
            self.assertEqual(status, 200)
            status, _ = self.request("/api/auth/password", {
                "currentPassword": "old-password-123", "newPassword": "new-password-456",
            })
        self.assertEqual(status, 200)
        self.assertEqual(self.database.authenticate_offline(email, "new-password-456")["email"], email)
        with self.assertRaises(ApiError):
            self.database.authenticate_offline(email, "old-password-123")

    def test_email_confirmation_callback_requires_a_validated_cloud_session(self):
        identity = self.server.identity
        external_id = str(uuid.uuid4())
        email = f"{uuid.uuid4().hex}@example.test"
        session = Session("confirmed-access", external_id, "confirmed-refresh", {
            "id": external_id,
            "email": email,
            "user_metadata": {"name": "Parent", "child_name": "Bo", "language": "en"},
        })
        with patch.object(identity, "url", "https://project.example"), \
                patch.object(identity, "key", "publishable-key"), \
                patch.object(identity, "callback_session", return_value=session):
            status, response = self.request("/api/auth/callback/session", {
                "accessToken": "confirmed-access", "refreshToken": "confirmed-refresh", "type": "signup",
            })
        self.assertEqual(status, 200)
        self.assertEqual(response["user"]["email"], email)
        self.assertEqual(response["user"]["authProvider"], "supabase")
        self.assertEqual(response["user"]["language"], "en")

    def test_shared_login_uses_supabase_identity_and_blocks_local_pin_bypass(self):
        identity = self.server.identity
        previous_url, previous_key = identity.url, identity.key
        external_id = str(uuid.uuid4())
        email = f"{uuid.uuid4().hex}@example.test"
        session = Session("shared-access-token", external_id, "shared-refresh-token", {
            "id": external_id,
            "email": email,
            "user_metadata": {"name": "Parent", "child_name": "Bo", "language": "vi"},
        })
        identity.url, identity.key = "https://project.example", "publishable-key"
        try:
            with patch.object(identity, "login", return_value=session), patch.object(identity, "remote_logout"):
                status, response = self.request("/api/auth/login", {
                    "email": email, "password": "shared-password-123",
                })
            self.assertEqual(status, 200)
            self.assertEqual(response["user"]["authProvider"], "supabase")
            stored = self.database.create_external_user(
                external_id, email, "Updated parent", "Updated child", "en", "shared-password-123",
            )
            self.assertEqual(stored["id"], response["user"]["id"])
            self.assertEqual(stored["name"], "Updated parent")
            with self.assertRaises(ApiError):
                self.database.create_external_user(
                    str(uuid.uuid4()), email, "Other parent", "Other child", "vi", "shared-password-123",
                )
            self.assertEqual(self.request("/api/auth/session")[1]["user"]["email"], email)
            with patch.object(identity, "parent_pin_status", return_value=True):
                self.assertEqual(self.request("/api/auth/parent-pin/status"), (200, {
                    "shared": True, "configured": True,
                }))
            with patch.object(identity, "update_user", return_value={}) as update_user:
                status, profile = self.request("/api/profile", {
                    "name": "Shared parent",
                    "childName": "Shared child",
                    "language": "en",
                }, "PATCH")
            self.assertEqual(status, 200)
            self.assertEqual(profile["user"]["name"], "Shared parent")
            update_user.assert_called_once_with(session, {"data": {
                "name": "Shared parent", "child_name": "Shared child", "language": "en",
            }})
            with patch.object(identity, "login", return_value=session), \
                    patch.object(identity, "remote_logout"), \
                    patch.object(identity, "update_user", return_value={}) as update_user:
                status, _ = self.request("/api/auth/password", {
                    "currentPassword": "shared-password-123",
                    "newPassword": "updated-password-456",
                })
            self.assertEqual(status, 200)
            update_user.assert_called_once_with(session, {"password": "updated-password-456"})
            self.assertEqual(self.request("/api/v2/unlock", {"pin": "123456"})[0], 403)
            with patch.object(identity, "authorize_parent_pin", return_value={"ok": True}):
                status, pin_response = self.request("/api/auth/parent-pin", {
                    "pin": "246810", "confirmation": "246810", "childName": "Bo",
                })
            self.assertEqual(status, 200)
            self.assertIsInstance(pin_response["token"], str)
            self.assertEqual(self.request("/api/v2/parent/system", headers={
                "X-Eve-Parent": pin_response["token"],
            })[0], 200)
            identity.detach()
            self.assertEqual(self.request("/api/cards")[0], 401)
        finally:
            identity.detach()
            identity.url, identity.key = previous_url, previous_key
            self.database.delete_all_sessions()
            self.cookies.clear()
            with self.database.connect() as connection:
                connection.execute("DELETE FROM device_profile WHERE id = 1")

    def test_external_identity_links_a_local_profile_only_with_its_existing_password(self):
        email = f"{uuid.uuid4().hex}@example.test"
        local = self.database.create_user("Old parent", email, "local-password-123", "Old child")
        external_id = str(uuid.uuid4())
        with self.assertRaises(ApiError):
            self.database.create_external_user(
                external_id, email, "Parent", "Child", "vi", "different-password-123",
            )
        linked = self.database.create_external_user(
            external_id, email, "Parent", "Child", "vi", "local-password-123",
        )
        self.assertEqual(linked["id"], local["id"])
        self.assertEqual(linked["authProvider"], "supabase")
        with self.assertRaises(ApiError):
            self.database.authenticate(email, "local-password-123")

    def test_registration_rejects_wrong_local_password_before_creating_shared_account(self):
        email = f"{uuid.uuid4().hex}@example.test"
        self.database.create_user("Old parent", email, "local-password-123", "Old child")
        identity = self.server.identity
        previous_url, previous_key = identity.url, identity.key
        identity.url, identity.key = "https://project.example", "publishable-key"
        try:
            with patch.object(identity, "register") as register:
                status, response = self.request("/api/auth/register", {
                    "email": email,
                    "password": "different-password-456",
                    "name": "New parent",
                    "childName": "New child",
                })
            self.assertEqual(status, 409)
            self.assertIn("mật khẩu hiện tại", response["error"])
            register.assert_not_called()
            self.assertEqual(self.database.authenticate(email, "local-password-123")["email"], email)
        finally:
            identity.url, identity.key = previous_url, previous_key

    def test_workspace_lan_access_requires_opt_in_and_matching_origin(self):
        request = SimpleNamespace(
            client_address=("192.168.1.25", 54321),
            headers={
                "Host": "192.168.1.10:8787",
                "Origin": "http://192.168.1.10:8787",
            },
            server=SimpleNamespace(allow_lan=True),
        )
        EveHandler._check_workspace_origin(request)

        request.server.allow_lan = False
        with self.assertRaises(ApiError):
            EveHandler._check_workspace_origin(request)

        request.server.allow_lan = True
        request.headers["Origin"] = "http://attacker.example"
        with self.assertRaises(ApiError):
            EveHandler._check_workspace_origin(request)


if __name__ == "__main__":
    unittest.main()
