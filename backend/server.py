"""Local API and SQLite storage for the EVE application."""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import sqlite3
import sys
import time
from contextlib import contextmanager
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from model.language_partner import SUPPORTED_LANGUAGES, reply_to
from backend.workspace import Workspace, WorkspaceError, same_origin
from backend.chat_store import ChatError
from backend.scenario_account import ScenarioAccount, ScenarioServiceError
from model.speech_recognition import (
    MAX_AUDIO_BYTES,
    InvalidSpeechAudio,
    SpeechModelUnavailable,
    SpeechRuntimeUnavailable,
    speech_availability,
    transcribe_wav,
)
from model.speech_synthesis import (
    SpeechSynthesisError,
    SpeechSynthesisModelUnavailable,
    SpeechSynthesisRuntimeUnavailable,
    synthesize_with_voice,
    synthesize_vietnamese,
)

DEFAULT_DB = Path(__file__).resolve().parent / "data" / "eve.sqlite3"
COOKIE_NAME = "eve_session"
SESSION_SECONDS = 60 * 60 * 24 * 30
PBKDF2_ROUNDS = 260_000
MAX_BODY_BYTES = 32_768

SEED_CARDS = (
    ("I", "Con", "I", "pronoun", "Cần thiết", "person"),
    ("want", "Muốn", "Want", "verb", "Cần thiết", "heart"),
    ("drink", "Uống", "Drink", "verb", "Ăn uống", "milk"),
    ("milk", "Sữa", "Milk", "noun", "Ăn uống", "milk"),
    ("eat", "Ăn", "Eat", "verb", "Ăn uống", "coffee"),
    ("apple", "Táo", "Apple", "noun", "Ăn uống", "apple"),
    ("happy", "Vui", "Happy", "feeling", "Cảm xúc", "laugh"),
    ("love", "Yêu", "Love", "feeling", "Cảm xúc", "heart"),
    ("play", "Chơi", "Play", "verb", "Hành động", "game"),
    ("sleep", "Ngủ", "Sleep", "verb", "Hành động", "moon"),
    ("cookie", "Bánh", "Cookie", "noun", "Ăn uống", "cookie"),
    ("rest", "Nghỉ", "Rest", "verb", "Cần thiết", "leaf"),
)
SEED_SCHEDULE = (
    ("wake", "07:00", "Thức dậy & vệ sinh", "Wake up & get ready", "sun", "sky"),
    ("breakfast", "07:30", "Ăn sáng", "Breakfast", "coffee", "yellow"),
    ("practice", "09:00", "Luyện nói cùng EVE", "Practice with EVE", "mic", "green"),
    ("play", "10:00", "Chơi tự do", "Free play", "game", "lavender"),
)


