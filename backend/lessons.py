"""EVE Kids Daily Microlearning Path & 10 Activity Types (EVE 4.1)."""

from __future__ import annotations

import json
import secrets
from datetime import date, datetime, timezone

ACTIVITY_KINDS = (
    "image_recognition",
    "listen_and_pick",
    "word_image_match",
    "listen_new_word",
    "aac_card_review",
    "sentence_building",
    "speaking_practice",
    "simple_comprehension",
    "communication_scenario",
    "sequence_ordering",
)

KIND_LABELS_VI = {
    "image_recognition": "Nhận diện hình ảnh",
    "listen_and_pick": "Nghe và chọn hình",
    "word_image_match": "Ghép từ với ảnh",
    "listen_new_word": "Nghe từ mới chậm rãi",
    "aac_card_review": "Ôn thẻ giao tiếp",
    "sentence_building": "Ghép câu ngắn",
    "speaking_practice": "Tập nói nhẹ nhàng",
    "simple_comprehension": "Hiểu câu ngắn",
    "communication_scenario": "Tình huống nhỏ",
    "sequence_ordering": "Sắp xếp thứ tự",
}

KIND_LABELS_EN = {
    "image_recognition": "Picture recognition",
    "listen_and_pick": "Listen and pick",
    "word_image_match": "Match word and picture",
    "listen_new_word": "Listen to a new word",
    "aac_card_review": "AAC card review",
    "sentence_building": "Build a short phrase",
    "speaking_practice": "Gentle speaking practice",
    "simple_comprehension": "Simple understanding",
    "communication_scenario": "Mini conversation",
    "sequence_ordering": "Put steps in order",
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def initialize(connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS custom_lessons (
            id TEXT PRIMARY KEY,
            topic_id TEXT NOT NULL,
            title_vi TEXT NOT NULL,
            title_en TEXT NOT NULL DEFAULT '',
            summary_vi TEXT NOT NULL DEFAULT '',
            summary_en TEXT NOT NULL DEFAULT '',
            difficulty INTEGER NOT NULL DEFAULT 1,
            estimated_min INTEGER NOT NULL DEFAULT 3,
            steps_json TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published')),
            source TEXT NOT NULL DEFAULT 'parent',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lesson_sessions (
            id TEXT PRIMARY KEY,
            lesson_id TEXT NOT NULL,
            local_day TEXT NOT NULL,
            current_step INTEGER NOT NULL DEFAULT 0,
            total_steps INTEGER NOT NULL,
            completed_steps_json TEXT NOT NULL DEFAULT '[]',
            answers_json TEXT NOT NULL DEFAULT '{}',
            status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'paused', 'completed')),
            stars INTEGER NOT NULL DEFAULT 0,
            started_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            completed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS lesson_sessions_day ON lesson_sessions(local_day, lesson_id);
        """
    )


def _pick_distractors(pool: list[dict], target_id: str, count: int = 2) -> list[dict]:
    others = [c for c in pool if c["id"] != target_id]
    return others[:count]


def _build_auto_lessons(topics: list[dict], cards: list[dict], path: dict, locale: str) -> list[dict]:
    """Generate personalized daily microlearning lessons covering all 10 activity types."""
    visible = [c for c in cards if not c.get("hidden") and (c.get(locale) or c.get("vi"))]
    by_id = {c["id"]: c for c in visible}
    by_topic: dict[str, list[dict]] = {}
    for c in visible:
        by_topic.setdefault(c.get("category", "need"), []).append(c)

    lessons: list[dict] = []
    recs = path.get("recommendations") or []
    review_rec = next((r for r in recs if r.get("kind") == "review"), None)
    lesson_rec = next((r for r in recs if r.get("kind") == "lesson"), None)
    primary_rec = review_rec or lesson_rec or (recs[0] if recs else None)
    focus_topic_id = primary_rec["topicId"] if primary_rec else (topics[0]["id"] if topics else "need")
    focus_topic = next((t for t in topics if t["id"] == focus_topic_id), None) or {"id": "need", "vi": "Con cần", "en": "I need"}
    rec_cards = [by_id[cid] for cid in (primary_rec.get("cardIds") or []) if cid in by_id] if primary_rec else []
    focus_cards = rec_cards + [c for c in by_topic.get(focus_topic["id"], []) if c["id"] not in {x["id"] for x in rec_cards}]
    if len(focus_cards) < 3:
        focus_cards = focus_cards + [c for c in visible if c["id"] not in {x["id"] for x in focus_cards}]
    focus_cards = focus_cards[:6]

    c0, c1, c2 = focus_cards[0], focus_cards[min(1, len(focus_cards) - 1)], focus_cards[min(2, len(focus_cards) - 1)]
    c3 = focus_cards[min(3, len(focus_cards) - 1)]

    # Lesson 1: Daily Focus / Gentle Review Micro-lesson aligned with Adaptive Learning Path
    options_0 = [c0, *_pick_distractors(focus_cards if len(focus_cards) >= 3 else visible, c0["id"], 2)]
    options_1 = [c1, *_pick_distractors(focus_cards if len(focus_cards) >= 3 else visible, c1["id"], 2)]
    options_2 = [c2, *_pick_distractors(focus_cards if len(focus_cards) >= 3 else visible, c2["id"], 2)]

    is_review_focus = primary_rec is not None and primary_rec.get("kind") == "review"
    lessons.append({
        "id": f"daily_{'review' if is_review_focus else 'focus'}_{focus_topic['id']}",
        "topicId": focus_topic["id"],
        "titleVi": f"Ôn nhẹ chủ đề: {focus_topic['vi']}" if is_review_focus else f"Làm quen chủ đề: {focus_topic['vi']}",
        "titleEn": f"Gentle review: {focus_topic.get('en') or focus_topic['vi']}" if is_review_focus else f"Explore: {focus_topic.get('en') or focus_topic['vi']}",
        "summaryVi": primary_rec["reasonVi"] if primary_rec else "Bài học ngắn 3 phút với hình ảnh rõ ràng và giọng đọc nhẹ nhàng.",
        "summaryEn": primary_rec["reasonEn"] if primary_rec else "A gentle 3-minute lesson with clear pictures and voice.",
        "difficulty": 1,
        "estimatedMin": 3,
        "source": "adaptive",
        "steps": [
            {
                "id": "s1",
                "kind": "listen_new_word",
                "promptVi": f"Nghe từ mới: “{c0['vi']}”. Chạm vào loa để nghe thật rõ nhé!",
                "promptEn": f"Listen to the word: “{c0.get('en') or c0['vi']}”. Tap the speaker!",
                "targetCardId": c0["id"],
                "optionCardIds": [c0["id"]],
            },
            {
                "id": "s2",
                "kind": "image_recognition",
                "promptVi": f"Đâu là hình “{c0['vi']}”?",
                "promptEn": f"Which picture shows “{c0.get('en') or c0['vi']}”?",
                "targetCardId": c0["id"],
                "optionCardIds": [c["id"] for c in options_0],
            },
            {
                "id": "s3",
                "kind": "listen_and_pick",
                "promptVi": "Nghe âm thanh rồi chọn đúng hình nhé!",
                "promptEn": "Listen carefully and pick the matching picture!",
                "targetCardId": c1["id"],
                "optionCardIds": [c["id"] for c in options_1],
            },
            {
                "id": "s4",
                "kind": "word_image_match",
                "promptVi": f"Ghép đúng thẻ với từ “{c2['vi']}”.",
                "promptEn": f"Match the card for “{c2.get('en') or c2['vi']}”.",
                "targetCardId": c2["id"],
                "optionCardIds": [c["id"] for c in options_2],
            },
            {
                "id": "s5",
                "kind": "aac_card_review",
                "promptVi": f"Ôn lại thẻ “{c3['vi']}” — con bấm thẻ để nghe lại nhé!",
                "promptEn": f"Review the card “{c3.get('en') or c3['vi']}” — tap to hear it!",
                "targetCardId": c3["id"],
                "optionCardIds": [c3["id"]],
            },
        ],
    })

    # Lesson 2: Sentence Building + Gentle Speaking + Simple Comprehension + Mini Scenario
    i_card = by_id.get("I", c0)
    want_card = by_id.get("want", c1)
    target_obj = by_id.get("water") or by_id.get("milk") or c2
    sentence_pool = list(dict.fromkeys([i_card["id"], want_card["id"], target_obj["id"], c3["id"]]))
    lessons.append({
        "id": "daily_expression_combo",
        "topicId": "need",
        "titleVi": "Ghép câu ngắn & bày tỏ ý muốn",
        "titleEn": "Short phrases & expressing needs",
        "summaryVi": "Tập ghép 2–3 thẻ thành câu hoàn chỉnh, có bước tập nói tùy chọn (có thể bỏ qua).",
        "summaryEn": "Combine 2–3 cards into a phrase with optional speaking practice.",
        "difficulty": 2,
        "estimatedMin": 4,
        "source": "adaptive",
        "steps": [
            {
                "id": "e1",
                "kind": "sentence_building",
                "promptVi": f"Ghép câu: “{i_card['vi']} {want_card['vi']} {target_obj['vi']}”",
                "promptEn": f"Build: “{i_card.get('en', 'I')} {want_card.get('en', 'want')} {target_obj.get('en', target_obj['vi'])}”",
                "expectedSequence": [i_card["id"], want_card["id"], target_obj["id"]],
                "optionCardIds": sentence_pool,
            },
            {
                "id": "e2",
                "kind": "speaking_practice",
                "promptVi": f"Con thử nói nhẹ nhàng: “{target_obj['vi']}” (hoặc bấm Bỏ qua bước nói nếu con chưa muốn nói).",
                "promptEn": f"Try saying “{target_obj.get('en') or target_obj['vi']}” (or tap Skip speaking anytime).",
                "targetCardId": target_obj["id"],
                "optionCardIds": [target_obj["id"]],
                "optional": True,
            },
            {
                "id": "e3",
                "kind": "simple_comprehension",
                "promptVi": "Khi con khát nước, con chọn thẻ nào?",
                "promptEn": "When you feel thirsty, which card do you tap?",
                "targetCardId": (by_id.get("water") or by_id.get("drink") or target_obj)["id"],
                "optionCardIds": list(dict.fromkeys([
                    (by_id.get("water") or target_obj)["id"],
                    (by_id.get("sleep") or c1)["id"],
                    (by_id.get("draw") or c0)["id"],
                ])),
            },
            {
                "id": "e4",
                "kind": "communication_scenario",
                "promptVi": "Mẹ hỏi: “Con muốn gì nào?” — Con chọn thẻ để trả lời mẹ nhé!",
                "promptEn": "Mom asks: “What would you like?” — Tap a card to answer!",
                "targetCardId": (by_id.get("milk") or target_obj)["id"],
                "optionCardIds": list(dict.fromkeys([
                    (by_id.get("milk") or target_obj)["id"],
                    (by_id.get("apple") or c1)["id"],
                    (by_id.get("help") or c0)["id"],
                ])),
                "acceptAnyOption": True,
            },
        ],
    })

    # Lesson 3: Sequence Ordering (Daily Routine)
    wash_card = by_id.get("wash", c0)
    eat_card = by_id.get("eat", c1)
    play_card = by_id.get("play", c2)
    lessons.append({
        "id": "daily_routine_order",
        "topicId": "activity",
        "titleVi": "Sắp xếp thứ tự buổi sáng",
        "titleEn": "Morning routine order",
        "summaryVi": "Bé tập sắp xếp 3 bước quen thuộc theo đúng thứ tự trước – sau.",
        "summaryEn": "Arrange 3 familiar morning steps in order.",
        "difficulty": 2,
        "estimatedMin": 3,
        "source": "adaptive",
        "steps": [
            {
                "id": "r1",
                "kind": "sequence_ordering",
                "promptVi": f"Chọn theo thứ tự: 1. {wash_card['vi']} → 2. {eat_card['vi']} → 3. {play_card['vi']}",
                "promptEn": f"Tap in order: 1. {wash_card.get('en', 'Wash hands')} → 2. {eat_card.get('en', 'Eat')} → 3. {play_card.get('en', 'Play')}",
                "expectedSequence": [wash_card["id"], eat_card["id"], play_card["id"]],
                "optionCardIds": list(dict.fromkeys([play_card["id"], wash_card["id"], eat_card["id"]])),
            },
            {
                "id": "r2",
                "kind": "simple_comprehension",
                "promptVi": "Khi chơi xong và thấy mệt, con chọn thẻ nào?",
                "promptEn": "When you finish playing and feel tired, which card helps?",
                "targetCardId": (by_id.get("rest") or by_id.get("sleep") or c0)["id"],
                "optionCardIds": list(dict.fromkeys([
                    (by_id.get("rest") or c0)["id"],
                    (by_id.get("cookie") or c1)["id"],
                    (by_id.get("open") or c2)["id"],
                ])),
            },
        ],
    })

    return lessons


def list_custom_lessons(connection, *, include_drafts: bool = False) -> list[dict]:
    clause = "" if include_drafts else "WHERE status = 'published'"
    rows = connection.execute(
        f"SELECT * FROM custom_lessons {clause} ORDER BY created_at DESC"
    ).fetchall()
    return [
        {
            "id": r["id"],
            "topicId": r["topic_id"],
            "titleVi": r["title_vi"],
            "titleEn": r["title_en"],
            "summaryVi": r["summary_vi"],
            "summaryEn": r["summary_en"],
            "difficulty": r["difficulty"],
            "estimatedMin": r["estimated_min"],
            "steps": json.loads(r["steps_json"] or "[]"),
            "status": r["status"],
            "source": r["source"],
        }
        for r in rows
    ]


def save_custom_lesson(connection, lesson: dict) -> dict:
    lesson_id = lesson.get("id") or f"lesson_{secrets.token_urlsafe(8)}"
    title_vi = str(lesson.get("titleVi", "")).strip()
    if not 1 <= len(title_vi) <= 90:
        raise ValueError("Tên bài học phải từ 1 đến 90 ký tự.")
    steps = lesson.get("steps") or []
    if not isinstance(steps, list) or not 1 <= len(steps) <= 12:
        raise ValueError("Bài học cần từ 1 đến 12 bước ngắn.")
    clean_steps = []
    for idx, s in enumerate(steps):
        if not isinstance(s, dict):
            continue
        kind = s.get("kind", "image_recognition")
        if kind not in ACTIVITY_KINDS:
            kind = "image_recognition"
        clean_steps.append({
            "id": str(s.get("id") or f"s{idx + 1}"),
            "kind": kind,
            "promptVi": str(s.get("promptVi", "")).strip()[:200] or "Chọn thẻ phù hợp nhé!",
            "promptEn": str(s.get("promptEn", "")).strip()[:200],
            "targetCardId": s.get("targetCardId"),
            "optionCardIds": list(s.get("optionCardIds") or [])[:4],
            "expectedSequence": list(s.get("expectedSequence") or [])[:5],
            "optional": bool(s.get("optional", kind == "speaking_practice")),
            "acceptAnyOption": bool(s.get("acceptAnyOption", False)),
        })
    now = _now()
    connection.execute(
        """
        INSERT INTO custom_lessons
            (id, topic_id, title_vi, title_en, summary_vi, summary_en, difficulty, estimated_min, steps_json, status, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            topic_id = excluded.topic_id, title_vi = excluded.title_vi, title_en = excluded.title_en,
            summary_vi = excluded.summary_vi, summary_en = excluded.summary_en, difficulty = excluded.difficulty,
            estimated_min = excluded.estimated_min, steps_json = excluded.steps_json, status = excluded.status,
            updated_at = excluded.updated_at
        """,
        (
            lesson_id,
            str(lesson.get("topicId") or "need"),
            title_vi,
            str(lesson.get("titleEn", "")).strip()[:90],
            str(lesson.get("summaryVi", "")).strip()[:200],
            str(lesson.get("summaryEn", "")).strip()[:200],
            max(1, min(3, int(lesson.get("difficulty") or 1))),
            max(1, min(15, int(lesson.get("estimatedMin") or 3))),
            json.dumps(clean_steps),
            "published" if lesson.get("status", "published") == "published" else "draft",
            str(lesson.get("source") or "parent"),
            now,
            now,
        ),
    )
    return next(l for l in list_custom_lessons(connection, include_drafts=True) if l["id"] == lesson_id)


def get_daily_lessons(connection, topics: list[dict], cards: list[dict], path: dict, locale: str, day: date) -> dict:
    auto_lessons = _build_auto_lessons(topics, cards, path, locale)
    custom = list_custom_lessons(connection, include_drafts=False)
    all_lessons = [*custom, *auto_lessons]

    iso = day.isoformat()
    sessions = {}
    for row in connection.execute(
        "SELECT * FROM lesson_sessions WHERE local_day = ? ORDER BY updated_at DESC",
        (iso,),
    ):
        if row["lesson_id"] not in sessions:
            sessions[row["lesson_id"]] = {
                "sessionId": row["id"],
                "lessonId": row["lesson_id"],
                "currentStep": row["current_step"],
                "totalSteps": row["total_steps"],
                "completedSteps": json.loads(row["completed_steps_json"] or "[]"),
                "status": row["status"],
                "stars": row["stars"],
                "updatedAt": row["updated_at"],
            }

    total_stars_today = connection.execute(
        "SELECT COALESCE(SUM(stars), 0) FROM lesson_sessions WHERE local_day = ?", (iso,)
    ).fetchone()[0]
    completed_today = connection.execute(
        "SELECT COUNT(DISTINCT lesson_id) FROM lesson_sessions WHERE local_day = ? AND status = 'completed'", (iso,)
    ).fetchone()[0]

    enriched = []
    for lesson in all_lessons:
        sess = sessions.get(lesson["id"])
        enriched.append({**lesson, "session": sess})

    return {
        "day": iso,
        "locale": locale,
        "completedToday": completed_today,
        "starsToday": total_stars_today,
        "lessons": enriched,
        "activityLabels": {"vi": KIND_LABELS_VI, "en": KIND_LABELS_EN},
    }


def upsert_lesson_progress(connection, body: dict, day: date) -> dict:
    lesson_id = str(body.get("lessonId", "")).strip()
    if not lesson_id:
        raise ValueError("Thiếu mã bài học.")
    total_steps = max(1, min(20, int(body.get("totalSteps") or 1)))
    step_index = max(0, min(total_steps - 1, int(body.get("stepIndex") or 0)))
    action = body.get("action", "complete_step")
    if action not in ("start", "complete_step", "skip_step", "pause", "complete_lesson"):
        raise ValueError("Thao tác tiến độ bài học không hợp lệ.")

    iso = day.isoformat()
    session_id = body.get("sessionId")
    row = (
        connection.execute("SELECT * FROM lesson_sessions WHERE id = ?", (session_id,)).fetchone()
        if isinstance(session_id, str) and session_id
        else connection.execute(
            "SELECT * FROM lesson_sessions WHERE lesson_id = ? AND local_day = ? ORDER BY updated_at DESC LIMIT 1",
            (lesson_id, iso),
        ).fetchone()
    )
    now = _now()
    if row is None:
        sid = secrets.token_urlsafe(10)
        completed_steps: list[int] = []
        answers: dict = {}
        status = "in_progress"
        stars = 0
        current_step = 0
        connection.execute(
            """
            INSERT INTO lesson_sessions
                (id, lesson_id, local_day, current_step, total_steps, completed_steps_json, answers_json, status, stars, started_at, updated_at)
            VALUES (?, ?, ?, 0, ?, '[]', '{}', 'in_progress', 0, ?, ?)
            """,
            (sid, lesson_id, iso, total_steps, now, now),
        )
    else:
        sid = row["id"]
        completed_steps = list(json.loads(row["completed_steps_json"] or "[]"))
        answers = dict(json.loads(row["answers_json"] or "{}"))
        status = row["status"]
        stars = row["stars"]
        current_step = row["current_step"]

    # Idempotent step recording (pause/resume never double-counts stars or steps)
    if action in ("complete_step", "skip_step"):
        if step_index not in completed_steps:
            completed_steps.append(step_index)
            completed_steps.sort()
        answers[str(step_index)] = {"action": action, "at": now}
        current_step = min(total_steps, step_index + 1)
        if len(completed_steps) >= total_steps:
            status = "completed"
            stars = max(stars, 3)
        else:
            status = "in_progress"
            stars = max(stars, min(2, len(completed_steps)))
    elif action == "pause":
        if status != "completed":
            status = "paused"
            current_step = step_index
    elif action == "complete_lesson":
        status = "completed"
        stars = max(stars, 3)
        current_step = total_steps

    completed_at = now if status == "completed" else (row["completed_at"] if row else None)
    connection.execute(
        """
        UPDATE lesson_sessions
        SET current_step = ?, total_steps = ?, completed_steps_json = ?, answers_json = ?,
            status = ?, stars = ?, updated_at = ?, completed_at = ?
        WHERE id = ?
        """,
        (current_step, total_steps, json.dumps(completed_steps), json.dumps(answers), status, stars, now, completed_at, sid),
    )
    return {
        "sessionId": sid,
        "lessonId": lesson_id,
        "currentStep": current_step,
        "totalSteps": total_steps,
        "completedSteps": completed_steps,
        "status": status,
        "stars": stars,
    }
