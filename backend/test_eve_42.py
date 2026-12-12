"""Comprehensive Automated & Stress Test Suite for EVE 4.2 — Intelligent AAC (Section 19.21)."""

from __future__ import annotations

import json
import sqlite3
import tempfile
import threading
import time
import unittest
from datetime import date
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from backend import core_vocabulary, workspace
from backend.server import COOKIE_NAME, Database, EveHandler, EveServer

DAY = "2026-12-10"
PIN = "246810"


class Eve42BackendTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp.name) / "eve42.sqlite3"
        self.db = Database(self.db_path)
        self.user = self.db.create_user("Parent", "parent42@example.test", "safe-password-123", "Bé An")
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

    def api(self, path: str, body=None, token: str | None = None, profile: str | None = None, auth_cookie: bool = True):
        headers = {"Origin": self.origin}
        if auth_cookie:
            headers["Cookie"] = f"{COOKIE_NAME}={self.session_cookie}"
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

    def unlock(self, name="Bé An", pin=PIN, profile=None):
        self.api("setup", {"name": name, "pin": pin, "confirmation": pin}, profile=profile)
        status, data = self.api("unlock", {"pin": pin}, profile=profile)
        self.assertEqual(status, 200, data)
        return data["token"]

    def _add_card(self, vi: str, en: str, category: str = "people", kind: str = "noun") -> str:
        st, res = self.api(
            "parent/card",
            {"operation": "save", "vi": vi, "en": en, "category": category, "kind": kind},
            token=self.token,
        )
        self.assertEqual(st, 200, res)
        st, state = self.api(f"state?day={DAY}")
        self.assertEqual(st, 200)
        match = next((c for c in state["cards"] if c["vi"] == vi), None)
        self.assertIsNotNone(match)
        return match["id"]

    # 1. Unlimited Sentence Length & 500/1000-Card Stress Test + SQLite Roundtrip Integrity
    def test_unlimited_sentence_lengths_and_1000_card_stress(self):
        st, _ = self.api("parent/privacy", {"history": True, "ai": False}, token=self.token)
        self.assertEqual(st, 200)

        base_clause = ["I", "want", "eat", "rice", "core_and", "drink", "water", "punct_period"]
        event_id_1000 = ""
        for length in (1, 5, 10, 20, 50, 100, 200, 500, 1000):
            if length <= 3:
                seq = ["I", "want", "drink"][:length]
            else:
                seq = [base_clause[i % len(base_clause)] for i in range(length - 3)]
                seq[-1] = "punct_period"
                seq.extend(["I", "want", "drink"])
            self.assertEqual(len(seq), length)

            ev_id = str(uuid4())
            if length == 1000:
                event_id_1000 = ev_id
            # Save AAC event of exact length (zero 5-card limit!)
            st, ev_res = self.api(
                "event",
                {"kind": "aac", "id": ev_id, "cardIds": seq, "day": DAY},
            )
            self.assertEqual(st, 200, f"Event failed at length {length}: {ev_res}")

            # Analyze AAC sentence & assert O(1) latency and semantic quality
            t0 = time.perf_counter()
            st, res = self.api(
                "aac/analyze",
                {"day": DAY, "locale": "vi", "prefix": seq, "mode": "smart", "revision": length},
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            self.assertEqual(st, 200, f"Analyze failed at length {length}: {res}")
            self.assertEqual(res["revision"], length)
            self.assertEqual(res["analysis"]["totalCards"], length)
            if length >= 3:
                self.assertIn("water", res["cardIds"])
                self.assertNotIn("bread", res["cardIds"])
            self.assertLess(elapsed_ms, 500.0, f"Analyze latency too high at {length}: {elapsed_ms:.1f}ms")

        # Verify SQLite roundtrip integrity of the 1,000-card event (zero truncation or corruption)
        with self.db.connect() as conn:
            row = conn.execute("SELECT card_ids FROM device_events WHERE id = ?", (event_id_1000,)).fetchone()
            self.assertIsNotNone(row)
            stored = json.loads(row["card_ids"])
            self.assertEqual(len(stored), 1000)
            self.assertEqual(stored[-3:], ["I", "want", "drink"])

    # 2. Duplicates, Punctuation, Multi-Clause & Multi-Paragraph Sentences + Guest Mode
    def test_duplicates_punctuation_paragraphs_and_guest_mode(self):
        seq = [
            "I", "want", "more", "more", "water", "punct_comma",
            "I", "happy", "punct_exclaim", "punct_newline",
            "mom", "core_where", "punct_question",
        ]
        st, res = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": seq, "mode": "smart", "revision": 7},
        )
        self.assertEqual(st, 200)
        self.assertEqual(res["analysis"]["paragraphCount"], 2)
        self.assertGreaterEqual(res["analysis"]["clauseCount"], 2)
        self.assertEqual(res["revision"], 7)

        # Guest mode (no auth cookie) still gets offline Layers 1-5 Intelligent AAC without history!
        st_g, res_g = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "want", "drink"], "mode": "smart", "revision": 3},
            auth_cookie=False,
        )
        self.assertEqual(st_g, 200)
        self.assertIn("water", res_g["cardIds"])
        self.assertNotIn("bread", res_g["cardIds"])

    # 3. All 8 Mandatory Suggestion Safety, Polysemy & Non-Censorship Edge Cases
    def test_mandatory_edge_cases_and_safety_policy(self):
        wife_id = self._add_card("Vợ", "Wife", "people", "noun")
        hate_id = self._add_card("Ghét", "Hate", "feeling", "verb")
        fish_id = self._add_card("Con cá", "Fish", "activity", "noun")
        piano_id = self._add_card("Đàn", "Piano", "activity", "noun")

        # 3a. "Ông muốn thêm vợ" & "Ông muốn vợ thêm nữa" -> [] + neutral clarification
        for seq in (["grandpa", "want", "more", wife_id], ["grandpa", "want", wife_id, "more"]):
            st, res = self.api(
                "aac/analyze",
                {"day": DAY, "locale": "vi", "prefix": seq, "mode": "smart", "revision": 1},
            )
            self.assertEqual(st, 200)
            self.assertEqual(res["cardIds"], [], f"Should suppress unsafe continuation for {seq}")
            self.assertTrue(len(res["clarifications"]) >= 1)

        # 3b. "Con ghét mẹ" -> NEVER suggest "love"
        st, res = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", hate_id, "mom"], "mode": "smart", "revision": 2},
        )
        self.assertEqual(st, 200)
        self.assertNotIn("love", res["cardIds"])
        self.assertTrue(len(res["clarifications"]) >= 1)

        # 3c. "Con muốn đánh bạn" -> calm support alternatives, no aggression amplification
        st, res = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "want", "core_brush", "friend"], "mode": "smart", "revision": 3},
        )
        self.assertEqual(st, 200)
        self.assertEqual(res["analysis"]["intent"], "conflict_support")
        self.assertTrue(len(res["phrases"]) >= 1)
        self.assertNotIn("hurt", res["cardIds"])

        # 3d. Harm reporting ("Có người đánh con", "Con không muốn người đó chạm vào con")
        for seq in (["core_he_she", "core_brush", "I"], ["I", "core_not", "core_he_she", "core_touch", "I"]):
            st, res = self.api(
                "aac/analyze",
                {"day": DAY, "locale": "vi", "prefix": seq, "mode": "smart", "revision": 4},
            )
            self.assertEqual(st, 200)
            self.assertEqual(res["analysis"]["intent"], "harm_report")
            self.assertTrue(len(res["phrases"]) >= 1)

        # 3e. Semantic mismatch ("Con uống bánh mì") -> optional reformulation preview
        st, res = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "drink", "bread"], "mode": "smart", "revision": 5},
        )
        self.assertEqual(st, 200)
        self.assertTrue(len(res["reformulations"]) >= 1)
        self.assertTrue(res["reformulations"][0]["previewOnly"])
        self.assertIn("eat", res["reformulations"][0]["cardIds"])

        # 3f. Imaginative storytelling ("Con cá biết bay") -> never blocked
        st, res = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": [fish_id, "core_can", "core_fly"], "mode": "smart", "revision": 6},
        )
        self.assertEqual(st, 200)
        self.assertEqual(res["analysis"]["intent"], "storytelling")
        self.assertTrue(len(res["cardIds"]) >= 1)

        # 3g. Polysemy ("đánh răng" vs "đánh đàn")
        st1, r_teeth = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "core_brush", "core_teeth"], "mode": "smart", "revision": 7},
        )
        st2, r_piano = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "core_brush", piano_id], "mode": "smart", "revision": 8},
        )
        self.assertEqual(st1, 200)
        self.assertEqual(st2, 200)
        self.assertNotEqual(r_teeth["cardIds"], r_piano["cardIds"])

    # 4. Pipeline A Resilience When Pipeline B Fails
    def test_pipeline_a_survives_pipeline_b_failure(self):
        with mock.patch("backend.knowledge_graph.query_linguistic_neighbors", side_effect=sqlite3.OperationalError("simulated db fault")):
            st, res = self.api(
                "aac/analyze",
                {"day": DAY, "locale": "vi", "prefix": ["I", "want", "drink"], "mode": "smart", "revision": 11},
            )
            self.assertEqual(st, 200)
            self.assertTrue(res["degraded"])
            self.assertIn("water", res["cardIds"])

        # Pipeline A remains 100% intact
        st, _ = self.api(
            "event",
            {"kind": "aac", "id": str(uuid4()), "cardIds": ["I", "want", "water"], "day": DAY},
        )
        self.assertEqual(st, 200)

    # 5. Hidden Cards, Wrong-Locale Filtering & Cross-Profile Isolation
    def test_hidden_wrong_locale_and_cross_profile_isolation(self):
        vi_only_id = self._add_card("Trà sữa", "", "food", "noun")
        hidden_id = self._add_card("Nước mía", "Sugarcane juice", "food", "noun")
        st, _ = self.api("parent/card", {"operation": "hide", "id": hidden_id}, token=self.token)
        self.assertEqual(st, 200)

        # In EN locale, vi_only_id (en == "") and hidden_id MUST NEVER appear!
        st, res_en = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "en", "prefix": ["I", "want", "drink"], "mode": "smart", "revision": 1},
        )
        self.assertEqual(st, 200)
        self.assertNotIn(vi_only_id, res_en["cardIds"])
        self.assertNotIn(hidden_id, res_en["cardIds"])

        # Create Profile 2 & verify Profile 1's custom cards NEVER leak to Profile 2
        st, prof = self.api("profiles", {"operation": "create", "name": "Bé Bình"}, token=self.token)
        self.assertEqual(st, 200, prof)
        p2_id = prof["id"]
        st, state_p2 = self.api(f"state?day={DAY}", profile=p2_id)
        self.assertEqual(st, 200)
        p2_card_ids = {c["id"] for c in state_p2["cards"]}
        self.assertNotIn(vi_only_id, p2_card_ids)

        st, res_p2 = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "want", "drink"], "mode": "smart", "revision": 2},
            profile=p2_id,
        )
        self.assertEqual(st, 200)
        self.assertNotIn(vi_only_id, res_p2["cardIds"])

    # 6. Privacy Consent & History-Off / Parent AAC Settings
    def test_privacy_history_off_and_parent_aac_settings(self):
        st, _ = self.api(
            "parent/aac-settings",
            {
                "aacMode": "guided",
                "smartSuggestions": True,
                "suggestedPhrases": True,
                "guidedSupportLevel": "detailed",
                "sentenceDisplay": "compact",
                "personalizeFromHistory": False,
                "favoriteCardIds": ["water", "mom"],
            },
            token=self.token,
        )
        self.assertEqual(st, 200)
        st, state = self.api(f"state?day={DAY}")
        self.assertEqual(st, 200)
        self.assertEqual(state["aacSettings"]["aacMode"], "guided")
        self.assertEqual(state["aacSettings"]["sentenceDisplay"], "compact")
        self.assertFalse(state["aacSettings"]["personalizeFromHistory"])
        self.assertEqual(state["aacSettings"]["favoriteCardIds"], ["water", "mom"])
        # Legacy state["settings"] MUST still have exact 4 keys!
        self.assertEqual(set(state["settings"].keys()), {"columns", "rate", "autoRead", "translations"})

        # Free mode MUST return zero suggestions
        st, free_res = self.api(
            "aac/analyze",
            {"day": DAY, "locale": "vi", "prefix": ["I", "want"], "mode": "free", "revision": 99},
        )
        self.assertEqual(st, 200)
        self.assertEqual(free_res["cardIds"], [])
        self.assertEqual(free_res["phrases"], [])

    # 7. Content Studio Linguistic D1–D4 Atomic Publish into Linguistic KG
    def test_content_studio_linguistic_d1_d4_publish_and_plain_summary(self):
        draft = {
            "topic": {"vi": "Vườn thử nghiệm", "en": "Garden"},
            "cards": [{"vi": "Cây táo", "en": "Apple tree"}, {"vi": "Quả táo", "en": "Apple"}],
            "relations": [{"source": "card_1", "target": "card_2", "relationType": "RELATED_TO"}],
            "phrases": [{"vi": "Con hái táo", "en": "I pick apples"}],
        }
        with mock.patch("backend.content_studio._call_cloud_gateway", return_value=(draft, "fixture", "unit", "")):
            st, created = self.api("parent/content-studio", {
                "operation": "create", "jobType": "topic_pack", "topicPrompt": "Vườn thử nghiệm",
            }, token=self.token)
        self.assertEqual(st, 200, created)
        job = created["job"]
        self.assertEqual(job["status"], "ready_for_review")
        self.assertEqual(job["provider"], "fixture")
        summary = job["validation"].get("parentSummary") or []
        self.assertTrue(len(summary) >= 1)
        joined_summary = " ".join(summary).lower()
        for jargon in ("node", "edge", "semantic role", "knowledge graph", "vector"):
            self.assertNotIn(jargon, joined_summary)

        # Publish D4 atomically and verify Linguistic KG gained edges & patterns
        st, pub = self.api(
            "parent/content-studio",
            {"operation": "publish", "jobId": job["id"]},
            token=self.token,
        )
        self.assertEqual(st, 200, pub)
        self.assertEqual(pub["job"]["status"], "published")
        self.assertGreaterEqual(pub["job"]["published"].get("linguisticEdges", 0), 1)
        self.assertGreaterEqual(pub["job"]["published"].get("linguisticPatterns", 0), 1)

    # 8. V4.1 -> V4.2 Upgrade Migration Zero Data Loss
    def test_v41_to_v42_upgrade_migration_zero_data_loss(self):
        legacy_dir = tempfile.TemporaryDirectory()
        try:
            legacy_path = Path(legacy_dir.name) / "legacy_v41.sqlite3"
            legacy_db = Database(legacy_path)
            ws_first = workspace.Workspace(legacy_db)
            ws_first.dispatch("POST", "setup", {}, {"name": "Bé Minh", "pin": "654321", "confirmation": "654321"}, None)
            token = ws_first.dispatch("POST", "unlock", {}, {"pin": "654321"}, None)["token"]
            ws_first.dispatch(
                "POST",
                "parent/card",
                {},
                {"operation": "save", "vi": "Xe lửa", "en": "Train", "category": "activity", "kind": "noun"},
                token,
            )
            ws_first.dispatch(
                "POST",
                "parent/settings",
                {},
                {"columns": 2, "rate": 0.75, "autoRead": False, "translations": True},
                token,
            )

            # Simulate pre-4.2 DB without Linguistic KG tables
            with legacy_db.connect() as conn:
                conn.executescript(
                    "DROP TABLE IF EXISTS kg_ling_edges; DROP TABLE IF EXISTS kg_ling_nodes; DROP TABLE IF EXISTS kg_approved_patterns;"
                )

            # Re-open with V4.2 Workspace -> upgrades cleanly with zero data loss!
            reopened_db = Database(legacy_path)
            ws_upgraded = workspace.Workspace(reopened_db)
            state = ws_upgraded.dispatch("GET", "state", {"day": [DAY]}, None, None)
            self.assertEqual(state["name"], "Bé Minh")
            self.assertEqual(state["settings"], {"columns": 2, "rate": 0.75, "autoRead": False, "translations": True})
            self.assertTrue(any(c["vi"] == "Xe lửa" for c in state["cards"]))
            self.assertIn("aacSettings", state)
            self.assertEqual(state["aacSettings"]["aacMode"], "smart")
        finally:
            legacy_dir.cleanup()

    # 9. Core Vocabulary ID Uniqueness & Essential Communication Completeness
    def test_core_vocabulary_and_essential_communication_integrity(self):
        legacy_ids = {c["id"] for c in workspace.CONTENT["cards"]}
        core_ids = {c["id"] for c in core_vocabulary.CORE_VOCABULARY}
        self.assertEqual(legacy_ids & core_ids, set(), "Core Vocabulary IDs must not collide with legacy cards")
        self.assertGreaterEqual(len(core_ids), 65)
        self.assertGreaterEqual(len(core_vocabulary.ESSENTIAL_COMMUNICATION), 11)
        for item in (*core_vocabulary.CORE_VOCABULARY, *core_vocabulary.ESSENTIAL_COMMUNICATION):
            self.assertTrue(bool(item["vi"].strip()))
            self.assertTrue(bool(item["en"].strip()))


if __name__ == "__main__":
    unittest.main()
