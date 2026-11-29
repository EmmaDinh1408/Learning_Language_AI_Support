import io
import unicodedata
import unittest
import wave
from unittest.mock import patch

from model.speech_synthesis import (
    SpeechSynthesisRuntimeUnavailable,
    synthesize_vietnamese,
)


class FakeAudioChunk:
    sample_rate = 22_050
    sample_width = 2
    sample_channels = 1
    audio_int16_bytes = b"\0\0" * 10


class FakeVoice:
    def synthesize(self, text):
        if text != "Tôi muốn uống sữa":
            raise AssertionError("Unexpected speech text.")
        yield FakeAudioChunk()


class FakeVoiceWithMissingPhonemizer:
    def synthesize(self, text):
        if text == "Con muốn uống sữa":
            raise ImportError("espeakbridge is blocked")
        return iter(())


class SpeechSynthesisTests(unittest.TestCase):
    def test_synthesizes_vietnamese_text_to_a_wav_in_memory(self):
        with patch("model.speech_synthesis._load_voice", return_value=FakeVoice()):
            audio = synthesize_vietnamese(unicodedata.normalize("NFD", "Tôi muốn uống sữa"))

        with wave.open(io.BytesIO(audio), "rb") as wav:
            self.assertEqual(wav.getframerate(), 22_050)
            self.assertEqual(wav.getnchannels(), 1)
            self.assertEqual(wav.getsampwidth(), 2)
            self.assertEqual(wav.getnframes(), 10)

    def test_reports_blocked_piper_phonemizer_without_masking_it(self):
        with patch(
            "model.speech_synthesis._load_voice",
            return_value=FakeVoiceWithMissingPhonemizer(),
        ):
            with self.assertRaises(SpeechSynthesisRuntimeUnavailable):
                synthesize_vietnamese("Con muốn uống sữa")

    def test_rejects_empty_or_oversized_text(self):
        for text in ("", " " * 501, "a" * 501):
            with self.subTest(length=len(text)):
                with self.assertRaises(ValueError):
                    synthesize_vietnamese(text)


if __name__ == "__main__":
    unittest.main()
