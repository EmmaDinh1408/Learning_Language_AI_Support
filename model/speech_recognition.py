"""Offline speech recognition using optional Vosk models."""

from __future__ import annotations

import importlib
import io
import json
import os
import threading
import wave
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIRECTORIES = {
    "vi": "vosk-model-small-vn-0.4",
    "en": "vosk-model-small-en-us-0.15",
}
SAMPLE_RATE = 16_000
MAX_RECORDING_SECONDS = 8
MAX_AUDIO_BYTES = 1_048_576
_MODEL_LOCK = threading.Lock()


class SpeechError(Exception):
    """Base error for local speech recognition."""


class SpeechRuntimeUnavailable(SpeechError):
    """The optional Vosk runtime is not installed."""


class SpeechModelUnavailable(SpeechError):
    """The requested local speech model is not installed."""


class InvalidSpeechAudio(SpeechError):
    """Audio is malformed, too long, or uses an unsupported format."""


def _vosk_module():
    try:
        return importlib.import_module("vosk")
    except ImportError as exc:
        raise SpeechRuntimeUnavailable("Install the optional Vosk speech runtime.") from exc


@lru_cache(maxsize=2)
def _load_model(model_path: str):
    if not Path(model_path).is_dir():
        raise SpeechModelUnavailable(f"Speech model directory does not exist: {model_path}")
    return _vosk_module().Model(model_path)


def _model_path(language: str) -> Path:
    directory = MODEL_DIRECTORIES.get(language)
    if directory is None:
        raise InvalidSpeechAudio("Unsupported speech language.")
    env_name = f"EVE_VOSK_MODEL_{language.upper()}"
    return Path(os.environ.get(env_name, str(ROOT / "backend" / "models" / directory))).expanduser().resolve()


def transcribe_wav(audio: bytes, language: str) -> str:
    """Transcribe a short mono 16 kHz PCM WAV without persisting its audio."""
    if not isinstance(audio, bytes) or not audio or len(audio) > MAX_AUDIO_BYTES:
        raise InvalidSpeechAudio("Audio is empty or too large.")
    model_path = _model_path(language)

    try:
        with wave.open(io.BytesIO(audio), "rb") as wav:
            if (
                wav.getnchannels() != 1
                or wav.getsampwidth() != 2
                or wav.getframerate() != SAMPLE_RATE
                or wav.getcomptype() != "NONE"
            ):
                raise InvalidSpeechAudio("Audio must be uncompressed mono 16 kHz PCM.")
            frame_count = wav.getnframes()
            duration = frame_count / SAMPLE_RATE
            if not 0.3 <= duration <= MAX_RECORDING_SECONDS:
                raise InvalidSpeechAudio("Recording must be between 0.3 and 8 seconds.")
            pcm = wav.readframes(frame_count)
            if len(pcm) != frame_count * 2:
                raise InvalidSpeechAudio("Audio data is incomplete.")
    except (wave.Error, EOFError) as exc:
        raise InvalidSpeechAudio("Audio must be a valid WAV file.") from exc

    vosk = _vosk_module()
    try:
        with _MODEL_LOCK:
            model = _load_model(str(model_path))
    except OSError as exc:
        raise SpeechModelUnavailable("Could not load the local speech model.") from exc

    recognizer = vosk.KaldiRecognizer(model, SAMPLE_RATE)
    recognizer.AcceptWaveform(pcm)
    try:
        result = json.loads(recognizer.FinalResult())
    except (json.JSONDecodeError, TypeError) as exc:
        raise SpeechRuntimeUnavailable("The local speech engine returned an invalid result.") from exc
    text = result.get("text") if isinstance(result, dict) else None
    if not isinstance(text, str):
        raise SpeechRuntimeUnavailable("The local speech engine returned an invalid result.")
    return text.strip()[:500]
