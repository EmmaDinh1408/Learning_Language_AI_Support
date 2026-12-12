"""Route child workspaces to separate databases and Supabase profile namespaces."""

import re
import time
import json
from threading import RLock
from urllib.parse import parse_qsl, urlencode
from uuid import uuid4

from .chat_store import utc_now
from .scenario_account import ScenarioAccount, ScenarioServiceError
from .workspace import DEFAULT_PREFERENCES, INITIAL_SCHEDULE, Workspace, WorkspaceError, label, require


PRIMARY = "00000000-0000-0000-0000-000000000000"
PROFILE_ID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
CLOUD_TABLES = {
    "eve_device_workspace": "eve_profile_workspace",
    "eve_device_events": "eve_profile_events",
    "eve_device_marks": "eve_profile_marks",
    "eve_device_history_deletions": "eve_profile_deletions",
    "eve_chat_turns": "eve_profile_turns",
    "eve_chat_memories": "eve_profile_memories",
}


class ProfileAccount(ScenarioAccount):
    def __init__(self, identity, profile):
        super().__init__()
        self.identity = identity
        self.profile = profile
        self.bound_owner = None

    def _request(self, method, path, body, session=None, *args, **kwargs):
        if self.bound_owner and session and (not self.identity.session or self.identity.session.owner_id != self.bound_owner):
            raise ScenarioServiceError(401, "Phiên của hồ sơ đã thay đổi.")
        return super()._request(method, path, body, session, *args, **kwargs)

    def data(self, method, path, body, session):
        table, _, query = path.partition("?")
        if self.profile and table in CLOUD_TABLES:
            table = CLOUD_TABLES[table]
            params = dict(parse_qsl(query))
            params["profile_id"] = f"eq.{self.profile}"
            if "on_conflict" in params:
                params["on_conflict"] = params["on_conflict"].replace("owner_id", "owner_id,profile_id", 1)
            if isinstance(body, list):
                body = [{**row, "profile_id": self.profile} for row in body]
            elif isinstance(body, dict):
                body = {**body, "profile_id": self.profile}
            path = table + "?" + urlencode(params)
        return super().data(method, path, body, session)

    def rpc(self, name, body, session):
        if self.profile and name == "eve_clear_device_history":
            name, body = "eve_clear_profile_history", {**body, "child": self.profile}
        return super().rpc(name, body, session)

    def refresh(self, session):
        if self.identity.session and self.identity.session.owner_id == session.owner_id:
            with self.identity.refresh_lock:
                current = self.identity.session
                if current and current.owner_id == session.owner_id:
                    if current.access_token == session.access_token:
                        current = self.identity.refresh(current)
                    if self.session is session:
                        self.replace(current)
                        return current
            raise ScenarioServiceError(401, "Phiên của hồ sơ đã thay đổi.")
        return super().refresh(session)

    def remote_logout(self, session):
        if not self.identity.session or self.identity.session != session:
            super().remote_logout(session)


