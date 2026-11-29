"""Build the bundled bilingual audio and lookup table from EVE content."""

import argparse
import io
import json
import wave
from pathlib import Path

from model.speech_synthesis import synthesize_with_voice

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend" / "public" / "voice"


def phrases(content, language):
    for card in content["cards"]:
        yield card["id"], card[language]
    for group in content["categories"]:
        yield f"category/{group['id']}", group["prompt"][language]
    for story in content["scenarios"]:
        yield f"{story['id']}/question", story["question"][language]
        yield f"{story['id']}/followup", story["followup"][language]
        for option in story["options"]:
            for branch in option["branches"]:
                yield f"{story['id']}/{branch['id']}", branch[language]


def build(content, language, model):
    pcm = bytearray()
    lookup = {}
    sample_rate = None
    for key, text in phrases(content, language):
        with wave.open(io.BytesIO(synthesize_with_voice(text, model)), "rb") as clip:
            assert clip.getnchannels() == 1 and clip.getsampwidth() == 2
            sample_rate = sample_rate or clip.getframerate()
            assert clip.getframerate() == sample_rate
            lookup[key] = [len(pcm) // 2, clip.getnframes()]
            pcm.extend(clip.readframes(clip.getnframes()))
    with wave.open(str(OUTPUT / f"{language}.wav"), "wb") as audio:
        audio.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
        audio.writeframes(pcm)
    return {"sampleRate": sample_rate, "clips": lookup}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vi", type=Path, required=True)
    parser.add_argument("--en", type=Path, required=True)
    args = parser.parse_args()
    content = json.loads((ROOT / "frontend" / "src" / "content.json").read_text(encoding="utf-8"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = {language: build(content, language, getattr(args, language)) for language in ("vi", "en")}
    (OUTPUT / "clips.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