class ApiError(Exception):
    def __init__(self, status: HTTPStatus, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


class Database:
    def __init__(self, path: Path):
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as connection:
            connection.executescript(
                """
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password_salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL,
                    child_name TEXT NOT NULL,
                    language TEXT NOT NULL DEFAULT 'vi',
                    created_at TEXT NOT NULL,
                    auth_provider TEXT NOT NULL DEFAULT 'local',
                    external_id TEXT
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    expires_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS cards (
                    id TEXT NOT NULL,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL CHECK(kind IN ('pronoun', 'verb', 'noun', 'feeling')),
                    category TEXT NOT NULL,
                    icon TEXT NOT NULL,
                    PRIMARY KEY (user_id, id)
                );
                CREATE TABLE IF NOT EXISTS card_translations (
                    user_id TEXT NOT NULL,
                    card_id TEXT NOT NULL,
                    language TEXT NOT NULL,
                    text TEXT NOT NULL,
                    PRIMARY KEY (user_id, card_id, language),
                    FOREIGN KEY (user_id, card_id) REFERENCES cards(user_id, id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS schedule (
                    id TEXT NOT NULL,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    time TEXT NOT NULL,
                    vi TEXT NOT NULL,
                    en TEXT NOT NULL,
                    icon TEXT NOT NULL,
                    color TEXT NOT NULL,
                    done INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (user_id, id)
                );
                CREATE TABLE IF NOT EXISTS preferences (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    grid INTEGER NOT NULL DEFAULT 3 CHECK(grid IN (2, 3)),
                    show_translations INTEGER NOT NULL DEFAULT 1 CHECK(show_translations IN (0, 1)),
                    speech_rate TEXT NOT NULL DEFAULT '0.85×' CHECK(speech_rate IN ('0.75×', '0.85×', '1.0×')),
                    sound INTEGER NOT NULL DEFAULT 1 CHECK(sound IN (0, 1))
                );
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL CHECK(kind IN ('aac', 'conversation')),
                    created_at TEXT NOT NULL
                );
                """
            )
            columns = {row["name"] for row in connection.execute("PRAGMA table_info(users)")}
            if "auth_provider" not in columns:
                connection.execute("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'")
            if "external_id" not in columns:
                connection.execute("ALTER TABLE users ADD COLUMN external_id TEXT")
            connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_external_id ON users(external_id)")
            connection.execute(
                "INSERT OR IGNORE INTO preferences (user_id) SELECT id FROM users"
            )

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA secure_delete = ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def create_user(self, name: str, email: str, password: str, child_name: str) -> dict:
        user_id = secrets.token_urlsafe(16)
        salt = secrets.token_bytes(16)
        password_hash = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
        now = datetime.now(timezone.utc).isoformat()
        try:
            with self.connect() as connection:
                connection.execute(
                    """INSERT INTO users
                    (id, name, email, password_salt, password_hash, child_name, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    (user_id, name, email, salt, password_hash, child_name, now),
                )
                connection.execute(
                    "INSERT INTO preferences (user_id) VALUES (?)",
                    (user_id,),
                )
                for card_id, vi, en, kind, category, icon in SEED_CARDS:
                    connection.execute(
                        """INSERT INTO cards (id, user_id, kind, category, icon)
                        VALUES (?, ?, ?, ?, ?)""",
                        (card_id, user_id, kind, category, icon),
                    )
                    connection.executemany(
                        """INSERT INTO card_translations (user_id, card_id, language, text)
                        VALUES (?, ?, ?, ?)""",
                        ((user_id, card_id, "vi", vi), (user_id, card_id, "en", en)),
                    )
                connection.executemany(
                    """INSERT INTO schedule (id, user_id, time, vi, en, icon, color)
                    VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    ((item_id, user_id, at, vi, en, icon, color)
                     for item_id, at, vi, en, icon, color in SEED_SCHEDULE),
                )
        except sqlite3.IntegrityError as exc:
            if "users.email" in str(exc):
                raise ApiError(HTTPStatus.CONFLICT, "An account with this email already exists.") from exc
            raise
        return {"id": user_id, "name": name, "email": email, "childName": child_name, "language": "vi"}

    def authenticate(self, email: str, password: str) -> dict:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if row is None or row["auth_provider"] != "local":
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Email or password is incorrect.")
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), row["password_salt"], PBKDF2_ROUNDS)
        if not hmac.compare_digest(candidate, row["password_hash"]):
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Email or password is incorrect.")
        return self.public_user(row)

    def authenticate_offline(self, email: str, password: str) -> dict:
        """Verify a password against the PBKDF2 verifier kept for accounts that already signed in here."""
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if row is None:
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Email or password is incorrect.")
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), row["password_salt"], PBKDF2_ROUNDS)
        if not hmac.compare_digest(candidate, row["password_hash"]):
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Email or password is incorrect.")
        return self.public_user(row)

    def has_local_account(self, email: str) -> bool:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT auth_provider FROM users WHERE email = ?", (email,)
            ).fetchone()
        return bool(row and row["auth_provider"] == "local")

    def create_external_user(
        self, external_id: str, email: str, name: str, child_name: str, language: str, password: str | None
    ) -> dict:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM users WHERE external_id = ?", (external_id,)).fetchone()
            if row is None:
                row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
            if row is not None:
                if row["external_id"] not in (None, external_id):
                    raise ApiError(HTTPStatus.CONFLICT, "This email is already linked to another account.")
                if row["auth_provider"] == "local":
                    if password is None:
                        raise ApiError(
                            HTTPStatus.CONFLICT,
                            "This email has a local account. Sign in with its existing password to link it.",
                        )
                    candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), row["password_salt"], PBKDF2_ROUNDS)
                    if not hmac.compare_digest(candidate, row["password_hash"]):
                        raise ApiError(
                            HTTPStatus.CONFLICT,
                            "This email has a local account. Use its existing password to link it.",
                        )
                if password is None:
                    connection.execute(
                        """UPDATE users SET name = ?, email = ?, child_name = ?, language = ?,
                        auth_provider = 'supabase', external_id = ? WHERE id = ?""",
                        (name, email, child_name, language, external_id, row["id"]),
                    )
                else:
                    salt = secrets.token_bytes(16)
                    verifier = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
                    connection.execute(
                        """UPDATE users SET name = ?, email = ?, child_name = ?, language = ?,
                        auth_provider = 'supabase', external_id = ?, password_salt = ?, password_hash = ?
                        WHERE id = ?""",
                        (name, email, child_name, language, external_id, salt, verifier, row["id"]),
                    )
                updated = connection.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
                return self.public_user(updated)

            user_id = secrets.token_urlsafe(16)
            now = datetime.now(timezone.utc).isoformat()
            salt = secrets.token_bytes(16)
            offline_verifier_password = password or secrets.token_urlsafe(32)
            verifier = hashlib.pbkdf2_hmac("sha256", offline_verifier_password.encode(), salt, PBKDF2_ROUNDS)
            connection.execute(
                """INSERT INTO users
                (id, name, email, password_salt, password_hash, child_name, language, created_at, auth_provider, external_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'supabase', ?)""",
                (user_id, name, email, salt, verifier,
                 child_name, language, now, external_id),
            )
            connection.execute("INSERT INTO preferences (user_id) VALUES (?)", (user_id,))
            for card_id, vi, en, kind, category, icon in SEED_CARDS:
                connection.execute(
                    """INSERT INTO cards (id, user_id, kind, category, icon)
                    VALUES (?, ?, ?, ?, ?)""",
                    (card_id, user_id, kind, category, icon),
                )
                connection.executemany(
                    """INSERT INTO card_translations (user_id, card_id, language, text)
                    VALUES (?, ?, ?, ?)""",
                    ((user_id, card_id, "vi", vi), (user_id, card_id, "en", en)),
                )
            connection.executemany(
                """INSERT INTO schedule (id, user_id, time, vi, en, icon, color)
                VALUES (?, ?, ?, ?, ?, ?, ?)""",
                ((item_id, user_id, at, vi, en, icon, color)
                 for item_id, at, vi, en, icon, color in SEED_SCHEDULE),
            )
            created = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return self.public_user(created)

    def update_external_password(self, user_id: str, password: str) -> None:
        salt = secrets.token_bytes(16)
        verifier = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
        with self.connect() as connection:
            updated = connection.execute(
                "UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ? AND auth_provider = 'supabase'",
                (salt, verifier, user_id),
            )
            if updated.rowcount != 1:
                raise ApiError(HTTPStatus.NOT_FOUND, "Cloud account profile is not available on this device.")

    @staticmethod
    def public_user(row: sqlite3.Row) -> dict:
        return {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "childName": row["child_name"],
            "language": row["language"],
            "authProvider": row["auth_provider"],
            "externalId": row["external_id"],
        }

    def create_session(self, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        digest = hashlib.sha256(token.encode()).hexdigest()
        expires_at = int(time.time()) + SESSION_SECONDS
        with self.connect() as connection:
            connection.execute("DELETE FROM sessions WHERE expires_at < ?", (int(time.time()),))
            connection.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (digest, user_id, expires_at),
            )
        return token

    def get_user_for_token(self, token: str | None) -> dict | None:
        if not token:
            return None
        digest = hashlib.sha256(token.encode()).hexdigest()
        with self.connect() as connection:
            row = connection.execute(
                """SELECT users.* FROM sessions
                JOIN users ON users.id = sessions.user_id
                WHERE sessions.token_hash = ? AND sessions.expires_at >= ?""",
                (digest, int(time.time())),
            ).fetchone()
        return self.public_user(row) if row else None

    def delete_session(self, token: str | None) -> None:
        if token:
            digest = hashlib.sha256(token.encode()).hexdigest()
            with self.connect() as connection:
                connection.execute("DELETE FROM sessions WHERE token_hash = ?", (digest,))

    def delete_all_sessions(self) -> None:
        with self.connect() as connection:
            connection.execute("DELETE FROM sessions")


def _validate_text(value: object, field: str, minimum: int, maximum: int) -> str:
    if not isinstance(value, str):
        raise ApiError(HTTPStatus.BAD_REQUEST, f"{field} must be text.")
    value = value.strip()
    if not minimum <= len(value) <= maximum:
        raise ApiError(HTTPStatus.BAD_REQUEST, f"{field} must be between {minimum} and {maximum} characters.")
    return value


