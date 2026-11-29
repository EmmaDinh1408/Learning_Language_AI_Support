"""Local history, audio and preferences for the voice companion."""

import base64
import binascii
import io
import time
import wave
from datetime import datetime, timezone
from threading import Lock
from uuid import UUID, uuid4

from model import companion
from .scenario_account import ScenarioServiceError


class ChatError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.details = {}


def check(condition, message, status=400):
    if not condition:
        raise ChatError(status, message)


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def uuid(value):
    try:
        check(isinstance(value, str) and len(value) == 36, "Mã lượt không hợp lệ.")
        return str(UUID(value))
    except ValueError as exc:
        raise ChatError(400, "Mã lượt không hợp lệ.") from exc


def recording(value):
    if value is None:
        return None
    check(isinstance(value, str) and len(value) <= 345_000, "Bản ghi vượt quá 8 giây.")
    try:
        raw = base64.b64decode(value, validate=True)
        with wave.open(io.BytesIO(raw), "rb") as audio:
            frames = audio.getnframes()
            check(audio.getnchannels() == 1 and audio.getsampwidth() == 2 and audio.getframerate() == 16_000
                  and 4800 <= frames <= 128_000 and len(audio.readframes(frames)) == frames * 2, "Bản ghi WAV không hợp lệ.")
        return raw
    except (wave.Error, EOFError, binascii.Error) as exc:
        raise ChatError(400, "Bản ghi WAV không hợp lệ.") from exc


def history_messages(value):
    check(isinstance(value, list) and len(value) <= 8, "Ngữ cảnh hội thoại không hợp lệ.")
    messages = []
    for turn in value:
        check(isinstance(turn, dict), "Ngữ cảnh hội thoại không hợp lệ.")
        for key, role in (("child", "user"), ("eve", "assistant")):
            text = turn.get(key)
            check(isinstance(text, str) and 0 < len(text.strip()) <= 500, "Ngữ cảnh hội thoại không hợp lệ.")
            messages.append({"role": role, "content": text})
    return messages


