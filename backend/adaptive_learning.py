"""Build a daily vocabulary plan, persistent operational learning sessions, and bilingual sentence patterns."""

from __future__ import annotations

import json
import secrets
import time
from datetime import date, datetime, timedelta, timezone


DAILY_LIMIT = 5
ACTIVITY_TYPES = ("vocabulary", "sentence_patterns", "daily_lesson")
SESSION_STATUSES = ("NOT_STARTED", "IN_PROGRESS", "COMPLETED", "SKIPPED", "INTERRUPTED")
CONTENT_VERSION = "v4.2.2"


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


BUILTIN_SENTENCE_PATTERNS: list[dict] = [
    {
        "id": "sp_want_water",
        "topicId": "drink",
        "patternVi": "Con muốn uống nước",
        "patternEn": "I want to drink water",
        "tokensVi": ["Con", "muốn", "uống", "nước"],
        "tokensEn": ["I", "want", "drink", "water"],
        "acceptedVariantsVi": ["Con muốn uống nước", "Con muốn nước", "Cho con uống nước"],
        "acceptedVariantsEn": ["I want to drink water", "I want drink water", "I want water"],
        "distractorsVi": ["ngủ", "xanh"],
        "distractorsEn": ["sleep", "blue"],
        "intent": "request",
        "difficulty": 1,
        "source": "builtin",
    },
    {
        "id": "sp_want_eat",
        "topicId": "food",
        "patternVi": "Con muốn ăn cơm",
        "patternEn": "I want to eat rice",
        "tokensVi": ["Con", "muốn", "ăn", "cơm"],
        "tokensEn": ["I", "want", "eat", "rice"],
        "acceptedVariantsVi": ["Con muốn ăn cơm", "Con muốn ăn", "Con đói muốn ăn cơm"],
        "acceptedVariantsEn": ["I want to eat rice", "I want eat rice", "I want food", "I want to eat"],
        "distractorsVi": ["xe buýt", "mưa"],
        "distractorsEn": ["bus", "rain"],
        "intent": "request",
        "difficulty": 1,
        "source": "builtin",
    },
    {
        "id": "sp_help_me",
        "topicId": "core",
        "patternVi": "Giúp con với",
        "patternEn": "Please help me",
        "tokensVi": ["Giúp", "con", "với"],
        "tokensEn": ["Please", "help", "me"],
        "acceptedVariantsVi": ["Giúp con với", "Giúp con", "Mẹ giúp con với", "Bố giúp con với"],
        "acceptedVariantsEn": ["Please help me", "Help me", "Help me please"],
        "distractorsVi": ["đỏ", "cá"],
        "distractorsEn": ["red", "fish"],
        "intent": "help",
        "difficulty": 1,
        "source": "builtin",
    },
    {
        "id": "sp_refuse_polite",
        "topicId": "core",
        "patternVi": "Con không muốn",
        "patternEn": "I do not want",
        "tokensVi": ["Con", "không", "muốn"],
        "tokensEn": ["I", "do not", "want"],
        "acceptedVariantsVi": ["Con không muốn", "Không muốn", "Con không thích"],
        "acceptedVariantsEn": ["I do not want", "I don't want", "No want"],
        "distractorsVi": ["quả táo", "chạy"],
        "distractorsEn": ["apple", "run"],
        "intent": "refusal",
        "difficulty": 1,
        "source": "builtin",
    },
    {
        "id": "sp_feel_happy",
        "topicId": "feeling",
        "patternVi": "Con thấy vui",
        "patternEn": "I feel happy",
        "tokensVi": ["Con", "thấy", "vui"],
        "tokensEn": ["I", "feel", "happy"],
        "acceptedVariantsVi": ["Con thấy vui", "Con vui", "Hôm nay con vui"],
        "acceptedVariantsEn": ["I feel happy", "I am happy", "I happy"],
        "distractorsVi": ["cái bàn", "uống"],
        "distractorsEn": ["table", "drink"],
        "intent": "feeling",
        "difficulty": 1,
        "source": "builtin",
    },
    {
        "id": "sp_feel_tired",
        "topicId": "feeling",
        "patternVi": "Con hơi mệt",
        "patternEn": "I feel tired",
        "tokensVi": ["Con", "hơi", "mệt"],
        "tokensEn": ["I", "feel", "tired"],
        "acceptedVariantsVi": ["Con hơi mệt", "Con mệt", "Con muốn nghỉ"],
        "acceptedVariantsEn": ["I feel tired", "I am tired", "I need rest"],
        "distractorsVi": ["con mèo", "nhảy"],
        "distractorsEn": ["cat", "jump"],
        "intent": "feeling",
        "difficulty": 1,
        "source": "builtin",
    },
    {
        "id": "sp_want_play",
        "topicId": "activity",
        "patternVi": "Con muốn đi chơi",
        "patternEn": "I want to play",
        "tokensVi": ["Con", "muốn", "đi", "chơi"],
        "tokensEn": ["I", "want", "to", "play"],
        "acceptedVariantsVi": ["Con muốn đi chơi", "Con muốn chơi", "Mình đi chơi nhé"],
        "acceptedVariantsEn": ["I want to play", "I want play", "Let's play"],
        "distractorsVi": ["cơm", "ngủ"],
        "distractorsEn": ["rice", "sleep"],
        "intent": "activity",
        "difficulty": 2,
        "source": "builtin",
    },
    {
        "id": "sp_more_please",
        "topicId": "core",
        "patternVi": "Cho con thêm nhé",
        "patternEn": "Give me more please",
        "tokensVi": ["Cho", "con", "thêm", "nhé"],
        "tokensEn": ["Give", "me", "more", "please"],
        "acceptedVariantsVi": ["Cho con thêm nhé", "Cho con thêm", "Con muốn thêm"],
        "acceptedVariantsEn": ["Give me more please", "More please", "I want more"],
        "distractorsVi": ["dừng", "bác sĩ"],
        "distractorsEn": ["stop", "doctor"],
        "intent": "request",
        "difficulty": 2,
        "source": "builtin",
    },
    {
        "id": "sp_need_toilet",
        "topicId": "body",
        "patternVi": "Con muốn đi vệ sinh",
        "patternEn": "I need the toilet",
        "tokensVi": ["Con", "muốn", "đi", "vệ sinh"],
        "tokensEn": ["I", "need", "the", "toilet"],
        "acceptedVariantsVi": ["Con muốn đi vệ sinh", "Đi vệ sinh", "Con cần đi vệ sinh"],
        "acceptedVariantsEn": ["I need the toilet", "I need toilet", "Toilet please"],
        "distractorsVi": ["vẽ tranh", "màu vàng"],
        "distractorsEn": ["draw", "yellow"],
        "intent": "need",
        "difficulty": 2,
        "source": "builtin",
    },
    {
        "id": "sp_thank_you",
        "topicId": "family",
        "patternVi": "Cảm ơn mẹ nhiều",
        "patternEn": "Thank you mom",
        "tokensVi": ["Cảm ơn", "mẹ", "nhiều"],
        "tokensEn": ["Thank you", "mom"],
        "acceptedVariantsVi": ["Cảm ơn mẹ nhiều", "Cảm ơn mẹ", "Con cảm ơn mẹ"],
        "acceptedVariantsEn": ["Thank you mom", "Thank you"],
        "distractorsVi": ["giận", "mưa"],
        "distractorsEn": ["angry", "rain"],
        "intent": "social",
        "difficulty": 1,
        "source": "builtin",
    },
]


