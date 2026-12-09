"""Device-local state and parent authorization for EVE Version 2."""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from datetime import date, timedelta
from http import HTTPStatus
from pathlib import Path
from threading import Lock
from urllib.parse import urlparse
from uuid import UUID

from . import adaptive_learning, parent_planner, smart_aac
from .scenario_account import ScenarioAccount, ScenarioServiceError
from .chat_store import DeviceChat, utc_now

CONTENT_PATH = Path(os.getenv("EVE_CONTENT_PATH") or Path(__file__).resolve().parents[1] / "frontend" / "src" / "content.json")
CONTENT = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
CARD_IDS = {card["id"] for card in CONTENT["cards"]}
CATEGORIES = {group["id"] for group in CONTENT["categories"]}
DEFAULT_PREFERENCES = {"columns": 3, "rate": 1, "autoRead": True, "translations": False}
INITIAL_SCHEDULE = [
    {"id": "wake", "vi": "Thức dậy và vệ sinh", "en": "Wake up and get ready", "cardId": "wash"},
    {"id": "breakfast", "vi": "Ăn sáng", "en": "Breakfast", "cardId": "eat"},
    {"id": "practice", "vi": "Luyện nói", "en": "Speaking practice", "cardId": None},
    {"id": "freeplay", "vi": "Chơi tự do", "en": "Free play", "cardId": "play"},
]


class WorkspaceError(Exception):
    def __init__(self, status, message, **details):
        super().__init__(message)
        self.status = status
        self.details = details


def require(condition, message, status=HTTPStatus.BAD_REQUEST):
    if not condition:
        raise WorkspaceError(status, message)


def label(value, minimum=1, maximum=80):
    require(isinstance(value, str) and minimum <= len(value.strip()) <= maximum, "Nhãn không hợp lệ.")
    return value.strip()


def local_date(value):
    try:
        result = date.fromisoformat(value)
        if result.isoformat() == value and result.year >= 2000:
            return result
    except (TypeError, ValueError):
        pass
    raise WorkspaceError(400, "Ngày địa phương không hợp lệ.")


def verify_uuid(value):
    require(isinstance(value, str) and len(value) == 36, "Mã lượt không hợp lệ.")
    try:
        return str(UUID(value))
    except ValueError as exc:
        raise WorkspaceError(400, "Mã lượt không hợp lệ.") from exc


def pin_hash(pin, salt):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 260_000)


def pin_value(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]{6}", value), "PIN phải gồm đúng 6 chữ số.")
    return value


def photo_data(value):
    if value is None:
        return None
    prefix = "data:image/jpeg;base64,"
    require(isinstance(value, str) and value.startswith(prefix) and len(value) <= 270_000, "Ảnh JPEG quá lớn hoặc không hợp lệ.")
    try:
        raw = base64.b64decode(value[len(prefix):], validate=True)
    except ValueError as exc:
        raise WorkspaceError(400, "Ảnh JPEG không hợp lệ.") from exc
    require(raw.startswith(b"\xff\xd8\xff") and raw.endswith(b"\xff\xd9"), "Ảnh JPEG không hợp lệ.")
    return value


