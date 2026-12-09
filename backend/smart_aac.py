"""Predict the next card from local ordered AAC events."""

import json
from collections import Counter
from datetime import date, timedelta


SUGGESTION_LIMIT = 3
CONTEXT_LIMIT = 3
LOOKBACK_DAYS = 30


def suggestions(connection, day, prefix, visible):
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
