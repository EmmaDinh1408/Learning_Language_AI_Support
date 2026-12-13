"""EVE 4.2.1 Automated Regression & Acceptance Test Suite.

Covers:
- Milestone A.5: >= 150 unique complete bilingual AAC vocabulary cards + BE/FE parity + 0 duplicates
- Milestone B.2: Voice privacy (zero raw audio sent to external AI, save_history=0 stores 0 audio)
- Milestone D: Progress Dashboard 1d / 7d / 30d accuracy across month/year boundaries & multi-profile isolation
- Milestone E: Adaptive Learning Path mastery overrides, recalculation diffs, DailyLessons sync, zero progress reset
- Milestone A.2: Per-profile Audio Feedback accessibility settings persistence & isolation
"""

from __future__ import annotations

import base64
import datetime as dt
import io
import json
import re
import sqlite3
import tempfile
import threading
import unittest
import wave
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend import chat_store, core_vocabulary
from backend.scenario_account import ScenarioServiceError
from backend.server import COOKIE_NAME, Database, EveHandler, EveServer

ROOT = Path(__file__).resolve().parent.parent
CONTENT_JSON = ROOT / "frontend" / "src" / "content.json"
CORE_VOCAB_TS = ROOT / "frontend" / "src" / "coreVocabulary.ts"
PIN = "246810"


class _FakeHttpResponse:
    def __init__(self, payload: dict):
        self._raw = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._raw

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class _EveHttpTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "eve421.sqlite3"
        self.db = Database(self.db_path)
        self.user = self.db.create_user("Parent", "parent421@example.test", "safe-password-123", "Bé An")
        self.session_cookie = self.db.create_session(self.user["id"])
        self.server = EveServer(("127.0.0.1", 0), EveHandler, self.db)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.01})
        self.thread.start()
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        self.token = self.unlock()

    def tearDown(self):
        self.server.shutdown()
        self.thread.join()
        self.server.server_close()
        self.tmp.cleanup()

    def api(self, path: str, body=None, token: str | None = None, profile: str | None = None):
        headers = {
            "Origin": self.origin,
            "Cookie": f"{COOKIE_NAME}={self.session_cookie}",
        }
        data = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode("utf-8")
        if token:
            headers["X-Eve-Parent"] = token
        if profile:
            headers["X-Eve-Profile"] = profile
        req = Request(f"{self.origin}/api/v2/{path}", data=data, headers=headers)
        try:
            res = urlopen(req, timeout=15)
        except HTTPError as exc:
            res = exc
        with res:
            return res.status, json.load(res)

    def unlock(self, name: str = "Bé An", pin: str = PIN, profile: str | None = None) -> str:
        self.api("setup", {"name": name, "pin": pin, "confirmation": pin}, profile=profile)
        status, data = self.api("unlock", {"pin": pin}, profile=profile)
        self.assertEqual(status, 200, data)
        return data["token"]

    def create_profile(self, name: str) -> tuple[str, str]:
        st, res = self.api("profiles", {"operation": "create", "name": name}, token=self.token)
        self.assertEqual(st, 200, res)
        pid = res["id"]
        st_u, data_u = self.api("unlock", {"pin": PIN}, profile=pid)
        self.assertEqual(st_u, 200, data_u)
        return pid, data_u["token"]


class Eve421VocabularyAuditTests(unittest.TestCase):
    def test_vocabulary_exceeds_150_unique_bilingual_cards_with_fe_be_parity(self):
        content = json.loads(CONTENT_JSON.read_text(encoding="utf-8"))
        legacy_cards = content["cards"]
        legacy_ids = [c["id"] for c in legacy_cards]
        self.assertEqual(len(legacy_ids), len(set(legacy_ids)), "Duplicate IDs in content.json")

        core_cards = list(core_vocabulary.CORE_VOCABULARY)
        core_ids = [c["id"] for c in core_cards]
        self.assertEqual(len(core_ids), len(set(core_ids)), "Duplicate IDs in core_vocabulary.py")

        overlap = set(legacy_ids) & set(core_ids)
        self.assertEqual(overlap, set(), f"Overlap between legacy and core IDs: {overlap}")

        non_punct_core = [c for c in core_cards if not c.get("isPunctuation")]
        all_vocab = [*legacy_cards, *non_punct_core]
        self.assertGreaterEqual(
            len(all_vocab),
            150,
            f"Expected >= 150 unique bilingual AAC cards, found {len(all_vocab)}",
        )

        for card in all_vocab:
            self.assertTrue(str(card.get("vi", "")).strip(), f"Missing vi label on {card['id']}")
            self.assertTrue(str(card.get("en", "")).strip(), f"Missing en label on {card['id']}")
            self.assertTrue(str(card.get("category", "")).strip(), f"Missing category on {card['id']}")
            self.assertTrue(str(card.get("kind", "")).strip(), f"Missing kind on {card['id']}")
            self.assertTrue(str(card.get("icon", "")).strip(), f"Missing icon on {card['id']}")

        ts_text = CORE_VOCAB_TS.read_text(encoding="utf-8")
        ts_core_ids = re.findall(r'id:\s*"((?:core_|punct_)[a-z0-9_]+)"', ts_text)
        ts_ess_ids = re.findall(r'id:\s*"(ess_[a-z0-9_]+)"', ts_text)
        self.assertEqual(set(ts_core_ids), set(core_ids), "Core vocabulary ID mismatch between Python and TypeScript")
        self.assertEqual(
            set(ts_ess_ids),
            set(core_vocabulary.ESSENTIAL_IDS),
            "Essential phrase ID mismatch between Python and TypeScript",
        )


