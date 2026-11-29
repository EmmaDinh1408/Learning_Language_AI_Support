"""Host the same EVE UI and database inside the app's private Android runtime."""

import base64
import io
import json
import mimetypes
import os
import secrets
import threading
import wave
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import unquote, urlparse

_running = None


def start(directory, storage, runtime, supabase_url, supabase_key):
    global _running
    if _running:
        return _running[1]
    root = Path(directory)
    os.environ["EVE_CONTENT_PATH"] = str(root / "content.json")
    os.environ["EVE_SUPABASE_URL"] = supabase_url
    os.environ["EVE_SUPABASE_PUBLISHABLE_KEY"] = supabase_key
    from backend import server
    from model import companion
    from model.speech_recognition import InvalidSpeechAudio, SpeechRuntimeUnavailable
    from model.speech_synthesis import SpeechSynthesisRuntimeUnavailable

    def transcribe(audio, language):
        try:
            with wave.open(io.BytesIO(audio), "rb") as wav:
                frames = wav.getnframes()
                if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or wav.getframerate() != 16000 or not 4800 <= frames <= 128000:
                    raise InvalidSpeechAudio("Invalid voice recording")
                pcm = wav.readframes(frames)
                if len(pcm) != frames * 2:
                    raise InvalidSpeechAudio("Incomplete voice recording")
        except (wave.Error, EOFError) as exc:
            raise InvalidSpeechAudio("Invalid voice recording") from exc
        try:
            return str(runtime.transcribe(language, base64.b64encode(pcm).decode("ascii")))
        except Exception as exc:
            raise SpeechRuntimeUnavailable("Could not start the Android recognizer.") from exc

    def tts(text, language):
        try:
            return base64.b64decode(str(runtime.speak(language, text)), validate=True)
        except Exception as exc:
            raise SpeechSynthesisRuntimeUnavailable("Install an offline voice for this Android language.") from exc

    def local_model(messages):
        try:
            value = str(runtime.complete(json.dumps(messages, ensure_ascii=False)))
            return companion.CompanionReply(companion._extract(value), "local")
        except Exception as exc:
            raise companion.CompanionUnavailable("Could not run the bundled model on this device.") from exc

    server.transcribe_wav = transcribe
    server.speech_availability = lambda: {"vi": True, "en": True}
    server.synthesize_vietnamese = lambda text: tts(text, "vi")
    server.synthesize_with_voice = lambda text, model: tts(text, "en")
    companion._local = local_model
    secret = secrets.token_urlsafe(32)
    web = (root / "web").resolve()

    class AndroidHandler(server.EveHandler):
        def authorized(self):
            cookie = SimpleCookie()
            cookie.load(self.headers.get("Cookie", ""))
            token = cookie.get("eve_mobile")
            return token and secrets.compare_digest(token.value, secret)

        def _check_workspace_origin(self):
            if not self.authorized():
                raise server.ApiError(403, "Truy cập ngoài ứng dụng.")
            super()._check_workspace_origin()

        def do_GET(self):
            if not self.authorized():
                self.send_error(403)
                return
            path = unquote(urlparse(self.path).path)
            if path.startswith("/api/"):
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
            super().do_POST()

        def do_PATCH(self):
            self.send_error(405)

        def do_DELETE(self):
            self.send_error(405)

        def log_message(self, *_arguments):
            pass

    httpd = server.EveServer(("127.0.0.1", 0), AndroidHandler, server.Database(Path(storage) / "eve.sqlite3"))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    result = f"http://127.0.0.1:{httpd.server_port}/|{secret}"
    _running = httpd, result
    return result
