import io
import sys
import types
import unittest
import wave
from unittest.mock import patch

from model.speech_recognition import (
    InvalidSpeechAudio,
    MAX_AUDIO_BYTES,
    SAMPLE_RATE,
    transcribe_wav,
)


def create_wav(duration=1, sample_rate=SAMPLE_RATE, channels=1, sample_width=2):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(sample_width)
        wav.setframerate(sample_rate)
        wav.writeframes(b"\0" * int(duration * sample_rate * channels * sample_width))
    return buffer.getvalue()


class SpeechRecognitionTests(unittest.TestCase):
    def test_transcribes_valid_short_wav_using_selected_language_model(self):
        fake_vosk = types.SimpleNamespace(
            Model=lambda path: ("model", path),
            KaldiRecognizer=lambda model, sample_rate: types.SimpleNamespace(
                AcceptWaveform=lambda _pcm: True,
                FinalResult=lambda: '{"text": "con muốn uống nước"}',
            ),
        )
        with patch.dict(sys.modules, {"vosk": fake_vosk}):
            with patch("model.speech_recognition._load_model", return_value="local-model") as load_model:
                with patch(
                    "model.speech_recognition._model_path",
                    return_value="C:/local/vosk-model",
                ):
                    text = transcribe_wav(create_wav(), "vi")

        self.assertEqual(text, "con muốn uống nước")
        load_model.assert_called_once_with("C:/local/vosk-model")

    def test_rejects_bad_wav_format_duration_and_payload_size(self):
        with self.assertRaises(InvalidSpeechAudio):
            transcribe_wav(b"not wav", "vi")
        with self.assertRaises(InvalidSpeechAudio):
            transcribe_wav(create_wav(sample_rate=8_000), "vi")
        with self.assertRaises(InvalidSpeechAudio):
            transcribe_wav(create_wav(duration=9), "vi")
        with self.assertRaises(InvalidSpeechAudio):
            transcribe_wav(b"x" * (MAX_AUDIO_BYTES + 1), "vi")
        with self.assertRaises(InvalidSpeechAudio):
            transcribe_wav(create_wav(), "fr")


if __name__ == "__main__":
    unittest.main()
