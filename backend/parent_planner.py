"""Device-local weekly drafts and parent-approved activities."""

import json
from datetime import timedelta

from . import adaptive_learning

GOALS = {
    "needs": ("water", "milk", "eat", "drink"),
    "feelings": ("happy", "sad", "no", "stop"),
    "routines": ("wash", "bathroom", "rest", "sleep"),
    "help": ("help", "please", "thanks", "friend"),
    "choice": ("play", "read", "draw", "walk"),
}
DAYS = ("needs", "feelings", "review", "routines", "help", "choice", "rest")


def initialize(connection):
    connection.execute("""
        CREATE TABLE IF NOT EXISTS device_week_plans (
            profile_id INTEGER NOT NULL REFERENCES device_profile(id) ON DELETE CASCADE,
            week TEXT NOT NULL, locale TEXT NOT NULL CHECK(locale IN ('vi', 'en')),
            draft TEXT, approved TEXT, revision INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(profile_id, week, locale)
        )
    """)


def monday(day):
    return day - timedelta(days=day.weekday())


def read(connection, day, locale):
    stored = connection.execute("""
        SELECT draft, approved, revision FROM device_week_plans WHERE profile_id=1 AND week=? AND locale=?
    """, (monday(day).isoformat(), locale)).fetchone()
    return {key: json.loads(stored[key]) if stored and stored[key] else None for key in ("draft", "approved")} | {
        "week": monday(day).isoformat(), "revision": stored["revision"] if stored else 0,
    }


def suggest(connection, cards, locale, day, history):
    available = {card["id"] for card in cards if not card.get("hidden") and card.get(locale)}
    daily = adaptive_learning.plan(connection, cards, locale, day, history)
    counts = adaptive_learning.card_usage(connection, day) if history else {}
    usage = {card_id: sum(row["aac"] for row in by_day.values()) for card_id, by_day in counts.items()}
    review = [{"id": item["cardId"], "reason": item["reason"]} for item in daily["items"][:4]]
    rows = []
    for goal in DAYS:
        chosen = sorted((card_id for card_id in GOALS.get(goal, ()) if card_id in available),
                        key=lambda card_id: -usage.get(card_id, 0))
        rows.append({"goal": goal, "cards": review if goal == "review" else [
            {"id": card_id, "reason": "familiar" if usage.get(card_id) else "goal"} for card_id in chosen
        ]})
    return rows


def write(connection, week, locale, state, draft, approved):
    connection.execute("""
        INSERT INTO device_week_plans(profile_id,week,locale,draft,approved,revision)
        VALUES(1,?,?,?,?,?)
        ON CONFLICT(profile_id,week,locale) DO UPDATE SET
            draft=excluded.draft, approved=excluded.approved, revision=excluded.revision
    """, (week, locale, json.dumps(draft) if draft is not None else None,
          json.dumps(approved) if approved is not None else None, state["revision"] + 1))


def today(connection, day, cards):
    approved = {}
    for stored in connection.execute("""
        SELECT locale,approved FROM device_week_plans WHERE profile_id=1 AND week=? AND approved IS NOT NULL
    """, (monday(day).isoformat(),)):
        locale = stored["locale"]
        item = json.loads(stored["approved"])[day.weekday()]
        visible = {card["id"] for card in cards if card.get(locale) and not card.get("hidden")}
        approved[locale] = {**item, "cards": [card for card in item["cards"] if card["id"] in visible]}
    return approved
