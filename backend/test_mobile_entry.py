import importlib.util
import base64
import io
import json
import os
import sqlite3
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import closing
from pathlib import Path
from unittest.mock import patch


MODULE_PATH = (
    Path(__file__).resolve().parents[1]
    / "android"
    / "app"
    / "src"
    / "main"
    / "python"
    / "mobile_entry.py"
)
SPEC = importlib.util.spec_from_file_location("eve_mobile_entry", MODULE_PATH)
mobile_entry = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mobile_entry)


class UpstreamHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        self.server.captured = {
            "path": self.path,
            "origin": self.headers.get("Origin"),
            "host": self.headers.get("Host"),
            "cookie": self.headers.get("Cookie"),
            "parent_token": self.headers.get("X-Eve-Parent"),
            "body": self.rfile.read(length),
        }
        body = json.dumps({"ok": True}).encode("utf-8")
        self.send_response(201)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Set-Cookie", "eve_session=next; Path=/api; HttpOnly; SameSite=Strict")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_arguments):
        pass


class MobileApiProxyTests(unittest.TestCase):
    def setUp(self):
        self.upstream = ThreadingHTTPServer(("127.0.0.1", 0), UpstreamHandler)
        self.thread = threading.Thread(target=self.upstream.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self._close_upstream)
        self.backend_url = f"http://127.0.0.1:{self.upstream.server_port}"

    def _close_upstream(self):
        self.upstream.shutdown()
        self.upstream.server_close()
        self.thread.join(timeout=3)

    def test_api_proxy_preserves_session_and_parent_headers_without_mobile_cookie(self):
        request_body = b'{"pin":"123456"}'
        status, headers, payload = mobile_entry.forward_api_request(
            self.backend_url,
            "POST",
            "/api/auth/parent-pin",
            {
                "Cookie": "eve_mobile=app-secret; eve_session=old-session",
                "Content-Type": "application/json",
                "X-Eve-Parent": "parent-token",
            },
            request_body,
        )

        self.assertEqual(status, 201)
        self.assertEqual(json.loads(payload), {"ok": True})
        self.assertIn(("Set-Cookie", "eve_session=next; Path=/api; HttpOnly; SameSite=Strict"), headers)
        self.assertEqual(self.upstream.captured["origin"], self.backend_url)
        self.assertEqual(self.upstream.captured["host"], self.backend_url.removeprefix("http://"))
        self.assertEqual(self.upstream.captured["cookie"], "eve_session=old-session")
        self.assertEqual(self.upstream.captured["parent_token"], "parent-token")
        self.assertEqual(self.upstream.captured["body"], request_body)

    def test_api_address_must_be_an_origin_without_path_or_credentials(self):
        for value in ("file:///app", "http://example.test/api", "http://user:pass@example.test", "https://example.test?x=1"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                mobile_entry._normalize_backend_url(value)


class OfflineMobileSpeechTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        root = self.directory / "runtime-4"
        (root / "web").mkdir(parents=True)
        (root / "content.json").write_bytes((MODULE_PATH.parents[5] / "frontend/src/content.json").read_bytes())
        self.headers = {}
        self.calls = []
        self.root = root
        self.environment = patch.dict(os.environ)
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.addCleanup(self.stop_mobile)

    def stop_mobile(self):
        if mobile_entry._running:
            server = mobile_entry._running[0]
            server.shutdown()
            server.server_close()
            mobile_entry._running = None

    def open_mobile(self, upstream="", trial=False):
        result = mobile_entry.start(str(self.root), "", "", upstream, self, str(self.directory), trial)
        self.origin, self.secret = result.split("|")
        self.headers = {"Cookie": f"eve_mobile={self.secret}"}

    def canRecognize(self, language):
        return language == "vi"

    def transcribe(self, language, pcm):
        self.calls.append((language, len(base64.b64decode(pcm))))
        return "xin chào"

    def transcribeZipformer(self, pcm):
        self.calls.append(("zipformer", len(base64.b64decode(pcm))))
        return "xin chào"

    def speak(self, language, text):
        self.calls.append((language, text))
        return base64.b64encode(self.wav()).decode("ascii")

    @staticmethod
    def wav():
        output = io.BytesIO()
        with wave.open(output, "wb") as audio:
            audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            audio.writeframes(bytes(9600))
        return output.getvalue()

    def request(self, path, payload=None, **headers):
        request = urllib.request.Request(self.origin.rstrip("/") + path, data=payload,
                                         headers={**self.headers, **headers})
        try:
            reply = urllib.request.urlopen(request, timeout=5)
        except urllib.error.HTTPError as error:
            reply = error
        with reply:
            return reply.status, reply.headers, reply.read()

    def sign_in_existing_offline_account(self):
        database = mobile_entry._running[0].RequestHandlerClass.database
        database.create_user("Demo", "demo@example.test", "test-pass-123", "Demo")
        credentials = json.dumps({"email": "demo@example.test", "password": "test-pass-123"}).encode()
        status, headers, _ = self.request("/api/auth/login", credentials, **{"Content-Type": "application/json"})
        self.assertEqual(status, 200)
        cookie = headers["Set-Cookie"].split(";")[0]
        self.headers["Cookie"] += "; " + cookie
        return cookie

    def test_guest_mobile_can_speak_without_opening_transcription_or_cross_origin_access(self):
        self.open_mobile()
        path = "/api/v2/speech/synthesize"
        payload = json.dumps({"text": "Con muốn nước", "language": "vi"}).encode()
        headers = {"Content-Type": "application/json"}
        self.assertEqual(self.request(path, b"", **{**headers, "Cookie": ""})[0], 403)
        self.assertEqual(self.request(path, b"", **{**headers, "Origin": "https://example.test"})[0], 403)
        self.assertEqual(self.request("/api/v2/speech/transcribe", b"", **headers)[0], 401)
        self.assertEqual(self.calls, [])
        status, response_headers, audio = self.request(path, payload, **headers)
        self.assertEqual((status, response_headers["Content-Type"], audio), (200, "audio/wav", self.wav()))
        self.assertEqual(self.calls, [("vi", "Con muốn nước")])

    def test_standalone_speech_reuses_authentication_and_wav_validation(self):
        self.open_mobile()
        self.assertEqual(json.loads(self.request("/api/v2/speech/availability")[2]), {"vi": True, "en": False})
        request_headers = {"Content-Type": "audio/wav", "X-Speech-Language": "vi"}
        self.assertEqual(self.request("/api/v2/speech/transcribe", b"", **request_headers)[0], 401)
        self.sign_in_existing_offline_account()
        self.assertEqual(self.request("/api/v2/speech/transcribe", b"broken", **request_headers)[0], 400)
        self.assertEqual(self.calls, [])
        self.assertEqual(json.loads(self.request("/api/v2/speech/transcribe", self.wav(), **request_headers)[2]),
                         {"text": "xin chào"})
        speech = json.dumps({"text": "A test", "language": "en"}).encode()
        status, headers, audio = self.request("/api/v2/speech/synthesize", speech, **{"Content-Type": "application/json"})
        self.assertEqual((status, headers["Content-Type"], audio), (200, "audio/wav", self.wav()))
        self.assertEqual(self.calls, [("vi", 9600), ("en", "A test")])

    def test_zipformer_selector_requires_trial_build_authenticated_vietnamese_and_valid_wav(self):
        headers = {"Content-Type": "audio/wav", "X-Speech-Language": "vi", "X-Eve-Speech-Trial": "zipformer"}

        transcribe = "/api/v2/speech/transcribe"
        self.open_mobile()
        cookie = self.sign_in_existing_offline_account()
        self.assertEqual(self.request(transcribe, self.wav(), **headers)[0], 400)
        self.open_mobile(trial=True)
        self.assertEqual(self.request(transcribe, b"", **headers)[0], 401)
        self.headers["Cookie"] += "; " + cookie
        self.assertEqual(self.request(transcribe, self.wav(), **{**headers, "X-Speech-Language": "en"})[0], 400)
        self.assertEqual(self.request(transcribe, b"broken", **headers)[0], 400)
        self.assertEqual(json.loads(self.request(transcribe, self.wav(), **headers)[2]), {"text": "xin chào"})
        self.assertEqual(self.calls, [("zipformer", 9600)])

    def test_legacy_database_backup_and_mode_changes(self):
        old = self.directory / "runtime-3"
        old.mkdir()
        with closing(sqlite3.connect(old / "eve.sqlite3")) as connection, connection:
            connection.execute("CREATE TABLE marker (text TEXT)")
            connection.execute("INSERT INTO marker VALUES('preserved')")
        self.open_mobile("http://127.0.0.1:1")
        proxy_origin = self.origin
        self.assertFalse((self.directory / "eve.sqlite3").exists())
        self.open_mobile()
        self.assertNotEqual(self.origin, proxy_origin)
        self.assertEqual(self.request("/api/health")[0], 200)
        with closing(sqlite3.connect(self.directory / "eve.sqlite3")) as connection:
            self.assertEqual(connection.execute("SELECT text FROM marker").fetchone()[0], "preserved")


if __name__ == "__main__":
    unittest.main()
