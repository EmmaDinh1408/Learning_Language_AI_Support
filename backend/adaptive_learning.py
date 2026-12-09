"""Build a daily vocabulary plan from local reviews and recent card usage."""

import json
from datetime import date, timedelta


DAILY_LIMIT = 5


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
            PRIMARY KEY(profile_id, locale, card_id, local_day)
        );
        CREATE INDEX IF NOT EXISTS device_card_reviews_day ON device_card_reviews(profile_id, local_day, locale);
    """)


def card_usage(connection, day):
    start = (day - timedelta(days=6)).isoformat()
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


def plan(connection, cards, locale, day, personalized):
    today = day.isoformat()
    visible = [card["id"] for card in cards if not card.get("hidden") and card.get(locale)]
    reviews = _latest_reviews(connection, locale, today) if personalized else {}
    counts = card_usage(connection, day) if personalized else {}
    completed = min(DAILY_LIMIT, sum(review["local_day"] == today for review in reviews.values()))
    due, next_cards = [], []
    for card_id in visible:
        review = reviews.get(card_id)
        if review:
            if review["local_day"] != today and review["due_day"] <= today:
                due.append({"cardId": card_id, "reason": "due", "dueDay": review["due_day"]})
        else:
            usage = sum(count["aac"] + count["practice"] for count in counts.get(card_id, {}).values())
            next_cards.append((usage, {"cardId": card_id, "reason": "familiar" if usage else "new", "dueDay": None}))
    due.sort(key=lambda item: item["dueDay"])
    next_cards.sort(key=lambda entry: -entry[0])
    items = (due + [item for _, item in next_cards])[:DAILY_LIMIT - completed]
    return {"day": today, "personalized": personalized, "completed": completed, "items": items}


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
        INSERT INTO device_card_reviews(profile_id, locale, card_id, local_day, rating, interval_days, due_day)
        VALUES (1, ?, ?, ?, ?, ?, ?)
    """, (locale, card_id, today, rating, interval, due.isoformat()))
    return True
