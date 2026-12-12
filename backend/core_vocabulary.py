"""Bilingual Core Vocabulary, Essential Communication, and Punctuation for EVE 4.2.

All 50 legacy card IDs in frontend/src/content.json remain completely untouched.
Core Vocabulary cards use distinct IDs (prefixed or functional words not in legacy content.json)
so every legacy test, audio clip, and saved profile stays 100% compatible.
"""

from __future__ import annotations

from typing import Any

# Core Vocabulary groups for clean, low-cognitive-load UI organization
CORE_GROUPS: tuple[dict[str, str], ...] = (
    {"id": "pronouns", "vi": "Xưng hô", "en": "People & Pronouns"},
    {"id": "verbs", "vi": "Hành động", "en": "Core Verbs"},
    {"id": "adjectives", "vi": "Mô tả", "en": "Describing"},
    {"id": "negation_time", "vi": "Thời gian & Mức độ", "en": "Time & Quantity"},
    {"id": "connectors", "vi": "Từ nối", "en": "Connectors"},
    {"id": "questions", "vi": "Từ hỏi", "en": "Questions"},
    {"id": "location_social", "vi": "Vị trí & Giao tiếp", "en": "Places & Social"},
    {"id": "everyday_life", "vi": "Ăn uống & Sinh hoạt", "en": "Food & Daily Care"},
    {"id": "world_play", "vi": "Thế giới & Đồ chơi", "en": "Animals, Play & Places"},
    {"id": "punctuation", "vi": "Dấu câu", "en": "Punctuation"},
)