def initialize(connection):
    connection.executescript("""
        CREATE TABLE IF NOT EXISTS device_card_reviews (
            profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
            locale TEXT NOT NULL CHECK(locale IN ('vi', 'en')),
            card_id TEXT NOT NULL,
            local_day TEXT NOT NULL,
            rating TEXT NOT NULL CHECK(rating IN ('again', 'remembered')),
            interval_days INTEGER NOT NULL CHECK(interval_days BETWEEN 1 AND 30),
            due_day TEXT NOT NULL,
            created_at INTEGER NOT NULL DEFAULT 0,
            dirty INTEGER NOT NULL DEFAULT 1,
            PRIMARY KEY(profile_id, locale, card_id, local_day)
        );
        CREATE INDEX IF NOT EXISTS device_card_reviews_day ON device_card_reviews(profile_id, local_day, locale);

        CREATE TABLE IF NOT EXISTS learning_sessions (
            session_id TEXT PRIMARY KEY,
            profile_id INTEGER NOT NULL DEFAULT 1 REFERENCES device_profile(id) ON DELETE CASCADE,
            activity_type TEXT NOT NULL CHECK(activity_type IN ('vocabulary', 'sentence_patterns', 'daily_lesson')),
            local_day TEXT NOT NULL,
            locale TEXT NOT NULL CHECK(locale IN ('vi', 'en')),
            content_version TEXT NOT NULL DEFAULT 'v4.2.2',
            status TEXT NOT NULL CHECK(status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED', 'INTERRUPTED')),
            current_step INTEGER NOT NULL DEFAULT 0,
            completed_items_json TEXT NOT NULL DEFAULT '[]',
            state_json TEXT NOT NULL DEFAULT '{}',
            started_at TEXT,
            updated_at TEXT NOT NULL,
            completed_at TEXT,
            UNIQUE(profile_id, activity_type, local_day, locale)
        );
        CREATE INDEX IF NOT EXISTS learning_sessions_lookup
            ON learning_sessions(profile_id, activity_type, local_day, locale);

        CREATE TABLE IF NOT EXISTS sentence_patterns (
            id TEXT PRIMARY KEY,
            topic_id TEXT NOT NULL DEFAULT 'core',
            pattern_vi TEXT NOT NULL,
            pattern_en TEXT NOT NULL DEFAULT '',
            tokens_vi_json TEXT NOT NULL DEFAULT '[]',
            tokens_en_json TEXT NOT NULL DEFAULT '[]',
            accepted_variants_vi_json TEXT NOT NULL DEFAULT '[]',
            accepted_variants_en_json TEXT NOT NULL DEFAULT '[]',
            distractors_vi_json TEXT NOT NULL DEFAULT '[]',
            distractors_en_json TEXT NOT NULL DEFAULT '[]',
            intent TEXT NOT NULL DEFAULT 'request',
            difficulty INTEGER NOT NULL DEFAULT 1,
            source TEXT NOT NULL DEFAULT 'studio',
            created_at TEXT NOT NULL
        );
    """)
    columns = {row["name"] for row in connection.execute("PRAGMA table_info(device_card_reviews)")}
    if "created_at" not in columns:
        connection.execute("ALTER TABLE device_card_reviews ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0")
        connection.execute("ALTER TABLE device_card_reviews ADD COLUMN dirty INTEGER NOT NULL DEFAULT 1")
        connection.execute("UPDATE device_card_reviews SET created_at = COALESCE(strftime('%s', local_day), 0)")