class Workspace:
    def __init__(self, database, account=None, profile=None):
        self.database = database
        self.account = account or ScenarioAccount()
        self.profile = profile
        self.account_generation = 0
        self.sync_generation = None
        self.sync_lock = Lock()
        with database.connect() as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS device_profile (
                    id INTEGER PRIMARY KEY CHECK(id = 1), name TEXT NOT NULL,
                    salt BLOB NOT NULL, verifier BLOB NOT NULL,
                    failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
                    gate_hash TEXT, gate_until INTEGER NOT NULL DEFAULT 0,
                    settings TEXT NOT NULL, cards TEXT NOT NULL DEFAULT '[]',
                    schedule TEXT NOT NULL, history INTEGER NOT NULL DEFAULT 0,
                    ai INTEGER NOT NULL DEFAULT 0, account_revision INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL DEFAULT '', sync_dirty INTEGER NOT NULL DEFAULT 0,
                    workspace_sync_owner TEXT, scenarios TEXT NOT NULL DEFAULT '[]'
                );
                CREATE TABLE IF NOT EXISTS device_marks (
                    profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
                    item_id TEXT NOT NULL, local_day TEXT NOT NULL,
                    done INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT '',
                    dirty INTEGER NOT NULL DEFAULT 1,
                    PRIMARY KEY(profile_id, item_id, local_day)
                );
                CREATE TABLE IF NOT EXISTS device_events (
                    id TEXT PRIMARY KEY, profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL, outcome TEXT, local_day TEXT NOT NULL, created_at INTEGER NOT NULL,
                    dirty INTEGER NOT NULL DEFAULT 1, card_ids TEXT NOT NULL DEFAULT '[]'
                );
                CREATE INDEX IF NOT EXISTS device_events_day ON device_events(profile_id, local_day);
                CREATE TABLE IF NOT EXISTS device_history_deletions (
                    owner_id TEXT PRIMARY KEY, through INTEGER NOT NULL, dirty INTEGER NOT NULL
                );
                UPDATE device_profile SET gate_hash = NULL, gate_until = 0, ai = 0;
            """)
            self._ensure_sync_columns(connection)
            adaptive_learning.initialize(connection)
            parent_planner.initialize(connection)
        self.chat = DeviceChat(database, self.account, self._parent)
        self.chat.sync_active = self.sync_active

    @staticmethod
    def _ensure_sync_columns(connection):
        migrations = (
            ("device_profile", "updated_at", "TEXT NOT NULL DEFAULT ''"),
            ("device_profile", "sync_dirty", "INTEGER NOT NULL DEFAULT 0"),
            ("device_profile", "workspace_sync_owner", "TEXT"),
            ("device_profile", "scenarios", "TEXT NOT NULL DEFAULT '[]'"),
            ("device_marks", "done", "INTEGER NOT NULL DEFAULT 1"),
            ("device_marks", "updated_at", "TEXT NOT NULL DEFAULT ''"),
            ("device_marks", "dirty", "INTEGER NOT NULL DEFAULT 1"),
            ("device_events", "dirty", "INTEGER NOT NULL DEFAULT 1"),
            ("device_events", "card_ids", "TEXT NOT NULL DEFAULT '[]'"),
        )
        for table, column, spec in migrations:
            existing = {row["name"] for row in connection.execute(f"PRAGMA table_info({table})")}
            if column not in existing:
                connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {spec}")

    def sync(self):
        from .workspace_sync import ensure_remote_profile, synchronize
        if not self.sync_lock.acquire(blocking=False):
            return {"status": "busy", "changed": False}
        try:
            self.sync_generation = self.account_generation
            if self.profile or self.account.configured:
                with self.database.connect() as connection:
                    row = self._row(connection)
                    settings = self.chat._settings(connection)
                    session = self.account.session
                    sharing = self.workspace_sync_allowed(row) or (
                        session and settings and settings["cloud_sync"] and settings["linked_owner"] == session.owner_id
                    )
                if row and sharing:
                    try:
                        if not ensure_remote_profile(self, row["name"], session):
                            return {"status": "archived", "changed": False, "chat": "off"}
                    except ScenarioServiceError as exc:
                        return {"status": "signin" if exc.status == 401 else "pending", "changed": False, "chat": "pending"}
            workspace_result = synchronize(self)
            chat_result = self.chat.sync()
            return {
                "status": workspace_result["status"],
                "changed": workspace_result["changed"],
                "chat": chat_result["status"],
            }
        finally:
            self.sync_generation = None
            self.sync_lock.release()

    def sync_active(self):
        return self.sync_generation is None or self.sync_generation == self.account_generation

    @staticmethod
    def _row(connection):
        return connection.execute("SELECT * FROM device_profile WHERE id = 1").fetchone()

    @staticmethod
    def _profile(row):
        require(row is not None, "Hãy thiết lập hồ sơ trước.", 409)
        return row

    def authorize_parent(self, pin, name=None):
        pin = pin_value(pin)
        now = int(time.time())
        salt = secrets.token_bytes(16)
        verifier = pin_hash(pin, salt)
        token = secrets.token_urlsafe(32)
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self._row(connection)
            if row is None:
                child_name = label(name, maximum=30)
                connection.execute(
                    """INSERT INTO device_profile
                    (id, name, salt, verifier, gate_hash, gate_until, settings, schedule, updated_at, sync_dirty)
                    VALUES (1, ?, ?, ?, ?, ?, ?, ?, '', 1)""",
                    (child_name, salt, verifier, hashlib.sha256(token.encode()).hexdigest(), now + 300,
                     json.dumps(DEFAULT_PREFERENCES), json.dumps(INITIAL_SCHEDULE)),
                )
            else:
                connection.execute(
                    """UPDATE device_profile
                    SET salt = ?, verifier = ?, failures = 0, locked_until = 0, gate_hash = ?, gate_until = ?
                    WHERE id = 1""",
                    (salt, verifier, hashlib.sha256(token.encode()).hexdigest(), now + 300),
                )
        return {"token": token}

    @staticmethod
    def _parent(row, token, now):
        recorded = row["gate_hash"] if row else None
        require(recorded and token and row["gate_until"] > now and row["locked_until"] <= now
                and hmac.compare_digest(recorded, hashlib.sha256(token.encode()).hexdigest()),
                "Góc phụ huynh đã khóa. Hãy nhập lại PIN.", 403)

    def _snapshot(self, connection, row, day, parent=False):
        connected = self.account.session is not None
        if not row:
            return {"name": None, "settings": DEFAULT_PREFERENCES, "cards": [], "schedule": [],
                    "scenarios": [], "branchEnabled": False, "connected": connected, "weeklyToday": {}}
        marks = {
            mark["item_id"] for mark in connection.execute(
                "SELECT item_id FROM device_marks WHERE profile_id = 1 AND local_day = ? AND done = 1", (day.isoformat(),)
            )
        }
        cards = json.loads(row["cards"])
        schedule = json.loads(row["schedule"])
        scenarios = json.loads(row["scenarios"])
        visible_ids = CARD_IDS | {card["id"] for card in cards if not card.get("hidden")}
        return {
            "name": row["name"], "settings": json.loads(row["settings"]),
            "cards": [card for card in cards if parent or not card.get("hidden")],
            "schedule": [{**item, "done": item["id"] in marks} for item in schedule if parent or not item.get("hidden")],
            "scenarios": scenarios if parent else [
                story for story in scenarios if story["published"] and
                all(card_id in visible_ids for card_id in [*story["end"], *(option["id"] for option in story["options"])])
            ],
            "branchEnabled": False, "connected": connected,
            "weeklyToday": parent_planner.today(connection, day, self._learning_cards(row)),
        }

    def _unlock(self, connection, row, body, now):
        row = self._profile(row)
        if row["locked_until"] > now:
            raise WorkspaceError(429, "Đang khóa tạm thời.", retryAfter=row["locked_until"] - now)
        pin = pin_value(body.get("pin"))
        if not hmac.compare_digest(row["verifier"], pin_hash(pin, row["salt"])):
            failures = row["failures"] + 1 if not row["locked_until"] else 1
            until = now + 30 if failures >= 5 else 0
            connection.execute("""
                UPDATE device_profile SET failures = ?, locked_until = ?,
                    gate_hash = CASE WHEN ? > 0 THEN NULL ELSE gate_hash END,
                    gate_until = CASE WHEN ? > 0 THEN 0 ELSE gate_until END
                WHERE id = 1
            """, (failures, until, until, until))
            # The invalid attempt must persist even though the HTTP request fails.
            connection.commit()
            raise WorkspaceError(429 if until else 403, "PIN không đúng.", attemptsLeft=max(0, 5 - failures), retryAfter=30 if until else 0)
        token = secrets.token_urlsafe(32)
        connection.execute(
            "UPDATE device_profile SET failures = 0, locked_until = 0, gate_hash = ?, gate_until = ? WHERE id = 1",
            (hashlib.sha256(token.encode()).hexdigest(), now + 300),
        )
        return {"token": token}

    def dispatch(self, method, path, query, body, token):
        now = int(time.time())
        if path == "sync" and method == "POST":
            return self.sync()
        if path == "branch" and method == "POST":
            return self._branch(body)
        if path in ("account/login", "parent/connect") and method == "POST":
            return self._connect(body, token, require_pin=path == "parent/connect")
        if path == "parent/erase" and method == "POST":
            return self._erase(body, token, now)
        if path in ("account/logout", "parent/disconnect") and method == "POST":
            with self.database.connect() as connection:
                connection.execute("BEGIN IMMEDIATE")
                if path == "parent/disconnect":
                    self._parent(self._row(connection), token, now)
                connection.execute("UPDATE device_profile SET ai = 0, account_revision = account_revision + 1 WHERE id = 1")
                self.account_generation += 1
                session = self.account.detach()
            self.account.remote_logout(session)
            return {"ok": True}

        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE" if method == "POST" and path != "aac/suggestions" else "BEGIN")
            row = self._row(connection)
            if method == "GET":
                if path == "gate":
                    return {"retryAfter": max(0, row["locked_until"] - now) if row else 0}
                day = local_date(query.get("day", [None])[0])
                if path == "state":
                    return self._snapshot(connection, row, day)
                if path == "learning":
                    return self._learning_plan(connection, row, query.get("locale", [None])[0], day)
                if path == "parent/state":
                    self._parent(row, token, now)
                    return self._parent_state(connection, row, day)
                if path == "parent/week":
                    self._parent(row, token, now)
                    locale = query.get("locale", [None])[0]
                    require(locale in ("vi", "en"), "Ngôn ngữ kế hoạch không hợp lệ.")
                    state = parent_planner.read(connection, day, locale)
                    return {**state, "suggestion": parent_planner.suggest(
                        connection, self._learning_cards(row), locale, day, bool(row["history"]))}
            if method != "POST":
                raise WorkspaceError(404, "Không tìm thấy thao tác.")
            if path == "setup":
                require(row is None, "Thiết bị đã có hồ sơ.", 409)
                name = label(body.get("name"), maximum=30)
                pin = pin_value(body.get("pin"))
                require(pin == body.get("confirmation"), "PIN xác nhận chưa khớp.")
                salt = secrets.token_bytes(16)
                connection.execute(
                    """INSERT INTO device_profile
                    (id, name, salt, verifier, settings, schedule, updated_at, sync_dirty)
                    VALUES (1, ?, ?, ?, ?, ?, '', 1)""",
                    (name, salt, pin_hash(pin, salt), json.dumps(DEFAULT_PREFERENCES), json.dumps(INITIAL_SCHEDULE)),
                )
                return {"ok": True}
            if path == "unlock":
                return self._unlock(connection, row, body, now)
            if path == "event":
                return self._event(connection, row, body, now)
            if path == "aac/suggestions":
                return self._aac_suggestions(connection, row, body)
            if path == "learning/review":
                return self._review(connection, row, body)
            if path == "mark":
                return self._mark(connection, row, body)
            if path.startswith("parent/"):
                self._parent(row, token, now)
                return self._parent_action(connection, row, path.removeprefix("parent/"), body, now)
        raise WorkspaceError(404, "Không tìm thấy thao tác.")

    def _parent_state(self, connection, row, day):
        start = day - timedelta(days=6)
        days = {(start + timedelta(days=offset)).isoformat(): {"aac": 0, "practice": 0, "scenario": 0} for offset in range(7)}
        for event in connection.execute("""
            SELECT local_day, kind, COUNT(*) AS n FROM device_events
            WHERE profile_id = 1 AND local_day BETWEEN ? AND ? GROUP BY local_day, kind
        """, (start.isoformat(), day.isoformat())):
            days[event["local_day"]][event["kind"]] = event["n"]
        usage = adaptive_learning.card_usage(connection, day)
        earlier = day - timedelta(days=7)
        previous_usage = adaptive_learning.card_usage(connection, earlier)
        previous_aac = connection.execute("""
            SELECT COUNT(*) FROM device_events WHERE profile_id=1 AND kind='aac' AND local_day BETWEEN ? AND ?
        """, ((earlier - timedelta(days=6)).isoformat(), earlier.isoformat())).fetchone()[0]
        active = {date for date, counts in days.items() if any(counts.values())}
        active.update(local_day for entries in usage.values() for local_day, counts in entries.items() if counts["review"])
        previous = connection.execute("""
            SELECT local_day FROM device_events WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
            UNION SELECT local_day FROM device_card_reviews WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
        """, ((start - timedelta(days=7)).isoformat(), (start - timedelta(days=1)).isoformat()) * 2).fetchall()
        return {
            **self._snapshot(connection, row, day, parent=True),
            "history": bool(row["history"]), "ai": False,
            "workspaceSync": self.workspace_sync_allowed(row),
            "canConnect": self.account.configured, "days": days,
            "cardUsage": usage,
            "activeDays": {"current": len(active), "previous": len(previous)},
            "previousSummary": {
                "aac": previous_aac,
                "distinct": sum(any(count["aac"] for count in records.values()) for records in previous_usage.values()),
                "reviews": sum(count["review"] for records in previous_usage.values() for count in records.values()),
            },
        }

    def _aac_suggestions(self, connection, row, body):
        day = local_date(body.get("day"))
        locale, prefix = body.get("locale"), body.get("prefix")
        require(locale in ("vi", "en"), "Ngôn ngữ gợi ý không hợp lệ.")
        require(isinstance(prefix, list) and len(prefix) <= 4 and
                all(isinstance(value, str) and 1 <= len(value) <= 64 for value in prefix), "Câu gợi ý không hợp lệ.")
        if not row or not row["history"]:
            return {"cardIds": []}
        visible = {card["id"] for card in self._learning_cards(row) if card.get(locale) and not card.get("hidden")}
        return {"cardIds": smart_aac.suggestions(connection, day, prefix, visible)}

    @staticmethod
    def _learning_cards(row):
        return [*CONTENT["cards"], *(json.loads(row["cards"]) if row else [])]

    def _learning_plan(self, connection, row, locale, day):
        require(locale in ("vi", "en"), "Ngôn ngữ ôn từ không hợp lệ.")
        return adaptive_learning.plan(connection, self._learning_cards(row), locale, day, bool(row and row["history"]))

    def _review(self, connection, row, body):
        locale, card_id, rating = (body.get(key) for key in ("locale", "cardId", "rating"))
        day = local_date(body.get("day"))
        require(locale in ("vi", "en"), "Ngôn ngữ ôn từ không hợp lệ.")
        require(rating in ("again", "remembered"), "Lựa chọn ôn từ không hợp lệ.")
        require(any(card["id"] == card_id and card.get(locale) and not card.get("hidden")
                    for card in self._learning_cards(row)), "Không tìm thấy thẻ ôn.", 404)
        self._profile(row)
        require(row["history"], "Hãy bật lưu lịch sử sử dụng để lưu lượt ôn.", 409)
        recorded = adaptive_learning.record_review(connection, card_id, locale, day, rating)
        return {**self._learning_plan(connection, row, locale, day), "recorded": recorded}

    def workspace_sync_allowed(self, row):
        session = self.account.session
        return bool(row and session and session.owner_id and row["workspace_sync_owner"] == session.owner_id)

    @staticmethod
    def _event(connection, row, body, now):
        if not row or not row["history"]:
            return {"recorded": False}
        kind = body.get("kind")
        outcome = body.get("outcome")
        require(kind in ("aac", "practice", "scenario"), "Loại lượt không hợp lệ.")
        require(outcome in ("matched", "other", "unavailable") if kind == "practice" else outcome is None,
                "Kết quả lượt không hợp lệ.")
        card_ids = body.get("cardIds", [])
        limit = {"aac": 5, "practice": 1, "scenario": 0}[kind]
        require(isinstance(card_ids, list) and len(card_ids) <= limit and all(isinstance(card, str) for card in card_ids),
                "Danh sách thẻ không hợp lệ.")
        known_cards = CARD_IDS | {card["id"] for card in json.loads(row["cards"])}
        require(all(card in known_cards for card in card_ids), "Không tìm thấy mã thẻ.")
        deletion = connection.execute("SELECT through FROM device_history_deletions WHERE owner_id = ?",
                                      (row["workspace_sync_owner"],)).fetchone()
        created = max(now, deletion["through"] + 1) if deletion else now
        cursor = connection.execute(
            """INSERT OR IGNORE INTO device_events
            (id, profile_id, kind, outcome, local_day, created_at, card_ids, dirty) VALUES (?, 1, ?, ?, ?, ?, ?, 1)""",
            (verify_uuid(body.get("id")), kind, outcome, local_date(body.get("day")).isoformat(), created, json.dumps(card_ids)),
        )
        return {"recorded": bool(cursor.rowcount)}

    def _mark(self, connection, row, body):
        self._profile(row)
        item_id, done = body.get("id"), body.get("done")
        require(any(item["id"] == item_id and not item.get("hidden") for item in json.loads(row["schedule"])),
                "Không tìm thấy hoạt động.", 404)
        require(type(done) is bool, "Trạng thái lịch không hợp lệ.")
        day = local_date(body.get("day")).isoformat()
        connection.execute(
            """INSERT INTO device_marks (profile_id, item_id, local_day, done, updated_at, dirty)
            VALUES (1, ?, ?, ?, ?, 1)
            ON CONFLICT(profile_id, item_id, local_day)
            DO UPDATE SET done = excluded.done, updated_at = excluded.updated_at, dirty = 1""",
            (item_id, day, int(done), utc_now()),
        )
        return {"ok": True}

    def _parent_action(self, connection, row, action, body, now):
        if action == "lock":
            connection.execute("UPDATE device_profile SET gate_hash = NULL, gate_until = 0 WHERE id = 1")
        elif action == "touch":
            connection.execute("UPDATE device_profile SET gate_until = ? WHERE id = 1", (now + 300,))
        elif action == "settings":
            columns, rate = body.get("columns"), body.get("rate")
            require(type(columns) is int and columns in (2, 3), "Lưới phải có 2 hoặc 3 cột.")
            require(type(rate) in (int, float) and rate in (0.8, 1), "Tốc độ không hợp lệ.")
            require(all(type(body.get(key)) is bool for key in ("autoRead", "translations")), "Cài đặt không hợp lệ.")
            settings = {key: body[key] for key in DEFAULT_PREFERENCES}
            connection.execute(
                "UPDATE device_profile SET settings = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                (json.dumps(settings), utc_now()),
            )
        elif action in ("card", "schedule"):
            self._edit_collection(connection, row, action, body)
        elif action == "scenario":
            self._edit_scenario(connection, row, body)
        elif action == "week":
            self._edit_week(connection, row, body)
        elif action == "privacy":
            history, ai = body.get("history"), body.get("ai")
            require(type(history) is bool and type(ai) is bool, "Lựa chọn quyền riêng tư không hợp lệ.")
            require(not ai, "AI trực tuyến cho trẻ đang tắt.", 409)
            connection.execute(
                "UPDATE device_profile SET history = ?, ai = 0 WHERE id = 1",
                (history,),
            )
        elif action == "workspace-sync":
            enabled = body.get("enabled")
            session = self.account.session
            require(type(enabled) is bool, "Lựa chọn đồng bộ không hợp lệ.")
            require(not enabled or session and session.owner_id, "Hãy kết nối tài khoản trước.", 409)
            owner = session.owner_id if enabled else None
            connection.execute("UPDATE device_profile SET workspace_sync_owner = ? WHERE id = 1", (owner,))
        else:
            raise WorkspaceError(404, "Không tìm thấy thao tác.")
        return {"ok": True}

    def _edit_week(self, connection, row, body):
        locale, operation = body.get("locale"), body.get("operation")
        require(locale in ("vi", "en"), "Ngôn ngữ kế hoạch không hợp lệ.")
        require(operation in ("save", "approve", "withdraw"), "Thao tác kế hoạch không hợp lệ.")
        day = local_date(body.get("week"))
        require(day.weekday() == 0 and day <= date.max - timedelta(days=6), "Chọn ngày thứ Hai của tuần.")
        state = parent_planner.read(connection, day, locale)
        require(type(body.get("revision")) is int and state["revision"] == body["revision"],
                "Kế hoạch đã thay đổi. Tải lại trước khi sửa.", 409)
        draft, approved = state["draft"], state["approved"]
        if operation == "withdraw":
            approved = None
        else:
            days = body.get("days")
            require(isinstance(days, list) and len(days) == 7, "Kế hoạch cần đủ bảy ngày.")
            visible = {card["id"] for card in self._learning_cards(row) if card.get(locale) and not card.get("hidden")}
            draft = []
            for item in days:
                require(isinstance(item, dict) and item.get("goal") in parent_planner.DAYS, "Mục tiêu không hợp lệ.")
                cards = item.get("cards")
                require(isinstance(cards, list) and len(cards) <= 5, "Mỗi ngày có tối đa năm thẻ.")
                require(all(isinstance(card, str) and card in visible for card in cards), "Có thẻ không còn hiển thị.")
                require(len(set(cards)) == len(cards), "Mỗi thẻ chỉ được chọn một lần mỗi ngày.")
                draft.append({"goal": item["goal"], "cards": [{"id": card, "reason": "parent"} for card in cards]})
            if operation == "approve":
                approved = draft
        parent_planner.write(connection, state["week"], locale, state, draft, approved)

    def _edit_scenario(self, connection, row, body):
        stories = json.loads(row["scenarios"])
        operation, story_id = body.get("operation"), body.get("id")
        index = next((i for i, story in enumerate(stories) if story["id"] == story_id), None)
        require(operation in ("save", "publish", "unpublish", "delete"), "Thao tác tình huống không hợp lệ.")
        require(index is not None or operation == "save" and story_id is None, "Không tìm thấy tình huống.", 404)
        if operation == "delete":
            stories.pop(index)
        elif operation == "unpublish":
            stories[index]["published"] = False
        else:
            cards = {card["id"]: card for card in self._learning_cards(row) if not card.get("hidden")}
            if operation == "save":
                require(index is not None or len(stories) < 12, "Đã đạt giới hạn 12 tình huống.")
                story = self._validate_scenario(body, cards, story_id or secrets.token_urlsafe(12))
                if index is None:
                    stories.append(story)
                else:
                    stories[index] = story
            else:
                self._validate_scenario(stories[index], cards, story_id)
                stories[index]["published"] = True
        connection.execute("UPDATE device_profile SET scenarios = ? WHERE id = 1", (json.dumps(stories),))

    @staticmethod
    def _validate_scenario(body, cards, story_id):
        def pair(values):
            require(isinstance(values, dict), "Nội dung tình huống không hợp lệ.")
            return {"vi": label(values.get("vi"), maximum=200), "en": label(values.get("en", ""), minimum=0, maximum=200)}

        title = pair(body)
        question = pair(body.get("question"))
        followup = pair(body.get("followup"))
        options = body.get("options")
        require(isinstance(options, list) and len(options) == 2, "Cần đúng hai thẻ trả lời.")
        branches = []
        for option in options:
            require(isinstance(option, dict), "Thẻ trả lời không hợp lệ.")
            card_id, replies = option.get("id"), option.get("branches")
            require(isinstance(card_id, str) and card_id in cards and isinstance(replies, list) and len(replies) == 1,
                    "Chọn thẻ đang hiển thị và nhập một lời đáp cho mỗi thẻ.")
            branches.append({"id": card_id, "branches": [{"id": "reply", **pair(replies[0])}]})
        require(branches[0]["id"] != branches[1]["id"], "Hai thẻ trả lời phải khác nhau.")
        end = body.get("end")
        require(isinstance(end, list) and 1 <= len(end) <= 2 and all(isinstance(item, str) and item in cards for item in end),
                "Chọn một hoặc hai thẻ kết thúc đang hiển thị.")
        require(len(set(end)) == len(end), "Hai thẻ kết thúc phải khác nhau.")
        english = [title["en"], question["en"], followup["en"], *(option["branches"][0]["en"] for option in branches)]
        if any(english):
            require(all(english) and all(cards[card_id].get("en") for card_id in [*end, *(option["id"] for option in branches)]),
                    "Điền đủ nội dung tiếng Anh và chọn thẻ có nhãn tiếng Anh.")
        return {
            "id": story_id, **title, "question": question, "followup": followup, "options": branches,
            "end": end, "published": False,
        }

    def _erase(self, body, token, now):
        session = None
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self._row(connection)
            self._parent(row, token, now)
            pin = pin_value(body.get("pin"))
            require(hmac.compare_digest(row["verifier"], pin_hash(pin, row["salt"])), "PIN không đúng.", 403)
            scope = body.get("scope")
            require(scope in ("history", "all"), "Phạm vi xóa không hợp lệ.")
            if scope == "all":
                connection.execute("DELETE FROM device_profile WHERE id = 1")
                self.account_generation += 1
                session = self.account.detach()
            else:
                if row["workspace_sync_owner"]:
                    connection.execute("""
                        INSERT INTO device_history_deletions(owner_id, through, dirty) VALUES (?, ?, 1)
                        ON CONFLICT(owner_id) DO UPDATE SET through = MAX(through, excluded.through), dirty = 1
                    """, (row["workspace_sync_owner"], now))
                connection.execute("DELETE FROM device_events WHERE profile_id = 1")
                connection.execute("DELETE FROM device_card_reviews WHERE profile_id = 1")
                for table, cleared in (
                    ("companion_turns", "child = '', eve = '', audio = NULL"),
                    ("companion_memories", "fact = ''"),
                ):
                    connection.execute(f"""
                        UPDATE {table} SET {cleared}, deleted = 1, dirty = 1, changed_at = ? WHERE deleted = 0
                    """, (utc_now(),))
        self.account.remote_logout(session)
        return {"ok": True}

    def _edit_collection(self, connection, row, kind, body):
        is_card = kind == "card"
        column = "cards" if is_card else "schedule"
        items = json.loads(row[column])
        item_id = body.get("id")
        index = next((i for i, item in enumerate(items) if item["id"] == item_id), None)
        operation = body.get("operation")
        if operation == "save":
            require(item_id is None or index is not None, "Không tìm thấy mục cần sửa.", 404)
            require(index is not None or len(items) < (40 if is_card else 50), "Đã đạt giới hạn số mục.")
            old = items[index] if index is not None else {}
            item = {"id": item_id or secrets.token_urlsafe(12), "vi": label(body.get("vi")),
                    "en": label(body.get("en", ""), minimum=0), "hidden": old.get("hidden", False)}
            if is_card:
                category = body.get("category")
                word_kind = body.get("kind")
                require(isinstance(category, str) and category in CATEGORIES, "Chủ đề không hợp lệ.")
                require(word_kind in ("noun", "verb", "pronoun", "feeling"), "Loại thẻ không hợp lệ.")
                item.update(category=category, kind=word_kind, icon="sparkles",
                            photo=photo_data(body["photo"]) if "photo" in body else old.get("photo"))
                if old.get("photoPath") and item["photo"] == old.get("photo"):
                    item["photoPath"] = old["photoPath"]
            else:
                card_id = body.get("cardId")
                valid_cards = CARD_IDS | {card["id"] for card in json.loads(row["cards"])}
                require(card_id is None or isinstance(card_id, str) and card_id in valid_cards, "Thẻ lịch không hợp lệ.")
                item["cardId"] = card_id
                steps = body.get("steps", old.get("steps", []))
                require(isinstance(steps, list) and len(steps) <= 8, "Mỗi hoạt động có tối đa tám bước.")
                clean_steps = []
                for step in steps:
                    require(isinstance(step, dict), "Bước lịch không hợp lệ.")
                    step_card = step.get("cardId")
                    require(step_card is None or isinstance(step_card, str) and step_card in valid_cards,
                            "Thẻ minh họa bước không hợp lệ.")
                    clean_steps.append({"vi": label(step.get("vi")), "en": label(step.get("en", ""), minimum=0),
                                        "cardId": step_card})
                if clean_steps:
                    item["steps"] = clean_steps
            if index is None:
                items.append(item)
            else:
                items[index] = item
        else:
            require(index is not None, "Không tìm thấy mục cần sửa.", 404)
            if operation in ("hide", "show"):
                items[index]["hidden"] = operation == "hide"
            elif not is_card and operation in ("up", "down"):
                step = -1 if operation == "up" else 1
                target = index + step
                while 0 <= target < len(items) and items[target].get("hidden"):
                    target += step
                if 0 <= target < len(items):
                    items[index], items[target] = items[target], items[index]
            else:
                raise WorkspaceError(400, "Thao tác không hợp lệ.")
        if is_card:
            connection.execute(
                "UPDATE device_profile SET cards = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                (json.dumps(items), utc_now()),
            )
        else:
            connection.execute(
                "UPDATE device_profile SET schedule = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                (json.dumps(items), utc_now()),
            )

    def _connect(self, body, token, *, require_pin):
        email = label(body.get("email"), maximum=254)
        password = body.get("password")
        require(isinstance(password, str) and 1 <= len(password) <= 200, "Mật khẩu không hợp lệ.")
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self._row(connection)
            if require_pin:
                self._parent(row, token, int(time.time()))
            generation = self.account_generation
            revision = (row["account_revision"], row["salt"]) if row else None
        try:
            session = self.account.login(email, password)
        except ScenarioServiceError as exc:
            if exc.status in (400, 401):
                raise WorkspaceError(401, "Email hoặc mật khẩu không đúng.") from exc
            raise WorkspaceError(exc.status, str(exc)) from exc
        try:
            with self.database.connect() as connection:
                connection.execute("BEGIN IMMEDIATE")
                row = self._row(connection)
                if require_pin:
                    self._parent(row, token, int(time.time()))
                current_revision = (row["account_revision"], row["salt"]) if row else None
                require(self.account_generation == generation and current_revision == revision, "Kết nối đã bị hủy.", 409)
                connection.execute("UPDATE device_profile SET ai = 0, account_revision = account_revision + 1 WHERE id = 1")
                self.account_generation += 1
                previous = self.account.replace(session)
        except WorkspaceError:
            self.account.remote_logout(session)
            raise
        self.account.remote_logout(previous)
        return {"ok": True}

    def _branch(self, body):
        scenario_id, option_id, locale = body.get("scenarioId"), body.get("optionId"), body.get("locale")
        scenario = next((item for item in CONTENT["scenarios"] if item["id"] == scenario_id), None)
        option = next((item for item in scenario["options"] if item["id"] == option_id), None) if scenario else None
        require(option and locale in ("vi", "en") and body.get("turnId") == "start", "Lựa chọn tình huống không hợp lệ.", 422)
        return {"branchId": None}


def same_origin(headers):
    site = headers.get("Sec-Fetch-Site")
    if site and site not in ("same-origin", "none"):
        return False
    origin = headers.get("Origin")
    if not origin:
        return True
    parsed = urlparse(origin)
    return parsed.scheme in ("http", "https") and parsed.netloc == headers.get("Host")
