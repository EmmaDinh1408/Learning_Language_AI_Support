import base64
import io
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

from backend.server import COOKIE_NAME, Database, EveHandler, EveServer
from backend.workspace import CONTENT, Workspace
from backend.scenario_account import ScenarioServiceError, Session
from scripts.build_aac_clips import phrases
from model.companion import CompanionReply

DAY = "2026-11-29"
PIN = "357913"


def voice_fixture():
    with io.BytesIO() as buffer:
        with wave.open(buffer, "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            wav.writeframes(bytes(9600))
        return base64.b64encode(buffer.getvalue()).decode()


class DeviceApiTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.database = Database(Path(temporary.name) / "device.sqlite3")
        self.server = EveServer(("127.0.0.1", 0), EveHandler, self.database)
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.shutdown)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        user = self.database.create_user(
            "Test parent",
            f"{uuid.uuid4().hex}@example.test",
            "safe-password-123",
            "Test child",
        )
        self.auth_cookie = f"{COOKIE_NAME}={self.database.create_session(user['id'])}"

    def request(self, path, body=None, token=None, authenticated=True, **headers):
        data = json.dumps(body).encode() if body is not None else None
        if body is not None:
            headers["Content-Type"] = "application/json"
        if token:
            headers["X-Eve-Parent"] = token
        if authenticated:
            headers["Cookie"] = self.auth_cookie
        req = urllib.request.Request(self.origin + "/api/v2/" + path, data=data, headers=headers)
        try:
            response = urllib.request.urlopen(req, timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return response.status, json.load(response)

    def setup_profile(self):
        self.assertEqual(self.request("setup", {"name": "Bin", "pin": PIN, "confirmation": PIN})[0], 200)
        status, result = self.request("unlock", {"pin": PIN})
        self.assertEqual(status, 200)
        return result["token"]

    def test_guest_works_without_session_and_profile_can_only_be_created_once(self):
        guest_state = self.request(f"state?day={DAY}", authenticated=False)[1]
        self.assertIsNone(guest_state["name"])
        self.assertEqual(self.request("setup", {"name": "x" * 31, "pin": PIN, "confirmation": PIN}, authenticated=False)[0], 401)
        self.assertEqual(self.request("unlock", {"pin": PIN}, authenticated=False)[0], 401)
        self.assertEqual(self.request("chat/parent", authenticated=False)[0], 401)
        self.assertEqual(self.request("mark", {"id": "wake", "done": True, "day": DAY}, authenticated=False)[0], 401)
        self.assertEqual(self.request("event", {
            "id": str(uuid.uuid4()), "kind": "practice", "day": DAY, "outcome": "matched",
        }, authenticated=False)[0], 401)
        self.assertEqual(self.request("setup", {"name": "x" * 31, "pin": PIN, "confirmation": PIN})[0], 400)
        self.assertEqual(self.request("setup", {"name": "Bin", "pin": PIN, "confirmation": "111111"})[0], 400)
        self.setup_profile()
        self.assertEqual(self.request("setup", {"name": "An", "pin": PIN, "confirmation": PIN})[0], 409)
        guest_state = self.request(f"state?day={DAY}", authenticated=False)[1]
        self.assertIsNone(guest_state["name"])
        self.assertFalse(guest_state["schedule"])
        self.assertEqual(self.request("setup", {}, Origin="http://other.test")[0], 403)

    def test_gate_lockout_persists_after_restart_and_expired_tokens_are_rejected(self):
        with patch("backend.workspace.time.time", return_value=100):
            token = self.setup_profile()
            for attempts in range(4, -1, -1):
                status, result = self.request("unlock", {"pin": "000000"})
                self.assertEqual(status, 403 if attempts else 429)
                self.assertEqual(result["attemptsLeft"], attempts)
        self.server.workspace = Workspace(self.database)
        with patch("backend.workspace.time.time", return_value=115):
            self.assertEqual(self.request("gate")[1]["retryAfter"], 15)
            self.assertEqual(self.request("unlock", {"pin": PIN})[0], 429)
            self.assertEqual(self.request(f"parent/state?day={DAY}", token=token)[0], 403)
        with patch("backend.workspace.time.time", return_value=131):
            renewed = self.request("unlock", {"pin": PIN})[1]["token"]
            self.assertEqual(self.request("parent/touch", {}, renewed)[0], 200)
        with patch("backend.workspace.time.time", return_value=431):
            self.assertEqual(self.request("parent/touch", {}, renewed)[0], 403)

    def test_cloud_authorization_synchronizes_the_pin_for_parent_access(self):
        granted = self.server.workspace.authorize_parent(PIN, "Bin")
        self.assertEqual(self.request(f"parent/state?day={DAY}", token=granted["token"])[0], 200)

        updated = self.server.workspace.authorize_parent("246810")
        self.assertEqual(self.request("unlock", {"pin": PIN})[0], 403)
        self.assertEqual(self.request(f"parent/state?day={DAY}", token=updated["token"])[0], 200)

    def test_settings_and_invalid_photo_do_not_overwrite_existing_card(self):
        gate = self.setup_profile()
        proposed = {"columns": 2, "rate": 0.8, "autoRead": False, "translations": True}
        self.assertEqual(self.request("parent/settings", proposed)[0], 403)
        self.assertEqual(self.request("parent/settings", proposed, gate)[0], 200)
        state = self.request(f"state?day={DAY}")[1]
        self.assertEqual(state["settings"], proposed)
        card = {"operation": "save", "vi": "Xe đồ chơi", "en": "", "category": "activity", "kind": "noun"}
        self.assertEqual(self.request("parent/card", card, gate)[0], 200)
        card_id = self.request(f"state?day={DAY}")[1]["cards"][0]["id"]
        bad_update = {**card, "id": card_id, "vi": "Tên mới", "photo": "data:image/jpeg;base64,YWJj"}
        self.assertEqual(self.request("parent/card", bad_update, gate)[0], 400)
        self.assertEqual(self.request(f"state?day={DAY}")[1]["cards"][0]["vi"], "Xe đồ chơi")
        self.assertEqual(self.request("parent/card", {"operation": "hide", "id": card_id}, gate)[0], 200)
        self.assertFalse(self.request(f"state?day={DAY}")[1]["cards"])
        self.assertEqual(self.request(f"parent/state?day={DAY}", token=gate)[1]["cards"][0]["id"], card_id)

    def test_schedule_reordering_and_dates_are_independent(self):
        gate = self.setup_profile()
        self.assertEqual(self.request("parent/schedule", {"operation": "up", "id": "breakfast"}, gate)[0], 200)
        mark = {"id": "breakfast", "done": True, "day": DAY}
        self.assertEqual(self.request("mark", mark)[0], 200)
        self.assertEqual(self.request("mark", mark)[0], 200)
        today = self.request(f"state?day={DAY}")[1]["schedule"][0]
        tomorrow = self.request("state?day=2026-11-30")[1]["schedule"][0]
        self.assertEqual(today["id"], "breakfast")
        self.assertTrue(today["done"])
        self.assertFalse(tomorrow["done"])
        self.assertEqual(self.request("mark", {**mark, "done": False})[0], 200)
        self.assertFalse(self.request(f"state?day={DAY}")[1]["schedule"][0]["done"])

    def test_history_is_opt_in_deduplicated_and_reset_is_atomic(self):
        gate = self.setup_profile()
        event = {"id": str(uuid.uuid4()), "kind": "practice", "day": "2026-11-23", "outcome": "matched"}
        self.assertFalse(self.request("event", event)[1]["recorded"])
        self.assertEqual(self.request("parent/privacy", {"history": True, "ai": False}, gate)[0], 200)
        self.assertTrue(self.request("event", event)[1]["recorded"])
        self.assertFalse(self.request("event", event)[1]["recorded"])
        state = self.request(f"parent/state?day={DAY}", token=gate)[1]
        self.assertEqual(len(state["days"]), 7)
        self.assertEqual(state["days"]["2026-11-23"]["practice"], 1)
        self.assertEqual(self.request("parent/erase", {"scope": "history", "pin": "000000"}, gate)[0], 403)
        self.assertEqual(self.request("parent/erase", {"scope": "history", "pin": PIN}, gate)[0], 200)
        self.assertEqual(self.request(f"parent/state?day={DAY}", token=gate)[1]["days"]["2026-11-23"]["practice"], 0)
        self.assertEqual(self.request("parent/erase", {"scope": "all", "pin": PIN}, gate)[0], 200)
        self.assertIsNone(self.request(f"state?day={DAY}")[1]["name"])
        self.assertEqual(self.request(f"parent/state?day={DAY}", token=gate)[0], 403)
        self.setup_profile()

    def test_ai_checks_current_consent_and_branch_allowlist(self):
        gate = self.setup_profile()
        account = self.server.workspace.account
        choice = {"scenarioId": "breakfast", "turnId": "start", "optionId": "milk", "locale": "vi"}
        self.assertIsNone(self.request("branch", choice)[1]["branchId"])
        self.assertEqual(self.request("branch", {**choice, "optionId": "hidden"})[0], 422)
        with patch.object(account, "login", return_value=Session("fake-token")):
            self.assertEqual(self.request("parent/connect", {"email": "demo@example.test", "password": "example"}, gate)[0], 200)
        self.assertIsNone(self.request("branch", choice)[1]["branchId"])
        self.assertEqual(self.request("parent/privacy", {"history": False, "ai": True}, gate)[0], 200)
        with patch.object(account, "branch", return_value="anything"):
            self.assertIsNone(self.request("branch", choice)[1]["branchId"])
        with patch.object(account, "branch", return_value="milk_confirm"):
            self.assertEqual(self.request("branch", choice)[1]["branchId"], "milk_confirm")
        started, release = threading.Event(), threading.Event()
        answers = []

        def delayed_branch(*_arguments):
            started.set()
            if not release.wait(3):
                raise RuntimeError("Timed out waiting to release the branch")
            return "milk_confirm"

        with patch.object(account, "branch", side_effect=delayed_branch):
            worker = threading.Thread(target=lambda: answers.append(self.request("branch", choice)[1]))
            worker.start()
            try:
                self.assertTrue(started.wait(3))
                self.assertEqual(self.request("parent/privacy", {"history": False, "ai": False}, gate)[0], 200)
            finally:
                release.set()
                worker.join(timeout=4)
            self.assertEqual(answers, [{"branchId": None}])
        self.assertEqual(self.request("parent/privacy", {"history": False, "ai": True}, gate)[0], 200)
        with patch.object(account, "branch", side_effect=ScenarioServiceError(401, "Expired")):
            self.assertIsNone(self.request("branch", choice)[1]["branchId"])
        self.assertFalse(self.request(f"parent/state?day={DAY}", token=gate)[1]["connected"])

    def test_header_account_status_follows_sign_in_and_sign_out(self):
        state_path = f"state?day={DAY}"
        self.assertFalse(self.request(state_path)[1]["connected"])
        gate = self.setup_profile()
        credentials = {"email": "demo@example.test", "password": "example"}
        session = Session("access", str(uuid.uuid4()), "refresh")
        account = self.server.workspace.account
        self.assertEqual(self.request("parent/connect", credentials)[0], 403)
        with patch.object(account, "login", return_value=session):
            self.assertEqual(self.request("parent/connect", credentials, gate)[0], 200)
        state = self.request(state_path)[1]
        self.assertTrue(state["connected"])
        self.assertNotIn(session.access_token, json.dumps(state))
        self.assertNotIn(credentials["email"], json.dumps(state))
        self.assertEqual(self.request("parent/disconnect", {})[0], 403)
        with patch.object(account, "remote_logout") as logout:
            self.assertEqual(self.request("parent/disconnect", {}, gate)[0], 200)
            logout.assert_called_once_with(session)
        state = self.request(state_path)[1]
        self.assertFalse(state["connected"])
        self.assertEqual(state["name"], "Bin")

    def test_account_login_uses_credentials_before_profile_setup(self):
        credentials = {"email": "demo@example.test", "password": "example"}
        account = self.server.workspace.account
        session = Session("access", str(uuid.uuid4()), "refresh")
        state_path = f"state?day={DAY}"
        with patch.object(account, "login", return_value=session) as login:
            self.assertEqual(self.request("account/login", credentials, Origin="http://other.test")[0], 403)
            login.assert_not_called()
            self.assertEqual(self.request("account/login", credentials)[0], 200)
            login.assert_called_once_with(credentials["email"], credentials["password"])
        state = self.request(state_path)[1]
        self.assertTrue(state["connected"])
        self.assertIsNone(state["name"])
        self.assertNotIn(session.access_token, json.dumps(state))
        self.assertEqual(self.request(f"parent/state?day={DAY}")[0], 403)
        self.assertEqual(self.request("chat/parent")[0], 403)
        gate = self.setup_profile()
        self.assertTrue(self.request(f"parent/state?day={DAY}", token=gate)[1]["connected"])
        with patch.object(account, "remote_logout") as logout:
            self.assertEqual(self.request("account/logout", {})[0], 200)
            logout.assert_called_once_with(session)
        with patch.object(account, "login", side_effect=ScenarioServiceError(400, "Invalid credentials")):
            status, result = self.request("account/login", credentials)
        self.assertEqual(status, 401)
        self.assertEqual(result["error"], "Email hoặc mật khẩu không đúng.")
        self.assertFalse(self.request(state_path)[1]["connected"])

    def test_logout_cancels_in_flight_login_without_profile(self):
        started, release = threading.Event(), threading.Event()
        session = Session("access")
        results = []

        def delayed_login(*_arguments):
            started.set()
            if not release.wait(3):
                raise RuntimeError("Timed out waiting to release login")
            return session

        account = self.server.workspace.account
        credentials = {"email": "demo@example.test", "password": "example"}
        with patch.object(account, "login", side_effect=delayed_login), patch.object(account, "remote_logout") as logout:
            worker = threading.Thread(target=lambda: results.append(self.request("account/login", credentials)[0]))
            worker.start()
            try:
                self.assertTrue(started.wait(3))
                self.assertEqual(self.request("account/logout", {})[0], 200)
            finally:
                release.set()
                worker.join(timeout=4)
            logout.assert_called_with(session)
        self.assertEqual(results, [409])
        self.assertFalse(self.request(f"state?day={DAY}")[1]["connected"])

    def test_companion_history_requires_pin_and_remembers_preferences_across_sessions(self):
        gate = self.setup_profile()
        self.assertEqual(self.request("chat/parent")[0], 403)
        audio = voice_fixture()
        turn = {"id": str(uuid.uuid4()), "sessionId": str(uuid.uuid4()), "locale": "vi",
                "text": "Con thích khủng long", "audio": audio}
        options = {"saveHistory": True, "cloudSync": False, "onlineAi": False}
        with patch("model.companion.reply", return_value=CompanionReply("Khủng long thú vị lắm.", "local")) as reply:
            self.assertFalse(self.request("chat/turn", turn)[1]["saved"])
            self.assertEqual(self.request("chat/parent/settings", options, gate)[0], 200)
            self.assertTrue(self.request("chat/turn", turn)[1]["saved"])
            self.assertTrue(self.request("chat/turn", turn)[1]["saved"])
            self.assertEqual(reply.call_count, 2)
            self.assertEqual(self.request("chat/turn", {
                **turn, "id": str(uuid.uuid4()), "sessionId": str(uuid.uuid4()), "text": "EVE nhớ con thích gì không?",
            })[0], 200)
            self.assertEqual(reply.call_args.args[3], ["khủng long"])
        state = self.request("chat/parent", token=gate)[1]
        self.assertEqual(len(state["turns"]), 2)
        self.assertEqual(state["memories"][0]["fact"], "khủng long")
        path = self.origin + "/api/v2/chat/parent/audio/" + turn["id"]
        with urllib.request.urlopen(urllib.request.Request(path, headers={
            "X-Eve-Parent": gate, "Cookie": self.auth_cookie,
        })) as response:
            self.assertEqual(response.read(), base64.b64decode(audio))
        self.assertEqual(self.request("chat/parent/erase-session", {"sessionId": turn["sessionId"]}, gate)[0], 200)
        self.assertEqual(len(self.request("chat/parent", token=gate)[1]["turns"]), 1)
        self.assertEqual(self.request("chat/parent/audio/" + turn["id"], token=gate)[0], 404)

    def test_offline_turn_upload_resumes_and_restores_for_linked_account(self):
        owner = str(uuid.uuid4())
        gate = self.setup_profile()
        account = self.server.workspace.account
        with patch.object(account, "login", return_value=Session("access", owner, "refresh")):
            self.assertEqual(self.request("parent/connect", {"email": "demo@example.test", "password": "example"}, gate)[0], 200)
        options = {"saveHistory": True, "cloudSync": True, "onlineAi": False}
        self.assertEqual(self.request("chat/parent/settings", options, gate)[0], 200)
        audio = voice_fixture()
        turn = {"id": str(uuid.uuid4()), "sessionId": str(uuid.uuid4()), "locale": "en", "text": "I like trains", "audio": audio}
        with patch("model.companion.reply", return_value=CompanionReply("Trains are fun.", "local")):
            self.assertTrue(self.request("chat/turn", turn)[1]["saved"])
        remote = {"turns": {}, "memories": {}}

        def cloud(method, path, body, session):
            collection = path.split("?", 1)[0].removeprefix("eve_chat_")
            self.assertEqual(session.owner_id, owner)
            if method == "POST":
                remote[collection][body["id"]] = {**body, "server_updated": body["changed_at"], "has_audio": bool(body.get("audio"))}
                return {}
            return list(remote[collection].values())

        with patch.object(account, "data", side_effect=ScenarioServiceError(503, "Offline")):
            self.assertEqual(self.request("chat/sync", {})[1]["status"], "pending")
        with patch.object(account, "data", side_effect=cloud):
            self.assertEqual(self.request("chat/sync", {})[1]["status"], "synced")
            self.assertIn(turn["id"], remote["turns"])
            self.assertEqual(self.request("parent/erase", {"scope": "all", "pin": PIN}, gate)[0], 200)
            gate = self.setup_profile()
            with patch.object(account, "login", return_value=Session("access", owner, "refresh")):
                self.request("parent/connect", {"email": "demo@example.test", "password": "example"}, gate)
            self.assertEqual(self.request("chat/parent/settings", options, gate)[0], 200)
            self.assertEqual(self.request("chat/sync", {})[1]["status"], "synced")
        state = self.request("chat/parent", token=gate)[1]
        self.assertEqual(state["turns"][0]["child"], "I like trains")
        self.assertTrue(state["turns"][0]["has_audio"])
        self.assertEqual(state["memories"][0]["fact"], "trains")
        path = self.origin + "/api/v2/chat/parent/audio/" + turn["id"]
        with urllib.request.urlopen(urllib.request.Request(path, headers={
            "X-Eve-Parent": gate, "Cookie": self.auth_cookie,
        })) as response:
            self.assertEqual(response.read(), base64.b64decode(audio))


class BundledContentTests(unittest.TestCase):
    def test_every_bilingual_clip_fits_the_local_wav(self):
        self.assertEqual(len({card["id"] for card in CONTENT["cards"]}), 50)
        self.assertEqual(len({group["id"] for group in CONTENT["categories"]}), 5)
        self.assertEqual(len(CONTENT["scenarios"]), 3)
        directory = Path(__file__).resolve().parents[1] / "frontend" / "public" / "voice"
        index = json.loads((directory / "clips.json").read_text(encoding="utf-8"))
        for language in ("vi", "en"):
            voice = index[language]
            self.assertEqual(set(voice["clips"]), {key for key, _text in phrases(CONTENT, language)})
            with wave.open(str(directory / f"{language}.wav"), "rb") as audio:
                self.assertEqual(audio.getframerate(), voice["sampleRate"])
                offset = 0
                for clip_start, frames in voice["clips"].values():
                    self.assertEqual(clip_start, offset)
                    self.assertGreater(frames, 0)
                    offset += frames
                self.assertEqual(offset, audio.getnframes())
