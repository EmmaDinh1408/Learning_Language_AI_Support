"""Offline Vietnamese text-to-speech using an optional Piper voice."""

from __future__ import annotations

import importlib
import io
import json
import os
import subprocess
import threading
import unicodedata
import wave
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODEL = ROOT / "backend" / "models" / "piper" / "vi_VN-vais1000-medium.onnx"
_WASM_PHONEMIZER = ROOT / "frontend" / "phonemize.mjs"
_VOICE_LOCK = threading.Lock()


class SpeechSynthesisError(Exception):
    """Base error for local speech synthesis."""


class SpeechSynthesisRuntimeUnavailable(SpeechSynthesisError):
    """The optional Piper runtime is not installed."""


class SpeechSynthesisModelUnavailable(SpeechSynthesisError):
    """The Vietnamese Piper voice model is not installed or cannot be loaded."""


def _piper_module():
    try:
        return importlib.import_module("piper")
    except ImportError as exc:
        raise SpeechSynthesisRuntimeUnavailable(
            "Install the optional Piper speech runtime."
        ) from exc


def _model_path() -> Path:
    return Path(os.environ.get("EVE_PIPER_MODEL_VI", str(DEFAULT_MODEL))).expanduser().resolve()


def _phonemize_with_wasm(text: str, espeak_voice: str) -> list[list[str]]:
    try:
        result = subprocess.run(
            ["node", str(_WASM_PHONEMIZER), espeak_voice],
            input=text,
            encoding="utf-8",
            capture_output=True,
            check=True,
            timeout=5,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        sentences = json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise SpeechSynthesisRuntimeUnavailable(
            "The WebAssembly phonemizer requires Node.js and the frontend npm dependencies."
        ) from exc
    return [list(unicodedata.normalize("NFD", sentence)) for sentence in sentences]


@lru_cache(maxsize=2)
def _load_voice(model_path: str):
    model = Path(model_path)
    if not model.is_file() or not model.with_suffix(model.suffix + ".json").is_file():
        raise SpeechSynthesisModelUnavailable(
            "The Piper voice model and configuration file are required."
        )

    piper = _piper_module()
    try:
        voice = piper.PiperVoice.load(str(model))
    except (OSError, RuntimeError, ValueError) as exc:
        raise SpeechSynthesisModelUnavailable(
            "Could not load the Piper voice model."
        ) from exc

    class VoiceWithFallback(piper.PiperVoice):
        use_wasm = False

        def phonemize(self, text: str) -> list[list[str]]:
            if not self.use_wasm:
                try:
                    return super().phonemize(text)
                except ImportError:
                    self.use_wasm = True
            return _phonemize_with_wasm(text, self.config.espeak_voice)

    return VoiceWithFallback(
        config=voice.config,
        session=voice.session,
        espeak_data_dir=voice.espeak_data_dir,
        download_dir=voice.download_dir,
    )


def synthesize_vietnamese(text: str) -> bytes:
    """Synthesize a short Vietnamese phrase into an in-memory WAV."""
    return synthesize_with_voice(text, _model_path())


def synthesize_with_voice(text: str, model_path: Path) -> bytes:
    """Synthesize with a local Piper model, including offline clip generation."""
    if not isinstance(text, str) or not text.strip() or len(text) > 500:
        raise ValueError("Speech text must contain between 1 and 500 characters.")
    text = unicodedata.normalize("NFC", text.strip())

    with _VOICE_LOCK:
        voice = _load_voice(str(model_path))
        try:
            chunks = list(voice.synthesize(text))
        except ImportError as exc:
            raise SpeechSynthesisRuntimeUnavailable(
                "Piper's phonemizer could not be loaded."
            ) from exc
        except (OSError, RuntimeError, ValueError) as exc:
            raise SpeechSynthesisError("Could not synthesize speech.") from exc
        if not chunks:
            raise SpeechSynthesisError("Piper returned no speech audio.")

        output = io.BytesIO()
        try:
            with wave.open(output, "wb") as wav_file:
                first_chunk = chunks[0]
                wav_file.setframerate(first_chunk.sample_rate)
                wav_file.setsampwidth(first_chunk.sample_width)
                wav_file.setnchannels(first_chunk.sample_channels)
                for chunk in chunks:
                    wav_file.writeframes(chunk.audio_int16_bytes)
        except (OSError, RuntimeError, ValueError, wave.Error) as exc:
            raise SpeechSynthesisError("Could not synthesize speech.") from exc
    return output.getvalue()