class Eve421DashboardAccuracyTests(_EveHttpTestCase):
    def _seed_day_event(self, day: str, kind: str, cards: list[str], count: int = 1):
        with self.server.workspace.database.connect() as conn:
            for idx in range(count):
                conn.execute(
                    """
                    INSERT INTO device_events (id, profile_id, kind, outcome, local_day, created_at, card_ids, dirty)
                    VALUES (?, 1, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        f"ev_{day}_{kind}_{idx}",
                        kind,
                        "matched" if kind == "practice" else None,
                        day,
                        1768900000 + idx,
                        json.dumps(cards),
                    ),
                )

    def _seed_completed_lesson(self, day: str, lesson_id: str):
        st, res = self.api(
            "lessons/progress",
            {
                "lessonId": lesson_id,
                "day": day,
                "stepIndex": 0,
                "totalSteps": 1,
                "action": "complete_step",
            },
        )
        self.assertEqual(st, 200, res)

    def test_dashboard_1d_7d_30d_boundaries_across_year_rollover_and_profile_isolation(self):
        st, _ = self.api("parent/privacy", {"history": True, "ai": False}, token=self.token)
        self.assertEqual(st, 200)

        today = dt.date(2026, 1, 20)
        day_str = today.isoformat()

        # Day 1 (today: 2026-01-20): 2 aac, 1 practice, 1 lesson -> inside Today, 7d, 30d
        self._seed_day_event(day_str, "aac", ["I", "want", "water"], count=2)
        self._seed_day_event(day_str, "practice", ["water"], count=1)
        self._seed_completed_lesson(day_str, "auto_need")

        # Day 7 (6 days ago: 2026-01-14): 3 aac -> inside 7d and 30d, NOT Today
        day_7 = (today - dt.timedelta(days=6)).isoformat()
        self._seed_day_event(day_7, "aac", ["I", "want", "milk"], count=3)

        # Day 8 (7 days ago: 2026-01-13): 4 aac, 1 scenario, 1 lesson -> EXCLUDED from 7d, INCLUDED in 30d!
        day_8 = (today - dt.timedelta(days=7)).isoformat()
        self._seed_day_event(day_8, "aac", ["I", "eat", "apple"], count=4)
        self._seed_day_event(day_8, "scenario", [], count=1)
        self._seed_completed_lesson(day_8, "auto_food")

        # Day 30 (29 days ago: 2025-12-22): 5 aac -> INCLUDED in 30d, EXCLUDED from 7d!
        day_30 = (today - dt.timedelta(days=29)).isoformat()
        self._seed_day_event(day_30, "aac", ["happy"], count=5)

        # Day 31 (30 days ago: 2025-12-21): 9 aac -> EXCLUDED from 30d, counted in previousSummary30!
        day_31 = (today - dt.timedelta(days=30)).isoformat()
        self._seed_day_event(day_31, "aac", ["sleep"], count=9)

        st, state = self.api(f"parent/state?day={day_str}", token=self.token)
        self.assertEqual(st, 200, state)

        # Window lengths
        self.assertEqual(len(state["days"]), 7)
        self.assertEqual(len(state["days30"]), 30)

        # Strict numeric separation between Today (1d), 7d, and 30d
        self.assertEqual(state["summaryToday"]["aac"], 2)
        self.assertEqual(state["summaryToday"]["practice"], 1)
        self.assertEqual(state["summaryToday"]["lessonsCompleted"], 1)

        # 7d = Day 1 (2) + Day 7 (3) = 5 aac
        self.assertEqual(state["summary7"]["aac"], 5)
        self.assertEqual(state["summary7"]["scenario"], 0)
        self.assertEqual(state["summary7"]["lessonsCompleted"], 1)
        self.assertEqual(state["activeDays"]["current"], 2)

        # 30d = Day 1 (2) + Day 7 (3) + Day 8 (4) + Day 30 (5) = 14 aac (Day 31 excluded!)
        self.assertEqual(state["summary30"]["aac"], 14)
        self.assertEqual(state["summary30"]["scenario"], 1)
        self.assertEqual(state["summary30"]["lessonsCompleted"], 2)
        self.assertEqual(state["activeDays30"]["current"], 4)
        self.assertEqual(state["previousSummary30"]["aac"], 9)

        # Top card usage differs properly between 7d and 30d
        self.assertNotIn("happy", state["cardUsage"])
        self.assertEqual(sum(entry["aac"] for entry in state["cardUsage30"]["happy"].values()), 5)
        self.assertNotIn("sleep", state["cardUsage30"])

        # Multi-profile isolation: Profile B must see strictly 0
        pid_b, tok_b = self.create_profile("Bé Bình")
        self.api("parent/privacy", {"history": True, "ai": False}, token=tok_b, profile=pid_b)
        st_b, state_b = self.api(f"parent/state?day={day_str}", token=tok_b, profile=pid_b)
        self.assertEqual(st_b, 200)
        self.assertEqual(state_b["summary30"]["aac"], 0)

        # Disabling history stops recording new events without silently wiping old records
        self.api("parent/privacy", {"history": False, "ai": False}, token=self.token)
        st_ev, ev_res = self.api(
            "event",
            {"id": "11111111-2222-4333-8444-555555555555", "day": day_str, "kind": "aac", "cardIds": ["I", "want"]},
        )
        self.assertEqual(st_ev, 200)
        self.assertFalse(ev_res["recorded"])
        st_off, off_state = self.api(f"parent/state?day={day_str}", token=self.token)
        self.assertEqual(st_off, 200)
        self.assertFalse(off_state["history"])
        self.assertEqual(off_state["summary30"]["aac"], 14)

        # Explicit PIN-confirmed history deletion zeroes dashboard counts cleanly
        st_del, del_res = self.api("parent/erase", {"scope": "history", "pin": PIN}, token=self.token)
        self.assertEqual(st_del, 200, del_res)
        st_zero, zero_state = self.api(f"parent/state?day={day_str}", token=self.token)
        self.assertEqual(st_zero, 200)
        self.assertEqual(zero_state["summary30"]["aac"], 0)
        self.assertEqual(zero_state["summary7"]["aac"], 0)
        self.assertEqual(zero_state["cardUsage30"], {})


class Eve421AdaptiveLearningRegressionTests(_EveHttpTestCase):
    def test_three_synthetic_profiles_mastery_recalc_daily_lessons_sync_and_no_reset(self):
        day = "2026-02-10"
        # Enable history on Profile A (default)
        self.api("parent/privacy", {"history": True, "ai": False}, token=self.token)

        # Create Profile B & Profile C
        pid_b, tok_b = self.create_profile("Bé B")
        self.api("parent/privacy", {"history": True, "ai": False}, token=tok_b, profile=pid_b)
        pid_c, tok_c = self.create_profile("Bé C")
        self.api("parent/privacy", {"history": True, "ai": False}, token=tok_c, profile=pid_c)

        # Profile A: complete a lesson first to prove recalculation NEVER resets completed lessons
        st, _ = self.api(
            "lessons/progress",
            {
                "lessonId": "auto_need",
                "day": day,
                "stepIndex": 0,
                "totalSteps": 1,
                "action": "complete_step",
            },
        )
        self.assertEqual(st, 200)

        # Baseline learning path for Profile A
        st, initial_a = self.api(f"parent/learning-path?day={day}&locale=vi", token=self.token)
        self.assertEqual(st, 200)
        self.assertTrue(initial_a["recommendations"])

        # Parent confirms 'topic:need' mastered on Profile A
        st, upd_a = self.api(
            "parent/learning-path",
            {
                "operation": "update",
                "nodeId": "topic:need",
                "state": "parent_confirmed",
                "note": "Bé dùng vững chủ đề này.",
                "day": day,
                "locale": "vi",
            },
            token=self.token,
        )
        self.assertEqual(st, 200, upd_a)
        self.assertEqual(upd_a["state"], "parent_confirmed")
        path_a = upd_a["path"]
        need_row = next(t for t in path_a["topics"] if t["nodeId"] == "topic:need")
        self.assertEqual(need_row["state"], "parent_confirmed")
        self.assertEqual(need_row["overrideSource"], "parent")
        self.assertEqual(path_a["recalculation"]["status"], "changed")
        deprio_ids = [item["topicId"] for item in path_a["recalculation"]["deprioritized"]]
        self.assertIn("need", deprio_ids)

        # Priority #1 recommendation shifted away from beginner lesson on already-mastered 'need'
        top_rec = path_a["recommendations"][0]
        self.assertNotEqual((top_rec["topicId"], top_rec["kind"]), ("need", "lesson"))

        # Idempotent recalculate with no new changes returns honest "unchanged"
        st, recalc_a = self.api(
            "parent/learning-path",
            {"operation": "recalculate", "day": day, "locale": "vi"},
            token=self.token,
        )
        self.assertEqual(st, 200)
        self.assertEqual(recalc_a["recalculation"]["status"], "unchanged")

        # Completed lesson session is strictly preserved!
        st, lessons_a = self.api(f"lessons?day={day}&locale=vi")
        self.assertEqual(st, 200)
        self.assertGreaterEqual(lessons_a["completedToday"], 1)

        # Profile B: Parent marks 'topic:food' as needs_review -> pulls to Step 1 & syncs DailyLessons!
        st, upd_b = self.api(
            "parent/learning-path",
            {
                "operation": "update",
                "nodeId": "topic:food",
                "state": "needs_review",
                "note": "Ôn nhẹ món ăn quen thuộc",
                "day": day,
                "locale": "vi",
            },
            token=tok_b,
            profile=pid_b,
        )
        self.assertEqual(st, 200, upd_b)
        path_b = upd_b["path"]
        food_row = next(t for t in path_b["topics"] if t["nodeId"] == "topic:food")
        self.assertEqual(food_row["state"], "needs_review")
        self.assertEqual(food_row["overrideSource"], "parent")
        self.assertEqual(path_b["recommendations"][0]["topicId"], "food")
        self.assertEqual(path_b["recommendations"][0]["kind"], "review")

        st, daily_b = self.api(f"lessons?day={day}&locale=vi", profile=pid_b)
        self.assertEqual(st, 200)
        self.assertIn("food", [ls["topicId"] for ls in daily_b["lessons"]])

        # Profile C: Brand new with zero events/overrides -> insufficient_data + isolated from A & B
        st, recalc_c = self.api(
            "parent/learning-path",
            {"operation": "recalculate", "day": day, "locale": "vi"},
            token=tok_c,
            profile=pid_c,
        )
        self.assertEqual(st, 200)
        self.assertEqual(recalc_c["recalculation"]["status"], "insufficient_data")
        need_c = next(t for t in recalc_c["topics"] if t["nodeId"] == "topic:need")
        self.assertNotEqual(need_c["state"], "parent_confirmed")


class Eve421VoicePrivacyAndAudioFeedbackTests(_EveHttpTestCase):
    def test_cloud_voice_reply_sends_text_only_zero_audio_bytes(self):
        captured: list[tuple[str, dict, int]] = []

        class _FakeSession:
            owner_id = "owner-123"

        class _FakeAccount:
            configured = True
            session = _FakeSession()

            def _post(self, path, body, session, timeout=15):
                captured.append((path, dict(body), timeout))
                return {"status": "ok", "provider": "gemini", "text": "Con uống nước mát nhé!"}

        dc = chat_store.DeviceChat(
            self.server.workspace.database,
            _FakeAccount(),
            lambda _tok: True,
            profile="prof_1",
        )
        res = dc._cloud_voice_reply(
            "Con muốn uống nước",
            "vi",
            [{"role": "child", "text": "Xin chào"}],
            {"ageGroup": "5-6", "replyLength": "short", "topics": ["daily"]},
        )
        self.assertIsNotNone(res)
        reply, _meta = res
        self.assertEqual(reply.text, "Con uống nước mát nhé!")
        self.assertEqual(len(captured), 1)
        path, payload, timeout = captured[0]
        self.assertEqual(path, "/functions/v1/voice-companion")
        self.assertEqual(timeout, 15)
        forbidden_keys = {"audio", "wav", "pcm", "audioBase64", "audio_base64", "recording", "blob", "audio_bytes"}
        self.assertEqual(set(payload.keys()) & forbidden_keys, set())
        self.assertEqual(payload["text"], "Con muốn uống nước")

    def test_cloud_voice_rejects_non_gemini_provider(self):
        class _FakeSession:
            owner_id = "owner-123"

        class _FakeAccount:
            configured = True
            session = _FakeSession()

            def _post(self, path, body, session, timeout=15):
                return {"status": "ok", "provider": "groq", "text": "A response from another provider."}

        dc = chat_store.DeviceChat(
            self.server.workspace.database,
            _FakeAccount(),
            lambda _tok: True,
            profile="prof_1",
        )
        res = dc._cloud_voice_reply(
            "Con muốn uống nước",
            "vi",
            [],
            {"ageGroup": "5-6", "replyLength": "short", "topics": ["daily"]},
        )
        self.assertIsNone(res)
        self.assertEqual(dc.last_cloud_status, "unavailable")

    def test_cloud_voice_hybrid_recovers_after_each_failure_without_retry_storm(self):
        calls: list[str] = []
        script = [
            ScenarioServiceError(503, "down"),
            ScenarioServiceError(429, "limit", "limit"),
            ScenarioServiceError(403, "consent", "consent_required"),
            {"status": "ok", "provider": "gemini", "text": "Con uống nước mát nhé!"},
        ]

        class _FakeSession:
            owner_id = "owner-123"

        class _FakeAccount:
            configured = True
            session = _FakeSession()

            def _post(self, path, body, session, timeout=15):
                calls.append(path)
                outcome = script.pop(0)
                if isinstance(outcome, Exception):
                    raise outcome
                return outcome

        dc = chat_store.DeviceChat(
            self.server.workspace.database,
            _FakeAccount(),
            lambda _tok: True,
            profile="prof_1",
        )
        config = {"ageGroup": "6-8", "replyLength": "short", "topics": ["daily"]}
        expected = ["unavailable", "limit", "consent_required", "ok"]
        for index, status in enumerate(expected, start=1):
            res = dc._cloud_voice_reply("Con muốn uống nước", "vi", [], config)
            self.assertEqual(dc.last_cloud_status, status)
            self.assertEqual(len(calls), index, "exactly one Edge call per turn")
            self.assertEqual(res is not None, status == "ok")

    def test_save_history_disabled_stores_zero_rows_and_zero_audio(self):
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16_000)
            wf.writeframes(b"\x00\x00" * 6400)
        wav_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        st, result = self.api(
            "chat/turn",
            {
                "id": "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
                "sessionId": "11111111-2222-4333-8444-555555555555",
                "locale": "vi",
                "text": "Con muốn uống sữa",
                "audio": wav_b64,
            },
        )
        self.assertEqual(st, 200, result)
        self.assertTrue(result["text"])
        self.assertFalse(result["saved"])
        with self.server.workspace.database.connect() as conn:
            row_count = conn.execute("SELECT COUNT(*) FROM companion_turns").fetchone()[0]
        self.assertEqual(row_count, 0)

    def test_audio_feedback_settings_persist_per_profile(self):
        pid_b, _tok_b = self.create_profile("Bé B")
        st, res = self.api(
            "parent/settings",
            {
                "columns": 2,
                "rate": 0.75,
                "autoRead": True,
                "translations": False,
                "audioFeedback": {
                    "readButtons": False,
                    "readTabs": True,
                    "readTopics": False,
                    "readCards": True,
                    "readSchedule": True,
                    "autoReadLessons": False,
                },
            },
            token=self.token,
        )
        self.assertEqual(st, 200, res)

        st, state_a = self.api("state?day=2026-02-10")
        self.assertEqual(st, 200)
        af_a = state_a["aacSettings"]["audioFeedback"]
        self.assertFalse(af_a["readButtons"])
        self.assertTrue(af_a["readTabs"])
        self.assertFalse(af_a["readTopics"])
        self.assertTrue(af_a["readCards"])
        self.assertTrue(af_a["readSchedule"])
        self.assertFalse(af_a["autoReadLessons"])

        # Profile B still has default audioFeedback (all True)
        st, state_b = self.api("state?day=2026-02-10", profile=pid_b)
        self.assertEqual(st, 200)
        af_b = state_b["aacSettings"]["audioFeedback"]
        self.assertTrue(af_b["readButtons"])
        self.assertTrue(af_b["readTopics"])
        self.assertTrue(af_b["autoReadLessons"])


if __name__ == "__main__":
    unittest.main()
