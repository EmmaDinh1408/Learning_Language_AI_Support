import json
import tempfile
import threading
import unittest
from datetime import date
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from backend.profiles import PRIMARY, ProfileAccount
from backend.scenario_account import ScenarioAccount, Session
from backend.server import COOKIE_NAME, Database, EveHandler, EveServer
from backend.workspace import Workspace


class MultiProfileTests(unittest.TestCase):
    def test_v39_workspace_is_preserved_and_additional_profile_is_isolated(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Database(Path(directory) / "eve.sqlite3")
            owner = database.create_user("Parent", "owner@example.test", "password-123", "Existing")
            old = Workspace(database)
            gate = old.authorize_parent("357913", "Existing")["token"]
            old.dispatch("POST", "parent/card", {}, {
                "operation": "save", "vi": "Existing card", "en": "Existing card", "kind": "noun",
                "category": "food", "photo": "data:image/jpeg;base64,/9j/4P/Z",
            }, gate)
            old.dispatch("POST", "parent/privacy", {}, {"history": True, "ai": False}, gate)
            day = date.today().isoformat()
            old.dispatch("POST", "event", {}, {"kind": "aac", "day": day, "id": str(uuid4()), "cardIds": ["water"]}, None)
            old_id = str(uuid4())
            with database.connect() as connection:
                connection.execute("""INSERT INTO companion_turns
                    (id,profile_id,session_id,created_at,changed_at,locale,child,eve,provider)
                    VALUES (?,1,?,'2026-12-09T00:00:00Z','2026-12-09T00:00:00Z','vi','Old words','Reply','local')""",
                    (old_id, str(uuid4())))

            with EveServer(("127.0.0.1", 0), EveHandler, database) as server:
                runner = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
                runner.start()
                try:
                    token = database.create_session(owner["id"])
                    base = f"http://127.0.0.1:{server.server_port}/api/v2/"

                    def api(path, body=None, profile=None, pin=None, session=token):
                        headers = {"Content-Type": "application/json"}
                        if session:
                            headers["Cookie"] = f"{COOKIE_NAME}={session}"
                        if profile:
                            headers["X-Eve-Profile"] = profile
                        if pin:
                            headers["X-Eve-Parent"] = pin
                        request = Request(base + path, data=json.dumps(body).encode() if body is not None else None,
                                          headers=headers)
                        try:
                            response = urlopen(request, timeout=5)
                        except HTTPError as exc:
                            response = exc
                        with response:
                            return response.status, json.load(response)

                    state = "state?day=" + day
                    self.assertEqual(api(state, session=None)[1]["cards"], [])
                    self.assertEqual(api(state)[1]["cards"][0]["photo"], "data:image/jpeg;base64,/9j/4P/Z")
                    self.assertEqual(api(state)[1]["profileId"], PRIMARY)
                    pin = api("unlock", {"pin": "357913"})[1]["token"]
                    self.assertEqual(api("profiles", {"operation": "create", "name": "Second"})[0], 403)
                    code, record = api("profiles", {"operation": "create", "name": "Second"}, pin=pin)
                    self.assertEqual(code, 200, record)
                    child = record["id"]
                    self.assertEqual(api("profiles", {"operation": "select", "id": child}, pin=pin)[0], 200)
                    self.assertEqual(api(state)[1]["profileId"], child)
                    self.assertEqual(api(state, profile=child)[1]["cards"], [])
                    self.assertEqual(api("parent/state?day=" + day, profile=PRIMARY, pin=pin)[0], 403)
                    child_pin = api("unlock", {"pin": "357913"}, profile=child)[1]["token"]
                    self.assertFalse(api("parent/state?day=" + day, pin=child_pin)[1]["history"])
                    self.assertEqual(api("chat/parent", profile=child, pin=child_pin)[1]["turns"], [])
                    self.assertEqual(api("profiles", {"operation": "rename", "id": child, "name": "Second renamed"}, pin=child_pin)[0], 200)
                    self.assertEqual(api(state, profile=child)[1]["name"], "Second renamed")
                    stranger = database.create_user("Other", "other@example.test", "password-321", "Other child")
                    stranger_token = database.create_session(stranger["id"])
                    self.assertEqual(api(state, profile=PRIMARY, session=stranger_token)[0], 404)
                    self.assertEqual(api(state, profile=child, session=stranger_token)[0], 404)
                    self.assertEqual(api(state, session=stranger_token)[1]["cards"], [])
                    self.assertEqual(api("profiles", {"operation": "select", "id": PRIMARY}, pin=child_pin)[0], 200)
                    primary_pin = api("unlock", {"pin": "357913"}, profile=PRIMARY)[1]["token"]
                    self.assertEqual(api("chat/parent", profile=PRIMARY, pin=primary_pin)[1]["turns"][0]["child"], "Old words")
                    self.assertEqual(api("profiles", {"operation": "delete", "id": child, "confirmation": "wrong"}, pin=primary_pin)[0], 409)
                    self.assertEqual(api("profiles", {"operation": "delete", "id": child, "confirmation": "Second renamed"}, pin=primary_pin)[0], 200)
                    self.assertEqual(api(state, profile=child)[0], 404)
                    self.assertEqual(api(state, profile=PRIMARY)[1]["cards"][0]["vi"], "Existing card")
                finally:
                    server.shutdown()
                    runner.join()

    def test_cloud_scope_maps_rows_and_conflict_keys(self):
        from unittest.mock import patch
        profile = str(uuid4())
        session = Session("token", str(uuid4()))
        account = ProfileAccount(ScenarioAccount(), profile)
        rows = [{"id": "event"}]
        with patch.object(ScenarioAccount, "data") as data, patch.object(ScenarioAccount, "rpc") as rpc:
            account.data("POST", "eve_device_events?on_conflict=owner_id%2Cid", rows, session)
            method, table, sent, used_session = data.call_args.args
            self.assertEqual(method, "POST")
            self.assertIn("eve_profile_events?", table)
            self.assertIn("owner_id%2Cprofile_id%2Cid", table)
            self.assertIn(profile, table)
            self.assertEqual(sent, [{"id": "event", "profile_id": profile}])
            self.assertIs(used_session, session)
            account.rpc("eve_clear_device_history", {"cutoff": 10}, session)
            rpc.assert_called_once_with("eve_clear_profile_history", {"cutoff": 10, "child": profile}, session)
