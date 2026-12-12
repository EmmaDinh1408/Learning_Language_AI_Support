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

from . import (
    adaptive_learning,
    content_studio,
    core_vocabulary,
    knowledge_graph,
    lessons,
    parent_planner,
    planner_v41,
    scenarios_v41,
    smart_aac,
    topics,
)
from .scenario_account import ScenarioAccount, ScenarioServiceError
from .chat_store import DeviceChat, utc_now

CONTENT_PATH = Path(os.getenv("EVE_CONTENT_PATH") or Path(__file__).resolve().parents[1] / "frontend" / "src" / "content.json")
CONTENT = json.loads(CONTENT_PATH.read_text(encoding="utf-8"))
CARD_IDS = {card["id"] for card in CONTENT["cards"]}
ALL_BUILTIN_CARD_IDS = CARD_IDS | set(core_vocabulary.CORE_CARD_IDS)
CATEGORIES = {group["id"] for group in CONTENT["categories"]}
ALLOWED_RATES = (0.5, 0.75, 0.8, 1, 1.25, 1.5)
ALLOWED_AUTO_LOCK_MINUTES = (1, 5, 10, 15)
ALLOWED_AAC_MODES = ("free", "smart", "guided")
ALLOWED_GUIDED_LEVELS = ("gentle", "standard", "detailed")
ALLOWED_SENTENCE_DISPLAY = ("expanded", "compact")
AAC_MAX_TECHNICAL_CARDS = 2000
DEFAULT_PREFERENCES = {"columns": 3, "rate": 1, "autoRead": True, "translations": False}
DEFAULT_AUDIO_FEEDBACK = {
    "readButtons": True,
    "readTabs": True,
    "readTopics": True,
    "readCards": True,
    "readSchedule": True,
    "autoReadLessons": True,
}

DEFAULT_AAC_PREFERENCES = {
    "aacMode": "smart",
    "smartSuggestions": True,
    "suggestedPhrases": True,
    "guidedSupportLevel": "standard",
    "sentenceDisplay": "expanded",
    "personalizeFromHistory": True,
    "favoriteCardIds": [],
    "pinnedCoreIds": ["I", "want", "core_not", "help", "more", "stop"],
    "priorityTopics": [],
    "audioFeedback": DEFAULT_AUDIO_FEEDBACK,
}