class ProfileCatalog:
    def __init__(self, database, primary, identity):
        self.database = database
        self.identity = identity
        self.workspaces = {PRIMARY: primary}
        self.lock = RLock()
        with database.connect() as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS eve_children (
                    id TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
                    deleted INTEGER NOT NULL DEFAULT 0, remote INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX IF NOT EXISTS eve_children_account ON eve_children(account_id, deleted);
                CREATE TABLE IF NOT EXISTS eve_active_child (
                    account_id TEXT PRIMARY KEY, profile_id TEXT NOT NULL
                );
            """)
            if "cloud_primary" not in {row["name"] for row in connection.execute("PRAGMA table_info(eve_children)")}:
                connection.execute("ALTER TABLE eve_children ADD COLUMN cloud_primary INTEGER NOT NULL DEFAULT 0")

    def _default(self, connection, user):
        owner = user["id"]
        legacy = self.workspaces[PRIMARY]._row(connection)
        legacy_cloud = legacy and legacy["workspace_sync_owner"]
        if not legacy_cloud or user.get("externalId") == legacy_cloud:
            connection.execute("INSERT OR IGNORE INTO eve_children(id,account_id) VALUES (?,?)", (PRIMARY, owner))
        row = connection.execute(
            """SELECT c.id FROM eve_children c LEFT JOIN eve_active_child a ON c.account_id=a.account_id
               WHERE c.account_id=? AND c.deleted=0 ORDER BY (c.id=a.profile_id) DESC,c.id LIMIT 1""", (owner,),
        ).fetchone()
        if row:
            return row["id"]
        profile = str(uuid4())
        connection.execute("INSERT INTO eve_children(id,account_id,cloud_primary) VALUES (?,?,?)",
                           (profile, owner, int(user.get("authProvider") == "supabase")))
        return profile

    def resolve(self, user, requested=None):
        if not user:
            require(requested is None or requested == PRIMARY, "Hãy đăng nhập.", 401)
            return PRIMARY, self.workspaces[PRIMARY]
        with self.lock, self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if requested and requested != PRIMARY:
                require(bool(PROFILE_ID.fullmatch(requested)), "Hồ sơ không hợp lệ.", 404)
            profile = requested or self._default(connection, user)
            # A pre-4.0 workspace is claimed once by its first authenticated local account.
            if profile == PRIMARY:
                self._default(connection, user)
            row = connection.execute("SELECT * FROM eve_children WHERE id=? AND account_id=? AND deleted=0",
                                     (profile, user["id"])).fetchone()
            require(row, "Hồ sơ không khả dụng trên thiết bị này.", 404)
            return profile, self._workspace(profile, cloud_primary=bool(row["cloud_primary"]))

    def _workspace(self, profile, cloud_primary=False):
        if profile not in self.workspaces:
            path = self.database.path.with_name(self.database.path.stem + "-children") / (profile + ".sqlite3")
            remote = None if cloud_primary else profile
            account = ProfileAccount(self.identity, remote)
            self.workspaces[profile] = Workspace(type(self.database)(path), account=account, profile=remote)
        return self.workspaces[profile]

    def attach(self, profile, workspace, user):
        if isinstance(workspace.account, ProfileAccount) and user.get("authProvider") == "supabase":
            session = self.identity.session
            if session and session.owner_id == user.get("externalId"):
                workspace.account.bound_owner = session.owner_id
                if workspace.account.session is not session:
                    workspace.account.replace(session)

    def list(self, user, profile, current, token):
        with current.database.connect() as connection:
            current._parent(current._row(connection), token, int(time.time()))
        session = self.identity.session
        cloud = session and user.get("externalId") == session.owner_id
        if cloud:
            try:
                rows = self.identity.data("GET", "eve_child_profiles?select=id,name,archived", None, session)
                if isinstance(rows, list):
                    archived = []
                    with self.lock, self.database.connect() as connection:
                        connection.execute("BEGIN IMMEDIATE")
                        for row in rows:
                            identifier = row["id"]
                            require(bool(PROFILE_ID.fullmatch(identifier)), "Mã hồ sơ không hợp lệ.", 502)
                            connection.execute("""
                                INSERT INTO eve_children(id,account_id,name,deleted,remote) VALUES (?,?,?,?,1)
                                ON CONFLICT(id) DO UPDATE SET name=excluded.name, deleted=max(deleted,excluded.deleted), remote=1
                                WHERE account_id=excluded.account_id
                            """, (identifier, user["id"], row["name"], int(row["archived"])))
                            if row["archived"]:
                                archived.append(identifier)
                    for identifier in archived:
                        self.forget_local(user, identifier)
            except ScenarioServiceError:
                pass  # The offline catalog remains usable.
        with self.database.connect() as connection:
            rows = list(connection.execute("SELECT id,name,remote FROM eve_children WHERE account_id=? AND deleted=0 ORDER BY id",
                                           (user["id"],)))
        profiles = []
        for item in rows:
            name = item["name"]
            workspace = self.workspaces.get(item["id"])
            if workspace:
                with workspace.database.connect() as connection:
                    linked = workspace._row(connection)
                    if linked:
                        name = linked["name"]
            profiles.append({"id": item["id"], "name": name or (user.get("childName") if item["id"] == profile else "Bé"),
                             "cloud": bool(item["remote"])})
        return {"current": profile, "profiles": profiles}

    def forget_local(self, user, identifier):
        with self.lock, self.database.connect() as catalog:
            matched = catalog.execute("UPDATE eve_children SET deleted=1,name='' WHERE id=? AND account_id=?",
                                      (identifier, user["id"])).rowcount
        if matched:
            path = self.database.path.with_name(self.database.path.stem + "-children") / (identifier + ".sqlite3")
            if identifier == PRIMARY or path.is_file():
                with self.lock:
                    workspace = self._workspace(identifier)
                with workspace.sync_lock, workspace.database.connect() as connection:
                    workspace.account_generation += 1
                    workspace.account.detach()
                    connection.execute("DELETE FROM device_profile WHERE id=1")
                    connection.execute("DELETE FROM device_history_deletions")

    def mutate(self, user, profile, current, body, token):
        operation = body.get("operation")
        with self.lock, current.database.connect() as connection:
            parent = current._row(connection)
            current._parent(parent, token, int(time.time()))
            if operation == "create":
                name = label(body.get("name"), maximum=30)
                identifier = str(uuid4())
                with self.database.connect() as catalog:
                    catalog.execute("BEGIN IMMEDIATE")
                    count = catalog.execute("SELECT count(*) FROM eve_children WHERE account_id=? AND deleted=0", (user["id"],)).fetchone()[0]
                    require(count < 10, "Tối đa 10 hồ sơ trên một thiết bị.", 409)
                    catalog.execute("INSERT INTO eve_children(id,account_id,name) VALUES (?,?,?)", (identifier, user["id"], name))
                self._initialize(self._workspace(identifier), name, parent)
                return {"id": identifier}
            identifier, target = self.resolve(user, body.get("id"))
            require(operation in ("select", "rename", "delete") and body.get("id") == identifier,
                    "Thao tác hồ sơ không hợp lệ.")
            if operation == "select":
                self._initialize(target, self._name(identifier, user), parent)
                with self.database.connect() as catalog:
                    catalog.execute("""INSERT INTO eve_active_child VALUES (?,?)
                                    ON CONFLICT(account_id) DO UPDATE SET profile_id=excluded.profile_id""",
                                    (user["id"], identifier))
                if identifier != profile:
                    with current.database.connect() as db:
                        db.execute("UPDATE device_profile SET gate_hash=NULL,gate_until=0 WHERE id=1")
                current.account_generation += 1
                if identifier != profile and profile != PRIMARY:
                    current.account.detach()
                return {"id": identifier}
            if operation == "rename":
                name = label(body.get("name"), maximum=30)
                self._initialize(target, name, parent)
                with target.database.connect() as db:
                    db.execute("UPDATE device_profile SET name=?,updated_at=?,sync_dirty=1 WHERE id=1",
                               (name, utc_now()))
                with self.database.connect() as catalog:
                    catalog.execute("UPDATE eve_children SET name=? WHERE id=?", (name, identifier))
                return {"id": identifier}
            require(body.get("confirmation") == self._name(identifier, user, target),
                    "Nhập đúng tên hồ sơ để xóa.", 409)
            if "pin" in body and body.get("pin") is not None:
                import hmac
                from .workspace import pin_hash, pin_value
                supplied_pin = pin_value(body.get("pin"))
                require(hmac.compare_digest(parent["verifier"], pin_hash(supplied_pin, parent["salt"])),
                        "PIN xác nhận không đúng.", 403)
            require(identifier != profile, "Hãy chuyển sang hồ sơ khác trước khi xóa.", 409)
            with target.sync_lock:
                session = self.identity.session
                with self.database.connect() as catalog:
                    remote = catalog.execute("SELECT remote FROM eve_children WHERE id=?", (identifier,)).fetchone()["remote"]
                with target.database.connect() as db:
                    row = target._row(db)
                    chat = target.chat._settings(db)
                    remote = remote or bool(row and row["workspace_sync_owner"]) or bool(chat and chat["linked_owner"])
                if remote:
                    require(session and user.get("externalId") == session.owner_id,
                            "Kết nối tài khoản đồng bộ trước khi xóa hồ sơ.", 409)
                    try:
                        self.identity.rpc("eve_archive_child_profile", {"child": identifier}, session)
                    except ScenarioServiceError as exc:
                        raise WorkspaceError(exc.status, "Chưa xóa được hồ sơ trên máy chủ. Hãy thử lại khi có mạng.") from exc
                with self.database.connect() as catalog:
                    catalog.execute("UPDATE eve_children SET deleted=1,name='' WHERE id=?", (identifier,))
                with target.database.connect() as db:
                    db.execute("DELETE FROM device_profile WHERE id=1")
                    db.execute("DELETE FROM device_history_deletions")
                target.account_generation += 1
                target.account.detach()
            return {"id": identifier}

    def _name(self, identifier, user, target=None):
        if target:
            with target.database.connect() as connection:
                row = target._row(connection)
                if row:
                    return row["name"]
        with self.database.connect() as connection:
            row = connection.execute("SELECT name FROM eve_children WHERE id=?", (identifier,)).fetchone()
        return row["name"] or user.get("childName") or "Bé"

    @staticmethod
    def _initialize(workspace, name, source):
        with workspace.database.connect() as connection:
            connection.execute("""
                INSERT OR IGNORE INTO device_profile (id,name,salt,verifier,settings,schedule,updated_at,sync_dirty)
                VALUES (1,?,?,?,?,?,'',1)
            """, (name, source["salt"], source["verifier"], json.dumps(DEFAULT_PREFERENCES), json.dumps(INITIAL_SCHEDULE)))
