"""Comprehensive test suite for EVE 4.2.2 (Audio Runtime, AI Connectivity, Product Knowledge, Learning Integrity & 15-Topic Offline Generator)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from backend import content_studio
from backend.scenario_account import ScenarioServiceError
from backend.server import Database
from backend.workspace import Workspace
from model import companion


class _FakeCloudAccount:
    """Deterministic fake ScenarioAccount for testing all Cloud AI Health & Auth states."""

    def __init__(self, *, configured=True, signed_in=True, responses=None):
        self.configured = configured
        self.session = SimpleNamespace(access_token="tok_valid", owner_id="owner_123") if (configured and signed_in) else None
        self._responses = responses or {}
        self.calls = []

    def _request(self, method, path, payload, session, timeout=5, limit=16384):
        self.calls.append((method, path, payload))
        outcome = self._responses.get(path)
        if isinstance(outcome, Exception):
            raise outcome
        if callable(outcome):
            return outcome(payload, session)
        return outcome if outcome is not None else {
            "status": "ok",
            "provider": "gemini",
            "primaryModel": "gemini-2.5-flash",
            "modelsConfigured": 3,
        }

    def refresh(self, session):
        raise ScenarioServiceError(401, "Phiên Cloud đã hết hạn.")

    def detach(self):
        old = self.session
        self.session = None
        return old

    def remote_logout(self, session):
        return None


class Eve422Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "eve_422.sqlite"
        self.db = Database(self.db_path)
        self.ws = Workspace(self.db)
        self.day = "2026-12-10"
        self._call("POST", "setup", {"name": "Bé Na", "pin": "246810", "confirmation": "246810"})
        unlocked = self._call("POST", "unlock", {"pin": "246810"})
        self.token = unlocked["token"]

    def tearDown(self):
        self.tmp.cleanup()

    def _call(self, method, path, body=None, query=None, token=None, ws=None):
        target = ws or self.ws
        return target.dispatch(method, path, query or {}, body or {}, token)

    # ── Milestone C / C+ / E: Cloud AI Health & Unified Auth ─────────────

    def test_ai_health_cloud_not_configured(self):
        self.ws.account = _FakeCloudAccount(configured=False, signed_in=False)
        res = self._call("GET", "parent/ai-health", query={"day": [self.day]}, token=self.token)
        self.assertEqual(res["state"], "CLOUD_NOT_CONFIGURED")
        self.assertFalse(res["auth"]["cloudConfigured"])
        self.assertFalse(res["auth"]["canInlineSignIn"])

    def test_ai_health_auth_required_uses_app_sign_in(self):
        self.ws.account = _FakeCloudAccount(configured=True, signed_in=False)
        res = self._call("GET", "parent/ai-health", query={"day": [self.day]}, token=self.token)
        self.assertEqual(res["state"], "AUTH_REQUIRED")
        self.assertTrue(res["auth"]["cloudConfigured"])
        self.assertFalse(res["auth"]["cloudSignedIn"])
        self.assertFalse(res["auth"]["canInlineSignIn"])

    def test_ai_health_cloud_ready_and_cached_and_refresh(self):
        fake = _FakeCloudAccount(configured=True, signed_in=True)
        self.ws.account = fake
        first = self._call("GET", "parent/ai-health", query={"day": [self.day]}, token=self.token)
        self.assertEqual(first["state"], "CLOUD_READY")
        self.assertFalse(first["cached"])
        self.assertEqual(first["services"]["contentStudio"]["primaryModel"], "gemini-2.5-flash")
        calls_after_first = len(fake.calls)

        second = self._call("GET", "parent/ai-health", query={"day": [self.day]}, token=self.token)
        self.assertTrue(second["cached"])
        self.assertEqual(len(fake.calls), calls_after_first)

        refreshed = self._call("GET", "parent/ai-health", query={"day": [self.day], "refresh": ["1"]}, token=self.token)
        self.assertFalse(refreshed["cached"])
        self.assertGreater(len(fake.calls), calls_after_first)

    def test_ai_health_edge_not_deployed_404(self):
        self.ws.account = _FakeCloudAccount(
            configured=True,
            signed_in=True,
            responses={"/functions/v1/content-studio": ScenarioServiceError(404, "NOT_FOUND")},
        )
        res = self._call("GET", "parent/ai-health", query={"day": [self.day], "refresh": ["1"]}, token=self.token)
        self.assertEqual(res["state"], "EDGE_NOT_DEPLOYED")
        self.assertEqual(res["services"]["contentStudio"]["httpStatus"], 404)

    def test_ai_health_auth_expired_401(self):
        self.ws.account = _FakeCloudAccount(
            configured=True,
            signed_in=True,
            responses={"/functions/v1/content-studio": ScenarioServiceError(401, "Unauthorized")},
        )
        res = self._call("GET", "parent/ai-health", query={"day": [self.day], "refresh": ["1"]}, token=self.token)
        self.assertEqual(res["state"], "AUTH_EXPIRED")

    def test_ai_health_provider_not_configured(self):
        self.ws.account = _FakeCloudAccount(
            configured=True,
            signed_in=True,
            responses={"/functions/v1/content-studio": {"status": "unavailable", "state": "PROVIDER_NOT_CONFIGURED", "provider": "gemini"}},
        )
        res = self._call("GET", "parent/ai-health", query={"day": [self.day], "refresh": ["1"]}, token=self.token)
        self.assertEqual(res["state"], "PROVIDER_NOT_CONFIGURED")

    # ── Milestone D: Product Knowledge & Honest Neutral Fallback ──────────

    def test_product_knowledge_and_neutral_fallback(self):
        res_name = companion.reply("Ứng dụng này tên gì?", "vi", [], [])
        self.assertEqual(res_name.provider, "product_knowledge")
        self.assertIn("EVE", res_name.text)
        self.assertNotIn("nghỉ", res_name.text.lower())

        res_unknown = companion.reply("Xyzzy blargle qwerty", "vi", [], [])
        self.assertIn("chưa hiểu rõ", res_unknown.text.lower())
        self.assertNotIn("nghỉ không", res_unknown.text.lower())

    # ── Milestone F & G: Persistent Learning Sessions & Sentence Patterns ─

    def test_persistent_learning_sessions_survive_restart_when_history_on(self):
        self._call("POST", "parent/privacy", {"history": True, "ai": False}, token=self.token)

        plan1 = self._call("GET", "learning", query={"day": [self.day], "locale": ["vi"]})
        first_card_id = plan1["items"][0]["cardId"]
        after_review = self._call(
            "POST", "learning/review",
            {"day": self.day, "locale": "vi", "cardId": first_card_id, "rating": "remembered"},
        )
        self.assertEqual(after_review["completed"], 1)

        sp_init = self._call("GET", "learning/sentence-patterns", query={"day": [self.day], "locale": ["vi"]})
        self.assertGreaterEqual(len(sp_init["items"]), 10)
        first_pattern_id = sp_init["items"][0]["id"]

        self._call(
            "POST", "learning/session",
            {"day": self.day, "locale": "vi", "activityType": "sentence_patterns", "completedItemId": first_pattern_id, "currentStep": 1},
        )
        saved_dup = self._call(
            "POST", "learning/session",
            {"day": self.day, "locale": "vi", "activityType": "sentence_patterns", "completedItemId": first_pattern_id, "currentStep": 1},
        )
        self.assertEqual(saved_dup["completedItems"], [first_pattern_id])
        self.assertEqual(saved_dup["status"], "IN_PROGRESS")

        ws_restarted = Workspace(Database(self.db_path))
        plan_restarted = self._call("GET", "learning", query={"day": [self.day], "locale": ["vi"]}, ws=ws_restarted)
        self.assertEqual(plan_restarted["completed"], 1)
        self.assertEqual(plan_restarted["session"]["completedItems"], [first_card_id])

        sp_restarted = self._call("GET", "learning/sentence-patterns", query={"day": [self.day], "locale": ["vi"]}, ws=ws_restarted)
        self.assertEqual(sp_restarted["session"]["completedItems"], [first_pattern_id])
        self.assertEqual(sp_restarted["session"]["status"], "IN_PROGRESS")

    def test_privacy_boundary_history_off_keeps_active_tab_progress_without_analytics(self):
        plan1 = self._call("GET", "learning", query={"day": [self.day], "locale": ["vi"]})
        self.assertFalse(plan1["personalized"])
        card_id = plan1["items"][0]["cardId"]

        saved = self._call(
            "POST", "learning/session",
            {"day": self.day, "locale": "vi", "activityType": "vocabulary", "completedItemId": card_id, "currentStep": 1},
        )
        self.assertFalse(saved["persisted"])
        self.assertEqual(saved["completedItems"], [card_id])

        plan2 = self._call("GET", "learning", query={"day": [self.day], "locale": ["vi"]})
        self.assertEqual(plan2["completed"], 1)
        self.assertNotIn(card_id, [it["cardId"] for it in plan2["items"]])

        with self.db.connect() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM device_card_reviews").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM learning_sessions").fetchone()[0], 0)


    def test_semantic_validation_strips_banned_generic_cards_on_concrete_topic(self):
        with self.db.connect() as conn:
            clean, val = content_studio._d3_validate_draft(
                conn,
                {
                    "topic": {"vi": "Động vật", "en": "Animals"},
                    "cards": [
                        {"vi": "Con mèo", "en": "Cat"},
                        {"vi": "Nhìn xem", "en": "Look"},
                        {"vi": "Cầm lấy", "en": "Hold"},
                    ],
                },
                existing_cards=[],
                existing_topics=[],
            )
        self.assertEqual([c["vi"] for c in clean["cards"]], ["Con mèo"])
        self.assertGreaterEqual(len(val["warnings"]), 2)


if __name__ == "__main__":
    unittest.main()
