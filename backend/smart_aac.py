"""AAC prediction facade: preserves V4.1 weighted n-gram baseline and exposes EVE 4.2 Intelligent AAC."""

from __future__ import annotations

import json
from collections import Counter
from datetime import date, timedelta

from . import intelligent_aac

SUGGESTION_LIMIT = 3
CONTEXT_LIMIT = 3
LOOKBACK_DAYS = 30


def v41_ngram_scores(connection, day: date, prefix: list[str], visible: set[str]) -> dict[str, float]:
    """Compute normalized [0, 1] recency-weighted n-gram scores from local consented AAC events."""
    context = tuple(prefix[-CONTEXT_LIMIT:])
    matches = [Counter() for _ in range(len(context) + 1)]
    start = day - timedelta(days=LOOKBACK_DAYS - 1)
    for event in connection.execute("""
        SELECT local_day, card_ids FROM device_events
        WHERE profile_id = 1 AND kind = 'aac' AND card_ids != '[]' AND local_day BETWEEN ? AND ?
        ORDER BY local_day DESC, created_at DESC, id DESC LIMIT 256
    """, (start.isoformat(), day.isoformat())):
        sentence = tuple(json.loads(event["card_ids"]))
        weight = LOOKBACK_DAYS - (day - date.fromisoformat(event["local_day"])).days
        if weight <= 0:
            continue
        for index, card_id in enumerate(sentence):
            if card_id not in visible:
                continue
            matches[0][card_id] += weight
            for size in range(1, min(index, len(context)) + 1):
                if sentence[index - size:index] == context[-size:]:
                    matches[size][card_id] += weight

    raw: dict[str, float] = {}
    for card_id in matches[0]:
        # Higher-order context matches weigh exponentially more than unigrams
        score = 0.0
        for order, bucket in enumerate(matches):
            if bucket[card_id]:
                score += bucket[card_id] * (10.0 ** order)
        raw[card_id] = score
    if not raw:
        return {}
    peak = max(raw.values())
    return {cid: (val / peak) for cid, val in raw.items()} if peak > 0 else {}


def suggestions(connection, day, prefix, visible):
    """V4.1 baseline weighted n-gram next-card prediction (kept intact for legacy compatibility & benchmark)."""
    context = tuple(prefix[-CONTEXT_LIMIT:])
    matches = [Counter() for _ in range(len(context) + 1)]
    start = day - timedelta(days=LOOKBACK_DAYS - 1)
    for event in connection.execute("""
        SELECT local_day, card_ids FROM device_events
        WHERE profile_id = 1 AND kind = 'aac' AND card_ids != '[]' AND local_day BETWEEN ? AND ?
        ORDER BY local_day DESC, created_at DESC, id DESC LIMIT 256
    """, (start.isoformat(), day.isoformat())):
        sentence = tuple(json.loads(event["card_ids"]))
        weight = LOOKBACK_DAYS - (day - date.fromisoformat(event["local_day"])).days
        for index, card_id in enumerate(sentence):
            if card_id not in visible:
                continue
            matches[0][card_id] += weight
            for size in range(1, min(index, len(context)) + 1):
                if sentence[index - size:index] == context[-size:]:
                    matches[size][card_id] += weight
    candidates = matches[0]
    return sorted(
        candidates,
        key=lambda card_id: (*(-bucket[card_id] for bucket in reversed(matches)), card_id),
    )[:SUGGESTION_LIMIT]


def analyze_aac(**kwargs):
    """EVE 4.2 Multi-Layer Intelligent AAC Engine entry point (Pipeline B)."""
    return intelligent_aac.analyze_aac(**kwargs)
