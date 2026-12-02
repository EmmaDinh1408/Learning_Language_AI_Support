"""Optional Supabase connection for choosing a prewritten scenario branch."""

import json
import os
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


class ScenarioServiceError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@dataclass(frozen=True)
class Session:
    access_token: str
    owner_id: str | None = None
    refresh_token: str | None = None
    user: dict | None = None


class ScenarioAccount:
    def __init__(self):
        self.url = os.getenv("EVE_SUPABASE_URL", "").strip().rstrip("/")
        self.key = os.getenv("EVE_SUPABASE_PUBLISHABLE_KEY", "").strip()
        self.session = None
        self.opener = build_opener(NoRedirect())

    @property
    def configured(self):
        parsed = urlparse(self.url)
        return bool(self.key and parsed.scheme == "https" and parsed.hostname
                    and not (parsed.path or parsed.username or parsed.query or parsed.fragment))

    def _post(self, path, body, session=None, timeout=2.5):
        return self._request("POST", path, body, session, timeout)

    def _request(self, method, path, body, session=None, timeout=2.5, limit=65_536, extra_headers=None):
        if not self.configured:
            raise ScenarioServiceError(503, "Kết nối tài khoản demo chưa được cấu hình.")
        headers = {"apikey": self.key, "Content-Type": "application/json", **(extra_headers or {})}
        if session:
            headers["Authorization"] = f"Bearer {session.access_token}"
        request = Request(self.url + path, data=json.dumps(body).encode("utf-8") if body is not None else None,
                          headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=timeout) as response:
                data = response.read(limit + 1)
                if len(data) > limit:
                    raise ValueError("Unexpected response size")
                result = json.loads(data) if data else {}
                return result
        except HTTPError as exc:
            code = exc.code
            exc.close()
            raise ScenarioServiceError(code, "Dịch vụ tài khoản từ chối yêu cầu.") from exc
        except (OSError, URLError, ValueError) as exc:
            raise ScenarioServiceError(503, "Không kết nối được dịch vụ tài khoản.") from exc

    def login(self, email, password):
        result = self._post("/auth/v1/token?grant_type=password", {"email": email, "password": password}, timeout=8)
        return self.parse_session(result)

    def register(self, email, password, name, child_name):
        result = self._post("/auth/v1/signup", {
            "email": email,
            "password": password,
            "data": {"name": name, "child_name": child_name, "language": "vi"},
        }, timeout=8)
        if not isinstance(result, dict) or not result.get("access_token"):
            raise ScenarioServiceError(409, "Check your email to confirm the account, then sign in.")
        return self.parse_session(result)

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
        updated = self.parse_session(self._post("/auth/v1/token?grant_type=refresh_token",
            {"refresh_token": session.refresh_token}, timeout=5))
        if updated.owner_id != session.owner_id or self.session is not session:
            raise ScenarioServiceError(401, "Phiên tài khoản đã thay đổi.")
        self.replace(updated)
        return updated

    def data(self, method, path, body, session):
        return self._request(method, "/rest/v1/" + path, body, session, 5, 1_000_000,
                             {"Prefer": "resolution=merge-duplicates,return=minimal"} if method == "POST" else None)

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

    def branch(self, session, scenario_id, option_id, locale):
        result = self._post("/functions/v1/scenario-branch", {
            "scenarioId": scenario_id, "turnId": "start", "optionId": option_id, "locale": locale,
        }, session)
        branch_id = result.get("branchId") if isinstance(result, dict) else None
        return branch_id if isinstance(branch_id, str) else None

    def companion_reply(self, text, locale, history, memories):
        session = self.session
        if not session or not session.owner_id:
            raise ScenarioServiceError(401, "Hãy liên kết tài khoản.")
        data = {"text": text, "locale": locale, "history": history, "memories": memories}
        try:
            result = self._post("/functions/v1/voice-companion", data, session, timeout=12)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            result = self._post("/functions/v1/voice-companion", data, self.refresh(session), timeout=12)
        return result.get("text") if isinstance(result, dict) else None
