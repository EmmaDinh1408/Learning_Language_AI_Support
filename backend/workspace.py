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
from urllib.parse import urlparse
from uuid import UUID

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
    def __init__(self, database):
        self.database = database
        self.account = ScenarioAccount()
        self.account_generation = 0
        with database.connect() as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS device_profile (
                    id INTEGER PRIMARY KEY CHECK(id = 1), name TEXT NOT NULL,
                    salt BLOB NOT NULL, verifier BLOB NOT NULL,
                    failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
                    gate_hash TEXT, gate_until INTEGER NOT NULL DEFAULT 0,
                    settings TEXT NOT NULL, cards TEXT NOT NULL DEFAULT '[]',
                    schedule TEXT NOT NULL, history INTEGER NOT NULL DEFAULT 0,
                    ai INTEGER NOT NULL DEFAULT 0, account_revision INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS device_marks (
                    profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
                    item_id TEXT NOT NULL, local_day TEXT NOT NULL,
                    PRIMARY KEY(profile_id, item_id, local_day)
                );
                CREATE TABLE IF NOT EXISTS device_events (
                    id TEXT PRIMARY KEY, profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL, outcome TEXT, local_day TEXT NOT NULL, created_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS device_events_day ON device_events(profile_id, local_day);
                UPDATE device_profile SET gate_hash = NULL, gate_until = 0, ai = 0;
            """)
        self.chat = DeviceChat(database, self.account, self._parent)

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
                    """INSERT INTO device_profile (id, name, salt, verifier, gate_hash, gate_until, settings, schedule)
                    VALUES (1, ?, ?, ?, ?, ?, ?, ?)""",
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
                    "branchEnabled": False, "connected": connected}
        marks = {
            mark["item_id"] for mark in connection.execute(
                "SELECT item_id FROM device_marks WHERE profile_id = 1 AND local_day = ?", (day.isoformat(),)
            )
        }
        cards = json.loads(row["cards"])
        schedule = json.loads(row["schedule"])
        return {
            "name": row["name"], "settings": json.loads(row["settings"]),
            "cards": [card for card in cards if parent or not card.get("hidden")],
            "schedule": [{**item, "done": item["id"] in marks} for item in schedule if parent or not item.get("hidden")],
            "branchEnabled": bool(row["ai"] and connected), "connected": connected,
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
            connection.execute("BEGIN IMMEDIATE" if method == "POST" else "BEGIN")
            row = self._row(connection)
            if method == "GET":
                if path == "gate":
                    return {"retryAfter": max(0, row["locked_until"] - now) if row else 0}
                day = local_date(query.get("day", [None])[0])
                if path == "state":
                    return self._snapshot(connection, row, day)
                if path == "parent/state":
                    self._parent(row, token, now)
                    return self._parent_state(connection, row, day)
            if method != "POST":
                raise WorkspaceError(404, "Không tìm thấy thao tác.")
            if path == "setup":
                require(row is None, "Thiết bị đã có hồ sơ.", 409)
                name = label(body.get("name"), maximum=30)
                pin = pin_value(body.get("pin"))
                require(pin == body.get("confirmation"), "PIN xác nhận chưa khớp.")
                salt = secrets.token_bytes(16)
                connection.execute(
                    "INSERT INTO device_profile (id, name, salt, verifier, settings, schedule) VALUES (1, ?, ?, ?, ?, ?)",
                    (name, salt, pin_hash(pin, salt), json.dumps(DEFAULT_PREFERENCES), json.dumps(INITIAL_SCHEDULE)),
                )
                return {"ok": True}
            if path == "unlock":
                return self._unlock(connection, row, body, now)
            if path == "event":
                return self._event(connection, row, body, now)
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
        return {
            **self._snapshot(connection, row, day, parent=True),
            "history": bool(row["history"]), "ai": bool(row["ai"] and self.account.session),
            "canConnect": self.account.configured, "days": days,
        }

    @staticmethod
    def _event(connection, row, body, now):
        if not row or not row["history"]:
            return {"recorded": False}
        kind = body.get("kind")
        outcome = body.get("outcome")
        require(kind in ("aac", "practice", "scenario"), "Loại lượt không hợp lệ.")
        require(outcome in ("matched", "other", "unavailable") if kind == "practice" else outcome is None,
                "Kết quả lượt không hợp lệ.")
        cursor = connection.execute(
            "INSERT OR IGNORE INTO device_events VALUES (?, 1, ?, ?, ?, ?)",
            (verify_uuid(body.get("id")), kind, outcome, local_date(body.get("day")).isoformat(), now),
        )
        return {"recorded": bool(cursor.rowcount)}

    def _mark(self, connection, row, body):
        self._profile(row)
        item_id, done = body.get("id"), body.get("done")
        require(any(item["id"] == item_id and not item.get("hidden") for item in json.loads(row["schedule"])),
                "Không tìm thấy hoạt động.", 404)
        require(type(done) is bool, "Trạng thái lịch không hợp lệ.")
        day = local_date(body.get("day")).isoformat()
        if done:
            connection.execute("INSERT OR IGNORE INTO device_marks VALUES (1, ?, ?)", (item_id, day))
        else:
            connection.execute("DELETE FROM device_marks WHERE profile_id = 1 AND item_id = ? AND local_day = ?", (item_id, day))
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
            connection.execute("UPDATE device_profile SET settings = ? WHERE id = 1", (json.dumps(settings),))
        elif action in ("card", "schedule"):
            self._edit_collection(connection, row, action, body)
        elif action == "privacy":
            history, ai = body.get("history"), body.get("ai")
            require(type(history) is bool and type(ai) is bool, "Lựa chọn quyền riêng tư không hợp lệ.")
            require(not ai or self.account.session, "Hãy kết nối tài khoản trước.", 409)
            connection.execute(
                "UPDATE device_profile SET history = ?, ai = ?, account_revision = account_revision + (ai != ?) WHERE id = 1",
                (history, ai, ai),
            )
        else:
            raise WorkspaceError(404, "Không tìm thấy thao tác.")
        return {"ok": True}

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
                connection.execute("DELETE FROM device_events WHERE profile_id = 1")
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
            else:
                card_id = body.get("cardId")
                valid_cards = CARD_IDS | {card["id"] for card in json.loads(row["cards"])}
                require(card_id is None or isinstance(card_id, str) and card_id in valid_cards, "Thẻ lịch không hợp lệ.")
                item["cardId"] = card_id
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
            connection.execute("UPDATE device_profile SET cards = ? WHERE id = 1", (json.dumps(items),))
        else:
            connection.execute("UPDATE device_profile SET schedule = ? WHERE id = 1", (json.dumps(items),))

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
        with self.database.connect() as connection:
            row = self._row(connection)
            session = self.account.session
            if not row or not row["ai"] or not session:
                return {"branchId": None}
            revision, salt = row["account_revision"], row["salt"]
        try:
            branch = self.account.branch(session, scenario_id, option_id, locale)
        except ScenarioServiceError as exc:
            if exc.status == 401:
                with self.database.connect() as connection:
                    connection.execute("BEGIN IMMEDIATE")
                    if self.account.session is session:
                        self.account.detach()
                        connection.execute("UPDATE device_profile SET ai = 0, account_revision = account_revision + 1 WHERE id = 1")
            return {"branchId": None}
        with self.database.connect() as connection:
            row = self._row(connection)
            active = row and row["ai"] and row["salt"] == salt and row["account_revision"] == revision
        allowed = {value["id"] for value in option["branches"]}
        return {"branchId": branch if active and branch in allowed else None}


def same_origin(headers):
    site = headers.get("Sec-Fetch-Site")
    if site and site not in ("same-origin", "none"):
        return False
    origin = headers.get("Origin")
    if not origin:
        return True
    parsed = urlparse(origin)
    return parsed.scheme in ("http", "https") and parsed.netloc == headers.get("Host")
