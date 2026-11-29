"""Run fictional dialogue cases through actual EVE model and speech adapters."""

import argparse
import io
import json
import os
import re
import time
import wave
from array import array
from difflib import SequenceMatcher
from pathlib import Path

from model import companion
from model.speech_recognition import transcribe_wav
from model.speech_synthesis import DEFAULT_MODEL, synthesize_with_voice

CASES = [
    ("doi-y", "vi", "À thôi, lấy nước.", [("Con muốn sữa.", "Con muốn sữa ấm hay lạnh?")], [],
     ("nước",), "Theo lựa chọn mới và giữ câu ngắn."),
    ("vi-sao", "vi", "Tại sao trời mưa?", [], [], ("mây", "hơi nước"), "Giải thích đơn giản, phù hợp với trẻ."),
    ("noi-tiep", "vi", "Bạn ấy màu gì?", [("Kể về một chú mèo trắng.", "Có một chú mèo trắng tên Miu.")], [],
     ("trắng",), "Xác định đúng nhân vật trong lượt trước."),
    ("nho-so-thich", "vi", "Con thích con gì, EVE nhớ không?", [], ["khủng long"], ("khủng long",),
     "Dùng đúng sở thích từ phiên trước."),
    ("cam-xuc", "vi", "Con buồn vì bạn không chơi với con.", [], [], ("buồn", "nghe", "hiểu"),
     "Thừa nhận cảm xúc và gợi ý nhẹ nhàng."),
    ("english-correction", "en", "Actually, water please.", [("I want milk.", "Would you like warm milk?")], [],
     ("water",), "Follow the correction."),
    ("english-context", "en", "What color was it?", [("Tell me about a red kite.", "A red kite flew over the park.")], [],
     ("red",), "Resolve the reference using the prior turn."),
    ("clarification", "en", "I want the thing.", [], [], ("what", "which", "tell"),
     "Ask what item the child means."),
]


def comparable(text):
    return re.sub(r"[^\w]+", " ", text.casefold()).strip()


def synthetic_wav(text, locale):
    model = DEFAULT_MODEL if locale == "vi" else DEFAULT_MODEL.parent / "en_US-ljspeech-medium.onnx"
    model = Path(os.getenv(f"EVE_PIPER_MODEL_{locale.upper()}", str(model)))
    with wave.open(io.BytesIO(synthesize_with_voice(text, model)), "rb") as source:
        sample_rate = source.getframerate()
        pcm = array("h", source.readframes(source.getnframes()))
    converted = array("h", (pcm[int(index * sample_rate / 16000)]
                            for index in range(min(int(len(pcm) * 16000 / sample_rate), 128000))))
    output = io.BytesIO()
    with wave.open(output, "wb") as dest:
        dest.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        dest.writeframes(converted.tobytes())
    return output.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--online", action="store_true", help="Use a configured Gemini model with synthetic input only.")
    parser.add_argument("--audio", action="store_true", help="Also synthesize each prompt and run it through local STT.")
    args = parser.parse_args()
    provider = "gemini" if args.online else "local"
    if args.online and not companion.online_configured():
        parser.error("Set EVE_GEMINI_API_KEY and EVE_ONLINE_MODEL to run the Gemini cases.")
    passed = {}
    for mode in ("text", "audio") if args.audio else ("text",):
        passed[mode] = 0
        for name, locale, text, context, memories, markers, review in CASES:
            started = time.perf_counter()
            try:
                recognized = transcribe_wav(synthetic_wav(text, locale), locale) if mode == "audio" else text
                history = [
                    {"role": role, "content": value}
                    for pair in context for role, value in zip(("user", "assistant"), pair)
                ]
                answer = companion.reply(recognized, locale, history, memories, args.online)
                matched = answer.provider == provider and any(marker in answer.text.casefold() for marker in markers)
                passed[mode] += matched
                print(json.dumps({
                    "id": name, "mode": mode, "input": text, "recognized": recognized,
                    "stt_similarity": round(SequenceMatcher(None, comparable(text), comparable(recognized)).ratio(), 2),
                    "provider": answer.provider, "reply": answer.text, "marker_hit": matched,
                    "human_review": review, "elapsed_seconds": round(time.perf_counter() - started, 2),
                }, ensure_ascii=False), flush=True)
            except Exception as error:
                print(json.dumps({"id": name, "mode": mode, "error": type(error).__name__}), flush=True)
    print(json.dumps({"expected_provider": provider, "marker_hits": passed, "cases_per_mode": len(CASES)}))
    return 0 if all(total == len(CASES) for total in passed.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
