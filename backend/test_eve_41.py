"""Comprehensive regression & feature tests for EVE 4.1 backend modules."""

from __future__ import annotations

import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from backend import knowledge_graph, scenarios_v41
from backend.server import COOKIE_NAME, Database, EveHandler, EveServer


DAY = "2026-12-10"
PIN = "246810"


class Eve41BackendTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Database(Path(self.tmp.name) / "eve41.sqlite3")
        self.user = self.db.create_user("Parent", "parent41@example.test", "safe-password-123", "An")
        self.session_cookie = self.db.create_session(self.user["id"])
        self.server = EveServer(("127.0.0.1", 0), EveHandler, self.db)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.01})
        self.thread.start()
        self.origin = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.thread.join()
        self.server.server_close()
        self.tmp.cleanup()

    def api(self, path, body=None, token=None, profile=None):
        headers = {"Origin": self.origin, "Cookie": f"{COOKIE_NAME}={self.session_cookie}"}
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
            res = urlopen(req, timeout=5)
        except HTTPError as exc:
            res = exc
        with res:
            return res.status, json.load(res)

    def unlock(self, name="An", pin=PIN, profile=None):
        self.api("setup", {"name": name, "pin": pin, "confirmation": pin}, profile=profile)
        status, data = self.api("unlock", {"pin": pin}, profile=profile)
        self.assertEqual(status, 200, data)
        return data["token"]

    def test_auto_lock_policy_change_pin_and_five_speech_rates(self):
        gate = self.unlock()
        # Verify all 5 speech rates + configurable autoLockMinutes
        for rate in (0.5, 0.75, 1, 1.25, 1.5):
            st, _ = self.api("parent/settings", {
                "columns": 3, "rate": rate, "autoRead": True, "translations": True, "autoLockMinutes": 10,
            }, token=gate)
            self.assertEqual(st, 200)
        st, state = self.api(f"state?day={DAY}")
        self.assertEqual(st, 200)
        self.assertEqual(state["settings"]["rate"], 1.5)
        self.assertEqual(state["autoLockMinutes"], 10)

        # Reject invalid rate and invalid autoLockMinutes
        self.assertEqual(self.api("parent/settings", {
            "columns": 3, "rate": 2.0, "autoRead": True, "translations": False,
        }, token=gate)[0], 400)
        self.assertEqual(self.api("parent/session-policy", {"autoLockMinutes": 7}, token=gate)[0], 400)
        self.assertEqual(self.api("parent/session-policy", {"autoLockMinutes": 15}, token=gate)[0], 200)

        # Change PIN requires correct current PIN
        self.assertEqual(self.api("parent/change-pin", {
            "currentPin": "000000", "newPin": "135791", "confirmation": "135791",
        }, token=gate)[0], 403)
        self.assertEqual(self.api("parent/change-pin", {
            "currentPin": PIN, "newPin": "135791", "confirmation": "135791",
        }, token=gate)[0], 200)
        self.assertEqual(self.api("unlock", {"pin": PIN})[0], 403)
        self.assertEqual(self.api("unlock", {"pin": "135791"})[0], 200)

    def test_dynamic_topics_crud_move_and_protection(self):
        gate = self.unlock()
        # Create new topic
        st, created = self.api("parent/topic", {
            "operation": "save", "vi": "Động vật", "en": "Animals", "icon": "paw", "color": "mint",
            "description": "Các bạn động vật gần gũi",
        }, token=gate)
        self.assertEqual(st, 200, created)
        topic_id = created["topic"]["id"]

        # Create a card inside the new dynamic topic
        st, _ = self.api("parent/card", {
            "operation": "save", "vi": "Con mèo", "en": "Cat", "category": topic_id, "kind": "noun", "icon": "paw",
        }, token=gate)
        self.assertEqual(st, 200)
        card_id = self.api(f"state?day={DAY}")[1]["cards"][0]["id"]

        # Cannot archive topic while it still holds cards without moving them
        self.assertEqual(self.api("parent/topic", {"operation": "archive", "id": topic_id}, token=gate)[0], 400)
        # Cannot delete built-in topic
        self.assertEqual(self.api("parent/topic", {"operation": "delete", "id": "need"}, token=gate)[0], 400)

        # Duplicate topic, then archive original while moving its card to duplicate
        st, dup = self.api("parent/topic", {"operation": "duplicate", "id": topic_id}, token=gate)
        self.assertEqual(st, 200)
        dup_id = dup["topic"]["id"]
        st, archived = self.api("parent/topic", {
            "operation": "archive", "id": topic_id, "moveToTopicId": dup_id,
        }, token=gate)
        self.assertEqual(st, 200, archived)
        self.assertEqual(archived["movedCards"], 1)
        cards = self.api(f"state?day={DAY}")[1]["cards"]
        self.assertEqual(cards[0]["id"], card_id)
        self.assertEqual(cards[0]["category"], dup_id)

    def test_unified_planner_date_scoping_overlaps_copy_and_versions(self):
        gate = self.unlock()
        # Add two overlapping activities on DAY
        st1, res1 = self.api("parent/plan", {
            "operation": "save", "planDate": DAY, "startTime": "08:00", "endTime": "08:30",
            "titleVi": "Ôn thẻ sáng", "titleEn": "Morning cards", "activityType": "aac", "cardId": "milk",
        }, token=gate)
        self.assertEqual(st1, 200, res1)
        st2, res2 = self.api("parent/plan", {
            "operation": "save", "planDate": DAY, "startTime": "08:15", "endTime": "08:45",
            "titleVi": "Bài học ngắn", "activityType": "lesson",
        }, token=gate)
        self.assertEqual(st2, 200, res2)
        self.assertEqual(len(res2["day"]["overlaps"]), 1)

        # Verify next day is untouched (date isolation)
        st_w, week = self.api(f"parent/plan?day={DAY}", token=gate)
        self.assertEqual(st_w, 200)
        day_map = {d["date"]: d for d in week["days"]}
        self.assertEqual(len(day_map[DAY]["items"]), 2)
        self.assertEqual(len(day_map["2026-12-11"]["items"]), 0)

        # Copy day to 2026-12-11 and publish version snapshot
        self.assertEqual(self.api("parent/plan", {
            "operation": "copy-day", "sourceDate": DAY, "targetDates": ["2026-12-11"],
        }, token=gate)[0], 200)
        st_pub, pub = self.api("parent/plan", {"operation": "publish-week", "weekStart": "2026-12-07"}, token=gate)
        self.assertEqual(st_pub, 200)
        version_id = pub["versionId"]

        # Delete an item, then restore version and confirm item returns
        first_id = res1["item"]["id"]
        self.assertEqual(self.api("parent/plan", {"operation": "delete", "id": first_id}, token=gate)[0], 200)
        self.assertEqual(self.api("parent/plan", {"operation": "restore-version", "versionId": version_id}, token=gate)[0], 200)
        restored = self.api(f"parent/plan?day={DAY}", token=gate)[1]
        self.assertEqual(len({d["date"]: d for d in restored["days"]}[DAY]["items"]), 2)

        # Child marks activity done
        self.assertEqual(self.api("plan/mark", {"id": first_id, "done": True})[0], 200)
        today_plan = self.api(f"state?day={DAY}")[1]["todayPlan"]
        self.assertTrue(any(i["id"] == first_id and i["done"] for i in today_plan["items"]))

    def test_knowledge_graph_cycle_detection_and_profile_differentiated_path(self):
        gate1 = self.unlock(name="Minh")
        # Create second profile "Lan"
        st, p2 = self.api("profiles", {"operation": "create", "name": "Lan"}, token=gate1)
        self.assertEqual(st, 200)
        p2_id = p2["id"]
        gate2 = self.api("unlock", {"pin": PIN}, profile=p2_id)[1]["token"]

        # Profile 1 enables history and struggles with 'milk' ('again')
        self.api("parent/privacy", {"history": True, "ai": False}, token=gate1)
        self.api("learning/review", {"locale": "vi", "cardId": "milk", "rating": "again", "day": DAY})

        # Profile 2 has parent confirm 'need' mastered and practices 'food'
        self.api("parent/privacy", {"history": True, "ai": False}, token=gate2, profile=p2_id)
        self.api(f"parent/learning-path?day={DAY}&locale=vi", token=gate2, profile=p2_id)
        self.assertEqual(self.api("parent/learning-path", {
            "nodeId": "topic:need", "state": "parent_confirmed", "note": "Bé dùng rất vững",
        }, token=gate2, profile=p2_id)[0], 200)

        path1 = self.api(f"parent/learning-path?day={DAY}&locale=vi", token=gate1)[1]
        path2 = self.api(f"parent/learning-path?day={DAY}&locale=vi", token=gate2, profile=p2_id)[1]

        # Path 1 prioritizes gentle review of 'milk'; Path 2 moves past 'need' onto 'food'
        self.assertEqual(path1["recommendations"][0]["kind"], "review")
        self.assertIn("milk", path1["recommendations"][0]["cardIds"])
        self.assertEqual(path2["recommendations"][0]["kind"], "lesson")
        self.assertEqual(path2["recommendations"][0]["topicId"], "food")

        # Verify cycle detection in Knowledge Graph
        with self.db.connect() as conn:
            self.assertTrue(knowledge_graph.would_create_cycle(conn, "topic:food", "topic:need", "PREREQUISITE"))
            with self.assertRaises(ValueError):
                knowledge_graph.add_edge_safe(conn, "topic:food", "topic:need", "PREREQUISITE")

    def test_daily_lessons_10_types_and_idempotent_pause_resume(self):
        self.unlock()
        st, payload = self.api(f"lessons?day={DAY}&locale=vi")
        self.assertEqual(st, 200, payload)
        self.assertGreaterEqual(len(payload["lessons"]), 3)
        kinds_present = {step["kind"] for lesson in payload["lessons"] for step in lesson["steps"]}
        self.assertEqual(len(kinds_present), 10)  # All 10 microlearning activity types present!

        lesson = payload["lessons"][0]
        total = len(lesson["steps"])
        # Start, complete step 0, pause, resume, re-send step 0 (must not double count)
        s0 = self.api("lessons/progress", {"lessonId": lesson["id"], "day": DAY, "stepIndex": 0, "totalSteps": total, "action": "complete_step"})[1]
        self.api("lessons/progress", {"lessonId": lesson["id"], "sessionId": s0["sessionId"], "day": DAY, "stepIndex": 1, "totalSteps": total, "action": "pause"})
        s_dup = self.api("lessons/progress", {"lessonId": lesson["id"], "sessionId": s0["sessionId"], "day": DAY, "stepIndex": 0, "totalSteps": total, "action": "complete_step"})[1]
        self.assertEqual(s_dup["completedSteps"], [0])
        for idx in range(1, total):
            done = self.api("lessons/progress", {"lessonId": lesson["id"], "sessionId": s0["sessionId"], "day": DAY, "stepIndex": idx, "totalSteps": total, "action": "complete_step"})[1]
        self.assertEqual(done["status"], "completed")
        self.assertEqual(done["stars"], 3)

    def test_scenario_graph_100_nodes_validation_and_22_builtins(self):
        gate = self.unlock()
        self.assertGreaterEqual(len(scenarios_v41.BUILTIN_SCENARIOS_V41), 20)
        # Every built-in scenario passes graph validation
        valid_cards = {c["id"]: c for c in self.server.workspace._learning_cards(None)}
        for sc in scenarios_v41.BUILTIN_SCENARIOS_V41:
            rep = scenarios_v41.validate_scenario_graph(sc, valid_cards)
            self.assertTrue(rep["valid"], f"Built-in {sc['id']} invalid: {rep['errors']}")

        # Build a valid 100-node multi-turn scenario
        nodes_100 = [
            {
                "id": f"n{i}", "kind": "prompt", "vi": f"Lượt {i}", "en": f"Turn {i}",
                "options": [{"id": f"o{i}", "vi": "Tiếp", "en": "Next", "replyVi": "Tốt!", "replyEn": "Good!", "nextNodeId": f"n{i+1}"}],
            }
            for i in range(1, 100)
        ]
        nodes_100.append({"id": "n100", "kind": "ending", "vi": "Hoàn thành!", "en": "Done!", "options": []})
        st, saved = self.api("parent/scenario-v41", {
            "operation": "save", "vi": "Kịch bản 100 lượt", "en": "100-turn story",
            "entryNodeId": "n1", "nodes": nodes_100,
        }, token=gate)
        self.assertEqual(st, 200, saved)
        self.assertEqual(saved["validation"]["nodeCount"], 100)

        # Reject unescaped infinite cycle
        cycle_nodes = [
            {"id": "n1", "kind": "prompt", "vi": "A", "options": [{"id": "o1", "vi": "Qua B", "nextNodeId": "n2"}]},
            {"id": "n2", "kind": "prompt", "vi": "B", "options": [{"id": "o2", "vi": "Lại A", "nextNodeId": "n1"}]},
            {"id": "n3", "kind": "ending", "vi": "Kết", "options": []},
        ]
        st_bad, err = self.api("parent/scenario-v41", {
            "operation": "save", "vi": "Vòng lặp", "entryNodeId": "n1", "nodes": cycle_nodes,
        }, token=gate)
        self.assertEqual(st_bad, 400, err)

    def test_ai_content_studio_d1_d4_checkpoint_idempotency_and_honest_offline(self):
        gate = self.unlock()
        # Reject PII prompt
        self.assertEqual(self.api("parent/content-studio", {
            "operation": "create", "jobType": "topic_pack", "topicPrompt": "Số điện thoại 0912345678",
        }, token=gate)[0], 400)

        # Without Cloud login, requesting Cloud AI fails honestly (never faked!)
        st_cloud, job_cloud = self.api("parent/content-studio", {
            "operation": "create", "jobType": "topic_pack", "topicPrompt": "Động vật", "useOfflineStarter": False,
        }, token=gate)
        self.assertEqual(st_cloud, 200)
        self.assertEqual(job_cloud["job"]["status"], "failed")
        self.assertIn(
            job_cloud["job"]["provider"],
            ("offline", "signin_required", "cloud_not_configured", "auth_required"),
        )

        # Retries of a failed Cloud job retain the same record.
        payload = {"operation": "create", "jobType": "topic_pack", "topicPrompt": "Phương tiện",
                   "idempotencyKey": str(uuid4())}
        first = self.api("parent/content-studio", payload, token=gate)[1]["job"]
        retry = self.api("parent/content-studio", payload, token=gate)[1]["job"]
        self.assertEqual(first["id"], retry["id"])
        self.assertEqual(first["status"], "failed")
        self.assertEqual(self.api("parent/content-studio", {
            **payload, "useOfflineStarter": True,
        }, token=gate)[0], 400)


if __name__ == "__main__":
    unittest.main()