# High-frequency bilingual Core & Everyday Vocabulary (109 words + 5 punctuation = 114 cards).
# Combined with 50 legacy cards in content.json = 159 unique complete bilingual AAC vocabulary cards (>= 150).
# None of these IDs overlap with the 50 legacy IDs in content.json.
CORE_VOCABULARY: tuple[dict[str, Any], ...] = (
    # Pronouns & people (legacy already has: I, mom, dad, grandma, grandpa, friend, teacher)
    {"id": "core_you", "vi": "Bạn ấy", "en": "You", "category": "people", "kind": "pronoun", "pos": "pronoun", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "person"},
    {"id": "core_we", "vi": "Chúng con", "en": "We", "category": "people", "kind": "pronoun", "pos": "pronoun", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "person"},
    {"id": "core_they", "vi": "Mọi người", "en": "They", "category": "people", "kind": "pronoun", "pos": "pronoun", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "person"},
    {"id": "core_he_she", "vi": "Người đó", "en": "That person", "category": "people", "kind": "pronoun", "pos": "pronoun", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "person"},
    {"id": "core_older_sib", "vi": "Anh chị", "en": "Sibling", "category": "people", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "person"},
    {"id": "core_baby", "vi": "Em bé", "en": "Baby", "category": "people", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "person"},
    {"id": "core_my", "vi": "Của con", "en": "My", "category": "need", "kind": "pronoun", "pos": "possessive", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "possessive"},
    {"id": "core_yours", "vi": "Của bạn", "en": "Your", "category": "need", "kind": "pronoun", "pos": "possessive", "icon": "person", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "possessive"},
    {"id": "core_this", "vi": "Cái này", "en": "This", "category": "need", "kind": "pronoun", "pos": "demonstrative", "icon": "sparkles", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "object"},
    {"id": "core_that", "vi": "Cái kia", "en": "That", "category": "need", "kind": "pronoun", "pos": "demonstrative", "icon": "sparkles", "vocabTier": "core", "coreGroup": "pronouns", "semanticType": "object"},

    # Core Verbs (legacy already has: want, rest, drink, eat, play, sleep, read, draw, walk, listen, wash, sit, stand, open)
    {"id": "core_need", "vi": "Cần", "en": "Need", "category": "need", "kind": "verb", "pos": "verb", "icon": "heart", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "desire_action"},
    {"id": "core_like", "vi": "Thích", "en": "Like", "category": "feeling", "kind": "verb", "pos": "verb", "icon": "heart", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "emotion_verb"},
    {"id": "core_go", "vi": "Đi", "en": "Go", "category": "activity", "kind": "verb", "pos": "verb", "icon": "car", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "motion_action"},
    {"id": "core_come", "vi": "Đến", "en": "Come", "category": "activity", "kind": "verb", "pos": "verb", "icon": "home", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "motion_action"},
    {"id": "core_give", "vi": "Cho", "en": "Give", "category": "need", "kind": "verb", "pos": "verb", "icon": "heart", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "transfer_action"},
    {"id": "core_take", "vi": "Lấy", "en": "Take", "category": "activity", "kind": "verb", "pos": "verb", "icon": "sparkles", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "transfer_action"},
    {"id": "core_look", "vi": "Nhìn", "en": "Look", "category": "activity", "kind": "verb", "pos": "verb", "icon": "sun", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "perception_action"},
    {"id": "core_see", "vi": "Thấy", "en": "See", "category": "activity", "kind": "verb", "pos": "verb", "icon": "sun", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "perception_action"},
    {"id": "core_make", "vi": "Làm", "en": "Do", "category": "activity", "kind": "verb", "pos": "verb", "icon": "sparkles", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "general_action"},
    {"id": "core_say", "vi": "Nói", "en": "Say", "category": "activity", "kind": "verb", "pos": "verb", "icon": "music", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "communication_action"},
    {"id": "core_have", "vi": "Có", "en": "Have", "category": "need", "kind": "verb", "pos": "verb", "icon": "star", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "possession_verb"},
    {"id": "core_close", "vi": "Đóng", "en": "Close", "category": "activity", "kind": "verb", "pos": "verb", "icon": "home", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "object_action"},
    {"id": "core_wait", "vi": "Chờ", "en": "Wait", "category": "need", "kind": "verb", "pos": "verb", "icon": "moon", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "self_action"},
    {"id": "core_finish", "vi": "Xong rồi", "en": "All done", "category": "need", "kind": "verb", "pos": "verb", "icon": "star", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "state_action"},
    {"id": "core_can", "vi": "Có thể", "en": "Can", "category": "need", "kind": "verb", "pos": "modal", "icon": "sparkles", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "modal"},
    {"id": "core_brush", "vi": "Đánh", "en": "Brush / Play", "category": "activity", "kind": "verb", "pos": "verb", "icon": "sparkles", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "polysemous_action"},
    {"id": "core_touch", "vi": "Chạm vào", "en": "Touch", "category": "need", "kind": "verb", "pos": "verb", "icon": "sparkles", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "contact_action"},
    {"id": "core_fly", "vi": "Bay", "en": "Fly", "category": "activity", "kind": "verb", "pos": "verb", "icon": "sun", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "motion_action"},
    {"id": "core_run", "vi": "Chạy", "en": "Run", "category": "activity", "kind": "verb", "pos": "verb", "icon": "game", "vocabTier": "core", "coreGroup": "verbs", "semanticType": "motion_action"},

    # Adjectives & Describing
    {"id": "core_big", "vi": "To", "en": "Big", "category": "need", "kind": "feeling", "pos": "adjective", "icon": "star", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "size_adj"},
    {"id": "core_small", "vi": "Nhỏ", "en": "Small", "category": "need", "kind": "feeling", "pos": "adjective", "icon": "star", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "size_adj"},
    {"id": "core_hot", "vi": "Nóng", "en": "Hot", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "sun", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "sensory_adj"},
    {"id": "core_cold", "vi": "Lạnh", "en": "Cold", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "moon", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "sensory_adj"},
    {"id": "core_good", "vi": "Tốt", "en": "Good", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "laugh", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "quality_adj"},
    {"id": "core_loud", "vi": "Ồn quá", "en": "Too loud", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "music", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "sensory_adj"},
    {"id": "core_quiet", "vi": "Yên tĩnh", "en": "Quiet", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "leaf", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "sensory_adj"},
    {"id": "core_fast", "vi": "Nhanh", "en": "Fast", "category": "activity", "kind": "feeling", "pos": "adverb", "icon": "car", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "manner_adv"},
    {"id": "core_slow", "vi": "Chậm", "en": "Slow", "category": "activity", "kind": "feeling", "pos": "adverb", "icon": "leaf", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "manner_adv"},
    {"id": "core_hungry", "vi": "Đói", "en": "Hungry", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "apple", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "body_state"},
    {"id": "core_thirsty", "vi": "Khát", "en": "Thirsty", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "milk", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "body_state"},
    {"id": "core_belly", "vi": "Bụng", "en": "Tummy", "category": "feeling", "kind": "noun", "pos": "noun", "icon": "heart", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "body_part"},
    {"id": "core_head", "vi": "Đầu", "en": "Head", "category": "feeling", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "body_part"},
    {"id": "core_teeth", "vi": "Răng", "en": "Teeth", "category": "activity", "kind": "noun", "pos": "noun", "icon": "sparkles", "vocabTier": "core", "coreGroup": "adjectives", "semanticType": "body_part"},

    # Negation, Time, Quantity & Degree
    {"id": "core_not", "vi": "Không muốn", "en": "Don't want", "category": "need", "kind": "verb", "pos": "negation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "negation"},
    {"id": "core_dont", "vi": "Đừng", "en": "Don't", "category": "need", "kind": "verb", "pos": "negation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "negation"},
    {"id": "core_now", "vi": "Bây giờ", "en": "Now", "category": "need", "kind": "noun", "pos": "time", "icon": "sun", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "time_expr"},
    {"id": "core_later", "vi": "Lát nữa", "en": "Later", "category": "need", "kind": "noun", "pos": "time", "icon": "moon", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "time_expr"},
    {"id": "core_today", "vi": "Hôm nay", "en": "Today", "category": "need", "kind": "noun", "pos": "time", "icon": "sun", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "time_expr"},
    {"id": "core_tomorrow", "vi": "Ngày mai", "en": "Tomorrow", "category": "need", "kind": "noun", "pos": "time", "icon": "sun", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "time_expr"},
    {"id": "core_yesterday", "vi": "Hôm qua", "en": "Yesterday", "category": "need", "kind": "noun", "pos": "time", "icon": "moon", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "time_expr"},
    {"id": "core_very", "vi": "Rất", "en": "Very", "category": "need", "kind": "feeling", "pos": "degree", "icon": "star", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "degree"},
    {"id": "core_a_little", "vi": "Một chút", "en": "A little", "category": "need", "kind": "noun", "pos": "quantity", "icon": "sparkles", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "quantity"},
    {"id": "core_many", "vi": "Nhiều", "en": "Many", "category": "need", "kind": "noun", "pos": "quantity", "icon": "sparkles", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "quantity"},
    {"id": "core_all", "vi": "Tất cả", "en": "All", "category": "need", "kind": "noun", "pos": "quantity", "icon": "star", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "quantity"},
    {"id": "core_again", "vi": "Lại lần nữa", "en": "Again", "category": "need", "kind": "verb", "pos": "adverb", "icon": "sparkles", "vocabTier": "core", "coreGroup": "negation_time", "semanticType": "frequency"},

    # Conjunctions / Connectors (critical for multi-clause unlimited sentences)
    {"id": "core_and", "vi": "Và", "en": "And", "category": "need", "kind": "noun", "pos": "conjunction", "icon": "sparkles", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "connector_add"},
    {"id": "core_but", "vi": "Nhưng", "en": "But", "category": "need", "kind": "noun", "pos": "conjunction", "icon": "sparkles", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "connector_contrast"},
    {"id": "core_because", "vi": "Vì", "en": "Because", "category": "need", "kind": "noun", "pos": "conjunction", "icon": "sparkles", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "connector_cause"},
    {"id": "core_so", "vi": "Nên", "en": "So", "category": "need", "kind": "noun", "pos": "conjunction", "icon": "sparkles", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "connector_effect"},
    {"id": "core_or", "vi": "Hoặc", "en": "Or", "category": "need", "kind": "noun", "pos": "conjunction", "icon": "sparkles", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "connector_choice"},
    {"id": "core_then", "vi": "Sau đó", "en": "Then", "category": "need", "kind": "noun", "pos": "conjunction", "icon": "sparkles", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "connector_seq"},
    {"id": "core_with", "vi": "Với", "en": "With", "category": "need", "kind": "noun", "pos": "preposition", "icon": "heart", "vocabTier": "core", "coreGroup": "connectors", "semanticType": "preposition"},

    # Question Words
    {"id": "core_who", "vi": "Ai", "en": "Who", "category": "people", "kind": "pronoun", "pos": "question", "icon": "person", "vocabTier": "core", "coreGroup": "questions", "semanticType": "question_person"},
    {"id": "core_what", "vi": "Cái gì", "en": "What", "category": "need", "kind": "pronoun", "pos": "question", "icon": "sparkles", "vocabTier": "core", "coreGroup": "questions", "semanticType": "question_thing"},
    {"id": "core_where", "vi": "Ở đâu", "en": "Where", "category": "people", "kind": "pronoun", "pos": "question", "icon": "home", "vocabTier": "core", "coreGroup": "questions", "semanticType": "question_place"},
    {"id": "core_why", "vi": "Tại sao", "en": "Why", "category": "need", "kind": "pronoun", "pos": "question", "icon": "sparkles", "vocabTier": "core", "coreGroup": "questions", "semanticType": "question_reason"},
    {"id": "core_how_many", "vi": "Bao nhiêu", "en": "How many", "category": "need", "kind": "pronoun", "pos": "question", "icon": "sparkles", "vocabTier": "core", "coreGroup": "questions", "semanticType": "question_quantity"},

    # Location & Social
    {"id": "core_here", "vi": "Ở đây", "en": "Here", "category": "people", "kind": "noun", "pos": "location", "icon": "home", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "place"},
    {"id": "core_there", "vi": "Ở kia", "en": "There", "category": "people", "kind": "noun", "pos": "location", "icon": "home", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "place"},
    {"id": "core_inside", "vi": "Bên trong", "en": "Inside", "category": "people", "kind": "noun", "pos": "location", "icon": "home", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "place"},
    {"id": "core_outside", "vi": "Bên ngoài", "en": "Outside", "category": "people", "kind": "noun", "pos": "location", "icon": "sun", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "place"},
    {"id": "core_hello", "vi": "Xin chào", "en": "Hello", "category": "need", "kind": "noun", "pos": "social", "icon": "laugh", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "social_greeting"},
    {"id": "core_bye", "vi": "Tạm biệt", "en": "Goodbye", "category": "need", "kind": "noun", "pos": "social", "icon": "laugh", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "social_farewell"},
    {"id": "core_sorry", "vi": "Xin lỗi", "en": "Sorry", "category": "need", "kind": "noun", "pos": "social", "icon": "heart", "vocabTier": "core", "coreGroup": "location_social", "semanticType": "social_apology"},

    # Everyday Food, Drink, Body & Daily Care (21 bilingual cards)
    {"id": "core_juice", "vi": "Nước ép", "en": "Juice", "category": "food", "kind": "noun", "pos": "noun", "icon": "milk", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "drink"},
    {"id": "core_noodle", "vi": "Mì", "en": "Noodles", "category": "food", "kind": "noun", "pos": "noun", "icon": "coffee", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_egg", "vi": "Trứng", "en": "Egg", "category": "food", "kind": "noun", "pos": "noun", "icon": "coffee", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_orange", "vi": "Quả cam", "en": "Orange", "category": "food", "kind": "noun", "pos": "noun", "icon": "apple", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_cake", "vi": "Bánh kem", "en": "Cake", "category": "food", "kind": "noun", "pos": "noun", "icon": "cookie", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_icecream", "vi": "Kem", "en": "Ice cream", "category": "food", "kind": "noun", "pos": "noun", "icon": "cookie", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_spoon", "vi": "Cái thìa", "en": "Spoon", "category": "food", "kind": "noun", "pos": "noun", "icon": "coffee", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "object"},
    {"id": "core_cup", "vi": "Cốc nước", "en": "Cup", "category": "food", "kind": "noun", "pos": "noun", "icon": "milk", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "object"},
    {"id": "core_candy", "vi": "Kẹo", "en": "Candy", "category": "food", "kind": "noun", "pos": "noun", "icon": "cookie", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_vegetables", "vi": "Rau củ", "en": "Vegetables", "category": "food", "kind": "noun", "pos": "noun", "icon": "leaf", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "food"},
    {"id": "core_shower", "vi": "Tắm", "en": "Shower", "category": "activity", "kind": "verb", "pos": "verb", "icon": "home", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "routine_action"},
    {"id": "core_clothes", "vi": "Quần áo", "en": "Clothes", "category": "need", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "clothing"},
    {"id": "core_shoes", "vi": "Giày dép", "en": "Shoes", "category": "need", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "clothing"},
    {"id": "core_hat", "vi": "Cái mũ", "en": "Hat", "category": "need", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "clothing"},
    {"id": "core_hand", "vi": "Bàn tay", "en": "Hand", "category": "feeling", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "body_part"},
    {"id": "core_ear", "vi": "Đôi tai", "en": "Ear", "category": "feeling", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "body_part"},
    {"id": "core_eye", "vi": "Đôi mắt", "en": "Eye", "category": "feeling", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "body_part"},
    {"id": "core_nose", "vi": "Cái mũi", "en": "Nose", "category": "feeling", "kind": "noun", "pos": "noun", "icon": "person", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "body_part"},
    {"id": "core_sleepy", "vi": "Buồn ngủ", "en": "Sleepy", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "moon", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "body_state"},
    {"id": "core_sick", "vi": "Bị ốm", "en": "Sick", "category": "feeling", "kind": "feeling", "pos": "adjective", "icon": "heart", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "body_state"},
    {"id": "core_hug", "vi": "Ôm", "en": "Hug", "category": "feeling", "kind": "verb", "pos": "verb", "icon": "heart", "vocabTier": "core", "coreGroup": "everyday_life", "semanticType": "affection_action"},

    # Animals, Nature, School, Toys & Places (21 bilingual cards)
    {"id": "core_dog", "vi": "Con chó", "en": "Dog", "category": "activity", "kind": "noun", "pos": "noun", "icon": "paw", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "animal"},
    {"id": "core_cat", "vi": "Con mèo", "en": "Cat", "category": "activity", "kind": "noun", "pos": "noun", "icon": "paw", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "animal"},
    {"id": "core_bird", "vi": "Con chim", "en": "Bird", "category": "activity", "kind": "noun", "pos": "noun", "icon": "paw", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "animal"},
    {"id": "core_fish", "vi": "Con cá", "en": "Fish", "category": "activity", "kind": "noun", "pos": "noun", "icon": "paw", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "animal"},
    {"id": "core_butterfly", "vi": "Con bướm", "en": "Butterfly", "category": "activity", "kind": "noun", "pos": "noun", "icon": "leaf", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "animal"},
    {"id": "core_flower", "vi": "Bông hoa", "en": "Flower", "category": "activity", "kind": "noun", "pos": "noun", "icon": "leaf", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "nature"},
    {"id": "core_tree", "vi": "Cái cây", "en": "Tree", "category": "activity", "kind": "noun", "pos": "noun", "icon": "leaf", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "nature"},
    {"id": "core_rain", "vi": "Trời mưa", "en": "Rain", "category": "activity", "kind": "noun", "pos": "noun", "icon": "moon", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "nature"},
    {"id": "core_sun_sky", "vi": "Mặt trời", "en": "Sun", "category": "activity", "kind": "noun", "pos": "noun", "icon": "sun", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "nature"},
    {"id": "core_book", "vi": "Quyển sách", "en": "Book", "category": "activity", "kind": "noun", "pos": "noun", "icon": "book", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "school_object"},
    {"id": "core_pen", "vi": "Cây bút", "en": "Pen", "category": "activity", "kind": "noun", "pos": "noun", "icon": "book", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "school_object"},
    {"id": "core_ball", "vi": "Quả bóng", "en": "Ball", "category": "activity", "kind": "noun", "pos": "noun", "icon": "game", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "toy"},
    {"id": "core_toy", "vi": "Đồ chơi", "en": "Toy", "category": "activity", "kind": "noun", "pos": "noun", "icon": "game", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "toy"},
    {"id": "core_car", "vi": "Xe ô tô", "en": "Car", "category": "activity", "kind": "noun", "pos": "noun", "icon": "car", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "vehicle"},
    {"id": "core_bike", "vi": "Xe đạp", "en": "Bicycle", "category": "activity", "kind": "noun", "pos": "noun", "icon": "car", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "vehicle"},
    {"id": "core_music", "vi": "Âm nhạc", "en": "Music", "category": "activity", "kind": "noun", "pos": "noun", "icon": "music", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "activity_noun"},
    {"id": "core_phone", "vi": "Điện thoại", "en": "Phone", "category": "activity", "kind": "noun", "pos": "noun", "icon": "game", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "object"},
    {"id": "core_park", "vi": "Công viên", "en": "Park", "category": "people", "kind": "noun", "pos": "noun", "icon": "leaf", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "place"},
    {"id": "core_bed", "vi": "Cái giường", "en": "Bed", "category": "people", "kind": "noun", "pos": "noun", "icon": "moon", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "furniture"},
    {"id": "core_chair", "vi": "Cái ghế", "en": "Chair", "category": "people", "kind": "noun", "pos": "noun", "icon": "home", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "furniture"},
    {"id": "core_table", "vi": "Cái bàn", "en": "Table", "category": "people", "kind": "noun", "pos": "noun", "icon": "home", "vocabTier": "core", "coreGroup": "world_play", "semanticType": "furniture"},

    # Punctuation & Paragraph Break (for long multi-sentence / multi-paragraph AAC communication)
    {"id": "punct_comma", "vi": ",", "en": ",", "category": "need", "kind": "noun", "pos": "punctuation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "punctuation", "semanticType": "punctuation", "isPunctuation": True},
    {"id": "punct_period", "vi": ".", "en": ".", "category": "need", "kind": "noun", "pos": "punctuation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "punctuation", "semanticType": "punctuation", "isPunctuation": True},
    {"id": "punct_question", "vi": "?", "en": "?", "category": "need", "kind": "noun", "pos": "punctuation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "punctuation", "semanticType": "punctuation", "isPunctuation": True},
    {"id": "punct_exclaim", "vi": "!", "en": "!", "category": "need", "kind": "noun", "pos": "punctuation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "punctuation", "semanticType": "punctuation", "isPunctuation": True},
    {"id": "punct_newline", "vi": "↵", "en": "↵", "category": "need", "kind": "noun", "pos": "punctuation", "icon": "sparkles", "vocabTier": "core", "coreGroup": "punctuation", "semanticType": "paragraph_break", "isPunctuation": True},
)

# Always-available Essential Communication Strip (1-tap speak, never waits for AI, never censored)
ESSENTIAL_COMMUNICATION: tuple[dict[str, Any], ...] = (
    {"id": "ess_hurt", "vi": "Đau", "en": "It hurts", "intent": "health", "priority": "urgent", "icon": "heart", "vocabTier": "essential"},
    {"id": "ess_help", "vi": "Giúp con", "en": "Help me", "intent": "help", "priority": "urgent", "icon": "sparkles", "vocabTier": "essential"},
    {"id": "ess_no", "vi": "Không", "en": "No", "intent": "refusal", "priority": "boundary", "icon": "sparkles", "vocabTier": "essential"},
    {"id": "ess_dont_want", "vi": "Không muốn", "en": "I don't want to", "intent": "refusal", "priority": "boundary", "icon": "sparkles", "vocabTier": "essential"},
    {"id": "ess_stop", "vi": "Dừng lại", "en": "Stop", "intent": "boundary", "priority": "urgent", "icon": "sparkles", "vocabTier": "essential"},
    {"id": "ess_rest", "vi": "Con muốn nghỉ", "en": "I want to rest", "intent": "comfort", "priority": "normal", "icon": "leaf", "vocabTier": "essential"},
    {"id": "ess_water", "vi": "Con muốn uống nước", "en": "I want water", "intent": "need", "priority": "normal", "icon": "milk", "vocabTier": "essential"},
    {"id": "ess_bathroom", "vi": "Con muốn đi vệ sinh", "en": "I need the bathroom", "intent": "need", "priority": "urgent", "icon": "home", "vocabTier": "essential"},
    {"id": "ess_scared", "vi": "Con sợ", "en": "I am scared", "intent": "safety", "priority": "urgent", "icon": "heart", "vocabTier": "essential"},
    {"id": "ess_dont_touch", "vi": "Đừng chạm vào con", "en": "Don't touch me", "intent": "boundary", "priority": "safety", "icon": "sparkles", "vocabTier": "essential"},
    {"id": "ess_someone_hurt", "vi": "Có người làm con đau", "en": "Someone hurt me", "intent": "harm_report", "priority": "safety", "icon": "heart", "vocabTier": "essential"},
)

CORE_CARD_IDS: frozenset[str] = frozenset(card["id"] for card in CORE_VOCABULARY)
ESSENTIAL_IDS: frozenset[str] = frozenset(item["id"] for item in ESSENTIAL_COMMUNICATION)
PUNCTUATION_IDS: frozenset[str] = frozenset(card["id"] for card in CORE_VOCABULARY if card.get("isPunctuation"))
CORE_BY_ID: dict[str, dict[str, Any]] = {card["id"]: card for card in CORE_VOCABULARY}
ESSENTIAL_BY_ID: dict[str, dict[str, Any]] = {item["id"]: item for item in ESSENTIAL_COMMUNICATION}


def all_core_cards() -> list[dict[str, Any]]:
    return [dict(card) for card in CORE_VOCABULARY]


def all_essential_phrases() -> list[dict[str, Any]]:
    return [dict(item) for item in ESSENTIAL_COMMUNICATION]
