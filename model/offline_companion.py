"""Rich, lightweight, deterministic offline AI companion for children (3-10 years old).

Runs in <10 ms with near-zero RAM on 4 GB Android devices and requires no internet or LLM server.
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from pathlib import Path

from .language_partner import reply_to
from .knowledge import retrieve

PRIVATE = re.compile(
    r"\d|@|https?://|\b(?:địa chỉ|tên thật|số điện thoại|password|address|phone)\b",
    re.IGNORECASE,
)

VI_ALPHABET = [
    ("A", "quả táo"), ("Ă", "mặt trăng"), ("Â", "cái cân"), ("B", "quả bóng"),
    ("C", "con cá"), ("D", "con dê"), ("Đ", "đôi dép"), ("E", "em bé"),
    ("Ê", "con ếch"), ("G", "con gà"), ("H", "bông hoa"), ("I", "con khỉ"),
    ("K", "cây kem"), ("L", "chiếc lá"), ("M", "con mèo"), ("N", "cái nón"),
    ("O", "con ong"), ("Ô", "cái ô"), ("Ơ", "quả bơ"), ("P", "đèn pin"),
    ("Q", "hộp quà"), ("R", "con rùa"), ("S", "ngôi sao"), ("T", "quả táo"),
    ("U", "cái mũ"), ("Ư", "con sư tử"), ("V", "con voi"), ("X", "xe đạp"),
    ("Y", "yêu thương"),
]

EN_ALPHABET = [
    ("A", "apple"), ("B", "ball"), ("C", "cat"), ("D", "dog"), ("E", "elephant"),
    ("F", "fish"), ("G", "giraffe"), ("H", "hat"), ("I", "ice cream"), ("J", "juice"),
    ("K", "kite"), ("L", "lion"), ("M", "milk"), ("N", "nest"), ("O", "orange"),
    ("P", "panda"), ("Q", "queen"), ("R", "rabbit"), ("S", "sun"), ("T", "tiger"),
    ("U", "umbrella"), ("V", "violin"), ("W", "water"), ("X", "xylophone"),
    ("Y", "yellow"), ("Z", "zebra"),
]

ANIMALS = {
    "cho": ("con chó", "dog", "gâu gâu", "woof woof", "rất trung thành và thích chạy nhảy"),
    "dog": ("con chó", "dog", "gâu gâu", "woof woof", "loyal and loves to run"),
    "meo": ("con mèo", "cat", "meo meo", "meow", "có bộ lông mềm mượt và thích ngủ nắng"),
    "cat": ("con mèo", "cat", "meo meo", "meow", "soft and loves sunny naps"),
    "ga": ("con gà", "chicken", "ò ó o", "cluck cluck", "hay gọi mọi người dậy sớm mỗi sáng"),
    "chicken": ("con gà", "chicken", "ò ó o", "cluck cluck", "wakes up early in the morning"),
    "vit": ("con vịt", "duck", "cạp cạp", "quack quack", "bơi rất giỏi dưới nước"),
    "duck": ("con vịt", "duck", "cạp cạp", "quack quack", "loves swimming in the pond"),
    "bo": ("con bò sữa", "cow", "ùm bò", "moo", "cho chúng mình sữa thơm ngon"),
    "cow": ("con bò sữa", "cow", "ùm bò", "moo", "gives us yummy milk"),
    "heo": ("con heo", "pig", "ủn ỉn", "oink oink", "có chiếc mũi tròn rất dễ thương"),
    "lon": ("con lợn", "pig", "ủn ỉn", "oink oink", "có chiếc mũi tròn rất dễ thương"),
    "pig": ("con heo", "pig", "ủn ỉn", "oink oink", "has a cute round nose"),
    "voi": ("con voi", "elephant", "huýt dài bằng vòi", "trumpet", "có chiếc vòi dài để uống nước"),
    "elephant": ("con voi", "elephant", "huýt dài bằng vòi", "trumpet", "uses its long trunk to drink"),
    "su tu": ("sư tử", "lion", "gầm gừ rất oai", "roar", "có bờm vàng rực như ông mặt trời"),
    "lion": ("sư tử", "lion", "gầm gừ rất oai", "roar", "has a big golden mane"),
    "ho": ("con hổ", "tiger", "gầm vang", "roar", "có bộ lông vằn cam đen rất đẹp"),
    "tiger": ("con hổ", "tiger", "gầm vang", "roar", "has bright orange and black stripes"),
    "khi": ("con khỉ", "monkey", "khẹc khẹc", "ooh ooh ah ah", "leo cây rất giỏi và thích ăn chuối"),
    "monkey": ("con khỉ", "monkey", "khẹc khẹc", "ooh ooh ah ah", "climbs trees and loves bananas"),
    "tho": ("con thỏ", "rabbit", "nhảy lóc cóc", "hop hop", "có đôi tai dài và thích ăn cà rốt"),
    "rabbit": ("con thỏ", "rabbit", "nhảy lóc cóc", "hop hop", "has long ears and loves carrots"),
    "ca heo": ("cá heo", "dolphin", "kêu chíp chíp vui tai", "click and whistle", "rất thông minh và thích nhảy sóng"),
    "dolphin": ("cá heo", "dolphin", "kêu chíp chíp vui tai", "click and whistle", "is smart and loves jumping waves"),
    "ca": ("con cá", "fish", "bơi tung tăng", "splash", "bơi rất giỏi trong nước"),
    "fish": ("con cá", "fish", "bơi tung tăng", "splash", "swims smoothly in the water"),
    "chim": ("con chim", "bird", "chíp chíp", "tweet tweet", "có đôi cánh để bay trên bầu trời"),
    "bird": ("con chim", "bird", "chíp chíp", "tweet tweet", "flies high in the sky"),
    "ech": ("con ếch", "frog", "ộp ộp", "ribbit", "nhảy xa rất giỏi trên lá sen"),
    "frog": ("con ếch", "frog", "ộp ộp", "ribbit", "hops high on lily pads"),
    "ong": ("con ong", "bee", "vo ve", "buzz", "chăm chỉ hút mật hoa"),
    "bee": ("con ong", "bee", "vo ve", "buzz", "makes sweet honey"),
    "buom": ("con bướm", "butterfly", "bay nhẹ nhàng", "flutter", "có đôi cánh nhiều màu rực rỡ"),
    "butterfly": ("con bướm", "butterfly", "bay nhẹ nhàng", "flutter", "has colorful wings"),
    "khung long": ("khủng long", "dinosaur", "gầm rầm rầm", "roar", "sống từ rất lâu và có nhiều loài to lớn"),
    "dinosaur": ("khủng long", "dinosaur", "gầm rầm rầm", "roar", "lived a long time ago"),
    "rua": ("con rùa", "turtle", "bò chậm rãi", "slow walk", "có chiếc mai cứng như ngôi nhà nhỏ"),
    "turtle": ("con rùa", "turtle", "bò chậm rãi", "slow walk", "carries a cozy shell"),
    "gau truc": ("gấu trúc", "panda", "gầm nhẹ dễ thương", "munch", "có lông trắng đen và rất thích ăn tre"),
    "panda": ("gấu trúc", "panda", "gầm nhẹ dễ thương", "munch", "is black and white and loves bamboo"),
    "gau": ("con gấu", "bear", "gừ gừ", "growl", "to lớn và thích mật ong"),
    "bear": ("con gấu", "bear", "gừ gừ", "growl", "is big and loves honey"),
    "ngua": ("con ngựa", "horse", "hí vang", "neigh", "chạy rất nhanh trên đồng cỏ"),
    "horse": ("con ngựa", "horse", "hí vang", "neigh", "runs super fast"),
    "cuu": ("con cừu", "sheep", "be be", "baa", "có bộ lông trắng xốp như đám mây"),
    "sheep": ("con cừu", "sheep", "be be", "baa", "has fluffy white wool"),
    "huou cao co": ("hươu cao cổ", "giraffe", "ăn lá trên cành cao", "munch", "có chiếc cổ siêu dài"),
    "giraffe": ("hươu cao cổ", "giraffe", "ăn lá trên cành cao", "munch", "has a super long neck"),
}

COLORS = {
    "do": ("màu đỏ", "red", "quả táo và trái dâu", "apples and strawberries"),
    "red": ("màu đỏ", "red", "quả táo và trái dâu", "apples and strawberries"),
    "cam": ("màu cam", "orange", "quả cam và củ cà rốt", "oranges and carrots"),
    "orange": ("màu cam", "orange", "quả cam và củ cà rốt", "oranges and carrots"),
    "vang": ("màu vàng", "yellow", "ông mặt trời và quả chuối", "the sun and bananas"),
    "yellow": ("màu vàng", "yellow", "ông mặt trời và quả chuối", "the sun and bananas"),
    "xanh la": ("màu xanh lá", "green", "chiếc lá cây và bãi cỏ", "leaves and grass"),
    "green": ("màu xanh lá", "green", "chiếc lá cây và bãi cỏ", "leaves and grass"),
    "xanh duong": ("màu xanh dương", "blue", "bầu trời và nước biển", "the sky and the ocean"),
    "blue": ("màu xanh dương", "blue", "bầu trời và nước biển", "the sky and the ocean"),
    "tim": ("màu tím", "purple", "chùm nho và bông hoa oải hương", "grapes and lavender"),
    "purple": ("màu tím", "purple", "chùm nho và bông hoa oải hương", "grapes and lavender"),
    "hong": ("màu hồng", "pink", "bông hoa sen và kẹo bông", "lotus flowers and cotton candy"),
    "pink": ("màu hồng", "pink", "bông hoa sen và kẹo bông", "lotus flowers and cotton candy"),
    "trang": ("màu trắng", "white", "đám mây và ly sữa", "clouds and milk"),
    "white": ("màu trắng", "white", "đám mây và ly sữa", "clouds and milk"),
    "den": ("màu đen", "black", "bầu trời đêm và mắt gấu trúc", "the night sky and panda eyes"),
    "black": ("màu đen", "black", "bầu trời đêm và mắt gấu trúc", "the night sky and panda eyes"),
    "nau": ("màu nâu", "brown", "thân cây và chú gấu bông", "tree trunks and teddy bears"),
    "brown": ("màu nâu", "brown", "thân cây và chú gấu bông", "tree trunks and teddy bears"),
}

RIDDLES_VI = [
    ("Con gì kêu 'meo meo', thích bắt chuột và có ria mép?", ("meo", "con meo"), "con mèo"),
    ("Quả gì vỏ màu vàng, cong cong như mặt trăng, bạn khỉ rất thích ăn?", ("chuoi", "qua chuoi"), "quả chuối"),
    ("Con gì có cái vòi thật dài và đôi tai to như chiếc quạt?", ("voi", "con voi"), "con voi"),
    ("Con gì sáng sớm gáy 'ò ó o' gọi mọi người thức dậy?", ("ga", "con ga", "ga trong"), "con gà trống"),
    ("Cái gì trên bầu trời, tròn xoe, tỏa nắng ấm màu vàng?", ("mat troi", "ong mat troi"), "ông mặt trời"),
    ("Con gì sống dưới nước, không có chân nhưng bơi rất giỏi?", ("ca", "con ca"), "con cá"),
]

RIDDLES_EN = [
    ("Which animal says 'meow' and loves naps?", ("cat", "kitty"), "a cat"),
    ("Which yellow fruit is curved like a smile and monkeys love it?", ("banana",), "a banana"),
    ("Which big animal has a very long trunk and big ears?", ("elephant",), "an elephant"),
    ("What shines bright and yellow in the sky during the day?", ("sun", "the sun"), "the sun"),
    ("Which animal lives in water and swims with fins?", ("fish",), "a fish"),
]


def _load_aac_cards():
    path = Path(os.getenv("EVE_CONTENT_PATH") or Path(__file__).resolve().parents[1] / "frontend" / "src" / "content.json")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data.get("cards", [])
    except (OSError, ValueError):
        return []


AAC_CARDS = _load_aac_cards()


def _fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def _last_eve(history) -> str:
    for item in reversed(history or []):
        if item.get("role") == "assistant" and isinstance(item.get("content"), str):
            return item["content"]
    return ""


def _solve_math(folded: str, vi: bool) -> str | None:
    expr = re.search(
        r"\b(\d{1,3})\s*(\+|cong|plus|-|tru|minus|x|\*|nhan|times)\s*(\d{1,3})\b",
        folded,
    )
    if not expr:
        return None
    a, op, b = int(expr.group(1)), expr.group(2), int(expr.group(3))
    if op in ("+", "cong", "plus"):
        ans, sym = a + b, "+"
    elif op in ("-", "tru", "minus"):
        ans, sym = a - b, "-"
    else:
        ans, sym = a * b, "×"
    if vi:
        return f"{a} {sym} {b} bằng {ans} đó con! Con giỏi toán quá, thử thêm một phép tính nữa không?"
    return f"{a} {sym} {b} equals {ans}! You're great at math. Want to try another one?"


def _handle_riddle_followup(folded: str, last_eve: str, vi: bool) -> str | None:
    riddles = RIDDLES_VI if vi else RIDDLES_EN
    for question, answers, display in riddles:
        if question in last_eve:
            if any(re.search(rf"\b{re.escape(ans)}\b", folded) for ans in answers):
                return (f"Chính xác rồi! Đáp án là {display}! Con thông minh quá, chơi thêm một câu đố nữa nhé?"
                        if vi else f"That's right! It's {display}! You're so smart. Want another riddle?")
            if re.search(r"\b(chiu|khong biet|bo tay|dap an|give up|dont know|don't know|answer)\b", folded):
                return (f"Đáp án là {display} đó con! Câu này hơi khó một chút, con muốn thử câu đố khác không?"
                        if vi else f"The answer is {display}! Want to try another riddle?")
            return (f"Gần đúng rồi đó! Đáp án là {display} nha con. Con muốn nghe thêm một câu đố vui khác không?"
                    if vi else f"Nice try! The answer is {display}. Would you like another riddle?")
    return None


def _handle_story_followup(folded: str, last_eve: str, vi: bool) -> str | None:
    if vi and "thỏ trắng" in last_eve and ("công viên" in last_eve or "đi biển" in last_eve):
        if re.search(r"\b(cong vien|xich du|truot)\b", folded):
            return "Thỏ trắng nhảy tới công viên chơi cầu trượt cùng bạn sóc nâu, cả hai cười khúc khích rất vui! Con muốn hai bạn đi ăn kem hay về nhà nghỉ?"
        if re.search(r"\b(bien|cat|song)\b", folded):
            return "Thỏ trắng ra biển xây lâu đài cát thật to và nhặt được một vỏ ốc màu hồng lấp lánh! Con muốn thỏ trắng tặng vỏ ốc cho mẹ hay giữ làm kỷ niệm?"
    if not vi and "white bunny" in last_eve and ("park" in last_eve or "beach" in last_eve):
        if "park" in folded:
            return "The bunny hopped to the park and played on the slide with a friendly squirrel! Should they get a snack or head home next?"
        if "beach" in folded:
            return "The bunny went to the beach, built a big sandcastle, and found a shiny pink shell! Should the bunny gift it to Mom or keep it?"
    return None


def _handle_translation(folded: str, vi: bool) -> str | None:
    if not re.search(r"\b(tieng anh|tieng viet|in english|in vietnamese|nghia la gi|la gi)\b", folded):
        return None
    for card in AAC_CARDS:
        vi_word = _fold(card.get("vi", ""))
        en_word = _fold(card.get("en", ""))
        if vi_word and re.search(rf"\b{re.escape(vi_word)}\b", folded):
            return (f"Từ '{card['vi']}' trong tiếng Anh là '{card['en']}' đó con! Con thử đọc '{card['en']}' cùng EVE nhé."
                    if vi else f"'{card['vi']}' in English is '{card['en']}'! Can you say '{card['en']}'?")
        if en_word and re.search(rf"\b{re.escape(en_word)}\b", folded):
            return (f"Từ '{card['en']}' trong tiếng Việt là '{card['vi']}' đó con! Con đọc giỏi lắm."
                    if vi else f"'{card['en']}' in Vietnamese is '{card['vi']}'! Great job asking.")
    for key, (vi_name, en_name, _, _, _) in ANIMALS.items():
        if re.search(rf"\b{re.escape(key)}\b", folded):
            return (f"'{vi_name.capitalize()}' tiếng Anh là '{en_name}' đó con! Con thử đọc '{en_name}' nhé."
                    if vi else f"'{vi_name}' in English is '{en_name}'! Can you say '{en_name}'?")
    return None


def _next_vocab_reply(history, vi: bool) -> str:
    spoken = " ".join(item.get("content", "") for item in (history or []) if item.get("role") == "assistant")
    candidates = [c for c in AAC_CARDS if c.get("vi") and c.get("en") and c["vi"] not in spoken]
    chosen = (candidates or AAC_CARDS)[:3]
    if not chosen:
        return ("Hôm nay mình cùng tập 3 từ mới nhé: 'Quả táo' (apple), 'Uống sữa' (milk) và 'Cảm ơn' (thank you). Con muốn đọc từ nào trước?"
                if vi else "Let's practice 3 words: 'Apple', 'Milk', and 'Thank you'. Which one first?")
    if vi:
        items = ", ".join(f"'{c['vi']}' ({c['en']})" for c in chosen)
        return f"Hay lắm! Mình cùng tập 3 từ này nhé: {items}. Con muốn thử đọc từ nào trước?"
    items = ", ".join(f"'{c['en']}' ({c['vi']})" for c in chosen)
    return f"Great idea! Let's practice these 3 words: {items}. Which word would you like to try first?"


def _handle_alphabet(cleaned: str, folded: str, last_eve: str, vi: bool) -> str | None:
    alphabet = VI_ALPHABET if vi else EN_ALPHABET
    if re.search(r"\b(bang chu cai|hoc chu|chu cai|danh van|alphabet|abc|letters?)\b", folded):
        if vi:
            return "Tuyệt lắm! Bảng chữ cái tiếng Việt có 29 chữ. Mình bắt đầu từ 5 chữ đầu nhé: A (quả táo), Ă (mặt trăng), Â (cái cân), B (quả bóng), C (con cá). Con muốn tập chữ nào?"
        return "Awesome! Let's start the alphabet: A for apple, B for ball, C for cat, D for dog. Which letter do you want to try?"

    # Check if child picked a specific letter (including Vietnamese accented letters Ă, Â, Đ, Ê, Ô, Ơ, Ư)
    letter_match = re.search(r"(?:^|\b)(?:chữ|chu|letter)\s+([a-zA-ZăĂâÂđĐêÊôÔơƠưƯ])\b", cleaned, re.IGNORECASE)
    if not letter_match and ("chữ" in last_eve.lower() or "letter" in last_eve.lower()):
        single = re.fullmatch(r"([a-zA-ZăĂâÂđĐêÊôÔơƠưƯ])", cleaned.strip())
        if single:
            letter_match = single

    if letter_match:
        picked = letter_match.group(1).upper()
        for idx, (letter, sample) in enumerate(alphabet):
            if letter == picked:
                nxt = alphabet[(idx + 1) % len(alphabet)][0]
                if vi:
                    return f"Chữ {letter} giỏi lắm! Ví dụ có từ '{sample}'. Con đọc to chữ {letter} nhé, rồi nói 'chữ {nxt}' để học tiếp!"
                return f"Great choice, letter {letter} is for {sample}! Say {letter} out loud, then say 'letter {nxt}' for the next one!"

    # Advance to next letter if child says "tiếp" right after a letter turn
    if re.search(r"\b(tiep|chu tiep|tiep theo|next)\b", folded):
        prev_letter = re.search(r"(?:Chữ|letter)\s+([A-ZĂÂĐÊÔƠƯ])\b", last_eve)
        if prev_letter:
            current = prev_letter.group(1)
            for idx, (letter, _) in enumerate(alphabet):
                if letter == current:
                    nxt_letter, nxt_sample = alphabet[(idx + 1) % len(alphabet)]
                    if vi:
                        return f"Tiếp theo là chữ {nxt_letter}, ví dụ '{nxt_sample}'! Con đọc to chữ {nxt_letter} cùng EVE nhé."
                    return f"Next is letter {nxt_letter}, like {nxt_sample}! Can you say {nxt_letter}?"
    return None


def product_knowledge_reply(text: str, locale: str) -> str | None:
    """Managed local product knowledge for EVE (Milestone D).

    Answers direct questions about EVE's name, purpose, and offline capabilities
    deterministically before generic intent matching or fallbacks.
    """
    cleaned = unicodedata.normalize("NFC", " ".join(text.strip().split()))
    folded = _fold(cleaned)
    vi = locale == "vi"

    # App name questions ("Ứng dụng này tên gì?", "App này tên gì?", "What is this app called?")
    if re.search(
        r"(?:\b(ung dung|app|phan mem|chuong trinh)\b.*\b(ten gi|ten la gi|goi la gi|la gi)\b"
        r"|\b(ten ung dung|ten app|ten phan mem)\b"
        r"|\b(what is this app|what's this app|name of this app|app called|what app is this)\b)",
        folded,
    ):
        return (
            "Ứng dụng này tên là EVE. EVE giúp con giao tiếp, học từ mới và luyện nói mỗi ngày."
            if vi else
            "This app is called EVE. EVE helps you communicate, learn new words, and practice speaking every day."
        )

    # Capabilities ("EVE có thể làm gì?", "Ứng dụng này làm được gì?", "What can EVE do?")
    if re.search(
        r"(?:\b(eve|ung dung|app)\b.*\b(lam gi|lam duoc gi|giup gi|co the lam gi|dung de lam gi)\b"
        r"|\b(what can eve do|what does eve do|how can eve help|what can this app do)\b)",
        folded,
    ):
        return (
            "EVE có thể giúp con giao tiếp bằng thẻ AAC, học từ vựng, tập mẫu câu và luyện nói."
            if vi else
            "EVE can help you communicate with AAC cards, learn vocabulary, practice sentence patterns, and speak."
        )

    # Offline capabilities ("EVE có dùng khi mất mạng không?", "Does EVE work offline?")
    if re.search(
        r"(?:\b(eve|ung dung|app)\b.*\b(ngoai tuyen|offline|mat mang|khong co mang)\b"
        r"|\b(does eve work offline|work without internet)\b)",
        folded,
    ):
        return (
            "Có! Bảng giao tiếp AAC, giọng đọc cục bộ và các bài học của EVE vẫn dùng được ngay cả khi không có mạng."
            if vi else
            "Yes! EVE's AAC board, local voice, and daily lessons still work even without internet."
        )

    # Direct identity ("EVE là ai?", "Bạn là ai?", "Bạn tên gì?", "Who are you?")
    if re.search(
        r"\b(eve la ai|ban la ai|ban ten gi|ban ten la gi|ten ban la gi|ten gi|ten la gi|who are you|what is your name|your name)\b",
        folded,
    ):
        return (
            "Mình là EVE, trợ lý giao tiếp và học ngôn ngữ giúp con tập nói mỗi ngày."
            if vi else
            "I am EVE, your communication and language companion for practicing words and speaking every day."
        )

    return None


def offline_reply(text: str, locale: str, history=None, memories=None, preference_fn=None) -> str:
    cleaned = unicodedata.normalize("NFC", " ".join(text.strip().split()))
    folded = _fold(cleaned)
    vi = locale == "vi"
    last_eve = _last_eve(history)

    # 0. Managed Local Product Knowledge (prevents irrelevant fallbacks on EVE questions)
    product_ans = product_knowledge_reply(cleaned, locale)
    if product_ans:
        return product_ans

    # 1. Active riddle or story follow-up
    explicit_request = re.search(r"\b(?:muon|thich|want|like)\b", folded)
    riddle_answer = None if explicit_request else _handle_riddle_followup(folded, last_eve, vi)
    if riddle_answer:
        return riddle_answer
    story_next = None if explicit_request else _handle_story_followup(folded, last_eve, vi)
    if story_next:
        return story_next

    knowledge = retrieve(cleaned, locale)
    if knowledge:
        return knowledge.text

    # 2. Memory recall & preference saving
    if re.search(r"\b(nho|thich gi|so thich|what do i like|remember what i like)\b", folded):
        if memories:
            joined = ", ".join(memories[:4])
            return (f"EVE nhớ con thích {joined} đó! Hôm nay con muốn nói thêm về điều nào?"
                    if vi else f"I remember you like {joined}! Which one would you like to talk about today?")
        return ("EVE chưa nhớ sở thích nào của con. Con nói 'Con thích...' để EVE ghi nhớ nhé!"
                if vi else "I don't have a favorite saved yet. Tell me 'I like...' so I can remember!")

    pref = preference_fn(cleaned) if preference_fn else None
    if pref:
        return (f"Ồ, con thích {pref} à! Nghe thú vị quá, con thích điểm nào nhất ở {pref}?"
                if vi else f"Oh, you like {pref}! That sounds fun. What do you like most about {pref}?")

    # 3. Simple math solver
    math_reply = _solve_math(folded, vi)
    if math_reply:
        return math_reply

    # 4. Bilingual translation from 50 AAC cards & animals
    if re.search(r"\b(?:hoc|luyen|tap) (?:noi )?tieng anh\b", folded):
        return _next_vocab_reply(history, vi)
    if re.search(r"\b(?:khong hieu|chua hieu|don't understand|do not understand)\b", folded):
        return ("Con muốn EVE giải thích lại phần nào?" if vi else "Which part would you like me to explain again?")
    if re.search(r"\b(?:noi chuyen|tam su|tro chuyen) voi\b", folded):
        return ("Con muốn nói gì với người thân của mình?" if vi else "What would you like to tell them?")
    translation = _handle_translation(folded, vi)
    if translation:
        return translation

    # 5. Alphabet & letter-by-letter practice
    alpha = _handle_alphabet(cleaned, folded, last_eve, vi)
    if alpha:
        return alpha

    # 6. Vocabulary practice from 50 AAC cards
    if re.search(r"\b(tu moi|luyen tu|hoc tu|luyen noi|tap noi|new words?|vocabulary|practice words?)\b", folded):
        return _next_vocab_reply(history, vi)

    # 7. Riddles
    if re.search(r"\b(do vui|cau do|do con|choi do|riddle)\b", folded):
        riddles = RIDDLES_VI if vi else RIDDLES_EN
        spoken = " ".join(item.get("content", "") for item in (history or []) if item.get("role") == "assistant")
        pick = next((r for r in riddles if r[0] not in spoken), riddles[0])
        return (f"Chơi đố vui nhé! {pick[0]}" if vi else f"Riddle time! {pick[0]}")

    # 8. Counting
    if re.search(r"\b(dem so|hoc so|so dem|toan|1 2 3|count|numbers?|math)\b", folded):
        return ("Mình cùng đếm nhé: 1, 2, 3, 4, 5! Con đếm tiếp 6, 7, 8, 9, 10 hoặc hỏi EVE một phép cộng như '2 + 3' nhé!"
                if vi else "Let's count: 1, 2, 3, 4, 5! Can you count to 10, or ask me a math question like '2 + 3'?")

    # 9. Specific animals (longer multi-word keys first)
    for key in sorted(ANIMALS, key=len, reverse=True):
        vi_name, en_name, vi_sound, en_sound, fact = ANIMALS[key]
        term = key
        search_text = folded
        if vi and not cleaned.isascii() and key != en_name:
            term = vi_name.removeprefix("con ")
            search_text = cleaned.casefold()
        if re.search(rf"\b{re.escape(term)}\b", search_text):
            if vi:
                return f"{vi_name.capitalize()} ({en_name}) kêu {vi_sound} và {fact} đó con! Con thích nghe về con vật nào nữa không?"
            return f"A {en_name} says {en_sound} and {fact}! Would you like to talk about another animal?"
    if re.search(r"\b(con vat|dong vat|animals?)\b", folded):
        return ("EVE biết nhiều bạn động vật lắm: chó, mèo, voi, sư tử, khủng long, cá heo… Con muốn nghe về bạn nào?"
                if vi else "I know lots of animals: dog, cat, elephant, lion, dinosaur, dolphin… Which one do you like?")

    # 10. Specific colors
    for key in sorted(COLORS, key=len, reverse=True):
        if re.search(rf"\b(?:mau\s+)?{re.escape(key)}\b", folded) and (
            "mau" in folded or "color" in folded or "colour" in folded or len(folded.split()) <= 3
        ):
            vi_color, en_color, vi_ex, en_ex = COLORS[key]
            if vi:
                return f"{vi_color.capitalize()} ({en_color}) rất đẹp, giống như {vi_ex} vậy! Xung quanh con có đồ vật nào {vi_color} không?"
            return f"{en_color.capitalize()} is lovely, just like {en_ex}! Can you spot something {en_color} near you?"
    if re.search(r"\b(mau sac|hoc mau|colors?|colours?)\b", folded):
        return ("Màu sắc vui lắm! Có màu đỏ như quả táo, màu vàng như mặt trời, màu xanh như bầu trời. Con thích màu nào nhất?"
                if vi else "Colors are fun! Red like an apple, yellow like the sun, blue like the sky. Which color do you like best?")

    # 11. Interactive stories
    if re.search(r"\b(ke chuyen|doc truyen|cau chuyen|story|stories)\b", folded):
        return ("Ngày xưa có bạn thỏ trắng rất thích ăn cà rốt và hay giúp đỡ bạn bè. Con muốn thỏ trắng đi chơi công viên hay đi biển tiếp theo?"
                if vi else "Once upon a time, a little white bunny loved carrots and helping friends. Should the bunny visit the park or the beach next?")

    # 12. Creative & everyday topics
    if re.search(r"\b(ve tranh|to mau|ve|hat|bai hat|am nhac|draw|paint|sing|song|music)\b", folded):
        return ("Ý tưởng hay quá! Con muốn vẽ hoặc hát về chủ đề gì nào, ví dụ ông mặt trời, ngôi nhà hay cầu vồng?"
                if vi else "That sounds fun! What would you like to draw or sing about—maybe the sun, a house, or a rainbow?")
    if re.search(r"\b(thoi tiet|troi mua|troi nang|cau vong|weather|rain|sunny|rainbow)\b", folded):
        return ("Hôm nay trời chỗ con nắng hay mưa thế? Trời nắng mình đi chơi, trời mưa mình ở nhà đọc sách nhé!"
                if vi else "Is it sunny or rainy where you are today? Sunny days are great for outside, rainy days are cozy for stories!")
    if re.search(r"\b(di hoc|truong|co giao|thay giao|ban be|school|teacher|friends?)\b", folded):
        return ("Ở trường có nhiều điều vui lắm. Hôm nay con thích hoạt động nào nhất ở lớp?"
                if vi else "School has lots of fun moments. What is your favorite thing to do there?")
    if re.search(r"\b(me|bo|ba|ong|ba noi|ba ngoai|gia dinh|mom|dad|family)\b", folded):
        return ("Gia đình luôn yêu thương con. Con muốn kể cho EVE nghe về người thân của con không?"
                if vi else "Family loves you very much. Would you like to tell me something about them?")
    if re.search(r"\b(ban la ai|ten gi|ten la gi|who are you|your name)\b", folded):
        return ("Mình là EVE, người bạn nhỏ cùng con tập nói, học chữ và trò chuyện mỗi ngày! Hôm nay con muốn làm gì cùng EVE?"
                if vi else "I am EVE, your friendly companion for practicing words, letters, and chatting! What would you like to do today?")
    if re.search(r"\b(cam on|thank you|thanks)\b", folded):
        return ("Không có gì đâu con! Con giỏi lắm, mình nói chuyện tiếp nhé."
                if vi else "You're very welcome! You're doing great. What shall we talk about next?")
    if re.search(r"\b(xin loi|sorry)\b", folded):
        return ("Không sao đâu con, EVE luôn ở đây với con mà. Mình tiếp tục nhé!"
                if vi else "That's okay! EVE is right here with you. Let's keep going!")
    if re.search(r"\b(tam biet|bye|goodbye)\b", folded):
        return ("Tạm biệt con nhé! Khi nào muốn trò chuyện con lại gọi EVE nha."
                if vi else "Bye for now! Come talk to EVE anytime you want.")

    # 13. Short contextual confirmation
    if re.search(r"^(co|duoc|da|vang|ok|okay|yes|yeah|sure|u|uh|tiep|next)[.!?\s]*$", folded) and history:
        if "đố vui" in last_eve.lower() or "câu đố" in last_eve.lower() or "riddle" in last_eve.lower():
            riddles = RIDDLES_VI if vi else RIDDLES_EN
            spoken = " ".join(item.get("content", "") for item in (history or []) if item.get("role") == "assistant")
            pick = next((r for r in riddles if r[0] not in spoken), riddles[0])
            return f"Câu đố tiếp theo đây! {pick[0]}" if vi else f"Here's the next riddle! {pick[0]}"
        if "từ" in last_eve.lower() or "word" in last_eve.lower():
            return _next_vocab_reply(history, vi)
        return ("Tuyệt vời! Con nói tiếp đi, EVE đang lắng nghe con đây."
                if vi else "Awesome! Go ahead, EVE is listening to you.")

    # 14. Existing curated intents (greeting, happy, sad, help, play, drink, eat, rest, no)
    curated = reply_to(cleaned, locale)
    if curated.intent != "open":
        return curated.text

    # 15. Open child-led phrasing: "Con muốn X" / "I want X"
    want_vi = re.match(r"^(?:con|em|mình|minh|tớ|to)\s+(?:muốn|muon)\s+(.+?)[\s.!?]*$", cleaned, re.IGNORECASE)
    if vi and want_vi and not PRIVATE.search(want_vi.group(1)):
        goal = want_vi.group(1).strip()
        if len(goal) <= 60:
            return f"Con muốn {goal} à? Con kể thêm cho EVE nghe nhé."
    want_en = re.match(r"^i\s+want(?:\s+to)?\s+(.+?)[\s.!?]*$", cleaned, re.IGNORECASE)
    if not vi and want_en and not PRIVATE.search(want_en.group(1)):
        goal = want_en.group(1).strip()
        if len(goal) <= 60:
            return f"That sounds great! You want to {goal}. Where should we start?"

    # 16. Unclear / noise utterance vs honest neutral unknown fallback (Milestone D: never invent random suggestions!)
    if len(folded) <= 1 or re.fullmatch(r"(a+|o+|u+|uh+|um+|hm+|er+|mm+)[.!?\s]*", folded):
        return (
            "EVE chưa nghe rõ câu nói vừa rồi. Con có thể nói lại chậm hơn hoặc chọn thẻ giao tiếp."
            if vi else
            "EVE didn't hear that clearly. You can say it again slowly or choose an AAC card."
        )

    return (
        "EVE chưa hiểu rõ câu hỏi này. Con có thể nói lại hoặc chọn thẻ giao tiếp."
        if vi else
        "EVE didn't quite understand that question. You can say it again or choose an AAC card."
    )
