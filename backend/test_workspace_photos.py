import base64
import copy
import tempfile
import unittest
from datetime import date
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch

from backend.scenario_account import ScenarioServiceError, Session
from backend.server import Database
from backend.workspace import Workspace
from backend.workspace_photos import DATA_PREFIX
from backend.workspace_sync import synchronize


class PilotPhotoSyncTests(unittest.TestCase):
    def test_three_clients_retry_and_keep_photos_offline(self):
        owner = str(uuid4())
        objects = {}
        cloud_workspace = None
        fail_commit = True
        missing_photo = False
        enrolled = True

        def data(method, path, body, session):
            self.assertEqual(session.owner_id, owner)
            if path.startswith("eve_pilot_accounts?"):
                return [{"enabled": enrolled}]
            if not path.startswith("eve_device_workspace?"):
                return []
            return [copy.deepcopy(cloud_workspace)] if cloud_workspace else []

        def rpc(name, body, session):
            self.assertEqual(name, "eve_store_workspace_v5")
            nonlocal fail_commit
            if fail_commit:
                fail_commit = False
                raise ScenarioServiceError(503, "Temporary workspace failure")
            self.assertEqual(body["base"], cloud_workspace.get("server_updated"))
            revision = str(uuid4())
            cloud_workspace.clear()
            cloud_workspace.update(copy.deepcopy(body["snapshot"]), server_updated=revision)
            return revision

        def storage(method, path, image, session):
            self.assertEqual(session.owner_id, owner)
            if method == "GET":
                if missing_photo:
                    raise ScenarioServiceError(503, "Photo unavailable")
                return objects[path]
            if path in objects:
                raise ScenarioServiceError(409, "Already uploaded")
            objects[path] = image
            return b""

        with tempfile.TemporaryDirectory() as directory:
            devices = []
            for index in range(3):
                workspace = Workspace(Database(Path(directory) / f"device-{index}.db"))
                token = workspace.authorize_parent("357913", "Synthetic profile")["token"]
                workspace.account.replace(Session("fake-token", owner))
                workspace.dispatch("POST", "parent/workspace-sync", {}, {"enabled": True}, token)
                for name, side_effect in (("data", data), ("card_photo", storage), ("rpc", rpc)):
                    patcher = patch.object(workspace.account, name, side_effect=side_effect)
                    patcher.start()
                    self.addCleanup(patcher.stop)
                devices.append((workspace, token))

            first, pin = devices[0]
            second, _ = devices[1]
            third, _ = devices[2]
            cloud_workspace = {}
            jpg = b"\xff\xd8\xff\xe0synthetic\xff\xd9"
            photo = DATA_PREFIX + base64.b64encode(jpg).decode()
            first.dispatch("POST", "parent/card", {}, {
                "operation": "save", "vi": "Táo", "en": "Apple", "kind": "noun",
                "category": "food", "photo": photo,
            }, pin)

            def cards(device):
                return device.dispatch("GET", "state", {"day": [date.today().isoformat()]}, {}, None)["cards"]

            self.assertEqual(synchronize(first)["status"], "pending")
            self.assertEqual(cards(first)[0]["photo"], photo)
            self.assertFalse(cloud_workspace)
            self.assertEqual(len(objects), 1)
            self.assertEqual(synchronize(first)["status"], "synced")
            remote_card = cloud_workspace["cards"][0]
            self.assertEqual(objects[remote_card["photoPath"]], jpg)
            self.assertNotIn("photo", remote_card)
            missing_photo = True
            for device in (second, third):
                with device.database.connect() as connection:
                    connection.execute("UPDATE device_profile SET sync_dirty = 0 WHERE id = 1")
            self.assertEqual(synchronize(second)["status"], "pending")
            self.assertEqual(cards(second), [])
            missing_photo = False
            self.assertTrue(synchronize(second)["changed"])
            self.assertTrue(synchronize(third)["changed"])
            self.assertEqual(cards(second)[0]["photo"], photo)
            self.assertEqual(cards(third)[0]["photo"], photo)

            enrolled = False
            first.dispatch("POST", "parent/card", {}, {
                "operation": "save", "id": remote_card["id"], "vi": "Quả táo", "en": "Apple",
                "kind": "noun", "category": "food", "photo": photo,
            }, pin)
            self.assertEqual(synchronize(first)["status"], "synced")
            self.assertEqual(cloud_workspace["cards"][0]["photoPath"], remote_card["photoPath"])
            self.assertEqual(len(objects), 1)
