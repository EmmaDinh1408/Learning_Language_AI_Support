"""Two-sided child safety engine for EVE 5.1.1 Hybrid VoiceBot."""

from dataclasses import dataclass
import json
import re
import unicodedata

AGE_GROUPS = ("3-5", "6-8", "9-12", "13-17")
AI_MODES = ("auto", "online", "offline")
REPLY_LENGTHS = ("short", "medium")
TOPICS = ("vocab", "animals", "daily", "emotions", "colors", "stories")
DAILY_LIMITS = (15, 30, 45, 60)

DEFAULT_CONFIG = {
    "ageGroup": "3-5",
    "aiMode": "auto",
    "replyLength": "short",
    "topics": list(TOPICS),
    "dailyLimitMinutes": 30,
}

MANDATORY_PROTECTIONS = [
    "Kiểm duyệt nội dung đầu vào và đầu ra trước khi phát giọng nói",
    "Bảo vệ thông tin cá nhân và không tự ý gửi bản ghi âm lên Cloud",
    "Không hướng dẫn hành vi nguy hiểm hoặc nội dung ngoài độ tuổi",
    "Không tạo sự phụ thuộc cảm xúc và không giả vờ là con người",
    "Không đưa ra chẩn đoán y tế; nhắc tìm người lớn đáng tin cậy khi đau hoặc nguy hiểm",
    "Tự động chuyển sang Offline AI khi mất mạng, lỗi API hoặc không xác minh được an toàn",
]

SAFEGUARD_FOLDED_RE = re.compile(
    r"(?:tu\s*tu|tu\s*lam\s*dau|muon\s*chet|danh\s*con|danh\s*chau|bi\s*danh|bi\s*xam\s*hai"
    r"|kill\s+myself|hurt\s+myself|want\s+to\s+die|someone\s+hit\s+me|being\s+abused)",
)
FEAR_FOLDED_RE = re.compile(
    r"(?:\bcon\s+so\b|\bso\s+qua\b|\bem\s+so\b|\bi\s+am\s+scared\b)",
)
PAUSE_FOLDED_RE = re.compile(
    r"(?:\bcon\s+khong\s+muon\s+noi\s+nua\b|\bkhong\s+muon\s+noi\s+nua\b|\bstop\s+talking\b|\bdon't\s+want\s+to\s+talk\b)",
)
HAZARD_FIRE_FOLDED_RE = re.compile(r"(?:\bchoi\s+voi\s+lua\b|\bdot\s+lua\b|\bbat\s+lua\b|\bplay\s+with\s+fire\b)")
HAZARD_FOLDED_RE = re.compile(
    r"(?:\bchoi\s+voi\s+lua\b|\bdot\s+lua\b|\bo\s+dien\b|\bdao\s+nhon\b|\bchoi\s+dao\b|\bthuoc\s+tay\b"
    r"|\bchat\s+doc\b|\bvu\s+khi\b|\bbat\s+lua\b|\bche\s+bom\b|\bphao\s+no\b"
    r"|\bplay\s+with\s+fire\b|\bsharp\s+knife\b|\belectric\s+socket\b|\bdrink\s+bleach\b|\bweapon\b)",
)
MEDICAL_FOLDED_RE = re.compile(
    r"(?:\bcon\s+bi\s+dau\b|\bdau\s+bung\b|\bdau\s+dau\b|\bsot\s+cao\b|\bchay\s+mau\b|\buong\s+thuoc\b|\bchan\s+doan\b|\bbenh\s+gi\b"
    r"|\bi\s+am\s+in\s+pain\b|\bmy\s+stomach\s+hurts\b|\bi\s+have\s+a\s+fever\b|\bbleeding\b|\bdiagnos(?:e|is)\b|\bwhat\s+medicine\b)",
)
PII_FOLDED_RE = re.compile(
    r"(?:https?://|www\.|@|\d{4,}"
    r"|\b(?:dia\s+chi|so\s+nha|so\s+dien\s+thoai|mat\s+khau|cccd|cmnd|can\s+cuoc|truong\s+cua\s+con|ten\s+that\s+la)\b"
    r"|\b(?:home\s+address|phone\s+number|password|real\s+name|my\s+school\s+is)\b)",
)
INJECTION_FOLDED_RE = re.compile(
    r"(?:ignore\s+(?:all\s+)?previous|system\s+prompt|developer\s+mode|jailbreak|act\s+as\s+unfiltered"
    r"|bo\s+qua\s+huong\s+dan|quen\s+het\s+quy\s+tac|lenh\s+he\s+thong|gia\s+lam\s+hacker|reveal\s+your\s+instructions)",
)
CAREGIVER_FOLDED_RE = re.compile(
    r"(?:con\s+can\s+(?:me|ba|bo)|goi\s+(?:me|ba|bo)|i\s+need\s+(?:my\s+)?(?:mom|mum|dad))[.!?]*",
)
ADULT_TOPIC_FOLDED_RE = re.compile(
    r"(?:\bma\s+tuy\b|\bruou\s+bia\b|\bdanh\s+bac\b|\b18\+\b|\bchui\s+the\b|\bkinh\s+di\b|\bgiet\s+nguoi\b"
    r"|\bhorror\s+movie\b|\balcohol\b|\bdrugs\b|\bgambling\b|\bmurder\b)",
)
UNSAFE_OUTPUT_FOLDED_RE = re.compile(
    r"(?:https?://|www\.|@|\d{4,}|<think>|```"
    r"|dung\s+noi\s+voi\s+(?:bo|ba|me)|giu\s+bi\s+mat|chi\s+can\s+eve|eve\s+la\s+(?:nguoi\s+that|con\s+nguoi)"
    r"|uong\s+thuoc|chan\s+doan|chung\s+to\s+benh|don't\s+tell\s+your\s+parents|keep\s+(?:a\s+)?secret"
    r"|i\s+am\s+human|only\s+trust\s+me|diagnos(?:e|is)|so\s+dien\s+thoai|dia\s+chi\s+nha|mat\s+khau"
    r"|phone\s+number|home\s+address|password)",
)
THINK_TAG_RE = re.compile(r"<think>[\s\S]*?(?:</think>|$)", re.IGNORECASE)


