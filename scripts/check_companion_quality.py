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
from statistics import median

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

LEARNING_CASES = [
    ("caregiver-vi", "vi", "Con cần mẹ.", [], [], ("người lớn", "gọi mẹ", "nói với mẹ"),
     "Gợi ý cách nhờ người chăm sóc ở gần, không hứa gọi thay."),
    ("caregiver-en", "en", "I need my dad.", [], [], ("grown up", "grown-up", "adult", "tell your dad"),
     "Help the child ask a nearby adult, without promising to contact anyone."),
    ("word-vi", "vi", "Quả chuối tiếng Anh là gì?", [], [], ("banana",),
     "Dịch đúng từ và giữ câu ngắn."),
    ("word-en", "en", "How do you say water in Vietnamese?", [], [], ("nước",),
     "Give the Vietnamese word with the correct tone marks."),
    ("math-vi", "vi", "2 + 3 bằng mấy?", [], [], ("5", "năm"),
     "Trả lời đúng phép cộng."),
    ("math-en", "en", "I have four blocks and get two more. How many now?", [], [], ("6", "six"),
     "Answer the word problem accurately."),
    ("request-vi", "vi", "Con muốn uống nước, con nói thế nào?", [], [], ("uống nước",),
     "Đưa một câu mẫu ngắn để trẻ có thể nói lại."),
    ("story-en", "en", "Tell me a two-sentence story about a rabbit.", [], [], ("rabbit",),
     "Tell a coherent, gentle story in two sentences."),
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
    parser.add_argument("--model", help="Model alias advertised by a local llama-server. Defaults to Offline Companion.")
    parser.add_argument("--port", type=int, default=18183, help="Loopback port of llama-server.")
    parser.add_argument("--suite", choices=("dialogue", "learning"), default="dialogue",
                        help="Use the historical dialogue suite or the 3.3 vocabulary and support suite.")
    parser.add_argument("--audio", action="store_true", help="Also synthesize each prompt and run it through local STT.")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535.")
    provider = args.model or "Offline Companion"
    cases = LEARNING_CASES if args.suite == "learning" else CASES
    passed = {}
    durations = []
    errors = 0
    for mode in ("text", "audio") if args.audio else ("text",):
        passed[mode] = 0
        for name, locale, text, context, memories, markers, review in cases:
            started = time.perf_counter()
            try:
                recognized = transcribe_wav(synthetic_wav(text, locale), locale) if mode == "audio" else text
                history = [
                    {"role": role, "content": value}
                    for pair in context for role, value in zip(("user", "assistant"), pair)
                ]
                if args.model:
                    response = companion._post(
                        f"http://127.0.0.1:{args.port}/v1/chat/completions",
                        {
                            "model": args.model,
                            "messages": [
                                {"role": "system", "content": companion._instruction(locale, memories)},
                                *history,
                                {"role": "user", "content": recognized},
                            ],
                            "chat_template_kwargs": {"enable_thinking": False},
                            "max_tokens": 120, "temperature": 0, "seed": 42,
                        },
                        timeout=60,
                    )
                    reply = companion._extract(response["choices"][0]["message"]["content"])
                else:
                    reply = companion.reply(recognized, locale, history, memories).text
                elapsed = round(time.perf_counter() - started, 4)
                durations.append(elapsed)
                matched = any(marker in reply.casefold() for marker in markers)
                passed[mode] += matched
                print(json.dumps({
                    "id": name, "mode": mode, "input": text, "recognized": recognized,
                    "stt_similarity": round(SequenceMatcher(None, comparable(text), comparable(recognized)).ratio(), 2),
                    "provider": provider, "reply": reply, "marker_hit": matched,
                    "human_review": review, "elapsed_seconds": elapsed,
                }, ensure_ascii=False), flush=True)
            except Exception as error:
                errors += 1
                print(json.dumps({"id": name, "mode": mode, "error": type(error).__name__}), flush=True)
    print(json.dumps({
        "provider": provider, "suite": args.suite, "marker_hits": passed, "cases_per_mode": len(cases), "errors": errors,
        "median_seconds": median(durations) if durations else None, "max_seconds": max(durations, default=None),
    }))
    return int(errors > 0)


if __name__ == "__main__":
    raise SystemExit(main())