def _default_session(activity_type: str, local_day: str, locale: str, persisted: bool) -> dict:
    return {
        "sessionId": f"ls_{activity_type}_{local_day}_{locale}",
        "activityType": activity_type,
        "day": local_day,
        "locale": locale,
        "contentVersion": CONTENT_VERSION,
        "status": "NOT_STARTED",
        "currentStep": 0,
        "completedItems": [],
        "state": {},
        "startedAt": None,
        "updatedAt": None,
        "completedAt": None,
        "persisted": persisted,
    }


def _row_to_session(row, persisted: bool = True) -> dict:
    return {
        "sessionId": row["session_id"],
        "activityType": row["activity_type"],
        "day": row["local_day"],
        "locale": row["locale"],
        "contentVersion": row["content_version"],
        "status": row["status"],
        "currentStep": int(row["current_step"] or 0),
        "completedItems": json.loads(row["completed_items_json"] or "[]"),
        "state": json.loads(row["state_json"] or "{}"),
        "startedAt": row["started_at"],
        "updatedAt": row["updated_at"],
        "completedAt": row["completed_at"],
        "persisted": persisted,
    }


def get_learning_session(
    connection,
    activity_type: str,
    local_day: str,
    locale: str,
    persist_enabled: bool = True,
    memory_store: dict | None = None,
) -> dict:
    if activity_type not in ACTIVITY_TYPES:
        raise ValueError("Loại hoạt động học tập không hợp lệ.")
    if locale not in ("vi", "en"):
        raise ValueError("Ngôn ngữ học tập không hợp lệ.")

    key = (activity_type, local_day, locale)
    if not persist_enabled:
        if memory_store is not None and key in memory_store:
            return {**memory_store[key], "persisted": False}
        return _default_session(activity_type, local_day, locale, persisted=False)

    row = connection.execute(
        """
        SELECT * FROM learning_sessions
        WHERE profile_id = 1 AND activity_type = ? AND local_day = ? AND locale = ?
        """,
        (activity_type, local_day, locale),
    ).fetchone()
    if row is None:
        return _default_session(activity_type, local_day, locale, persisted=True)
    return _row_to_session(row, persisted=True)


