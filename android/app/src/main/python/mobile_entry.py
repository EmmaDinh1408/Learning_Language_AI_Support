"""Serve the bundled EVE UI and proxy its API requests to the configured backend."""

import base64
import http.client
import json
import mimetypes
import os
import secrets
import sqlite3
import threading
from contextlib import closing
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import unquote, urlparse

_running = None
_start_lock = threading.Lock()


def _normalize_backend_url(value):
    parsed = urlparse(value.strip().rstrip("/"))
    if (
        parsed.scheme not in ("http", "https")
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("Enter an HTTP(S) API origin without a path.")
    try:
        parsed.port
    except ValueError as exc:
        raise ValueError("The API address has an invalid port.") from exc
    return f"{parsed.scheme}://{parsed.netloc}"


def forward_api_request(backend_url, method, path, incoming_headers, body):
    backend_url = _normalize_backend_url(backend_url)
    parsed = urlparse(backend_url)
    connection_type = http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
    connection = connection_type(parsed.hostname, parsed.port, timeout=120)
    headers = {
        "Host": parsed.netloc,
        "Origin": backend_url,
        "Sec-Fetch-Site": "same-origin",
    }
    for name in ("Accept", "Content-Type", "X-Eve-Parent", "X-Eve-Profile", "X-Speech-Language"):
        value = incoming_headers.get(name)
        if value:
            headers[name] = value
    cookies = SimpleCookie()
    cookies.load(incoming_headers.get("Cookie", ""))
    forwarded_cookies = [
        f"{name}={cookie.value}"
        for name, cookie in cookies.items()
        if name != "eve_mobile"
    ]
    if forwarded_cookies:
        headers["Cookie"] = "; ".join(forwarded_cookies)
    try:
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        response_headers = [
            (name, value)
            for name, value in response.getheaders()
            if name.lower() not in {
                "date", "server",
                "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
                "te", "trailers", "transfer-encoding", "upgrade",
            }
        ]
        return response.status, response_headers, response.read()
    finally:
        connection.close()


def _send_proxy_error(handler, status, message):
    body = json.dumps({"error": message}, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)


def _database_path(storage):
    database = storage / "eve.sqlite3"
    legacy = storage / "runtime-3" / "eve.sqlite3"
    if database.exists() or not legacy.is_file():
        return database
    staged = database.with_suffix(".migrating")
    with closing(sqlite3.connect(legacy.as_uri() + "?mode=ro", uri=True)) as source, closing(sqlite3.connect(staged)) as target:
        source.backup(target)
    staged.replace(database)
    return database


def start(directory, supabase_url, supabase_key, backend_url="", native_speech=None, storage_path=None,
          zipformer_trial=False, account_store=None):
    with _start_lock:
        return _start(directory, supabase_url, supabase_key, backend_url, native_speech, storage_path, zipformer_trial, account_store)


def _start(directory, supabase_url, supabase_key, backend_url, native_speech, storage_path, zipformer_trial, account_store):
    global _running
    upstream = _normalize_backend_url(backend_url) if (backend_url or "").strip() else ""
    root = Path(directory).resolve()
    storage = Path(storage_path).resolve() if storage_path else root
    key = (root, storage, upstream, supabase_url, supabase_key, bool(zipformer_trial))
    if _running and _running[2] == key:
        return _running[1]
    os.environ["EVE_CONTENT_PATH"] = str(root / "content.json")
    os.environ["EVE_SUPABASE_URL"] = supabase_url
    os.environ["EVE_SUPABASE_PUBLISHABLE_KEY"] = supabase_key
    os.environ["EVE_SUPABASE_AUTH_REDIRECT_URL"] = "vn.eve.language://auth/callback"
    from backend import server
    from model.speech_recognition import SpeechRuntimeUnavailable, read_speech_pcm
    secret = secrets.token_urlsafe(32)
    web = (root / "web").resolve()

    class AndroidHandler(server.EveHandler):
        def authorized(self):
            cookie = SimpleCookie()
            cookie.load(self.headers.get("Cookie", ""))
            token = cookie.get("eve_mobile")
            return token and secrets.compare_digest(token.value, secret)

        def do_GET(self):
            if not self.authorized():
                self.send_error(403)
                return
            path = unquote(urlparse(self.path).path)
            if path.startswith("/api/"):
                if upstream:
                    self._proxy_api()
                else:
                    super().do_GET()
                return
            target = (web / (path.lstrip("/") or "index.html")).resolve()
            if not target.is_relative_to(web) or not target.is_file():
                self.send_error(404)
                return
            media_type = "text/javascript" if target.suffix == ".js" else mimetypes.guess_type(target)[0]
            self.send_response(200)
            self.send_header("Content-Type", media_type or "application/octet-stream")
            self.send_header("Content-Length", str(target.stat().st_size))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            with target.open("rb") as stream:
                while chunk := stream.read(65536):
                    self.wfile.write(chunk)

        def do_POST(self):
            if not self.authorized():
                self.send_error(403)
                return
            if upstream:
                self._proxy_api()
            elif native_speech is not None and urlparse(self.path).path == "/api/v2/speech/synthesize":
                # Guest AAC needs local Piper for words and sentences without clips.
                # The runtime cookie above and the same-origin check still apply.
                def synthesize():
                    self._check_workspace_origin()
                    return self._synthesize(require_user=False)

                self._handle_wav(synthesize)
            else:
                super().do_POST()

        def do_PATCH(self):
            if not self.authorized():
                self.send_error(403)
                return
            if upstream:
                self._proxy_api()
            else:
                super().do_PATCH()

        def do_DELETE(self):
            if not self.authorized():
                self.send_error(403)
                return
            if upstream:
                self._proxy_api()
            else:
                super().do_DELETE()

        def _proxy_api(self):
            if not urlparse(self.path).path.startswith("/api/"):
                self.send_error(404)
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                _send_proxy_error(self, 400, "Invalid content length.")
                return
            if length < 0 or length > server.MAX_AUDIO_BYTES:
                _send_proxy_error(self, 413, "Request body is too large.")
                return
            body = self.rfile.read(length) if length else None
            if body is not None and len(body) != length:
                _send_proxy_error(self, 400, "Request body was incomplete.")
                return
            try:
                status, headers, payload = forward_api_request(
                    upstream, self.command, self.path, self.headers, body
                )
            except (OSError, http.client.HTTPException, ValueError):
                _send_proxy_error(
                    self, 502,
                    "Không kết nối được API trên laptop. Hãy kiểm tra IP, Wi-Fi và backend.",
                )
                return
            self.send_response(status)
            for name, value in headers:
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *_arguments):
            pass

        def _speech_availability(self):
            if native_speech is None:
                return super()._speech_availability()
            return {language: bool(native_speech.canRecognize(language)) for language in ("vi", "en")}

        def _speech_status(self):
            if native_speech is None:
                return super()._speech_status()
            try:
                status = json.loads(str(native_speech.getStatusJson()))
                status["stt"] = self._speech_availability()
                return status
            except Exception:
                return {
                    "state": "ERROR",
                    "loadedLanguage": "",
                    "warmupMs": 0,
                    "cacheSize": 0,
                    "error": "status_unavailable",
                    "stt": self._speech_availability(),
                }

        def _recognize_audio(self, audio, language):
            if native_speech is None:
                return super()._recognize_audio(audio, language)
            pcm = read_speech_pcm(audio)
            candidate = self.headers.get("X-Eve-Speech-Trial")
            if candidate and (not zipformer_trial or candidate != "zipformer" or language != "vi"):
                raise server.ApiError(400, "Thử nghiệm nhận dạng này không khả dụng.")
            encoded = base64.b64encode(pcm).decode("ascii")
            try:
                if candidate:
                    return str(native_speech.transcribeZipformer(encoded))
                return str(native_speech.transcribe(language, encoded))
            except Exception as exc:
                raise SpeechRuntimeUnavailable("Could not start the Android recognizer.") from exc

        def _render_speech(self, text, language):
            if native_speech is None:
                return super()._render_speech(text, language)
            try:
                return base64.b64decode(str(native_speech.speak(language, text)), validate=True)
            except Exception as exc:
                raise server.ApiError(503, "Giọng đọc ngoại tuyến trên điện thoại chưa sẵn sàng.") from exc

    if upstream:
        httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), AndroidHandler)
    else:
        httpd = server.EveServer(("127.0.0.1", 0), AndroidHandler, server.Database(_database_path(storage)))
        httpd.standalone = True
        if account_store is not None and httpd.identity.configured:
            _configure_identity(httpd, account_store)
    if _running:
        _running[0].shutdown()
        _running[0].server_close()
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    result = f"http://127.0.0.1:{httpd.server_port}/|{secret}"
    _running = httpd, result, key
    return result


def _configure_identity(httpd, store):
    from backend.profiles import ProfileAccount
    from backend.scenario_account import Session

    identity = httpd.identity
    account = ProfileAccount(identity, None)
    httpd.workspace.account = httpd.workspace.chat.account = account
    try:
        saved = json.loads(str(store.read()))
        if (saved["url"] == identity.url
                and all(isinstance(saved[k], str) and saved[k] for k in ("access", "refresh", "owner"))):
            identity.session = account.session = Session(
                saved["access"], saved["owner"], saved["refresh"], recovery=bool(saved.get("recovery"))
            )
    except (KeyError, TypeError, ValueError):
        pass

    def persist(session):
        store.write(json.dumps({"url": identity.url, "access": session.access_token,
                               "owner": session.owner_id, "refresh": session.refresh_token,
                               "recovery": session.recovery})
                    if session and session.refresh_token else "")

    identity.persist_session = persist
