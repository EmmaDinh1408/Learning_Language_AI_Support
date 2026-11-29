import io
import sys
import types
import unittest
import wave
from unittest.mock import Mock, patch

from model.speech_recognition import (
    InvalidSpeechAudio,
    MAX_AUDIO_BYTES,
    SAMPLE_RATE,
    SpeechModelUnavailable,
    transcribe_wav,
)


def create_wav(duration=1, sample_rate=SAMPLE_RATE, channels=1, sample_width=2, sample=0):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(channels)
        wav.setsampwidth(sample_width)
        wav.setframerate(sample_rate)
        pcm_sample = sample.to_bytes(sample_width, "little", signed=True)
        wav.writeframes(pcm_sample * int(duration * sample_rate * channels))
    return buffer.getvalue()


class SpeechRecognitionTests(unittest.TestCase):
    def test_prefers_zipformer_for_vietnamese(self):
        accept_waveform = Mock()
        stream = types.SimpleNamespace(
            accept_waveform=accept_waveform,
            result=types.SimpleNamespace(text="BẠN CÓ THỂ NÓI TỪ UỐNG SỮA ĐƯỢC KHÔNG"),
        )
        recognizer = types.SimpleNamespace(create_stream=lambda: stream, decode_stream=Mock())
        with patch("model.speech_recognition._load_zipformer", return_value=recognizer):
            with patch("model.speech_recognition._vosk_module") as vosk:
                text = transcribe_wav(create_wav(sample=-16384), "vi")

        self.assertEqual(text, "bạn có thể nói từ uống sữa được không")
        accept_waveform.assert_called_once_with(SAMPLE_RATE, [-0.5] * SAMPLE_RATE)
        recognizer.decode_stream.assert_called_once_with(stream)
        vosk.assert_not_called()

    def test_zipformer_skips_silence(self):
        with patch("model.speech_recognition._load_zipformer") as load:
            self.assertEqual(transcribe_wav(create_wav(), "vi"), "")
        load.return_value.create_stream.assert_not_called()

    def test_transcribes_valid_short_wav_using_selected_language_model(self):
        fake_vosk = types.SimpleNamespace(
            Model=lambda path: ("model", path),
            KaldiRecognizer=lambda model, sample_rate: types.SimpleNamespace(
                AcceptWaveform=lambda _pcm: True,
                FinalResult=lambda: '{"text": "con muốn uống nước"}',
            ),
        )
        with patch.dict(sys.modules, {"vosk": fake_vosk}), patch(
            "model.speech_recognition._load_zipformer", side_effect=SpeechModelUnavailable
        ):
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