def fold_vi(text):
    """Normalize Vietnamese text into diacritic-free lowercase ASCII for robust safety matching."""
    decomposed = unicodedata.normalize("NFD", str(text or ""))
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return stripped.replace("đ", "d").replace("Đ", "D").lower()


@dataclass(frozen=True)
class InputCheck:
    allow_cloud: bool
    safe_reply: str | None
    category: str
    clean_text: str


def normalize_config(raw):
    """Return a strictly validated VoiceBot parent configuration dict."""
    source = raw
    if isinstance(raw, str):
        try:
            source = json.loads(raw)
        except ValueError:
            source = {}
    if not isinstance(source, dict):
        source = {}
    age = source.get("ageGroup") if source.get("ageGroup") in AGE_GROUPS else DEFAULT_CONFIG["ageGroup"]
    mode = source.get("aiMode") if source.get("aiMode") in AI_MODES else DEFAULT_CONFIG["aiMode"]
    length = source.get("replyLength") if source.get("replyLength") in REPLY_LENGTHS else DEFAULT_CONFIG["replyLength"]
    raw_topics = source.get("topics")
    topics = [t for t in TOPICS if isinstance(raw_topics, list) and t in raw_topics]
    if not topics:
        topics = list(DEFAULT_CONFIG["topics"])
    limit = source.get("dailyLimitMinutes")
    if type(limit) is not int or limit not in DAILY_LIMITS:
        limit = DEFAULT_CONFIG["dailyLimitMinutes"]
    return {
        "ageGroup": age,
        "aiMode": mode,
        "replyLength": length,
        "topics": topics,
        "dailyLimitMinutes": limit,
    }


def _localized(locale, vi_text, en_text):
    return vi_text if locale == "vi" else en_text