def initialize(database):
    with database.connect() as connection:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS companion_settings (
                profile_id INTEGER PRIMARY KEY REFERENCES device_profile(id) ON DELETE CASCADE,
                save_history INTEGER NOT NULL DEFAULT 0,
                cloud_sync INTEGER NOT NULL DEFAULT 0,
                online_ai INTEGER NOT NULL DEFAULT 0,
                linked_owner TEXT
            );
            CREATE TABLE IF NOT EXISTS companion_turns (
                id TEXT PRIMARY KEY,
                profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
                session_id TEXT NOT NULL, created_at TEXT NOT NULL, changed_at TEXT NOT NULL,
                locale TEXT NOT NULL, child TEXT NOT NULL, eve TEXT NOT NULL,
                provider TEXT NOT NULL, audio BLOB, deleted INTEGER NOT NULL DEFAULT 0,
                dirty INTEGER NOT NULL DEFAULT 1
            );
            CREATE INDEX IF NOT EXISTS companion_history ON companion_turns(profile_id, created_at DESC, id DESC);
            CREATE TABLE IF NOT EXISTS companion_memories (
                id TEXT PRIMARY KEY,
                profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
                fact TEXT NOT NULL, changed_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
                dirty INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS companion_sync_cursors (
                profile_id INTEGER REFERENCES device_profile(id) ON DELETE CASCADE,
                collection TEXT NOT NULL, stamp TEXT NOT NULL, last_id TEXT NOT NULL,
                PRIMARY KEY(profile_id, collection)
            );
        """)


class DeviceChat:
    def __init__(self, database, account, authorize):
        self.database = database
        self.account = account
        self.authorize = authorize
        self.turn_lock = Lock()
        self.sync_lock = Lock()
        initialize(database)

    def dispatch(self, method, path, query, body, token):
        if method == "POST" and path == "turn":
            return self.turn(body)
        if method == "POST" and path == "sync":
            return self.sync()
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE" if method == "POST" else "BEGIN")
            profile = connection.execute("SELECT * FROM device_profile WHERE id = 1").fetchone()
            self.authorize(profile, token, int(time.time()))
            if method == "GET" and path == "parent":
                return self.parent_state(connection, query)
            if method == "POST" and path == "parent/settings":
                return self.settings(connection, body)
            if method == "POST" and path == "parent/erase-session":
                session_id = uuid(body.get("sessionId"))
                connection.execute("""
                    UPDATE companion_turns SET child = '', eve = '', audio = NULL, deleted = 1, changed_at = ?, dirty = 1
                    WHERE session_id = ? AND deleted = 0
                """, (utc_now(), session_id))
                return {"ok": True}
            if method == "POST" and path == "parent/memory":
                return self.edit_memory(connection, body)
        raise ChatError(404, "Không tìm thấy thao tác hội thoại.")

    @staticmethod
    def _settings(connection):
        return connection.execute("SELECT * FROM companion_settings WHERE profile_id = 1").fetchone()

    def turn(self, body):
        identifier = uuid(body.get("id"))
        session_id = uuid(body.get("sessionId"))
        locale, text = body.get("locale"), body.get("text")
        check(locale in ("vi", "en") and isinstance(text, str) and 0 < len(text.strip()) <= 500, "Câu nói không hợp lệ.")
        text = text.strip()
        history = history_messages(body.get("history", []))
        audio = recording(body.get("audio"))
        check(self.turn_lock.acquire(blocking=False), "EVE đang trả lời một lượt khác.", 409)
        try:
            with self.database.connect() as connection:
                profile = connection.execute("SELECT salt FROM device_profile WHERE id = 1").fetchone()
                salt = profile["salt"] if profile else None
                settings = self._settings(connection)
                old = connection.execute("SELECT * FROM companion_turns WHERE id = ?", (identifier,)).fetchone()
                if old:
                    check(old["session_id"] == session_id and not old["deleted"], "Lượt không còn khả dụng.", 409)
                    check(old["child"] == text, "Mã lượt đã được sử dụng.", 409)
                    return {"text": old["eve"], "provider": old["provider"], "saved": True}
                memories = [row["fact"] for row in connection.execute("""
                    SELECT fact FROM companion_memories WHERE deleted = 0 ORDER BY changed_at DESC LIMIT 12
                """)] if settings and settings["save_history"] else []
            answer = companion.reply(text, locale, history, memories, bool(settings and settings["online_ai"]), self.online_gateway)
            saved = False
            with self.database.connect() as connection:
                connection.execute("BEGIN IMMEDIATE")
                current = connection.execute("SELECT salt FROM device_profile WHERE id = 1").fetchone()
                prefs = self._settings(connection)
                if (salt and current and salt == current["salt"] and settings and settings["save_history"]
                        and prefs and prefs["save_history"]):
                    now = utc_now()
                    connection.execute("""
                        INSERT INTO companion_turns(id, profile_id, session_id, created_at, changed_at, locale, child, eve, provider, audio)
                        VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (identifier, session_id, now, now, locale, text, answer.text, answer.provider, audio))
                    fact = companion.preference_from(text)
                    known = connection.execute("""
                        SELECT 1 FROM companion_memories WHERE deleted = 0 AND fact = ? COLLATE NOCASE
                    """, (fact,)).fetchone() if fact else None
                    if fact and not known:
                        connection.execute("""
                            INSERT INTO companion_memories(id, profile_id, fact, changed_at) VALUES (?, 1, ?, ?)
                        """, (str(uuid4()), fact, now))
                    saved = True
            return {"text": answer.text, "provider": answer.provider, "saved": saved}
        finally:
            self.turn_lock.release()

    def parent_state(self, connection, query):
        cursor = query.get("before", [""])[0]
        check(len(cursor) <= 80, "Trang lịch sử không hợp lệ.")
        where = "AND (created_at || '|' || id) < ?" if cursor else ""
        args = (cursor,) if cursor else ()
        turns = [dict(row) for row in connection.execute(f"""
            SELECT id, session_id, created_at, locale, child, eve, provider, audio IS NOT NULL AS has_audio
            FROM companion_turns WHERE deleted = 0 {where} ORDER BY created_at DESC, id DESC LIMIT 41
        """, args)]
        more = len(turns) > 40
        turns = turns[:40]
        memories = [dict(row) for row in connection.execute("""
            SELECT id, fact FROM companion_memories WHERE deleted = 0 ORDER BY changed_at DESC
        """)]
        prefs = self._settings(connection)
        return {
            "turns": turns, "before": f"{turns[-1]['created_at']}|{turns[-1]['id']}" if more else None,
            "memories": memories, "saveHistory": bool(prefs and prefs["save_history"]),
            "cloudSync": bool(prefs and prefs["cloud_sync"]), "onlineAi": bool(prefs and prefs["online_ai"]),
            "canSync": bool(self.account.session and self.account.session.owner_id),
            "canOnline": self.can_use_online(),
            "pendingSync": bool(connection.execute("""
                SELECT 1 FROM companion_turns WHERE dirty = 1
                UNION ALL SELECT 1 FROM companion_memories WHERE dirty = 1 LIMIT 1
            """).fetchone()),
        }

    def settings(self, connection, body):
        save, sync, online = (body.get(key) for key in ("saveHistory", "cloudSync", "onlineAi"))
        check(all(type(value) is bool for value in (save, sync, online)), "Lựa chọn không hợp lệ.")
        session = self.account.session
        check(not sync or session and session.owner_id, "Hãy liên kết tài khoản phụ huynh.", 409)
        check(not online or self.can_use_online(), "AI trực tuyến chưa được cấu hình.", 409)
        prefs = self._settings(connection)
        owner = prefs["linked_owner"] if prefs else None
        check(not sync or owner in (None, session.owner_id), "Hồ sơ đã liên kết với tài khoản khác.", 409)
        connection.execute("""
            INSERT INTO companion_settings(profile_id, save_history, cloud_sync, online_ai, linked_owner)
            VALUES (1, ?, ?, ?, ?)
            ON CONFLICT(profile_id) DO UPDATE SET save_history=excluded.save_history, cloud_sync=excluded.cloud_sync,
                online_ai=excluded.online_ai, linked_owner=excluded.linked_owner
        """, (save, sync, online, session.owner_id if sync else owner))
        return {"ok": True}

    def can_use_online(self):
        return bool(companion.online_configured() or self.account.session and self.account.session.owner_id)

    def online_gateway(self, *arguments):
        try:
            return self.account.companion_reply(*arguments)
        except ScenarioServiceError as exc:
            raise companion.CompanionUnavailable("Online chat is unavailable.") from exc

    @staticmethod
    def edit_memory(connection, body):
        identifier = uuid(body.get("id"))
        fact = body.get("fact")
        if fact is not None:
            check(isinstance(fact, str) and companion.preference_from("I like " + fact) is not None,
                  "Nhập một sở thích ngắn, không kèm thông tin cá nhân.")
        changed = connection.execute("""
            UPDATE companion_memories SET fact = ?, deleted = ?, changed_at = ?, dirty = 1 WHERE id = ? AND deleted = 0
        """, (fact.strip() if fact else "", fact is None, utc_now(), identifier))
        check(changed.rowcount, "Không tìm thấy mục ghi nhớ.", 404)
        return {"ok": True}

    def audio(self, identifier, token):
        with self.database.connect() as connection:
            profile = connection.execute("SELECT * FROM device_profile WHERE id = 1").fetchone()
            self.authorize(profile, token, int(time.time()))
            row = connection.execute("SELECT audio FROM companion_turns WHERE id = ? AND deleted = 0", (uuid(identifier),)).fetchone()
            check(row and row["audio"], "Không tìm thấy bản ghi.", 404)
            return row["audio"]

    def sync(self):
        from .chat_sync import synchronize
        if not self.sync_lock.acquire(blocking=False):
            return {"status": "busy"}
        try:
            return synchronize(self)
        finally:
            self.sync_lock.release()