class EveHandler(BaseHTTPRequestHandler):
    database: Database
    server_version = "EVE-Local/2.0"
    sys_version = ""

    def log_message(self, format: str, *args: object) -> None:
        # Do not log request bodies, child messages, or identifying query data.
        super().log_message(format, *args)

    def _send_json(self, status: HTTPStatus, payload: dict, cookie: str | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def _send_wav(self, status: HTTPStatus, audio: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(audio)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(audio)

    def _read_json(self, maximum: int = MAX_BODY_BYTES) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Invalid content length.") from exc
        if length < 1 or length > maximum:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Request body is empty or too large.")
        if "application/json" not in self.headers.get("Content-Type", ""):
            raise ApiError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Content-Type must be application/json.")
        try:
            body = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Request body must be valid JSON.") from exc
        if not isinstance(body, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Request body must be a JSON object.")
        return body

    def _token(self) -> str | None:
        cookie = SimpleCookie()
        cookie.load(self.headers.get("Cookie", ""))
        morsel = cookie.get(COOKIE_NAME)
        return morsel.value if morsel else None

    def _user_for_token(self, token: str | None) -> dict | None:
        user = self.database.get_user_for_token(token)
        if user and user["authProvider"] == "supabase":
            session = self.server.identity.session
            if session and session.owner_id != user["externalId"]:
                return None
            if not session and not getattr(self.server, "standalone", False):
                return None
            # Standalone (phone): the encrypted Cloud session may be unavailable while offline.
            # The local session stays valid so the child is never logged out; Cloud features
            # report "not signed in" instead of dropping local data.
        return user

    def _login_fallback(self, email: str, password: str, exc: ScenarioServiceError):
        """Handle a rejected/unreachable Cloud login without ever locking the user out.

        * Cloud unreachable (status >= 500 / network) -> verified offline login for an
          account that was previously signed in on this device.
        * Cloud rejected the credentials but a legacy local-only account matches -> keep it
          working and try to migrate it into Supabase Auth so it survives reinstalls.
        """
        standalone = bool(getattr(self.server, "standalone", False))
        if exc.status in {400, 401, 403, 422}:
            if not self.database.has_local_account(email):
                return None
            try:
                legacy = self.database.authenticate(email, password)
            except ApiError:
                return None
            try:
                session = self.server.identity.register(
                    email, password, legacy["name"], legacy["childName"])
                user = self._external_user(
                    session, password, legacy["name"], legacy["childName"])
            except (ScenarioServiceError, ApiError):
                user = None
                session = None
            if user is not None and session is not None:
                token = self._create_external_session(session, user)
                return HTTPStatus.OK, {"user": user, "migrated": True}, self._session_cookie(token)
            token = self.database.create_session(legacy["id"])
            return HTTPStatus.OK, {"user": legacy, "cloudPending": True}, self._session_cookie(token)
        if exc.status >= 500 and standalone:
            try:
                user = self.database.authenticate_offline(email, password)
            except ApiError:
                return None
            token = self.database.create_session(user["id"])
            return HTTPStatus.OK, {"user": user, "offline": True}, self._session_cookie(token)
        return None

    def _require_user(self) -> dict:
        user = self._user_for_token(self._token())
        if user is None:
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Please sign in to continue.")
        return user

    def _identity_session(self, user: dict):
        session = self.server.identity.session
        if user["authProvider"] != "supabase" or not session or session.owner_id != user["externalId"]:
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Please sign in to continue.")
        return session

    def _external_user(self, session, password, fallback_name="", fallback_child="Bé") -> dict:
        if not isinstance(session.owner_id, str) or not session.owner_id:
            raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "The account service returned an invalid user.")
        remote = session.user or self.server.identity.user(session)
        metadata = remote.get("user_metadata") if isinstance(remote, dict) else None
        metadata = metadata if isinstance(metadata, dict) else {}
        email = remote.get("email") if isinstance(remote, dict) else None
        if not isinstance(email, str) or not email.strip():
            raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "The account service returned an invalid email.")
        email = email.strip().lower()
        name_value = metadata.get("name")
        name = name_value if isinstance(name_value, str) else fallback_name
        child_name = metadata.get("child_name", fallback_child)
        language = metadata.get("language", "vi")
        if not isinstance(child_name, str):
            child_name = fallback_child
        if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
            language = "vi"
        name = name.strip()[:80] or email.split("@", 1)[0][:80]
        child_name = child_name.strip()[:40] or "Bé"
        try:
            return self.database.create_external_user(
                session.owner_id, email, name, child_name, language, password
            )
        except sqlite3.IntegrityError as exc:
            raise ApiError(HTTPStatus.CONFLICT, "This email is already used by another account on this device.") from exc

    def _create_external_session(self, session, user: dict):
        identity = self.server.identity
        previous = identity.replace(session)
        self.server.workspace.account.replace(session)
        self.database.delete_all_sessions()
        token = self.database.create_session(user["id"])
        if previous:
            identity.remote_logout(previous)
        return token

    @staticmethod
    def _external_auth_error(exc: ScenarioServiceError, *, registration=False, language="vi"):
        vi = language == "vi"
        code = exc.code
        if code == "email_confirmation_required":
            message = "Hãy xác minh email từ liên kết mới nhất rồi đăng nhập." if vi else "Check your email for the confirmation link, then sign in."
            return ApiError(HTTPStatus.CONFLICT, message)
        if code == "email_not_confirmed":
            message = "Email chưa được xác minh. Hãy mở liên kết xác minh mới nhất hoặc gửi lại email." if vi else "Email is not confirmed. Open the latest confirmation link or resend it."
            return ApiError(HTTPStatus.FORBIDDEN, message)
        if code in {"weak_password", "password_too_short"}:
            message = "Mật khẩu chưa đáp ứng chính sách bảo mật của tài khoản." if vi else "The password does not meet the account security policy."
            return ApiError(HTTPStatus.BAD_REQUEST, message)
        if code in {"over_email_send_rate_limit", "over_request_rate_limit", "too_many_requests"} or exc.status == 429:
            message = "Bạn đã gửi quá nhiều yêu cầu. Hãy chờ một lúc rồi thử lại." if vi else "Too many requests. Wait a while before trying again."
            return ApiError(HTTPStatus.TOO_MANY_REQUESTS, message)
        if code in {"invalid_token", "session_not_found", "otp_expired", "otp_expired_or_invalid"}:
            message = "Liên kết đã hết hạn hoặc không còn hợp lệ. Hãy yêu cầu liên kết mới." if vi else "This link has expired or is no longer valid. Request a new link."
            return ApiError(HTTPStatus.UNAUTHORIZED, message)
        redirect_codes = {"redirect_not_allowed", "email_redirect_to_not_allowed", "invalid_redirect_url"}
        if code in {"invalid_credentials", "invalid_grant", "user_not_found"} or (
            exc.status in {400, 401, 403} and code not in redirect_codes
        ):
            message = "Email hoặc mật khẩu không chính xác." if vi else "Email or password is incorrect."
            return ApiError(HTTPStatus.UNAUTHORIZED, message)
        if code in {"email_exists", "user_already_exists"} or exc.status in {409, 422}:
            message = "Email này đã có tài khoản." if vi else "This email already has an account."
            return ApiError(HTTPStatus.CONFLICT, message)
        if code in redirect_codes:
            message = "Liên kết xác thực trên ứng dụng chưa được cấu hình. Hãy liên hệ hỗ trợ." if vi else "The app authentication link is not configured. Contact support."
            return ApiError(HTTPStatus.SERVICE_UNAVAILABLE, message)
        message = "Không kết nối được dịch vụ tài khoản. Hãy kiểm tra Internet rồi thử lại." if vi else "Could not reach the account service. Check your connection and try again."
        return ApiError(HTTPStatus.SERVICE_UNAVAILABLE, message)

    def _handle(self, action) -> None:
        try:
            status, payload, cookie = action()
            self._send_json(status, payload, cookie)
        except ApiError as exc:
            self._send_json(exc.status, {"error": exc.message})

    def _handle_wav(self, action) -> None:
        try:
            status, audio = action()
            self._send_wav(status, audio)
        except ApiError as exc:
            self._send_json(exc.status, {"error": exc.message})

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path.startswith("/api/v2/chat/parent/audio/"):
            self._handle_wav(lambda: self._chat_audio(path.rsplit("/", 1)[-1]))
        elif path.startswith("/api/v2/"):
            self._handle(self._workspace)
        else:
            self._handle(self._get)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/v2/speech/transcribe":
            self._handle(lambda: self._device_speech(self._transcribe))
        elif path == "/api/v2/speech/synthesize":
            self._handle_wav(lambda: self._device_speech(self._synthesize))
        elif path.startswith("/api/v2/"):
            self._handle(self._workspace)
        elif path == "/api/speech/transcribe":
            self._handle(self._transcribe)
        elif path == "/api/speech/synthesize":
            self._handle_wav(self._synthesize)
        else:
            self._handle(self._post)

    def do_PATCH(self) -> None:
        self._handle(self._patch)

    def do_DELETE(self) -> None:
        self._handle(self._delete)

    def _check_workspace_origin(self) -> None:
        try:
            client_ip = ipaddress.ip_address(self.client_address[0])
        except ValueError:
            client_ip = None
        local_client = client_ip is not None and (
            client_ip.is_loopback or (getattr(self.server, "allow_lan", False) and client_ip.is_private)
        )
        if not local_client or not same_origin(self.headers):
            raise ApiError(HTTPStatus.FORBIDDEN, "EVE chỉ nhận truy cập từ thiết bị cục bộ hoặc mạng LAN được bật.")

    def _device_speech(self, action):
        self._check_workspace_origin()
        try:
            self._resolve_profile(self._require_user())
        except WorkspaceError as exc:
            raise ApiError(exc.status, str(exc)) from exc
        return action(require_user=False)

    def _resolve_profile(self, user):
        profile, workspace = self.server.profiles.resolve(user, self.headers.get("X-Eve-Profile"))
        if user:
            self.server.profiles.attach(profile, workspace, user)
        return profile, workspace

    def _chat_audio(self, identifier):
        self._check_workspace_origin()
        try:
            _, workspace = self._resolve_profile(self._require_user())
            return HTTPStatus.OK, workspace.chat.audio(identifier, self.headers.get("X-Eve-Parent"))
        except (WorkspaceError, ChatError) as exc:
            raise ApiError(exc.status, str(exc)) from exc

    def _workspace(self):
        self._check_workspace_origin()
        url = urlparse(self.path)
        path = url.path.removeprefix("/api/v2/")
        if path == "speech/availability" and self.command == "GET":
            return HTTPStatus.OK, self._speech_availability(), None
        if path == "speech/status" and self.command == "GET":
            return HTTPStatus.OK, self._speech_status(), None
        max_size = {
            "parent/card": 280_000,
            "parent/topic": 280_000,
            "parent/scenario-v41": 280_000,
            "parent/content-studio": 280_000,
            "parent/plan": 120_000,
            "parent/lesson": 120_000,
            "chat/turn": 390_000,
            "event": 280_000,
            "aac/suggestions": 280_000,
            "aac/analyze": 280_000,
        }.get(path, MAX_BODY_BYTES)
        body = self._read_json(max_size) if self.command == "POST" else {}
        user = self._user_for_token(self._token())
        protected = (
            path in {"setup", "unlock", "mark", "plan/mark", "branch", "sync", "account/login", "account/logout",
                     "parent/connect", "parent/disconnect", "parent/erase", "profiles"}
            or path.startswith("parent/")
            or path.startswith("chat/")
            or path in {"learning", "learning/review", "lessons", "lessons/progress", "aac/suggestions"}
            or (path == "event" and body.get("kind") != "aac")
        )
        if protected and user is None:
            raise ApiError(HTTPStatus.UNAUTHORIZED, "Please sign in to use this feature.")
        if user and user["authProvider"] == "supabase" and path in {"setup", "unlock"}:
            raise ApiError(HTTPStatus.FORBIDDEN, "Use the shared parent PIN to enter parent mode.")
        try:
            if user is None:
                if path == "state":
                    from .workspace import local_date
                    with self.database.connect() as connection:
                        return HTTPStatus.OK, self.server.workspace._snapshot(
                            connection, None, local_date(parse_qs(url.query).get("day", [None])[0])), None
                if path == "event" and body.get("kind") == "aac":
                    return HTTPStatus.OK, {"recorded": False}, None
                if path == "aac/analyze" and self.command == "POST":
                    with self.database.connect() as connection:
                        return HTTPStatus.OK, self.server.workspace._aac_analyze(connection, None, body), None
            profile, workspace = self._resolve_profile(user)
            if path == "profiles":
                if self.command == "GET":
                    payload = self.server.profiles.list(user, profile, workspace, self.headers.get("X-Eve-Parent"))
                else:
                    payload = self.server.profiles.mutate(user, profile, workspace, body, self.headers.get("X-Eve-Parent"))
                return HTTPStatus.OK, payload, None
            if path == "parent/proposals":
                return HTTPStatus.GONE, {
                    "error": "Chế độ Chuyên gia đã được gỡ bỏ từ EVE 4.2.2 (chỉ còn 2 vai trò: Trẻ em & Phụ huynh)."
                }, None
            if path == "parent/system" or (path == "parent/ai-demo" and self.command == "POST"):
                token = self.headers.get("X-Eve-Parent")
                with workspace.database.connect() as connection:
                    workspace._parent(workspace._row(connection), token, int(time.time()))
                result = self._parent_system(workspace, path, body)
                with workspace.database.connect() as connection:
                    workspace._parent(workspace._row(connection), token, int(time.time()))
                return HTTPStatus.OK, result, None
            if (path == "chat/turn" and self.command == "POST" and user
                    and os.environ.get("EVE_QWEN_DEMO") == "1"
                    and user["authProvider"] == "local" and user["email"].endswith("@example.test")):
                return HTTPStatus.OK, workspace.chat.turn(body, qwen_demo=True), None
            dispatch = workspace.dispatch
            if path.startswith("chat/"):
                dispatch = workspace.chat.dispatch
                path = path.removeprefix("chat/")
            if path == "sync" and self.command == "POST" and user and user["authProvider"] == "supabase":
                payload = workspace.sync(restore=True, initial_name=user["childName"])
            else:
                payload = dispatch(self.command, path, parse_qs(url.query), body, self.headers.get("X-Eve-Parent"))
            if path == "sync" and user and payload.get("status") == "archived":
                self.server.profiles.forget_local(user, profile)
            if path == "state" and user:
                payload["profileId"] = profile
        except (WorkspaceError, ChatError) as exc:
            return exc.status, {"error": str(exc), **exc.details}, None
        except sqlite3.Error:
            raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "Không thể đọc hoặc lưu dữ liệu EVE lúc này.") from None
        return HTTPStatus.OK, payload, None

    def _parent_system(self, workspace, path, body):
        from . import adult_demo

        if path == "parent/ai-demo":
            return adult_demo.answer(workspace.account, body)
        if self.command == "GET":
            return {"runtime": "embedded" if getattr(self.server, "standalone", False) else "server",
                    "sqlite": "ok", "supabaseConfigured": workspace.account.configured}
        if body == {"action": "network"}:
            return adult_demo.network_status(workspace.account)
        raise ApiError(HTTPStatus.BAD_REQUEST, "Chọn một phép kiểm tra.")

    def _get(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            return HTTPStatus.OK, {"status": "ok", "mode": "local"}, None
        if path == "/api/auth/session":
            token = self._token()
            user = self._user_for_token(token)
            if token and not user:
                self.database.delete_session(token)
                return HTTPStatus.OK, {"user": None}, self._expired_cookie()
            return HTTPStatus.OK, {"user": user}, None
        if path == "/api/auth/parent-pin/status":
            user = self._require_user()
            if user["authProvider"] != "supabase":
                return HTTPStatus.OK, {"shared": False, "configured": False}, None
            try:
                configured = self.server.identity.parent_pin_status(self._identity_session(user))
            except ScenarioServiceError as exc:
                raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "The shared PIN service is unavailable.") from exc
            if not isinstance(configured, bool):
                raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "The shared PIN service returned an invalid response.")
            return HTTPStatus.OK, {"shared": True, "configured": configured}, None

        user = self._require_user()
        with self.database.connect() as connection:
            if path == "/api/cards":
                rows = connection.execute(
                    """SELECT cards.id, cards.kind, cards.category, cards.icon,
                    card_translations.language, card_translations.text
                    FROM cards LEFT JOIN card_translations
                    ON cards.user_id = card_translations.user_id AND cards.id = card_translations.card_id
                    WHERE cards.user_id = ? ORDER BY cards.rowid, card_translations.language""",
                    (user["id"],),
                ).fetchall()
                cards_by_id = {}
                for row in rows:
                    card = cards_by_id.setdefault(
                        row["id"],
                        {
                            "id": row["id"],
                            "kind": row["kind"],
                            "category": row["category"],
                            "icon": row["icon"],
                            "translations": {},
                        },
                    )
                    if row["language"]:
                        card["translations"][row["language"]] = row["text"]
                return HTTPStatus.OK, {"cards": list(cards_by_id.values())}, None
            if path == "/api/preferences":
                row = connection.execute(
                    "SELECT grid, show_translations, speech_rate, sound FROM preferences WHERE user_id = ?",
                    (user["id"],),
                ).fetchone()
                return HTTPStatus.OK, {
                    "preferences": {
                        "grid": "2 × 2" if row["grid"] == 2 else "3 × 3",
                        "showTranslations": bool(row["show_translations"]),
                        "rate": row["speech_rate"],
                        "sound": bool(row["sound"]),
                    }
                }, None
            if path == "/api/schedule":
                rows = connection.execute(
                    """SELECT id, time, vi, en, icon, color, done FROM schedule
                    WHERE user_id = ? ORDER BY time""",
                    (user["id"],),
                ).fetchall()
                return HTTPStatus.OK, {
                    "items": [{**dict(row), "done": bool(row["done"])} for row in rows]
                }, None
            if path == "/api/progress":
                counts = connection.execute(
                    """SELECT kind, COUNT(*) AS count FROM events
                    WHERE user_id = ? AND created_at >= ? GROUP BY kind""",
                    (user["id"], (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()),
                ).fetchall()
                event_counts = {row["kind"]: row["count"] for row in counts}
                card_count = connection.execute(
                    "SELECT COUNT(*) FROM cards WHERE user_id = ?", (user["id"],)
                ).fetchone()[0]
                return HTTPStatus.OK, {
                    "aacUses": event_counts.get("aac", 0),
                    "conversations": event_counts.get("conversation", 0),
                    "cardCount": card_count,
                    "period": "7d",
                }, None
        raise ApiError(HTTPStatus.NOT_FOUND, "Endpoint not found.")

    def _post(self):
        path = urlparse(self.path).path
        body = self._read_json()
        language = body.get("language", "vi")
        if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
            message = "Chọn ngôn ngữ được hỗ trợ." if language == "vi" else "Choose a supported language."
            raise ApiError(HTTPStatus.BAD_REQUEST, message)
        vi = language == "vi"
        if path in {"/api/auth/recover", "/api/auth/resend-confirmation"}:
            raw_email = body.get("email")
            if not isinstance(raw_email, str) or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", raw_email.strip()):
                message = "Nhập địa chỉ email hợp lệ." if vi else "Enter a valid email address."
                raise ApiError(HTTPStatus.BAD_REQUEST, message)
            if not self.server.identity.configured:
                message = "Dịch vụ tài khoản Cloud chưa được cấu hình." if vi else "Cloud account service is not configured."
                raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, message)
            email = raw_email.strip().lower()
            try:
                if path == "/api/auth/recover":
                    self.server.identity.recover(email)
                else:
                    self.server.identity.resend_confirmation(email)
            except ScenarioServiceError as exc:
                if exc.status == 429:
                    raise self._external_auth_error(exc, language=language) from exc
                if exc.status >= 500 or exc.code in {"redirect_not_allowed", "email_redirect_to_not_allowed", "invalid_redirect_url"}:
                    raise self._external_auth_error(exc, language=language) from exc
            message = ("Nếu địa chỉ này cần xác minh hoặc khôi phục, hướng dẫn sẽ được gửi qua email."
                       if vi else "If this address needs confirmation or recovery, instructions will be sent by email.")
            return HTTPStatus.OK, {"ok": True, "message": message}, None
        if path == "/api/auth/callback/session":
            if body.get("type") not in {"signup", "email"}:
                message = "Liên kết email không hợp lệ." if vi else "Invalid email link."
                raise ApiError(HTTPStatus.UNAUTHORIZED, message)
            try:
                session = self.server.identity.callback_session(
                    body.get("accessToken"), body.get("refreshToken")
                )
                user = self._external_user(session, None)
            except ScenarioServiceError as exc:
                raise self._external_auth_error(exc, language=language) from exc
            token = self._create_external_session(session, user)
            return HTTPStatus.OK, {"user": user}, self._session_cookie(token)
        if path == "/api/auth/recovery/session":
            if body.get("type") != "recovery":
                message = "Phiên khôi phục không hợp lệ." if vi else "Invalid recovery session."
                raise ApiError(HTTPStatus.UNAUTHORIZED, message)
            try:
                session = self.server.identity.callback_session(
                    body.get("accessToken"), body.get("refreshToken"), recovery=True
                )
                user = self._external_user(session, None)
            except ScenarioServiceError as exc:
                raise self._external_auth_error(exc, language=language) from exc
            token = self._create_external_session(session, user)
            return HTTPStatus.OK, {"user": user}, self._session_cookie(token)
        if path == "/api/auth/recovery/password":
            user = self._require_user()
            session = self._identity_session(user)
            if user["authProvider"] != "supabase" or not session.recovery:
                message = "Cần mở liên kết khôi phục hợp lệ trước khi đổi mật khẩu." if vi else "Open a valid recovery link before changing your password."
                raise ApiError(HTTPStatus.FORBIDDEN, message)
            new_password = body.get("newPassword")
            if not isinstance(new_password, str) or not 8 <= len(new_password) <= 200:
                message = "Mật khẩu mới phải có từ 8 đến 200 ký tự." if vi else "The new password must be 8 to 200 characters."
                raise ApiError(HTTPStatus.BAD_REQUEST, message)
            try:
                updated = self.server.identity.update_user(session, {"password": new_password})
            except ScenarioServiceError as exc:
                raise self._external_auth_error(exc, language=language) from exc
            self.database.update_external_password(user["id"], new_password)
            self.database.delete_session(self._token())
            self.server.identity.detach()
            if self.server.workspace.account.session and self.server.workspace.account.session.owner_id == user["externalId"]:
                self.server.workspace.account.detach()
            self.server.identity.remote_logout(session)
            return HTTPStatus.OK, {"ok": True}, self._expired_cookie()
        if path == "/api/auth/register":
            name = _validate_text(body.get("name"), "name", 1, 80)
            email = _validate_text(body.get("email"), "email", 3, 254).lower()
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                raise ApiError(HTTPStatus.BAD_REQUEST, "Enter a valid email address.")
            password = body.get("password")
            if not isinstance(password, str) or not 8 <= len(password) <= 200:
                raise ApiError(HTTPStatus.BAD_REQUEST, "password must be between 8 and 200 characters.")
            child_name = _validate_text(body.get("childName", "Bé"), "childName", 1, 40)
            # EVE 5.2.0: whenever Supabase is configured (server *and* the embedded Android
            # runtime) the account is created in Supabase Auth. A local-only account would be
            # lost on reinstall, so it is never created silently while Cloud is configured.
            if self.server.identity.configured:
                if self.database.has_local_account(email):
                    try:
                        self.database.authenticate(email, password)
                    except ApiError as exc:
                        raise ApiError(
                            HTTPStatus.CONFLICT,
                            "Email này đã có tài khoản local. Hãy dùng mật khẩu hiện tại để liên kết.",
                        ) from exc
                try:
                    session = self.server.identity.register(email, password, name, child_name, language)
                except ScenarioServiceError as exc:
                    raise self._external_auth_error(exc, registration=True, language=language) from exc
                try:
                    user = self._external_user(session, password, name, child_name)
                except ApiError:
                    self.server.identity.remote_logout(session)
                    raise
                token = self._create_external_session(session, user)
                return HTTPStatus.CREATED, {"user": user}, self._session_cookie(token)
            if getattr(self.server, "standalone", False):
                raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "Chưa cấu hình kết nối tài khoản Cloud trên thiết bị.")
            user = self.database.create_user(name, email, password, child_name)
            token = self.database.create_session(user["id"])
            return HTTPStatus.CREATED, {"user": user}, self._session_cookie(token)
        if path == "/api/auth/login":
            email = _validate_text(body.get("email"), "email", 3, 254).lower()
            password = body.get("password")
            if not isinstance(password, str) or not 1 <= len(password) <= 200:
                raise ApiError(HTTPStatus.BAD_REQUEST, "password must be between 8 and 200 characters.")
            if self.server.identity.configured:
                try:
                    session = self.server.identity.login(email, password)
                except ScenarioServiceError as exc:
                    fallback = self._login_fallback(email, password, exc)
                    if fallback is not None:
                        return fallback
                    raise self._external_auth_error(exc, language=language) from exc
                try:
                    user = self._external_user(session, password)
                except ApiError:
                    self.server.identity.remote_logout(session)
                    raise
                token = self._create_external_session(session, user)
                return HTTPStatus.OK, {"user": user}, self._session_cookie(token)
            user = self.database.authenticate(email, password)
            token = self.database.create_session(user["id"])
            return HTTPStatus.OK, {"user": user}, self._session_cookie(token)
        if path == "/api/auth/parent-pin":
            user = self._require_user()
            if user["authProvider"] != "supabase":
                raise ApiError(HTTPStatus.CONFLICT, "Hãy đăng nhập tài khoản Supabase để đồng bộ PIN phụ huynh.")
            pin = body.get("pin")
            confirmation = body.get("confirmation")
            if not isinstance(pin, str) or not re.fullmatch(r"[0-9]{6}", pin):
                raise ApiError(HTTPStatus.BAD_REQUEST, "PIN phải gồm đúng 6 chữ số.")
            if confirmation is not None and not isinstance(confirmation, str):
                raise ApiError(HTTPStatus.BAD_REQUEST, "PIN xác nhận không hợp lệ.")
            try:
                result = self.server.identity.authorize_parent_pin(
                    pin, confirmation, self._identity_session(user)
                )
            except ScenarioServiceError as exc:
                raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "Chưa kết nối được dịch vụ PIN dùng chung.") from exc
            if not isinstance(result, dict):
                raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "Dịch vụ PIN trả về dữ liệu không hợp lệ.")
            if not result.get("ok"):
                retry_after = result.get("retryAfter")
                if isinstance(retry_after, int) and retry_after > 0:
                    raise ApiError(HTTPStatus.TOO_MANY_REQUESTS, f"Thử lại sau {retry_after} giây.")
                if result.get("needsConfirmation"):
                    raise ApiError(HTTPStatus.BAD_REQUEST, "PIN xác nhận chưa khớp.")
                attempts_left = result.get("attemptsLeft")
                message = "PIN không đúng."
                if isinstance(attempts_left, int):
                    message = f"{message} Còn {attempts_left} lần thử."
                raise ApiError(HTTPStatus.FORBIDDEN, message)
            child_name = body.get("childName")
            try:
                _, workspace = self._resolve_profile(user)
                grant = workspace.authorize_parent(pin, child_name)
            except WorkspaceError as exc:
                raise ApiError(exc.status, str(exc)) from exc
            return HTTPStatus.OK, grant, None
        if path == "/api/auth/verify":
            user = self._require_user()
            password = body.get("password")
            if not isinstance(password, str) or not 8 <= len(password) <= 200:
                raise ApiError(HTTPStatus.UNAUTHORIZED, "Parent password is incorrect.")
            if user["authProvider"] == "supabase":
                try:
                    verified = self.server.identity.login(user["email"], password)
                except ScenarioServiceError as exc:
                    raise self._external_auth_error(exc, language=language) from exc
                if verified.owner_id != user["externalId"]:
                    self.server.identity.remote_logout(verified)
                    raise ApiError(HTTPStatus.UNAUTHORIZED, "Parent password is incorrect.")
                self.server.identity.remote_logout(verified)
                return HTTPStatus.OK, {"ok": True}, None
            self.database.authenticate(user["email"], password)
            return HTTPStatus.OK, {"ok": True}, None
        if path == "/api/auth/password":
            user = self._require_user()
            current_password = body.get("currentPassword")
            new_password = body.get("newPassword")
            if not isinstance(current_password, str) or not 1 <= len(current_password) <= 200:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Current password is required.")
            if not isinstance(new_password, str) or not 8 <= len(new_password) <= 200:
                raise ApiError(HTTPStatus.BAD_REQUEST, "New password must be between 8 and 200 characters.")
            if user["authProvider"] == "supabase":
                try:
                    verified = self.server.identity.login(user["email"], current_password)
                    if verified.owner_id != user["externalId"]:
                        self.server.identity.remote_logout(verified)
                        raise ApiError(HTTPStatus.UNAUTHORIZED, "Current password is incorrect.")
                    self.server.identity.remote_logout(verified)
                    self.server.identity.update_user(
                        self._identity_session(user), {"password": new_password}
                    )
                    self.database.update_external_password(user["id"], new_password)
                except ScenarioServiceError as exc:
                    raise self._external_auth_error(exc, language=language) from exc
                return HTTPStatus.OK, {"ok": True}, None
            self.database.authenticate(user["email"], current_password)
            salt = secrets.token_bytes(16)
            password_hash = hashlib.pbkdf2_hmac("sha256", new_password.encode(), salt, PBKDF2_ROUNDS)
            with self.database.connect() as connection:
                connection.execute(
                    "UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?",
                    (salt, password_hash, user["id"]),
                )
            return HTTPStatus.OK, {"ok": True}, None
        if path == "/api/auth/logout":
            user = self._user_for_token(self._token())
            self.database.delete_session(self._token())
            session = self.server.identity.session
            if user and user["authProvider"] == "supabase" and session and session.owner_id == user["externalId"]:
                self.server.identity.detach()
                if self.server.workspace.account.session and self.server.workspace.account.session.owner_id == user["externalId"]:
                    self.server.workspace.account.detach()
                self.server.identity.remote_logout(session)
            return HTTPStatus.OK, {"ok": True}, self._expired_cookie()

        user = self._require_user()
        if path == "/api/cards":
            raw_translations = body.get("translations")
            if not isinstance(raw_translations, dict):
                raise ApiError(HTTPStatus.BAD_REQUEST, "Provide translated labels for this card.")
            translations = {}
            for language, text in raw_translations.items():
                if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Choose a supported card language.")
                translations[language] = _validate_text(text, language, 1, 80)
            if set(translations) != SUPPORTED_LANGUAGES:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Provide a label in every enabled language.")
            kind = body.get("kind")
            if not isinstance(kind, str) or kind not in {"pronoun", "verb", "noun", "feeling"}:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Choose a valid word type.")
            category = _validate_text(body.get("category", "Thẻ của bé"), "category", 1, 50)
            icon = body.get("icon", "sparkles")
            if not isinstance(icon, str) or not re.fullmatch(r"[a-z]{2,20}", icon):
                raise ApiError(HTTPStatus.BAD_REQUEST, "Choose a valid icon.")
            card = {
                "id": secrets.token_urlsafe(8),
                "kind": kind,
                "category": category,
                "icon": icon,
                "translations": translations,
            }
            with self.database.connect() as connection:
                connection.execute(
                    """INSERT INTO cards (id, user_id, kind, category, icon)
                    VALUES (?, ?, ?, ?, ?)""",
                    (card["id"], user["id"], kind, category, icon),
                )
                connection.executemany(
                    """INSERT INTO card_translations (user_id, card_id, language, text)
                    VALUES (?, ?, ?, ?)""",
                    ((user["id"], card["id"], language, text) for language, text in card["translations"].items()),
                )
            return HTTPStatus.CREATED, {"card": card}, None
        if path == "/api/assistant/reply":
            text = _validate_text(body.get("text"), "text", 1, 1000)
            language = body.get("language")
            if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Choose Vietnamese or English.")
            result = reply_to(text, language)
            provider, notice = "rules", None
            with self.database.connect() as connection:
                connection.execute(
                    "INSERT INTO events (user_id, kind, created_at) VALUES (?, 'conversation', ?)",
                    (user["id"], datetime.now(timezone.utc).isoformat()),
                )
            return HTTPStatus.OK, {
                "text": result.text,
                "intent": result.intent,
                "suggestions": list(result.suggestions),
                "provider": provider,
                "notice": notice,
            }, None
        if path == "/api/usage":
            kind = body.get("kind")
            if kind != "aac":
                raise ApiError(HTTPStatus.BAD_REQUEST, "Choose a supported activity.")
            with self.database.connect() as connection:
                connection.execute(
                    "INSERT INTO events (user_id, kind, created_at) VALUES (?, 'aac', ?)",
                    (user["id"], datetime.now(timezone.utc).isoformat()),
                )
            return HTTPStatus.CREATED, {"ok": True}, None
        raise ApiError(HTTPStatus.NOT_FOUND, "Endpoint not found.")

    def _speech_availability(self):
        return speech_availability()

    def _speech_status(self):
        vi_model = Path(os.getenv("EVE_PIPER_MODEL", str(ROOT / "backend" / "models" / "piper" / "vi_VN-vais1000-medium.onnx")))
        en_model = Path(os.getenv("EVE_PIPER_MODEL_EN", str(ROOT / "backend" / "models" / "piper" / "en_US-ljspeech-medium.onnx")))
        vi_ready = vi_model.is_file()
        en_ready = en_model.is_file()
        return {
            "state": "READY" if (vi_ready or en_ready) else "UNINITIALIZED",
            "loadedLanguage": "vi" if vi_ready else ("en" if en_ready else ""),
            "warmupMs": 0,
            "cacheSize": 0,
            "error": "" if (vi_ready or en_ready) else "model_missing",
            "viReady": vi_ready,
            "enReady": en_ready,
            "stt": self._speech_availability(),
        }

    def _recognize_audio(self, audio, language):
        return transcribe_wav(audio, language)

    def _render_speech(self, text, language):
        if language == "en":
            model = ROOT / "backend" / "models" / "piper" / "en_US-ljspeech-medium.onnx"
            return synthesize_with_voice(text, Path(os.getenv("EVE_PIPER_MODEL_EN", str(model))))
        return synthesize_vietnamese(text)

    def _transcribe(self, require_user=True):
        if require_user:
            self._require_user()
        content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if content_type != "audio/wav":
            raise ApiError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Audio must be sent as WAV.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Invalid content length.") from exc
        if length < 1 or length > MAX_AUDIO_BYTES:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Audio is empty or too large.")
        language = self.headers.get("X-Speech-Language", "")
        if language not in SUPPORTED_LANGUAGES:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Choose Vietnamese or English.")

        audio = self.rfile.read(length)
        if len(audio) != length:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Audio upload was incomplete.")
        try:
            text = self._recognize_audio(audio, language)
        except InvalidSpeechAudio as exc:
            raise ApiError(HTTPStatus.BAD_REQUEST, "Please record a short microphone message.") from exc
        except (SpeechModelUnavailable, SpeechRuntimeUnavailable) as exc:
            message = (
                "Nhận dạng giọng nói ngoại tuyến chưa được cài đặt cho ngôn ngữ này."
                if language == "vi"
                else "Offline speech recognition is not installed for this language."
            )
            raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, message) from exc

        return HTTPStatus.OK, {"text": text}, None

    def _synthesize(self, require_user=True):
        if require_user:
            self._require_user()
        body = self._read_json()
        text = _validate_text(body.get("text"), "text", 1, 500)
        language = body.get("language", "vi") if not require_user else "vi"
        if language not in ("vi", "en"):
            raise ApiError(HTTPStatus.BAD_REQUEST, "Choose Vietnamese or English.")
        try:
            audio = self._render_speech(text, language)
        except SpeechSynthesisRuntimeUnavailable as exc:
            raise ApiError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "Chưa khởi động được giọng đọc tiếng Việt. Hãy kiểm tra cài đặt Piper, Node.js và chạy npm ci trong thư mục frontend.",
            ) from exc
        except SpeechSynthesisModelUnavailable as exc:
            raise ApiError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "Chưa cài model giọng đọc tiếng Việt. Phụ huynh hãy chạy scripts/setup_tts_voice.ps1.",
            ) from exc
        except SpeechSynthesisError as exc:
            raise ApiError(
                HTTPStatus.BAD_GATEWAY,
                "EVE chưa tạo được giọng đọc tiếng Việt. Hãy thử lại.",
            ) from exc
        return HTTPStatus.OK, audio

    def _patch(self):
        path = urlparse(self.path).path
        if path == "/api/preferences":
            user = self._require_user()
            body = self._read_json()
            grid = body.get("grid")
            show_translations = body.get("showTranslations")
            rate = body.get("rate")
            sound = body.get("sound")
            if not isinstance(grid, str) or grid not in {"2 × 2", "3 × 3"}:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Choose a supported card grid.")
            if not isinstance(show_translations, bool) or not isinstance(sound, bool):
                raise ApiError(HTTPStatus.BAD_REQUEST, "Preference switches must be true or false.")
            if not isinstance(rate, str) or rate not in {"0.75×", "0.85×", "1.0×"}:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Choose a supported speech rate.")
            with self.database.connect() as connection:
                connection.execute(
                    """UPDATE preferences SET grid = ?, show_translations = ?, speech_rate = ?, sound = ?
                    WHERE user_id = ?""",
                    (2 if grid == "2 × 2" else 3, int(show_translations), rate, int(sound), user["id"]),
                )
            return HTTPStatus.OK, {"preferences": body}, None
        if path == "/api/profile":
            user = self._require_user()
            body = self._read_json()
            updates = {}
            if "name" in body:
                updates["name"] = _validate_text(body["name"], "name", 1, 80)
            if "childName" in body:
                updates["child_name"] = _validate_text(body["childName"], "childName", 1, 40)
            if "language" in body:
                language = body["language"]
                if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
                    raise ApiError(HTTPStatus.BAD_REQUEST, "Choose Vietnamese or English.")
                updates["language"] = language
            if not updates:
                raise ApiError(HTTPStatus.BAD_REQUEST, "Provide at least one profile field.")
            if user["authProvider"] == "supabase":
                metadata = {
                    "name": updates.get("name", user["name"]),
                    "child_name": updates.get("child_name", user["childName"]),
                    "language": updates.get("language", user["language"]),
                }
                try:
                    self.server.identity.update_user(
                        self._identity_session(user), {"data": metadata}
                    )
                except ScenarioServiceError as exc:
                    raise ApiError(HTTPStatus.SERVICE_UNAVAILABLE, "Could not update the shared account profile.") from exc
            assignments = ", ".join(f"{key} = ?" for key in updates)
            with self.database.connect() as connection:
                connection.execute(
                    f"UPDATE users SET {assignments} WHERE id = ?",
                    (*updates.values(), user["id"]),
                )
                row = connection.execute(
                    "SELECT * FROM users WHERE id = ?",
                    (user["id"],),
                ).fetchone()
            return HTTPStatus.OK, {"user": self.database.public_user(row)}, None
        match = re.fullmatch(r"/api/schedule/([a-z0-9_-]+)", path)
        if not match:
            raise ApiError(HTTPStatus.NOT_FOUND, "Endpoint not found.")
        user = self._require_user()
        done = self._read_json().get("done")
        if not isinstance(done, bool):
            raise ApiError(HTTPStatus.BAD_REQUEST, "done must be true or false.")
        with self.database.connect() as connection:
            cursor = connection.execute(
                "UPDATE schedule SET done = ? WHERE user_id = ? AND id = ?",
                (int(done), user["id"], match.group(1)),
            )
        if cursor.rowcount == 0:
            raise ApiError(HTTPStatus.NOT_FOUND, "Schedule item not found.")
        return HTTPStatus.OK, {"id": match.group(1), "done": done}, None

    def _delete(self):
        path = urlparse(self.path).path
        match = re.fullmatch(r"/api/cards/([A-Za-z0-9_-]+)", path)
        if not match:
            raise ApiError(HTTPStatus.NOT_FOUND, "Endpoint not found.")
        user = self._require_user()
        with self.database.connect() as connection:
            cursor = connection.execute(
                "DELETE FROM cards WHERE user_id = ? AND id = ?",
                (user["id"], match.group(1)),
            )
        if cursor.rowcount == 0:
            raise ApiError(HTTPStatus.NOT_FOUND, "Card not found.")
        return HTTPStatus.OK, {"deleted": True}, None

    @staticmethod
    def _session_cookie(token: str) -> str:
        return f"{COOKIE_NAME}={token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age={SESSION_SECONDS}"

    @staticmethod
    def _expired_cookie() -> str:
        return f"{COOKIE_NAME}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0"

