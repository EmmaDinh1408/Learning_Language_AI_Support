"""Build the bundled bilingual audio and lookup table from EVE content.

EVE 4.2.2 expands bundled clips beyond the 50 default AAC cards to include:
- All 6 child navigation tabs
- Practice & AAC sub-tabs (including Vocabulary & Sentence Patterns)
- Common child action buttons & language toggle
- Default topic labels
- All 11 Essential Communication phrases (guaranteed instant offline playback)
- All 10 Core Vocabulary group labels
"""

import argparse
import io
import json
import wave
from pathlib import Path

from model.speech_synthesis import synthesize_with_voice

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend" / "public" / "voice"

# Bundled UI / Navigation / Essential / Core Group clips for <100ms instant first-tap speech
UI_CLIPS: dict[str, dict[str, str]] = {
    # Child navigation tabs
    "ui/tab/aac": {"vi": "Bảng giao tiếp", "en": "AAC Board"},
    "ui/tab/lessons": {"vi": "Bài học hôm nay", "en": "Lessons"},
    "ui/tab/chat": {"vi": "Nói chuyện", "en": "Voice chat"},
    "ui/tab/practice": {"vi": "Luyện nói", "en": "Practice"},
    "ui/tab/scenario": {"vi": "Tình huống", "en": "Stories"},
    "ui/tab/schedule": {"vi": "Lịch hôm nay", "en": "Schedule"},
    # Practice & AAC sub-tabs
    "ui/subtab/vocabulary": {"vi": "Từ vựng", "en": "Vocabulary"},
    "ui/subtab/sentence_patterns": {"vi": "Mẫu câu", "en": "Sentence patterns"},
    "ui/subtab/all": {"vi": "Tất cả", "en": "All"},
    "ui/subtab/topics": {"vi": "Chủ đề", "en": "Topics"},
    "ui/subtab/core": {"vi": "Từ cốt lõi", "en": "Core words"},
    "ui/subtab/favorites": {"vi": "Yêu thích", "en": "Favorites"},
    # Common child buttons & controls
    "ui/btn/parent": {"vi": "Góc phụ huynh", "en": "Parent area"},
    "ui/btn/sign_in": {"vi": "Đăng nhập", "en": "Sign in"},
    "ui/btn/sign_out": {"vi": "Đăng xuất", "en": "Sign out"},
    "ui/btn/lang_vi": {"vi": "Tiếng Việt", "en": "Vietnamese"},
    "ui/btn/lang_en": {"vi": "English", "en": "English"},
    "ui/btn/undo": {"vi": "Hoàn tác", "en": "Undo"},
    "ui/btn/redo": {"vi": "Làm lại", "en": "Redo"},
    "ui/btn/backspace": {"vi": "Bỏ thẻ cuối", "en": "Backspace"},
    "ui/btn/clear": {"vi": "Xóa cả câu", "en": "Clear sentence"},
    "ui/btn/all_scenarios": {"vi": "Tất cả tình huống", "en": "All scenarios"},
    "ui/btn/other_story": {"vi": "Chọn tình huống khác", "en": "Choose another story"},
    "ui/btn/done": {"vi": "Đã hoàn thành", "en": "Completed"},
    "ui/btn/not_done": {"vi": "Chưa hoàn thành", "en": "Not done yet"},
    # Default topics
    "topic/need": {"vi": "Con cần", "en": "Needs"},
    "topic/food": {"vi": "Ăn uống", "en": "Food"},
    "topic/feeling": {"vi": "Cảm xúc", "en": "Feelings"},
    "topic/activity": {"vi": "Hoạt động", "en": "Activities"},
    "topic/people": {"vi": "Người và Nơi", "en": "People and Places"},
    # All 11 Essential Communication phrases (highest priority instant playback)
    "essential/ess_hurt": {"vi": "Đau", "en": "It hurts"},
    "essential/ess_help": {"vi": "Giúp con", "en": "Help me"},
    "essential/ess_no": {"vi": "Không", "en": "No"},
    "essential/ess_dont_want": {"vi": "Không muốn", "en": "I don't want to"},
    "essential/ess_stop": {"vi": "Dừng lại", "en": "Stop"},
    "essential/ess_rest": {"vi": "Con muốn nghỉ", "en": "I want to rest"},
    "essential/ess_water": {"vi": "Con muốn uống nước", "en": "I want water"},
    "essential/ess_bathroom": {"vi": "Con muốn đi vệ sinh", "en": "I need the bathroom"},
    "essential/ess_scared": {"vi": "Con sợ", "en": "I am scared"},
    "essential/ess_dont_touch": {"vi": "Đừng chạm vào con", "en": "Don't touch me"},
    "essential/ess_someone_hurt": {"vi": "Có người làm con đau", "en": "Someone hurt me"},
    # Core Vocabulary groups
    "core_group/pronouns": {"vi": "Xưng hô", "en": "People and Pronouns"},
    "core_group/verbs": {"vi": "Hành động", "en": "Core Verbs"},
    "core_group/adjectives": {"vi": "Mô tả", "en": "Describing"},
    "core_group/negation_time": {"vi": "Thời gian và Mức độ", "en": "Time and Quantity"},
    "core_group/connectors": {"vi": "Từ nối", "en": "Connectors"},
    "core_group/questions": {"vi": "Từ hỏi", "en": "Questions"},
    "core_group/location_social": {"vi": "Vị trí và Giao tiếp", "en": "Places and Social"},
    "core_group/everyday_life": {"vi": "Ăn uống và Sinh hoạt", "en": "Food and Daily Care"},
    "core_group/world_play": {"vi": "Thế giới và Đồ chơi", "en": "Animals, Play and Places"},
    "core_group/punctuation": {"vi": "Dấu câu", "en": "Punctuation"},
}


def phrases(content, language, include_ui=False):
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
    if include_ui:
        for clip_id, labels in UI_CLIPS.items():
            text = labels.get(language) or labels.get("vi", "")
            if text:
                yield clip_id, text


def build(content, language, model, include_ui=False):
    pcm = bytearray()
    lookup = {}
    sample_rate = None
    for key, text in phrases(content, language, include_ui=include_ui):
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
    parser.add_argument("--include-ui", action="store_true", help="Also synthesize UI navigation and essential clips")
    args = parser.parse_args()
    content = json.loads((ROOT / "frontend" / "src" / "content.json").read_text(encoding="utf-8"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = {
        language: build(content, language, getattr(args, language), include_ui=args.include_ui)
        for language in ("vi", "en")
    }
    (OUTPUT / "clips.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