def normalize_aac_settings(raw: dict | None) -> dict:
    """Normalize persisted EVE 4.2/4.2.1 Intelligent AAC & Audio Accessibility preferences."""
    base = {
        **DEFAULT_AAC_PREFERENCES,
        "favoriteCardIds": [],
        "pinnedCoreIds": list(DEFAULT_AAC_PREFERENCES["pinnedCoreIds"]),
        "priorityTopics": [],
        "audioFeedback": dict(DEFAULT_AUDIO_FEEDBACK),
    }
    if not isinstance(raw, dict):
        return base
    if raw.get("aacMode") in ALLOWED_AAC_MODES:
        base["aacMode"] = raw["aacMode"]
    if isinstance(raw.get("smartSuggestions"), bool):
        base["smartSuggestions"] = raw["smartSuggestions"]
    if isinstance(raw.get("suggestedPhrases"), bool):
        base["suggestedPhrases"] = raw["suggestedPhrases"]
    guided_raw = raw.get("guidedSupportLevel")
    if guided_raw == "structured":
        guided_raw = "detailed"
    if guided_raw in ALLOWED_GUIDED_LEVELS:
        base["guidedSupportLevel"] = guided_raw
    if raw.get("sentenceDisplay") in ALLOWED_SENTENCE_DISPLAY:
        base["sentenceDisplay"] = raw["sentenceDisplay"]
    if isinstance(raw.get("personalizeFromHistory"), bool):
        base["personalizeFromHistory"] = raw["personalizeFromHistory"]
    for list_key, cap in (("favoriteCardIds", 60), ("pinnedCoreIds", 24), ("priorityTopics", 16)):
        val = raw.get(list_key)
        if isinstance(val, list):
            seen: list[str] = []
            for item in val:
                if isinstance(item, str) and 1 <= len(item) <= 64 and item not in seen:
                    seen.append(item)
                if len(seen) >= cap:
                    break
            base[list_key] = seen
    af = raw.get("audioFeedback")
    if isinstance(af, dict):
        for af_key in DEFAULT_AUDIO_FEEDBACK:
            if isinstance(af.get(af_key), bool):
                base["audioFeedback"][af_key] = af[af_key]
    return base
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
            topics.initialize(connection, CONTENT["categories"])
            planner_v41.initialize(connection)
            knowledge_graph.initialize(connection)
            lessons.initialize(connection)
            content_studio.initialize(connection)
        self._ephemeral_learning_sessions = {}
        self.chat = DeviceChat(database, self.account, self._parent, profile=profile)
        self.chat.sync_active = self.sync_active

    @staticmethod
    def _ensure_sync_columns(connection):
        migrations = (
            ("device_profile", "updated_at", "TEXT NOT NULL DEFAULT ''"),
            ("device_profile", "sync_dirty", "INTEGER NOT NULL DEFAULT 0"),
            ("device_profile", "workspace_sync_owner", "TEXT"),
            ("device_profile", "scenarios", "TEXT NOT NULL DEFAULT '[]'"),
            ("device_profile", "sync_base", "TEXT"),
            ("device_profile", "sync_conflict", "TEXT"),
            ("device_profile", "last_synced", "TEXT"),
            ("device_profile", "auto_lock_minutes", "INTEGER NOT NULL DEFAULT 5"),
            ("device_profile", "aac_settings", "TEXT NOT NULL DEFAULT '{}'"),
            ("device_profile", "sync_optout", "INTEGER NOT NULL DEFAULT 0"),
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

    def sync(self, *, restore=False, initial_name=None):
        from .workspace_sync import ensure_remote_profile, restore_workspace, synchronize
        if not self.sync_lock.acquire(blocking=False):
            return {"status": "busy", "changed": False}
        try:
            self.sync_generation = self.account_generation
            restored = False
            if restore:
                try:
                    restored = restore_workspace(self, initial_name)
                except ScenarioServiceError as exc:
                    return {"status": "signin" if exc.status == 401 else "pending", "changed": False, "chat": "off"}
            self._auto_enable_workspace_sync()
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
                "changed": restored or workspace_result["changed"],
                "chat": chat_result["status"],
            }
        finally:
            self.sync_generation = None
            self.sync_lock.release()

    def sync_active(self):
        return self.sync_generation is None or self.sync_generation == self.account_generation

    def _auto_enable_workspace_sync(self):
        """EVE 5.2.0: a signed-in Cloud account backs its profile up automatically.

        The parent can still switch it off (``sync_optout``). The restore step above always runs
        first, and the revision-checked ``eve_store_workspace_v5`` write never silently replaces a
        newer Cloud copy with a fresh local profile (the first push without a base becomes a
        reported conflict instead).
        """
        session = self.account.session
        if not session or not getattr(session, "owner_id", None):
            return
        with self.database.connect() as connection:
            connection.execute(
                """UPDATE device_profile SET workspace_sync_owner = ?, sync_base = NULL, sync_conflict = NULL, sync_dirty = 1
                WHERE id = 1 AND workspace_sync_owner IS NULL AND sync_optout = 0""",
                (session.owner_id,),
            )

    @staticmethod
    def _row(connection):
        return connection.execute("SELECT * FROM device_profile WHERE id = 1").fetchone()

    @staticmethod
    def _profile(row):
        require(row is not None, "Hãy thiết lập hồ sơ trước.", 409)
        return row

    @staticmethod
    def _auto_lock_minutes(row) -> int:
        if row and "auto_lock_minutes" in row.keys():
            val = row["auto_lock_minutes"]
            if val in ALLOWED_AUTO_LOCK_MINUTES:
                return val
        return 5

    def authorize_parent(self, pin, name=None):
        pin = pin_value(pin)
        now = int(time.time())
        salt = secrets.token_bytes(16)
        verifier = pin_hash(pin, salt)
        token = secrets.token_urlsafe(32)
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self._row(connection)
            ttl = self._auto_lock_minutes(row) * 60
            if row is None:
                child_name = label(name, maximum=30)
                connection.execute(
                    """INSERT INTO device_profile
                    (id, name, salt, verifier, gate_hash, gate_until, settings, schedule, updated_at, sync_dirty)
                    VALUES (1, ?, ?, ?, ?, ?, ?, ?, '', 1)""",
                    (child_name, salt, verifier, hashlib.sha256(token.encode()).hexdigest(), now + ttl,
                     json.dumps(DEFAULT_PREFERENCES), json.dumps(INITIAL_SCHEDULE)),
                )
            else:
                connection.execute(
                    """UPDATE device_profile
                    SET salt = ?, verifier = ?, failures = 0, locked_until = 0, gate_hash = ?, gate_until = ?
                    WHERE id = 1""",
                    (salt, verifier, hashlib.sha256(token.encode()).hexdigest(), now + ttl),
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
        all_topics = topics.list_topics(connection, include_hidden=parent)
        if not row:
            return {"name": None, "settings": DEFAULT_PREFERENCES, "aacSettings": normalize_aac_settings(None), "autoLockMinutes": 5, "cards": [],
                    "topics": all_topics, "schedule": [], "todayPlan": planner_v41.get_day_plan(connection, day, include_drafts=False),
                    "scenarios": [], "scenariosV41": scenarios_v41.BUILTIN_SCENARIOS_V41,
                    "coreVocabulary": core_vocabulary.all_core_cards(),
                    "coreGroups": list(core_vocabulary.CORE_GROUPS),
                    "essentialPhrases": core_vocabulary.all_essential_phrases(),
                    "branchEnabled": False, "connected": connected, "weeklyToday": {}}
        marks = {
            mark["item_id"] for mark in connection.execute(
                "SELECT item_id FROM device_marks WHERE profile_id = 1 AND local_day = ? AND done = 1", (day.isoformat(),)
            )
        }
        cards = json.loads(row["cards"])
        schedule = json.loads(row["schedule"])
        scenarios = json.loads(row["scenarios"])
        visible_ids = ALL_BUILTIN_CARD_IDS | {card["id"] for card in cards if not card.get("hidden")}
        legacy_scenarios = [s for s in scenarios if s.get("version", 1) != 2]
        v41_custom = [scenarios_v41.upgrade_legacy_scenario(s) for s in scenarios]
        v41_visible = [
            *scenarios_v41.BUILTIN_SCENARIOS_V41,
            *(v41_custom if parent else [s for s in v41_custom if s.get("published")]),
        ]
        raw_aac_settings = json.loads(row["aac_settings"]) if "aac_settings" in row.keys() and row["aac_settings"] else {}
        return {
            "name": row["name"], "settings": json.loads(row["settings"]),
            "aacSettings": normalize_aac_settings(raw_aac_settings),
            "autoLockMinutes": self._auto_lock_minutes(row),
            "topics": all_topics,
            "cards": [card for card in cards if parent or not card.get("hidden")],
            "coreVocabulary": core_vocabulary.all_core_cards(),
            "coreGroups": list(core_vocabulary.CORE_GROUPS),
            "essentialPhrases": core_vocabulary.all_essential_phrases(),
            "schedule": [{**item, "done": item["id"] in marks} for item in schedule if parent or not item.get("hidden")],
            "todayPlan": planner_v41.get_day_plan(connection, day, include_drafts=parent),
            "scenarios": legacy_scenarios if parent else [
                story for story in legacy_scenarios if story.get("published") and
                all(card_id in visible_ids for card_id in [*story.get("end", []), *(option["id"] for option in story.get("options", []))])
            ],
            "scenariosV41": v41_visible,
            "branchEnabled": False, "connected": connected,
            "weeklyToday": parent_planner.today(connection, day, self._learning_cards(row)),
            "pendingSync": bool(row["workspace_sync_owner"] and (row["sync_dirty"] or any(
                connection.execute(f"SELECT 1 FROM {table} WHERE dirty=1 LIMIT 1").fetchone()
                for table in ("device_marks", "device_events", "device_card_reviews", "device_history_deletions")))),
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
        ttl = self._auto_lock_minutes(row) * 60
        connection.execute(
            "UPDATE device_profile SET failures = 0, locked_until = 0, gate_hash = ?, gate_until = ? WHERE id = 1",
            (hashlib.sha256(token.encode()).hexdigest(), now + ttl),
        )
        return {"token": token, "autoLockMinutes": self._auto_lock_minutes(row)}

    def dispatch(self, method, path, query, body, token):
        now = int(time.time())
        if path == "sync" and method == "POST":
            return self.sync()
        if path == "branch" and method == "POST":
            return self._branch(body)
        if path in ("account/login", "parent/connect") and method == "POST":
            self._ai_health_cache = None
            return self._connect(body, token, require_pin=path == "parent/connect")
        if path == "parent/erase" and method == "POST":
            return self._erase(body, token, now)
        if path in ("account/logout", "parent/disconnect") and method == "POST":
            self._ai_health_cache = None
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
            connection.execute("BEGIN IMMEDIATE" if method == "POST" and path not in ("aac/suggestions", "aac/analyze") else "BEGIN")
            row = self._row(connection)
            if method == "GET":
                if path == "gate":
                    return {"retryAfter": max(0, row["locked_until"] - now) if row else 0}
                day = local_date(query.get("day", [None])[0])
                if path == "state":
                    return self._snapshot(connection, row, day)
                if path == "learning":
                    return self._learning_plan(connection, row, query.get("locale", [None])[0], day)
                if path == "learning/session":
                    locale = query.get("locale", ["vi"])[0]
                    activity_type = query.get("activityType", ["vocabulary"])[0]
                    try:
                        return adaptive_learning.get_learning_session(
                            connection,
                            activity_type,
                            day.isoformat(),
                            locale,
                            persist_enabled=bool(row and row["history"]),
                            memory_store=self._ephemeral_learning_sessions,
                        )
                    except ValueError as exc:
                        raise WorkspaceError(400, str(exc)) from exc
                if path == "learning/sentence-patterns":
                    locale = query.get("locale", ["vi"])[0]
                    require(locale in ("vi", "en"), "Ngôn ngữ mẫu câu không hợp lệ.")
                    patterns = adaptive_learning.list_sentence_patterns(connection)
                    session = adaptive_learning.get_learning_session(
                        connection,
                        "sentence_patterns",
                        day.isoformat(),
                        locale,
                        persist_enabled=bool(row and row["history"]),
                        memory_store=self._ephemeral_learning_sessions,
                    )
                    return {"day": day.isoformat(), "locale": locale, "items": patterns, "session": session}
                if path == "lessons":
                    locale = query.get("locale", ["vi"])[0]
                    require(locale in ("vi", "en"), "Ngôn ngữ bài học không hợp lệ.")
                    all_topics = topics.list_topics(connection, include_hidden=False)
                    all_cards = self._learning_cards(row)
                    kg_path = knowledge_graph.generate_learning_path(
                        connection, all_topics, all_cards, locale, day, bool(row and row["history"])
                    )
                    return lessons.get_daily_lessons(connection, all_topics, all_cards, kg_path, locale, day)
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
                if path == "parent/plan":
                    self._parent(row, token, now)
                    return planner_v41.get_week_overview(connection, day, include_drafts=True)
                if path == "parent/learning-path":
                    self._parent(row, token, now)
                    locale = query.get("locale", ["vi"])[0]
                    require(locale in ("vi", "en"), "Ngôn ngữ lộ trình không hợp lệ.")
                    all_topics = topics.list_topics(connection, include_hidden=True)
                    all_cards = self._learning_cards(row)
                    custom_sc = [scenarios_v41.upgrade_legacy_scenario(s) for s in json.loads(row["scenarios"])]
                    generated = knowledge_graph.generate_learning_path(
                        connection, all_topics, all_cards, locale, day, bool(row["history"]),
                        [*scenarios_v41.BUILTIN_SCENARIOS_V41, *custom_sc],
                    )
                    knowledge_graph.ensure_baseline_snapshot(connection, generated)
                    return generated
                if path == "parent/content-studio":
                    self._parent(row, token, now)
                    return {
                        "jobs": content_studio.list_jobs(connection),
                        "cloudConfigured": bool(self.account and self.account.configured and self.account.session),
                        "auth": self._auth_summary(),
                    }
                if path == "parent/ai-health":
                    self._parent(row, token, now)
                    refresh = query.get("refresh", [""])[0] in ("1", "true", "yes")
                    return self._ai_health(refresh=refresh)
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
                    (id, name, salt, verifier, settings, aac_settings, schedule, updated_at, sync_dirty)
                    VALUES (1, ?, ?, ?, ?, ?, ?, '', 1)""",
                    (name, salt, pin_hash(pin, salt), json.dumps(DEFAULT_PREFERENCES), json.dumps(normalize_aac_settings(None)), json.dumps(INITIAL_SCHEDULE)),
                )
                return {"ok": True}
            if path == "unlock":
                return self._unlock(connection, row, body, now)
            if path == "event":
                return self._event(connection, row, body, now)
            if path == "aac/suggestions":
                return self._aac_suggestions(connection, row, body)
            if path == "aac/analyze":
                return self._aac_analyze(connection, row, body)
            if path == "learning/review":
                return self._review(connection, row, body)
            if path == "learning/session":
                return self._save_learning_session(connection, row, body)
            if path == "lessons/progress":
                self._profile(row)
                try:
                    return lessons.upsert_lesson_progress(connection, body, local_date(body.get("day")))
                except ValueError as exc:
                    raise WorkspaceError(400, str(exc)) from exc
            if path == "plan/mark":
                self._profile(row)
                try:
                    return planner_v41.mark_activity(connection, str(body.get("id", "")), bool(body.get("done")))
                except LookupError as exc:
                    raise WorkspaceError(404, str(exc)) from exc
            if path == "mark":
                return self._mark(connection, row, body)
            if path.startswith("parent/"):
                self._parent(row, token, now)
                return self._parent_action(connection, row, path.removeprefix("parent/"), body, now)
        raise WorkspaceError(404, "Không tìm thấy thao tác.")

    def _auth_summary(self):
        configured = bool(self.account and self.account.configured)
        session = self.account.session if configured else None
        signed_in = bool(session and getattr(session, "access_token", None))
        return {
            "parentPinUnlocked": True,
            "cloudConfigured": configured,
            "cloudSignedIn": signed_in,
            "cloudOwnerId": getattr(session, "owner_id", None) if signed_in else None,
            "canInlineSignIn": False,
        }

    def _probe_edge_health(self, endpoint_path, session):
        """Lightweight authenticated health probe against an Edge Function (zero paid LLM cost)."""
        try:
            try:
                res = self.account._request("POST", endpoint_path, {"action": "health"}, session, timeout=3.5, limit=16_384)
            except ScenarioServiceError as exc:
                if exc.status != 401:
                    raise
                session = self.account.refresh(session)
                res = self.account._request("POST", endpoint_path, {"action": "health"}, session, timeout=3.5, limit=16_384)
            if isinstance(res, dict) and res.get("status") == "ok":
                return {
                    "state": "CLOUD_READY",
                    "httpStatus": 200,
                    "provider": str(res.get("provider") or ""),
                    "primaryModel": str(res.get("primaryModel") or ""),
                    "modelsConfigured": int(res.get("modelsConfigured") or 0),
                }
            return {
                "state": str(res.get("state") or "PROVIDER_NOT_CONFIGURED") if isinstance(res, dict) else "EDGE_UNAVAILABLE",
                "httpStatus": 200,
                "provider": str(res.get("provider") or "") if isinstance(res, dict) else "",
                "primaryModel": "",
                "modelsConfigured": 0,
            }
        except ScenarioServiceError as exc:
            code = exc.status
            if code == 404:
                state = "EDGE_NOT_DEPLOYED"
            elif code in (401, 403):
                state = "AUTH_EXPIRED"
            elif code == 429:
                state = "PROVIDER_RATE_LIMITED"
            elif code == 504:
                state = "PROVIDER_TIMEOUT"
            elif code == 502:
                state = "PROVIDER_AUTH_ERROR"
            else:
                state = "EDGE_UNAVAILABLE"
            return {"state": state, "httpStatus": code, "provider": "", "primaryModel": "", "modelsConfigured": 0}

    def _ai_health(self, refresh=False):
        now = time.time()
        auth = self._auth_summary()
        cache = getattr(self, "_ai_health_cache", None)
        if not refresh and cache and (now - cache["ts"]) < 20.0 and cache["owner"] == auth["cloudOwnerId"]:
            return {**cache["payload"], "cached": True}

        checked_at = utc_now()
        if not auth["cloudConfigured"]:
            payload = {
                "state": "CLOUD_NOT_CONFIGURED",
                "messageVi": "Ứng dụng chưa được cấu hình máy chủ Cloud (Supabase). Bạn vẫn dùng đầy đủ chế độ ngoại tuyến.",
                "messageEn": "Cloud server is not configured. Offline mode remains fully available.",
                "auth": auth,
                "services": {},
                "checkedAt": checked_at,
                "cached": False,
            }
            self._ai_health_cache = {"ts": now, "owner": None, "payload": payload}
            return payload

        if not auth["cloudSignedIn"]:
            payload = {
                "state": "AUTH_REQUIRED",
                "messageVi": "Cần đăng nhập tài khoản EVE để dùng Cloud AI.",
                "messageEn": "Sign in to your EVE account to use Cloud AI.",
                "auth": auth,
                "services": {},
                "checkedAt": checked_at,
                "cached": False,
            }
            self._ai_health_cache = {"ts": now, "owner": None, "payload": payload}
            return payload

        session = self.account.session
        cs = self._probe_edge_health("/functions/v1/content-studio", session)
        vc = self._probe_edge_health("/functions/v1/voice-companion", session)
        services = {"contentStudio": cs, "voiceCompanion": vc}

        if cs["state"] == "CLOUD_READY":
            state = "CLOUD_READY"
            msg_vi = f"Cloud AI sẵn sàng ({cs['provider'] or 'cloud'}{': ' + cs['primaryModel'] if cs['primaryModel'] else ''})."
            msg_en = f"Cloud AI is ready ({cs['provider'] or 'cloud'})."
        elif cs["state"] == "EDGE_NOT_DEPLOYED":
            state = "EDGE_NOT_DEPLOYED"
            msg_vi = "Edge Function content-studio chưa được triển khai trên Supabase (HTTP 404)."
            msg_en = "The content-studio Edge Function is not deployed on Supabase yet (HTTP 404)."
        elif cs["state"] == "AUTH_EXPIRED" or vc["state"] == "AUTH_EXPIRED":
            state = "AUTH_EXPIRED"
            msg_vi = "Phiên đăng nhập Cloud đã hết hạn (HTTP 401). Hãy đăng nhập lại tài khoản Cloud."
            msg_en = "Your Cloud session expired (HTTP 401). Please sign in again."
        elif cs["state"] == "PROVIDER_NOT_CONFIGURED":
            state = "PROVIDER_NOT_CONFIGURED"
            msg_vi = "Máy chủ Supabase chưa cấu hình đủ bí mật AI Provider (AI_API_KEY / EVE_AI_MODEL)."
            msg_en = "Supabase Edge Function AI provider secrets are not fully configured."
        elif cs["state"] == "PROVIDER_AUTH_ERROR":
            state = "PROVIDER_AUTH_ERROR"
            msg_vi = "Nhà cung cấp AI từ chối khóa API trên máy chủ (401/403). Hãy kiểm tra AI_API_KEY trong Supabase Secrets."
            msg_en = "AI provider rejected server API key (401/403). Check AI_API_KEY in Supabase Secrets."
        elif cs["state"] == "PROVIDER_RATE_LIMITED":
            state = "PROVIDER_RATE_LIMITED"
            msg_vi = "Cloud AI đang tạm giới hạn lượt gọi (429). Vui lòng thử lại sau ít phút."
            msg_en = "Cloud AI is temporarily rate limited (429). Please retry shortly."
        elif cs["state"] == "PROVIDER_TIMEOUT":
            state = "PROVIDER_TIMEOUT"
            msg_vi = "Máy chủ Cloud AI phản hồi quá thời gian chờ (504)."
            msg_en = "Cloud AI server timed out (504)."
        else:
            state = "EDGE_UNAVAILABLE"
            msg_vi = f"Không kết nối được tới máy chủ Cloud AI lúc này (mã {cs['httpStatus']}). Kiểm tra kết nối và thử lại."
            msg_en = f"Cannot reach Cloud AI right now (status {cs['httpStatus']}). Check the connection and try again."

        payload = {
            "state": state,
            "messageVi": msg_vi,
            "messageEn": msg_en,
            "auth": self._auth_summary(),
            "services": services,
            "checkedAt": checked_at,
            "cached": False,
        }
        self._ai_health_cache = {"ts": now, "owner": auth["cloudOwnerId"], "payload": payload}
        return payload

    def _parent_state(self, connection, row, day):
        today_str = day.isoformat()
        start = day - timedelta(days=6)
        start_30 = day - timedelta(days=29)
        prev_30_end = day - timedelta(days=30)
        prev_30_start = day - timedelta(days=59)

        days30 = {
            (start_30 + timedelta(days=offset)).isoformat(): {"aac": 0, "practice": 0, "scenario": 0}
            for offset in range(30)
        }
        for event in connection.execute("""
            SELECT local_day, kind, COUNT(*) AS n FROM device_events
            WHERE profile_id = 1 AND local_day BETWEEN ? AND ? GROUP BY local_day, kind
        """, (start_30.isoformat(), today_str)):
            if event["local_day"] in days30 and event["kind"] in days30[event["local_day"]]:
                days30[event["local_day"]][event["kind"]] = event["n"]

        days = {
            (start + timedelta(days=offset)).isoformat(): dict(days30[(start + timedelta(days=offset)).isoformat()])
            for offset in range(7)
        }

        usage = adaptive_learning.card_usage(connection, day, window_days=7)
        usage_30 = adaptive_learning.card_usage(connection, day, window_days=30)
        earlier = day - timedelta(days=7)
        previous_usage = adaptive_learning.card_usage(connection, earlier, window_days=7)
        previous_usage_30 = adaptive_learning.card_usage(connection, prev_30_end, window_days=30)

        previous_aac = connection.execute("""
            SELECT COUNT(*) FROM device_events WHERE profile_id=1 AND kind='aac' AND local_day BETWEEN ? AND ?
        """, ((earlier - timedelta(days=6)).isoformat(), earlier.isoformat())).fetchone()[0]
        previous_aac_30 = connection.execute("""
            SELECT COUNT(*) FROM device_events WHERE profile_id=1 AND kind='aac' AND local_day BETWEEN ? AND ?
        """, (prev_30_start.isoformat(), prev_30_end.isoformat())).fetchone()[0]

        lessons_by_day_30 = {
            (start_30 + timedelta(days=offset)).isoformat(): {"completed": 0, "stars": 0}
            for offset in range(30)
        }
        for lrow in connection.execute("""
            SELECT local_day,
                   SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
                   COALESCE(SUM(stars), 0) AS stars
            FROM lesson_sessions
            WHERE local_day BETWEEN ? AND ?
            GROUP BY local_day
        """, (start_30.isoformat(), today_str)):
            if lrow["local_day"] in lessons_by_day_30:
                lessons_by_day_30[lrow["local_day"]] = {
                    "completed": int(lrow["completed"] or 0),
                    "stars": int(lrow["stars"] or 0),
                }

        active = {d for d, counts in days.items() if any(counts.values()) or lessons_by_day_30[d]["completed"] > 0}
        active.update(local_day for entries in usage.values() for local_day, counts in entries.items() if counts["review"])
        previous = connection.execute("""
            SELECT local_day FROM device_events WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
            UNION SELECT local_day FROM device_card_reviews WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
            UNION SELECT local_day FROM lesson_sessions WHERE status = 'completed' AND local_day BETWEEN ? AND ?
        """, ((start - timedelta(days=7)).isoformat(), (start - timedelta(days=1)).isoformat()) * 3).fetchall()

        active_30 = {d for d, counts in days30.items() if any(counts.values()) or lessons_by_day_30[d]["completed"] > 0}
        active_30.update(local_day for entries in usage_30.values() for local_day, counts in entries.items() if counts["review"])
        previous_30 = connection.execute("""
            SELECT local_day FROM device_events WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
            UNION SELECT local_day FROM device_card_reviews WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
            UNION SELECT local_day FROM lesson_sessions WHERE status = 'completed' AND local_day BETWEEN ? AND ?
        """, (prev_30_start.isoformat(), prev_30_end.isoformat()) * 3).fetchall()

        def summarize(date_keys, usage_map):
            aac = sum(days30[d]["aac"] for d in date_keys)
            practice = sum(days30[d]["practice"] for d in date_keys)
            scenario = sum(days30[d]["scenario"] for d in date_keys)
            reviews = sum(
                counts["review"]
                for records in usage_map.values()
                for d, counts in records.items()
                if d in date_keys
            )
            lessons_done = sum(lessons_by_day_30[d]["completed"] for d in date_keys)
            stars = sum(lessons_by_day_30[d]["stars"] for d in date_keys)
            act = {d for d in date_keys if any(days30[d].values()) or lessons_by_day_30[d]["completed"] > 0}
            for records in usage_map.values():
                for d, counts in records.items():
                    if d in date_keys and counts["review"] > 0:
                        act.add(d)
            ordered = sorted(date_keys)
            return {
                "aac": aac,
                "practice": practice,
                "scenario": scenario,
                "reviews": reviews,
                "lessonsCompleted": lessons_done,
                "stars": stars,
                "activeDays": len(act),
                "startDate": ordered[0] if ordered else today_str,
                "endDate": ordered[-1] if ordered else today_str,
            }

        summary_today = summarize({today_str}, usage_30)
        summary_7 = summarize(set(days.keys()), usage)
        summary_30 = summarize(set(days30.keys()), usage_30)

        return {
            **self._snapshot(connection, row, day, parent=True),
            "history": bool(row["history"]), "ai": False,
            "workspaceSync": self.workspace_sync_allowed(row),
            "syncConflict": bool(row["sync_conflict"]),
            "lastSynced": row["last_synced"],
            "canConnect": self.account.configured,
            "days": days,
            "days30": days30,
            "lessonsByDay30": lessons_by_day_30,
            "summaryToday": summary_today,
            "summary7": summary_7,
            "summary30": summary_30,
            "cardUsage": usage,
            "cardUsage30": usage_30,
            "activeDays": {"current": len(active), "previous": len(previous)},
            "activeDays30": {"current": len(active_30), "previous": len(previous_30)},
            "previousSummary": {
                "aac": previous_aac,
                "distinct": sum(any(count["aac"] for count in records.values()) for records in previous_usage.values()),
                "reviews": sum(count["review"] for records in previous_usage.values() for count in records.values()),
            },
            "previousSummary30": {
                "aac": previous_aac_30,
                "distinct": sum(any(count["aac"] for count in records.values()) for records in previous_usage_30.values()),
                "reviews": sum(count["review"] for records in previous_usage_30.values() for count in records.values()),
            },
        }

    def _aac_suggestions(self, connection, row, body):
        day = local_date(body.get("day"))
        locale, prefix = body.get("locale"), body.get("prefix")
        require(locale in ("vi", "en"), "Ngôn ngữ gợi ý không hợp lệ.")
        require(isinstance(prefix, list) and len(prefix) <= AAC_MAX_TECHNICAL_CARDS and
                all(isinstance(value, str) and 1 <= len(value) <= 64 for value in prefix), "Câu gợi ý không hợp lệ.")
        if not row or not row["history"]:
            return {"cardIds": []}
        visible = {card["id"] for card in self._aac_cards(row) if card.get(locale) and not card.get("hidden")}
        return {"cardIds": smart_aac.suggestions(connection, day, prefix, visible)}

    def _aac_analyze(self, connection, row, body):
        day = local_date(body.get("day"))
        locale = body.get("locale")
        prefix = body.get("prefix", [])
        revision = body.get("revision", 0)
        require(locale in ("vi", "en"), "Ngôn ngữ gợi ý không hợp lệ.")
        require(isinstance(prefix, list) and len(prefix) <= AAC_MAX_TECHNICAL_CARDS and
                all(isinstance(value, str) and 1 <= len(value) <= 64 for value in prefix), "Câu gợi ý không hợp lệ.")
        raw_aac = json.loads(row["aac_settings"]) if (row and "aac_settings" in row.keys() and row["aac_settings"]) else {}
        settings = normalize_aac_settings(raw_aac)
        mode = body.get("mode") if body.get("mode") in ALLOWED_AAC_MODES else settings["aacMode"]
        if mode == "free" or not settings.get("smartSuggestions", True):
            return {
                "cardIds": [], "mode": mode, "revision": revision, "degraded": False,
                "suggestions": [], "phrases": [], "completions": [], "expansions": [],
                "reformulations": [], "clarifications": [],
            }
        # Full multi-layer Intelligent AAC engine plugged in via smart_aac.analyze_aac (Batch 2)
        if hasattr(smart_aac, "analyze_aac"):
            try:
                return smart_aac.analyze_aac(
                    connection=connection,
                    day=day,
                    locale=locale,
                    prefix=prefix,
                    cards=self._aac_cards(row),
                    topics_list=topics.list_topics(connection, include_hidden=False),
                    today_plan=planner_v41.get_day_plan(connection, day, include_drafts=False),
                    history_allowed=bool(row and row["history"] and settings.get("personalizeFromHistory", True)),
                    settings=settings,
                    mode=mode,
                    revision=revision,
                    context_hint=body.get("context") if isinstance(body.get("context"), dict) else None,
                )
            except Exception:
                return {
                    "cardIds": [], "mode": mode, "revision": revision, "degraded": True,
                    "suggestions": [], "phrases": [], "completions": [], "expansions": [],
                    "reformulations": [], "clarifications": [],
                }
        visible = {card["id"] for card in self._aac_cards(row) if card.get(locale) and not card.get("hidden")}
        ids = smart_aac.suggestions(connection, day, prefix, visible) if (row and row["history"]) else []
        return {
            "cardIds": ids, "mode": mode, "revision": revision, "degraded": False,
            "suggestions": [{"cardId": cid, "kind": "next_word"} for cid in ids],
            "phrases": [], "completions": [], "expansions": [], "reformulations": [], "clarifications": [],
        }

    @staticmethod
    def _learning_cards(row):
        return [*CONTENT["cards"], *(json.loads(row["cards"]) if row else [])]

    @staticmethod
    def _aac_cards(row):
        return [*CONTENT["cards"], *core_vocabulary.CORE_VOCABULARY, *(json.loads(row["cards"]) if row else [])]

    def _learning_plan(self, connection, row, locale, day):
        require(locale in ("vi", "en"), "Ngôn ngữ ôn từ không hợp lệ.")
        return adaptive_learning.plan(
            connection,
            self._learning_cards(row),
            locale,
            day,
            bool(row and row["history"]),
            memory_store=self._ephemeral_learning_sessions,
        )

    def _save_learning_session(self, connection, row, body):
        locale = body.get("locale", "vi")
        activity_type = body.get("activityType", "vocabulary")
        day = local_date(body.get("day"))
        require(locale in ("vi", "en"), "Ngôn ngữ học tập không hợp lệ.")
        require(activity_type in adaptive_learning.ACTIVITY_TYPES, "Loại hoạt động học tập không hợp lệ.")
        persist_enabled = bool(row and row["history"])
        try:
            return adaptive_learning.upsert_learning_session(
                connection,
                activity_type,
                day.isoformat(),
                locale,
                body,
                persist_enabled=persist_enabled,
                memory_store=self._ephemeral_learning_sessions,
            )
        except ValueError as exc:
            raise WorkspaceError(400, str(exc)) from exc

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
        plan_now = self._learning_plan(connection, row, locale, day)
        adaptive_learning.upsert_learning_session(
            connection,
            "vocabulary",
            day.isoformat(),
            locale,
            {
                "completedItemId": card_id,
                "currentStep": plan_now["completed"],
                "status": "COMPLETED" if not plan_now["items"] else "IN_PROGRESS",
                "state": {"lastRating": rating, "lastCardId": card_id},
            },
            persist_enabled=True,
            memory_store=self._ephemeral_learning_sessions,
        )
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
        limit = {"aac": AAC_MAX_TECHNICAL_CARDS, "practice": 1, "scenario": 0}[kind]
        require(isinstance(card_ids, list) and len(card_ids) <= limit and all(isinstance(card, str) for card in card_ids),
                "Danh sách thẻ không hợp lệ.")
        known_cards = ALL_BUILTIN_CARD_IDS | {card["id"] for card in json.loads(row["cards"])}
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

    def _validate_and_merge_aac_settings(self, row, payload):
        raw_existing = json.loads(row["aac_settings"]) if ("aac_settings" in row.keys() and row["aac_settings"]) else {}
        merged = normalize_aac_settings(raw_existing)
        if "aacMode" in payload:
            require(payload["aacMode"] in ALLOWED_AAC_MODES, "Chế độ AAC không hợp lệ.")
            merged["aacMode"] = payload["aacMode"]
        if "smartSuggestions" in payload:
            require(type(payload["smartSuggestions"]) is bool, "Cài đặt gợi ý thông minh không hợp lệ.")
            merged["smartSuggestions"] = payload["smartSuggestions"]
        if "suggestedPhrases" in payload:
            require(type(payload["suggestedPhrases"]) is bool, "Cài đặt cụm từ gợi ý không hợp lệ.")
            merged["suggestedPhrases"] = payload["suggestedPhrases"]
        if "guidedSupportLevel" in payload:
            gl = "detailed" if payload["guidedSupportLevel"] == "structured" else payload["guidedSupportLevel"]
            require(gl in ALLOWED_GUIDED_LEVELS, "Mức hỗ trợ AAC hướng dẫn không hợp lệ.")
            merged["guidedSupportLevel"] = gl
        if "sentenceDisplay" in payload:
            require(payload["sentenceDisplay"] in ALLOWED_SENTENCE_DISPLAY, "Kiểu hiển thị câu không hợp lệ.")
            merged["sentenceDisplay"] = payload["sentenceDisplay"]
        if "personalizeFromHistory" in payload:
            require(type(payload["personalizeFromHistory"]) is bool, "Cài đặt cá nhân hóa không hợp lệ.")
            merged["personalizeFromHistory"] = payload["personalizeFromHistory"]
        for list_key, cap in (("favoriteCardIds", 60), ("pinnedCoreIds", 24), ("priorityTopics", 16)):
            if list_key in payload:
                val = payload[list_key]
                require(
                    isinstance(val, list) and len(val) <= cap and all(isinstance(v, str) and 1 <= len(v) <= 64 for v in val),
                    "Danh sách ưu tiên không hợp lệ.",
                )
                merged[list_key] = list(dict.fromkeys(val))
        if "audioFeedback" in payload:
            af = payload["audioFeedback"]
            require(isinstance(af, dict), "Cài đặt phản hồi giọng nói không hợp lệ.")
            merged_af = dict(merged.get("audioFeedback", DEFAULT_AUDIO_FEEDBACK))
            for af_key in DEFAULT_AUDIO_FEEDBACK:
                if af_key in af:
                    require(type(af[af_key]) is bool, "Cài đặt phản hồi giọng nói không hợp lệ.")
                    merged_af[af_key] = af[af_key]
            merged["audioFeedback"] = merged_af
        return normalize_aac_settings(merged)

    def _parent_action(self, connection, row, action, body, now):
        if action == "lock":
            connection.execute("UPDATE device_profile SET gate_hash = NULL, gate_until = 0 WHERE id = 1")
        elif action == "touch":
            ttl = self._auto_lock_minutes(row) * 60
            connection.execute("UPDATE device_profile SET gate_until = ? WHERE id = 1", (now + ttl,))
        elif action == "aac-settings":
            aac_settings = self._validate_and_merge_aac_settings(row, body if isinstance(body, dict) else {})
            connection.execute(
                "UPDATE device_profile SET aac_settings = ?, updated_at = ? WHERE id = 1",
                (json.dumps(aac_settings), utc_now()),
            )
            return {"ok": True, "aacSettings": aac_settings}
        elif action == "settings":
            columns, rate = body.get("columns"), body.get("rate")
            require(type(columns) is int and columns in (2, 3), "Lưới phải có 2 hoặc 3 cột.")
            require(type(rate) in (int, float) and rate in ALLOWED_RATES, "Tốc độ không hợp lệ.")
            require(all(type(body.get(key)) is bool for key in ("autoRead", "translations")), "Cài đặt không hợp lệ.")
            settings = {key: body[key] for key in DEFAULT_PREFERENCES}
            aac_payload = body.get("aacSettings") if isinstance(body.get("aacSettings"), dict) else body
            aac_settings = self._validate_and_merge_aac_settings(row, aac_payload)
            auto_lock = body.get("autoLockMinutes")
            if auto_lock is not None:
                require(type(auto_lock) is int and auto_lock in ALLOWED_AUTO_LOCK_MINUTES, "Thời gian tự khóa phải là 1, 5, 10 hoặc 15 phút.")
                connection.execute(
                    "UPDATE device_profile SET settings = ?, aac_settings = ?, auto_lock_minutes = ?, gate_until = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                    (json.dumps(settings), json.dumps(aac_settings), auto_lock, now + auto_lock * 60, utc_now()),
                )
            else:
                connection.execute(
                    "UPDATE device_profile SET settings = ?, aac_settings = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                    (json.dumps(settings), json.dumps(aac_settings), utc_now()),
                )
        elif action == "session-policy":
            auto_lock = body.get("autoLockMinutes")
            require(type(auto_lock) is int and auto_lock in ALLOWED_AUTO_LOCK_MINUTES, "Thời gian tự khóa phải là 1, 5, 10 hoặc 15 phút.")
            connection.execute(
                "UPDATE device_profile SET auto_lock_minutes = ?, gate_until = ? WHERE id = 1",
                (auto_lock, now + auto_lock * 60),
            )
            return {"ok": True, "autoLockMinutes": auto_lock}
        elif action == "change-pin":
            current_pin = pin_value(body.get("currentPin"))
            new_pin = pin_value(body.get("newPin"))
            require(new_pin == body.get("confirmation"), "PIN mới và PIN xác nhận chưa khớp.")
            require(hmac.compare_digest(row["verifier"], pin_hash(current_pin, row["salt"])), "PIN hiện tại không đúng.", 403)
            salt = secrets.token_bytes(16)
            connection.execute(
                "UPDATE device_profile SET salt = ?, verifier = ?, failures = 0, locked_until = 0 WHERE id = 1",
                (salt, pin_hash(new_pin, salt)),
            )
            return {"ok": True}
        elif action in ("card", "schedule"):
            self._edit_collection(connection, row, action, body)
        elif action == "topic":
            return self._edit_topic(connection, row, body)
        elif action == "plan":
            return self._edit_plan_v41(connection, row, body)
        elif action == "learning-path":
            try:
                operation = str(body.get("operation", "update"))
                locale = str(body.get("locale", "vi"))
                require(locale in ("vi", "en"), "Ngôn ngữ lộ trình không hợp lệ.")
                day_val = local_date(body.get("day")) if body.get("day") else date.today()
                all_topics = topics.list_topics(connection, include_hidden=True)
                all_cards = self._learning_cards(row)
                custom_sc = [scenarios_v41.upgrade_legacy_scenario(s) for s in json.loads(row["scenarios"])]
                if operation == "recalculate":
                    return knowledge_graph.recalculate_learning_path(
                        connection, all_topics, all_cards, locale, day_val, bool(row["history"]),
                        [*scenarios_v41.BUILTIN_SCENARIOS_V41, *custom_sc],
                    )
                baseline = knowledge_graph.generate_learning_path(
                    connection, all_topics, all_cards, locale, day_val, bool(row["history"]),
                    [*scenarios_v41.BUILTIN_SCENARIOS_V41, *custom_sc],
                )
                knowledge_graph.ensure_baseline_snapshot(connection, baseline)
                updated_node = knowledge_graph.parent_update_node_state(
                    connection, str(body.get("nodeId", "")), str(body.get("state", "")), str(body.get("note", ""))
                )
                recalc = knowledge_graph.recalculate_learning_path(
                    connection, all_topics, all_cards, locale, day_val, bool(row["history"]),
                    [*scenarios_v41.BUILTIN_SCENARIOS_V41, *custom_sc],
                )
                return {**updated_node, "path": recalc, "recalculation": recalc.get("recalculation")}
            except LookupError as exc:
                raise WorkspaceError(404, str(exc)) from exc
            except ValueError as exc:
                raise WorkspaceError(400, str(exc)) from exc
        elif action == "lesson":
            try:
                return {"lesson": lessons.save_custom_lesson(connection, body)}
            except ValueError as exc:
                raise WorkspaceError(400, str(exc)) from exc
        elif action == "scenario":
            self._edit_scenario(connection, row, body)
        elif action == "scenario-v41":
            return self._edit_scenario_v41(connection, row, body)
        elif action == "content-studio":
            return self._handle_content_studio(connection, row, body)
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
            connection.execute("""UPDATE device_profile SET workspace_sync_owner = ?, sync_optout = ?,
                sync_base = CASE WHEN workspace_sync_owner = ? THEN sync_base ELSE NULL END,
                sync_conflict = NULL WHERE id = 1""", (owner, 0 if enabled else 1, owner))
        elif action == "sync-conflict":
            choice = body.get("choice")
            require(choice in ("local", "cloud") and row["sync_conflict"] and self.workspace_sync_allowed(row),
                    "Không có xung đột đồng bộ đang chờ.", 409)
            if choice == "local":
                connection.execute("UPDATE device_profile SET sync_base=sync_conflict,sync_conflict=NULL WHERE id=1")
            else:
                connection.execute("UPDATE device_profile SET sync_base=NULL,sync_conflict=NULL,sync_dirty=0 WHERE id=1")
        else:
            raise WorkspaceError(404, "Không tìm thấy thao tác.")
        return {"ok": True}

    def _edit_topic(self, connection, row, body):
        op = body.get("operation")
        custom_cards = json.loads(row["cards"])
        try:
            if op == "save":
                saved = topics.save_topic(connection, body, photo_data)
                return {"topic": saved, "topics": topics.list_topics(connection, include_hidden=True)}
            if op in ("hide", "show"):
                saved = topics.toggle_hidden(connection, str(body.get("id", "")), op == "hide")
                return {"topic": saved, "topics": topics.list_topics(connection, include_hidden=True)}
            if op in ("up", "down"):
                updated = topics.reorder_topic(connection, str(body.get("id", "")), op)
                return {"topics": updated}
            if op == "duplicate":
                copied, new_cards = topics.duplicate_topic(
                    connection, str(body.get("id", "")), custom_cards, include_cards=bool(body.get("includeCards"))
                )
                if new_cards != custom_cards:
                    connection.execute(
                        "UPDATE device_profile SET cards = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                        (json.dumps(new_cards), utc_now()),
                    )
                return {"topic": copied, "topics": topics.list_topics(connection, include_hidden=True)}
            if op == "move-cards":
                moved, new_cards = topics.move_cards(
                    connection, list(body.get("cardIds") or []), str(body.get("targetTopicId", "")), custom_cards
                )
                connection.execute(
                    "UPDATE device_profile SET cards = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                    (json.dumps(new_cards), utc_now()),
                )
                return {"moved": moved, "topics": topics.list_topics(connection, include_hidden=True)}
            if op in ("archive", "delete"):
                result, new_cards = topics.archive_or_delete_topic(
                    connection,
                    str(body.get("id", "")),
                    custom_cards,
                    CONTENT["cards"],
                    move_to_topic_id=body.get("moveToTopicId"),
                    archive_only=(op == "archive"),
                )
                if new_cards != custom_cards:
                    connection.execute(
                        "UPDATE device_profile SET cards = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                        (json.dumps(new_cards), utc_now()),
                    )
                return {**result, "topics": topics.list_topics(connection, include_hidden=True)}
        except LookupError as exc:
            raise WorkspaceError(404, str(exc)) from exc
        except ValueError as exc:
            raise WorkspaceError(400, str(exc)) from exc
        raise WorkspaceError(400, "Thao tác chủ đề không hợp lệ.")

    def _edit_plan_v41(self, connection, row, body):
        op = body.get("operation")
        valid_cards = CARD_IDS | {card["id"] for card in json.loads(row["cards"])}
        valid_topics = topics.valid_topic_ids(connection)
        try:
            if op == "save":
                return planner_v41.save_activity(connection, body, valid_cards, valid_topics)
            if op == "delete":
                return {"day": planner_v41.delete_activity(connection, str(body.get("id", "")))}
            if op == "copy-day":
                return planner_v41.copy_day(
                    connection, str(body.get("sourceDate", "")), list(body.get("targetDates") or []),
                    replace=bool(body.get("replace", False)),
                )
            if op == "apply-template":
                return {
                    "day": planner_v41.apply_template(
                        connection, str(body.get("templateId", "")), str(body.get("planDate", "")),
                        replace=bool(body.get("replace", False)),
                    )
                }
            if op == "publish-week":
                return planner_v41.publish_week(connection, str(body.get("weekStart", "")), str(body.get("summary", "")))
            if op == "restore-version":
                return planner_v41.restore_version(connection, str(body.get("versionId", "")))
        except LookupError as exc:
            raise WorkspaceError(404, str(exc)) from exc
        except ValueError as exc:
            raise WorkspaceError(400, str(exc)) from exc
        raise WorkspaceError(400, "Thao tác kế hoạch không hợp lệ.")

    def _edit_scenario_v41(self, connection, row, body):
        op = body.get("operation")
        stories = json.loads(row["scenarios"])
        valid_cards = {card["id"]: card for card in self._learning_cards(row) if not card.get("hidden")}
        story_id = body.get("id")
        index = next((i for i, s in enumerate(stories) if s["id"] == story_id), None)

        if op == "validate":
            sanitized, report = scenarios_v41.sanitize_scenario_graph(body, valid_cards, story_id)
            return {"scenario": sanitized, "validation": report}
        if op == "duplicate-builtin":
            template = next((s for s in scenarios_v41.BUILTIN_SCENARIOS_V41 if s["id"] == story_id), None)
            require(template is not None, "Không tìm thấy kịch bản mẫu.", 404)
            require(len(stories) < scenarios_v41.MAX_CUSTOM_SCENARIOS, f"Đã đạt giới hạn {scenarios_v41.MAX_CUSTOM_SCENARIOS} tình huống.")
            copied = {**template, "id": f"sc_{secrets.token_urlsafe(8)}", "builtIn": False, "published": False,
                      "vi": f"{template['vi']} (tùy chỉnh)"[:120]}
            stories.append(copied)
            connection.execute("UPDATE device_profile SET scenarios = ? WHERE id = 1", (json.dumps(stories),))
            return {"scenario": copied}
        if op == "save":
            require(index is not None or len(stories) < scenarios_v41.MAX_CUSTOM_SCENARIOS,
                    f"Đã đạt giới hạn {scenarios_v41.MAX_CUSTOM_SCENARIOS} tình huống.")
            sanitized, report = scenarios_v41.sanitize_scenario_graph(body, valid_cards, story_id if index is not None else None)
            require(report["valid"], "; ".join(report["errors"]) or "Tình huống chưa hợp lệ.")
            if index is None:
                stories.append(sanitized)
            else:
                stories[index] = sanitized
            connection.execute("UPDATE device_profile SET scenarios = ? WHERE id = 1", (json.dumps(stories),))
            return {"scenario": sanitized, "validation": report}
        require(index is not None, "Không tìm thấy tình huống.", 404)
        if op == "delete":
            stories.pop(index)
            connection.execute("UPDATE device_profile SET scenarios = ? WHERE id = 1", (json.dumps(stories),))
            return {"ok": True}
        if op in ("publish", "unpublish"):
            upgraded = scenarios_v41.upgrade_legacy_scenario(stories[index])
            if op == "publish":
                report = scenarios_v41.validate_scenario_graph(upgraded, valid_cards)
                require(report["valid"], "; ".join(report["errors"]) or "Tình huống chưa hợp lệ để xuất bản.")
            upgraded["published"] = (op == "publish")
            stories[index] = upgraded
            connection.execute("UPDATE device_profile SET scenarios = ? WHERE id = 1", (json.dumps(stories),))
            return {"scenario": upgraded}
        raise WorkspaceError(400, "Thao tác tình huống v4.1 không hợp lệ.")

    def _handle_content_studio(self, connection, row, body):
        op = body.get("operation")
        all_cards = self._learning_cards(row)
        all_topics = topics.list_topics(connection, include_hidden=True)
        try:
            if op == "create":
                job = content_studio.create_or_resume_job(connection, self.account, body, all_cards, all_topics)
                return {"job": job}
            if op == "update-draft":
                job = content_studio.update_job_draft(
                    connection, str(body.get("jobId", "")), body.get("draft") or {}, all_cards, all_topics
                )
                return {"job": job}
            if op == "publish":
                custom_cards = json.loads(row["cards"])
                custom_scenarios = json.loads(row["scenarios"])
                job, new_cards, new_scenarios = content_studio.publish_job(
                    connection, str(body.get("jobId", "")), custom_cards, custom_scenarios, CONTENT["cards"], photo_data
                )
                connection.execute(
                    "UPDATE device_profile SET cards = ?, scenarios = ?, updated_at = ?, sync_dirty = 1 WHERE id = 1",
                    (json.dumps(new_cards), json.dumps(new_scenarios), utc_now()),
                )
                return {"job": job}
        except LookupError as exc:
            raise WorkspaceError(404, str(exc)) from exc
        except ValueError as exc:
            raise WorkspaceError(400, str(exc)) from exc
        raise WorkspaceError(400, "Thao tác AI Content Studio không hợp lệ.")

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
                self._ephemeral_learning_sessions.clear()
                session = self.account.detach()
            else:
                if row["workspace_sync_owner"]:
                    connection.execute("""
                        INSERT INTO device_history_deletions(owner_id, through, dirty) VALUES (?, ?, 1)
                        ON CONFLICT(owner_id) DO UPDATE SET through = MAX(through, excluded.through), dirty = 1
                    """, (row["workspace_sync_owner"], now))
                connection.execute("DELETE FROM device_events WHERE profile_id = 1")
                connection.execute("DELETE FROM device_card_reviews WHERE profile_id = 1")
                connection.execute("DELETE FROM learning_sessions WHERE profile_id = 1")
                self._ephemeral_learning_sessions.clear()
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
            require(index is not None or len(items) < (300 if is_card else 50), "Đã đạt giới hạn số mục.")
            old = items[index] if index is not None else {}
            item = {"id": item_id or secrets.token_urlsafe(12), "vi": label(body.get("vi")),
                    "en": label(body.get("en", ""), minimum=0), "hidden": old.get("hidden", False)}
            if is_card:
                category = body.get("category")
                word_kind = body.get("kind")
                valid_categories = CATEGORIES | topics.valid_topic_ids(connection)
                require(isinstance(category, str) and category in valid_categories, "Chủ đề không hợp lệ.")
                require(word_kind in ("noun", "verb", "pronoun", "feeling"), "Loại thẻ không hợp lệ.")
                icon = body.get("icon") if isinstance(body.get("icon"), str) and body.get("icon") in topics.TOPIC_ICONS else old.get("icon", "sparkles")
                item.update(category=category, kind=word_kind, icon=icon,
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