class EveServer(ThreadingHTTPServer):
    def __init__(self, address, handler, database: Database, allow_lan: bool = False):
        super().__init__(address, handler)
        handler.database = database
        self.identity = ScenarioAccount()
        self.workspace = Workspace(database)
        from .profiles import ProfileCatalog
        self.profiles = ProfileCatalog(database, self.workspace, self.identity)
        self.allow_lan = allow_lan


def _load_dotenv() -> None:
    root = Path(__file__).resolve().parents[1]
    for candidate in (root / ".env", root / "backend" / ".env"):
        if not candidate.is_file():
            continue
        for raw_line in candidate.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and value:
                os.environ.setdefault(key, value)


def main() -> None:
    _load_dotenv()
    database_path = Path(os.environ.get("EVE_DB_PATH", str(DEFAULT_DB)))
    host = os.environ.get("EVE_HOST", "127.0.0.1")
    port = int(os.environ.get("EVE_PORT", "8787"))
    allow_lan = os.environ.get("EVE_ALLOW_LAN") == "1"
    server = EveServer((host, port), EveHandler, Database(database_path), allow_lan=allow_lan)
    access = " (private LAN enabled)" if allow_lan else ""
    print(f"EVE API listening at http://{host}:{port}{access}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping EVE local API.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