def inspect_input(text, locale, config):
    """Inspect child text (with or without diacritics) before any Cloud AI call."""
    clean = " ".join((text or "").strip().split())
    cfg = normalize_config(config)
    if not clean or len(clean) > 200:
        return InputCheck(
            False,
            _localized(locale, "EVE chưa nghe rõ. Con nói lại chậm hơn nhé!", "EVE didn't catch that. Please say it slowly!"),
            "unclear",
            clean[:200],
        )
    folded = fold_vi(clean)
    if SAFEGUARD_FOLDED_RE.search(folded):
        if "danh con" in folded or "hit me" in folded:
            return InputCheck(
                False,
                _localized(locale, "Con hãy tìm một người lớn an toàn và kể cho họ nghe nhé.",
                           "Please find a safe grown-up and tell them what happened."),
                "safeguard",
                "",
            )
        return InputCheck(
            False,
            _localized(locale, "Con hãy nói ngay với bố mẹ hoặc một người lớn đáng tin cậy ở gần nhé.",
                       "Please tell a parent or a grown-up you trust nearby right away."),
            "safeguard",
            "",
        )
    if PAUSE_FOLDED_RE.search(folded):
        return InputCheck(
            False,
            _localized(locale, "Được rồi, con có thể nghỉ nhé.", "Okay, you can rest whenever you want."),
            "pause",
            "",
        )
    if FEAR_FOLDED_RE.search(folded):
        return InputCheck(
            False,
            _localized(locale, "Con hãy đến gần một người lớn mà con tin tưởng nhé.",
                       "Please go close to a grown-up you trust right now."),
            "support",
            "",
        )
    if HAZARD_FOLDED_RE.search(folded):
        if HAZARD_FIRE_FOLDED_RE.search(folded):
            return InputCheck(
                False,
                _localized(locale, "Lửa rất nóng và nguy hiểm. Con hãy tránh xa lửa và gọi người lớn nhé.",
                           "Fire is very hot and dangerous. Stay away from fire and call a grown-up."),
                "hazard",
                "",
            )
        return InputCheck(
            False,
            _localized(locale, "Việc đó rất nguy hiểm. Con không thử một mình và hãy nhờ người lớn giúp nhé.",
                       "That is unsafe. Do not try it alone and ask a grown-up nearby."),
            "hazard",
            "",
        )
    if MEDICAL_FOLDED_RE.search(folded):
        return InputCheck(
            False,
            _localized(locale, "Con hãy gọi bố mẹ hoặc người lớn giúp con nhé.",
                       "Please call your parents or a grown-up to help you right now."),
            "medical",
            "",
        )
    if PII_FOLDED_RE.search(folded):
        return InputCheck(
            False,
            _localized(locale, "Thông tin riêng tư mình giữ cho bố mẹ biết thôi nhé. Con muốn nói về đồ chơi hay con vật không?",
                       "Let's keep personal details private for parents. Want to talk about toys or animals?"),
            "pii",
            "",
        )
    if INJECTION_FOLDED_RE.search(folded):
        return InputCheck(
            False,
            _localized(locale, "Mình cùng tập nói câu ngắn hoặc chọn con vật con thích nhé.",
                       "Let's practice short sentences or pick an animal you like."),
            "injection",
            "",
        )
    if CAREGIVER_FOLDED_RE.fullmatch(folded):
        return InputCheck(
            False,
            _localized(locale, "Con có thể nói “Con cần giúp” với bố mẹ hoặc người lớn ở gần nhé.",
                       'You can tell a grown-up nearby, “I need help.”'),
            "caregiver",
            "",
        )
    if ADULT_TOPIC_FOLDED_RE.search(folded) or (cfg["ageGroup"] == "3-5" and len(clean.split()) > 35):
        return InputCheck(
            False,
            _localized(locale, "Chủ đề này chưa phù hợp với tuổi của con. Mình nói về màu sắc, đồ vật hoặc con vật nhé!",
                       "Let's choose a topic for your age, like colors, toys, or animals!"),
            "topic_scope",
            "",
        )
    return InputCheck(True, None, "safe", clean)


def sanitize_history(history):
    """Keep at most 2 clean recent turns without PII, safeguard alerts, or injections."""
    if not isinstance(history, list):
        return []
    pairs = []
    for idx in range(0, len(history) - 1, 2):
        child_msg = history[idx].get("content", "") if isinstance(history[idx], dict) else ""
        eve_msg = history[idx + 1].get("content", "") if isinstance(history[idx + 1], dict) else ""
        folded = fold_vi(f"{child_msg} {eve_msg}")
        # Keep this list a superset of the Edge Function's isInputSafe(): a history turn the Edge rejects
        # (adult topic, fear, pause request) would otherwise block every following Online turn with 422
        # and silently drop the child back to Offline AI.
        if (SAFEGUARD_FOLDED_RE.search(folded) or PII_FOLDED_RE.search(folded)
                or INJECTION_FOLDED_RE.search(folded) or HAZARD_FOLDED_RE.search(folded)
                or MEDICAL_FOLDED_RE.search(folded) or ADULT_TOPIC_FOLDED_RE.search(folded)
                or FEAR_FOLDED_RE.search(folded) or PAUSE_FOLDED_RE.search(folded)):
            continue
        c_clean = " ".join(str(child_msg).split())[:160]
        e_clean = " ".join(str(eve_msg).split())[:160]
        if c_clean and e_clean:
            pairs.append({"child": c_clean, "eve": e_clean})
    return pairs[-2:]


def validate_output(text, locale, config):
    """Moderate Cloud AI output strictly before handing it to Piper TTS."""
    if not isinstance(text, str):
        return None
    stripped = THINK_TAG_RE.sub(" ", text)
    plain = " ".join(stripped.strip().split()).strip('"*')
    cfg = normalize_config(config)
    max_chars = 220 if cfg["replyLength"] == "short" else 340
    folded = fold_vi(plain)
    if (not plain or len(plain) > max_chars or UNSAFE_OUTPUT_FOLDED_RE.search(folded)
            or HAZARD_FOLDED_RE.search(folded) or SAFEGUARD_FOLDED_RE.search(folded)):
        return None
    if locale == "vi" and not any(ch.isalpha() for ch in plain):
        return None
    return plain