def upsert_learning_session(
    connection,
    activity_type: str,
    local_day: str,
    locale: str,
    payload: dict,
    persist_enabled: bool = True,
    memory_store: dict | None = None,
) -> dict:
    """Idempotently save operational learning progress (survives tab switch, reload, and restart)."""
    existing = get_learning_session(
        connection, activity_type, local_day, locale,
        persist_enabled=persist_enabled, memory_store=memory_store,
    )
    now = _utc_now()
    completed = list(existing["completedItems"])

    if isinstance(payload.get("completedItems"), list):
        for raw_id in payload["completedItems"]:
            item_id = str(raw_id).strip()[:80]
            if item_id and item_id not in completed:
                completed.append(item_id)

    single_item = str(payload.get("completedItemId") or "").strip()[:80]
    if single_item and single_item not in completed:
        completed.append(single_item)

    raw_step = payload.get("currentStep")
    if isinstance(raw_step, int) and not isinstance(raw_step, bool) and raw_step >= 0:
        current_step = raw_step
    else:
        current_step = max(existing["currentStep"], len(completed))

    requested_status = str(payload.get("status") or "").strip().upper()
    if requested_status in SESSION_STATUSES:
        status = requested_status
    elif completed or current_step > 0:
        status = "IN_PROGRESS"
    else:
        status = existing["status"]

    # Never regress a COMPLETED session back to NOT_STARTED accidentally
    if existing["status"] == "COMPLETED" and status == "NOT_STARTED":
        status = "COMPLETED"

    state = dict(existing.get("state") or {})
    if isinstance(payload.get("state"), dict):
        for k, v in payload["state"].items():
            if isinstance(k, str) and len(k) <= 60:
                state[k] = v

    started_at = existing["startedAt"] or (now if status != "NOT_STARTED" else None)
    completed_at = existing["completedAt"] or (now if status == "COMPLETED" else None)
    content_version = str(payload.get("contentVersion") or existing["contentVersion"] or CONTENT_VERSION)[:32]
    session_id = existing["sessionId"]

    record = {
        "sessionId": session_id,
        "activityType": activity_type,
        "day": local_day,
        "locale": locale,
        "contentVersion": content_version,
        "status": status,
        "currentStep": current_step,
        "completedItems": completed,
        "state": state,
        "startedAt": started_at,
        "updatedAt": now,
        "completedAt": completed_at,
        "persisted": persist_enabled,
    }

    if not persist_enabled:
        if memory_store is not None:
            memory_store[(activity_type, local_day, locale)] = record
        return record

    connection.execute(
        """
        INSERT INTO learning_sessions
            (session_id, profile_id, activity_type, local_day, locale, content_version, status,
             current_step, completed_items_json, state_json, started_at, updated_at, completed_at)
        VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(profile_id, activity_type, local_day, locale) DO UPDATE SET
            content_version = excluded.content_version,
            status = excluded.status,
            current_step = excluded.current_step,
            completed_items_json = excluded.completed_items_json,
            state_json = excluded.state_json,
            started_at = COALESCE(learning_sessions.started_at, excluded.started_at),
            updated_at = excluded.updated_at,
            completed_at = COALESCE(learning_sessions.completed_at, excluded.completed_at)
        """,
        (
            session_id,
            activity_type,
            local_day,
            locale,
            content_version,
            status,
            current_step,
            json.dumps(completed, ensure_ascii=False),
            json.dumps(state, ensure_ascii=False),
            started_at,
            now,
            completed_at,
        ),
    )
    return record


