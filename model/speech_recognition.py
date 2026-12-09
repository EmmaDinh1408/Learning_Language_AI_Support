"""Offline speech recognition using optional Zipformer and Vosk models."""

from __future__ import annotations

import importlib
import io
import json
import os
import sys
import threading
import wave
from array import array
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIRECTORIES = {
    "vi": "vosk-model-small-vn-0.4",
    "en": "vosk-model-small-en-us-0.15",
}
ZIPFORMER_MODEL_VI = ROOT / "backend" / "models" / "sherpa-onnx-zipformer-vi-30M-int8-2026-02-09"
SAMPLE_RATE = 16_000
MAX_RECORDING_SECONDS = 8
MAX_AUDIO_BYTES = 1_048_576
MIN_VI_SPEECH_PEAK = 32  # Roughly -60 dBFS in signed 16-bit PCM.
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


def speech_availability() -> dict[str, bool]:
    """Report locally installed runtimes and model files without loading a recognizer."""
    vosk = find_spec("vosk") is not None
    zipformer = Path(os.environ.get("EVE_ZIPFORMER_MODEL_VI", str(ZIPFORMER_MODEL_VI))).expanduser()
    vietnamese = find_spec("sherpa_onnx") is not None and all(
        (zipformer / name).is_file() for name in ("encoder.int8.onnx", "decoder.onnx", "joiner.int8.onnx", "tokens.txt")
    )
    return {"vi": vietnamese or (vosk and _model_path("vi").is_dir()), "en": vosk and _model_path("en").is_dir()}


@lru_cache(maxsize=1)
def _load_zipformer(model_path: Path):
    files = {
        "encoder": model_path / "encoder.int8.onnx",
        "decoder": model_path / "decoder.onnx",
        "joiner": model_path / "joiner.int8.onnx",
        "tokens": model_path / "tokens.txt",
    }
    if not all(path.is_file() for path in files.values()):
        raise SpeechModelUnavailable("The Vietnamese Zipformer model is incomplete or missing.")

    try:
        sherpa = importlib.import_module("sherpa_onnx")
    except (ImportError, OSError) as exc:
        raise SpeechRuntimeUnavailable("Could not load the Sherpa-ONNX runtime.") from exc

    return sherpa.OfflineRecognizer.from_transducer(
        **{name: str(path) for name, path in files.items()},
        num_threads=2,
        decoding_method="modified_beam_search",
    )


def _transcribe_vietnamese(pcm: bytes) -> str:
    model_path = Path(os.environ.get("EVE_ZIPFORMER_MODEL_VI", str(ZIPFORMER_MODEL_VI))).expanduser().resolve()
    with _MODEL_LOCK:
        recognizer = _load_zipformer(model_path)

    samples = array("h", pcm)
    if sys.byteorder == "big":
        samples.byteswap()
    if max(map(abs, samples)) < MIN_VI_SPEECH_PEAK:
        return ""

    stream = recognizer.create_stream()
    stream.accept_waveform(SAMPLE_RATE, [sample / 32768 for sample in samples])
    recognizer.decode_stream(stream)
    return stream.result.text.strip().lower()[:500]


def read_speech_pcm(audio: bytes) -> bytes:
    """Validate and unpack the mono 16 kHz PCM accepted by both runtimes."""
    if not isinstance(audio, bytes) or not audio or len(audio) > MAX_AUDIO_BYTES:
        raise InvalidSpeechAudio("Audio is empty or too large.")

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
    return pcm


def transcribe_wav(audio: bytes, language: str) -> str:
    """Transcribe a short mono 16 kHz PCM WAV without persisting its audio."""
    model_path = _model_path(language)
    pcm = read_speech_pcm(audio)

    if language == "vi":
        try:
            return _transcribe_vietnamese(pcm)
        except (SpeechModelUnavailable, SpeechRuntimeUnavailable):
            # Support installations that only have the original Vosk model.
            pass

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
