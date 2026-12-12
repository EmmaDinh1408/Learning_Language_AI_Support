"""Optional Supabase connection for choosing a prewritten scenario branch."""

import json
import logging
import os
import re
from dataclasses import dataclass, replace
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


logger = logging.getLogger(__name__)


class ScenarioServiceError(Exception):
    def __init__(self, status, message, code=""):
        super().__init__(message)
        self.status = status
        self.code = code


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@dataclass(frozen=True)
class Session:
    access_token: str
    owner_id: str | None = None
    refresh_token: str | None = None
    user: dict | None = None
    recovery: bool = False


class ScenarioAccount:
    def __init__(self):
        self.url = os.getenv("EVE_SUPABASE_URL", "").strip().rstrip("/")
        self.key = os.getenv("EVE_SUPABASE_PUBLISHABLE_KEY", "").strip()
        self.redirect_url = os.getenv("EVE_SUPABASE_AUTH_REDIRECT_URL", "").strip()
        self.session = None
        self.persist_session = None
        self.refresh_lock = Lock()
        self.opener = build_opener(NoRedirect())

    @property
    def configured(self):
        parsed = urlparse(self.url)
        return bool(self.key and parsed.scheme == "https" and parsed.hostname
                    and not (parsed.path or parsed.username or parsed.query or parsed.fragment))

    def _post(self, path, body, session=None, timeout=2.5):
        return self._request("POST", path, body, session, timeout)

    def _request(self, method, path, body, session=None, timeout=2.5, limit=65_536, extra_headers=None, raw=False):
        if not self.configured:
            raise ScenarioServiceError(503, "Kết nối tài khoản demo chưa được cấu hình.")
        headers = {"apikey": self.key, "Content-Type": "application/json", **(extra_headers or {})}
        if session:
            headers["Authorization"] = f"Bearer {session.access_token}"
        payload = body if isinstance(body, bytes) else json.dumps(body).encode("utf-8") if body is not None else None
        request = Request(self.url + path, data=payload, headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=timeout) as response:
                data = response.read(limit + 1)
                if len(data) > limit:
                    raise ValueError("Unexpected response size")
                return data if raw else json.loads(data) if data else {}
        except HTTPError as exc:
            status = exc.code
            try:
                error_body = exc.read(4096)
            finally:
                exc.close()
            try:
                payload = json.loads(error_body.decode("utf-8")) if error_body else {}
            except (UnicodeDecodeError, ValueError):
                payload = {}
            candidate = payload.get("code") or payload.get("error_code") or payload.get("error") \
                if isinstance(payload, dict) else ""
            code = candidate.lower() if isinstance(candidate, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", candidate) else ""
            logger.warning("Supabase Auth request rejected (status=%s, code=%s)", status, code or "unclassified")
            raise ScenarioServiceError(status, "Remote authentication request failed.", code) from exc
        except (OSError, URLError, ValueError) as exc:
            raise ScenarioServiceError(503, "Không kết nối được dịch vụ tài khoản.") from exc

    def login(self, email, password):
        result = self._post("/auth/v1/token?grant_type=password", {"email": email, "password": password}, timeout=8)
        return self.parse_session(result)

    def auth_redirect_path(self, path):
        return f"{path}?{urlencode({'redirect_to': self.redirect_url})}" if self.redirect_url else path

    def register(self, email, password, name, child_name, language="vi"):
        result = self._post(self.auth_redirect_path("/auth/v1/signup"), {
            "email": email,
            "password": password,
            "data": {"name": name, "child_name": child_name, "language": language},
        }, timeout=8)
        if not isinstance(result, dict) or not result.get("access_token"):
            raise ScenarioServiceError(409, "Email confirmation is required.", "email_confirmation_required")
        return self.parse_session(result)

    def resend_confirmation(self, email):
        return self._post(self.auth_redirect_path("/auth/v1/resend"), {
            "type": "signup", "email": email,
        }, timeout=8)

    def recover(self, email):
        return self._post(self.auth_redirect_path("/auth/v1/recover"), {"email": email}, timeout=8)

    def callback_session(self, access_token, refresh_token, *, recovery=False):
        if (not isinstance(access_token, str) or not access_token or len(access_token) > 4096
                or not isinstance(refresh_token, str) or not refresh_token or len(refresh_token) > 4096):
            raise ScenarioServiceError(401, "Invalid authentication callback.", "invalid_token")
        candidate = Session(access_token, refresh_token=refresh_token, recovery=recovery)
        remote = self.user(candidate)
        owner = remote.get("id") if isinstance(remote, dict) else None
        if not isinstance(owner, str) or not owner:
            raise ScenarioServiceError(401, "Invalid authentication callback.", "invalid_token")
        return replace(candidate, owner_id=owner, user=remote)

    def user(self, session):
        return self._request("GET", "/auth/v1/user", None, session, timeout=5)

    @staticmethod
    def parse_session(result):
        if not isinstance(result, dict):
            raise ScenarioServiceError(503, "Dịch vụ tài khoản chưa trả phiên hợp lệ.")
        token = result.get("access_token")
        if not isinstance(token, str) or not token:
            raise ScenarioServiceError(503, "Dịch vụ tài khoản chưa trả phiên hợp lệ.")
        user = result.get("user")
        owner = user.get("id") if isinstance(user, dict) else None
        refresh = result.get("refresh_token")
        return Session(
            token,
            owner if isinstance(owner, str) else None,
            refresh if isinstance(refresh, str) else None,
            user if isinstance(user, dict) else None,
        )

    def refresh(self, session):
        if not session.refresh_token or self.session is not session:
            raise ScenarioServiceError(401, "Phiên tài khoản đã hết hạn.")
        updated = replace(self.parse_session(self._post("/auth/v1/token?grant_type=refresh_token",
            {"refresh_token": session.refresh_token}, timeout=5)), recovery=session.recovery)
        if updated.owner_id != session.owner_id or self.session is not session:
            raise ScenarioServiceError(401, "Phiên tài khoản đã thay đổi.")
        self.replace(updated)
        return updated

    def data(self, method, path, body, session):
        limit = 12_000_000 if path.startswith(("eve_device_workspace?", "eve_profile_workspace?")) else 1_000_000
        return self._request(method, "/rest/v1/" + path, body, session, 5, limit,
                             {"Prefer": "resolution=merge-duplicates,return=minimal"} if method == "POST" else None)

    def card_photo(self, method, path, image, session):
        return self._request(method, "/storage/v1/object/eve-card-photos/" + path, image, session, 8, 200_000,
                             {"Content-Type": "image/jpeg", "cache-control": "max-age=0"}, raw=True)

    def rpc(self, name, body, session):
        return self._request("POST", "/rest/v1/rpc/" + name, body, session, 5, 65_536)

    def update_user(self, session, body):
        try:
            return self._request("PUT", "/auth/v1/user", body, session, timeout=8)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            return self._request("PUT", "/auth/v1/user", body, self.refresh(session), timeout=8)

    def parent_pin_status(self, session):
        try:
            return self.rpc("eve_parent_pin_status", {}, session)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            return self.rpc("eve_parent_pin_status", {}, self.refresh(session))

    def authorize_parent_pin(self, pin, confirmation, session):
        try:
            return self.rpc("eve_parent_pin_authorize", {
                "p_pin": pin,
                "p_confirmation": confirmation,
            }, session)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            return self.rpc("eve_parent_pin_authorize", {
                "p_pin": pin,
                "p_confirmation": confirmation,
            }, self.refresh(session))

    def replace(self, session):
        previous = self.session
        if self.persist_session:
            self.persist_session(session)
        self.session = session
        return previous

    def detach(self):
        return self.replace(None)

    def remote_logout(self, session):
        if session:
            try:
                self._post("/auth/v1/logout?scope=local", {}, session)
            except ScenarioServiceError:
                pass