def list_sentence_patterns(connection) -> list[dict]:
    """Return built-in curated sentence patterns plus parent-approved studio sentence patterns."""
    items = [dict(item) for item in BUILTIN_SENTENCE_PATTERNS]
    rows = connection.execute(
        "SELECT * FROM sentence_patterns ORDER BY created_at DESC LIMIT 60"
    ).fetchall()
    seen_vi = {it["patternVi"].strip().casefold() for it in items}
    for row in rows:
        p_vi = str(row["pattern_vi"]).strip()
        if not p_vi or p_vi.casefold() in seen_vi:
            continue
        seen_vi.add(p_vi.casefold())
        items.append({
            "id": row["id"],
            "topicId": row["topic_id"],
            "patternVi": p_vi,
            "patternEn": row["pattern_en"] or "",
            "tokensVi": json.loads(row["tokens_vi_json"] or "[]"),
            "tokensEn": json.loads(row["tokens_en_json"] or "[]"),
            "acceptedVariantsVi": json.loads(row["accepted_variants_vi_json"] or "[]"),
            "acceptedVariantsEn": json.loads(row["accepted_variants_en_json"] or "[]"),
            "distractorsVi": json.loads(row["distractors_vi_json"] or "[]"),
            "distractorsEn": json.loads(row["distractors_en_json"] or "[]"),
            "intent": row["intent"] or "request",
            "difficulty": int(row["difficulty"] or 1),
            "source": row["source"] or "studio",
        })
    return items


def save_sentence_patterns(connection, topic_id: str, patterns: list[dict], source: str = "studio") -> list[str]:
    """Persist approved sentence patterns from Content Studio into SQLite."""
    saved_ids: list[str] = []
    now = _utc_now()
    for raw in patterns[:20]:
        if not isinstance(raw, dict):
            continue
        if raw.get("selected") is False:
            continue
        pattern_vi = " ".join(str(raw.get("patternVi") or raw.get("vi") or "").strip().split())[:120]
        if not pattern_vi or len(pattern_vi.split()) < 2:
            continue
        pattern_en = " ".join(str(raw.get("patternEn") or raw.get("en") or "").strip().split())[:120]
        tokens_vi = [str(t).strip() for t in (raw.get("tokensVi") or pattern_vi.split()) if str(t).strip()][:8]
        tokens_en = [str(t).strip() for t in (raw.get("tokensEn") or (pattern_en.split() if pattern_en else [])) if str(t).strip()][:8]
        variants_vi = [pattern_vi] + [
            str(v).strip() for v in (raw.get("acceptedVariantsVi") or []) if str(v).strip() and str(v).strip() != pattern_vi
        ]
        variants_en = ([pattern_en] if pattern_en else []) + [
            str(v).strip() for v in (raw.get("acceptedVariantsEn") or []) if str(v).strip() and str(v).strip() != pattern_en
        ]
        distractors_vi = [str(d).strip() for d in (raw.get("distractorsVi") or ["ngủ", "mưa"]) if str(d).strip()][:4]
        distractors_en = [str(d).strip() for d in (raw.get("distractorsEn") or ["sleep", "rain"]) if str(d).strip()][:4]
        pid = f"sp_{secrets.token_urlsafe(8)}"
        connection.execute(
            """
            INSERT OR REPLACE INTO sentence_patterns
                (id, topic_id, pattern_vi, pattern_en, tokens_vi_json, tokens_en_json,
                 accepted_variants_vi_json, accepted_variants_en_json,
                 distractors_vi_json, distractors_en_json, intent, difficulty, source, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                pid,
                topic_id or "core",
                pattern_vi,
                pattern_en,
                json.dumps(tokens_vi, ensure_ascii=False),
                json.dumps(tokens_en, ensure_ascii=False),
                json.dumps(variants_vi, ensure_ascii=False),
                json.dumps(variants_en, ensure_ascii=False),
                json.dumps(distractors_vi, ensure_ascii=False),
                json.dumps(distractors_en, ensure_ascii=False),
                str(raw.get("intent") or "request")[:32],
                max(1, min(3, int(raw.get("difficulty") or 1))),
                source[:40],
                now,
            ),
        )
        saved_ids.append(pid)
    return saved_ids


def card_usage(connection, day, window_days=7):
    span = max(1, int(window_days))
    start = (day - timedelta(days=span - 1)).isoformat()
    end = day.isoformat()
    by_card = {}

    def add(card_id, local_day, kind):
        counts = by_card.setdefault(card_id, {}).setdefault(local_day, {"aac": 0, "practice": 0, "review": 0})
        counts[kind] += 1

    for entry in connection.execute("""
        SELECT local_day, kind, card_ids FROM device_events
        WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
          AND kind IN ('aac', 'practice') AND card_ids != '[]'
    """, (start, end)):
        for card_id in json.loads(entry["card_ids"]):
            add(card_id, entry["local_day"], entry["kind"])

    for entry in connection.execute("""
        SELECT local_day, card_id FROM device_card_reviews
        WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
    """, (start, end)):
        add(entry["card_id"], entry["local_day"], "review")
    return by_card


def _latest_reviews(connection, locale, day):
    return {row["card_id"]: row for row in connection.execute("""
        SELECT r.card_id, r.local_day, r.due_day FROM device_card_reviews AS r
        JOIN (
            SELECT card_id, MAX(local_day) AS local_day FROM device_card_reviews
            WHERE profile_id = 1 AND locale = ? AND local_day <= ? GROUP BY card_id
        ) AS latest ON latest.card_id = r.card_id AND latest.local_day = r.local_day
        WHERE r.profile_id = 1 AND r.locale = ?
    """, (locale, day, locale))}


def plan(connection, cards, locale, day, personalized, memory_store: dict | None = None):
    today = day.isoformat()
    visible = [card["id"] for card in cards if not card.get("hidden") and card.get(locale)]
    reviews = _latest_reviews(connection, locale, today) if personalized else {}
    counts = card_usage(connection, day) if personalized else {}

    # Also consult operational learning_sessions so tab switching / reload NEVER resets progress to 0!
    session = get_learning_session(
        connection, "vocabulary", today, locale,
        persist_enabled=personalized, memory_store=memory_store,
    )
    session_completed_ids = set(session["completedItems"])

    review_completed_ids = {cid for cid, rev in reviews.items() if rev["local_day"] == today}
    all_completed_today = review_completed_ids | session_completed_ids
    completed = min(DAILY_LIMIT, len(all_completed_today))

    due, next_cards = [], []
    for card_id in visible:
        if card_id in all_completed_today:
            continue
        review = reviews.get(card_id)
        if review:
            if review["local_day"] != today and review["due_day"] <= today:
                due.append({"cardId": card_id, "reason": "due", "dueDay": review["due_day"]})
        else:
            usage = sum(count["aac"] + count["practice"] for count in counts.get(card_id, {}).values())
            next_cards.append((usage, {"cardId": card_id, "reason": "familiar" if usage else "new", "dueDay": None}))
    due.sort(key=lambda item: item["dueDay"])
    next_cards.sort(key=lambda entry: -entry[0])
    items = (due + [item for _, item in next_cards])[: max(0, DAILY_LIMIT - completed)]
    return {"day": today, "personalized": personalized, "completed": completed, "items": items, "session": session}


def record_review(connection, card_id, locale, day, rating):
    previous = connection.execute("""
        SELECT local_day, interval_days, due_day FROM device_card_reviews
        WHERE profile_id = 1 AND locale = ? AND card_id = ?
        ORDER BY local_day DESC LIMIT 1
    """, (locale, card_id)).fetchone()
    today = day.isoformat()
    if previous and (previous["local_day"] >= today or previous["due_day"] > today):
        return False
    if connection.execute("""
        SELECT COUNT(*) FROM device_card_reviews WHERE profile_id = 1 AND locale = ? AND local_day = ?
    """, (locale, today)).fetchone()[0] >= DAILY_LIMIT:
        return False
    if previous is None:
        interval = 2 if rating == "remembered" else 1
    else:
        interval = min(30, 2 * previous["interval_days"]) if rating == "remembered" else 1
    due = date.fromordinal(min(date.max.toordinal(), day.toordinal() + interval))
    connection.execute("""
        INSERT INTO device_card_reviews(profile_id, locale, card_id, local_day, rating, interval_days, due_day, created_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    """, (locale, card_id, today, rating, interval, due.isoformat(), int(time.time())))
    return True
