"""Evaluate Smart AAC on a deterministic synthetic, chronological holdout."""

import json
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory
from time import perf_counter
from uuid import uuid4

from backend.server import Database
from backend.smart_aac import suggestions
from backend.workspace import CONTENT, Workspace


START = date(2026, 11, 1)
COMMON = [
    ["I", "want", "drink", "water"], ["I", "want", "drink", "milk"],
    ["I", "want", "eat", "rice"], ["I", "want", "eat", "banana"],
    ["I", "want", "play", "friend"], ["I", "hurt", "help"],
    ["please", "read", "more"], ["I", "want", "rest"], ["I", "eat", "soup"],
]
HOLDOUT_ONLY = [
    ["I", "want", "drink", "soup"], ["I", "want", "eat", "bread"],
    ["I", "want", "draw"], ["I", "want", "drink", "more"], ["please", "listen", "more"],
]


def percentile(samples, fraction):
    ordered = sorted(samples)
    return ordered[max(0, min(len(ordered) - 1, int(len(ordered) * fraction + 0.999999) - 1))]


def baseline_counts(training):
    frequency = Counter()
    bigrams = defaultdict(Counter)
    trigrams = defaultdict(Counter)
    for _, sentence in training:
        frequency.update(sentence)
        for previous, following in zip(sentence, sentence[1:]):
            bigrams[previous][following] += 1
        for first, previous, following in zip(sentence, sentence[1:], sentence[2:]):
            trigrams[first, previous][following] += 1
    return frequency, bigrams, trigrams


def main():
    random = Random(35)
    cards = {card["id"]: card["category"] for card in CONTENT["cards"]}
    training = [(START + timedelta(days=index // 4), random.choice(COMMON)) for index in range(80)]
    holdout = [(START + timedelta(days=20 + index // 4), random.choice(COMMON + HOLDOUT_ONLY)) for index in range(32)]
    frequency, bigrams, trigrams = baseline_counts(training)
    results = {name: Counter() for name in ("most_frequent", "bigram", "trigram", "smart_aac", "context_candidate")}
    # A synthetic schedule known before prediction, independent of holdout answers.
    context_categories = ("food", "activity", "need", None)
    eligible = 0
    latencies = []
    with TemporaryDirectory() as directory:
        workspace = Workspace(Database(Path(directory) / "benchmark.sqlite3"))
        workspace.authorize_parent("123456", "Synthetic")
        with workspace.database.connect() as connection:
            connection.executemany("""
                INSERT INTO device_events(id, profile_id, kind, local_day, created_at, dirty, card_ids)
                VALUES (?, 1, 'aac', ?, ?, 0, ?)
            """, [
                (str(uuid4()), day.isoformat(), index, json.dumps(sentence))
                for index, (day, sentence) in enumerate(training)
            ])
            assert max(day for day, _ in training) < min(day for day, _ in holdout)
            for day, sentence in holdout:
                for position, expected in enumerate(sentence[1:], start=1):
                    prefix = sentence[:position]
                    previous = prefix[-1]
                    started = perf_counter()
                    ranked = suggestions(connection, day, prefix, cards)
                    latencies.append((perf_counter() - started) * 1000)
                    frequent = sorted(frequency, key=lambda card: (-frequency[card], card))[:3]
                    bigram = bigrams.get(previous, Counter())
                    trigram = trigrams.get(tuple(prefix[-2:]), Counter())
                    context = context_categories[(day - START).days % len(context_categories)]
                    # Only reorder the visible suggestion row. The board stays in its original order.
                    weighted = sorted(enumerate(ranked), key=lambda item: (item[0] - 1.1 * (cards[item[1]] == context), item[0]))
                    methods = {
                        "most_frequent": frequent,
                        "bigram": sorted(frequency, key=lambda card: (-bigram[card], -frequency[card], card))[:3],
                        "trigram": sorted(frequency, key=lambda card: (-trigram[card], -bigram[card], -frequency[card], card))[:3],
                        "smart_aac": ranked,
                        "context_candidate": [card for _, card in weighted],
                    }
                    # One category tap can be avoided if the grid was filtered by the previous card's category.
                    different_category = cards[previous] != cards[expected]
                    eligible += different_category
                    for name, predictions in methods.items():
                        metrics = results[name]
                        metrics["covered"] += bool(predictions)
                        metrics["top_1_hits"] += predictions[:1] == [expected]
                        metrics["top_3_hits"] += expected in predictions
                        metrics["potential_category_taps_saved"] += different_category and expected in predictions
    total = len(latencies)
    print(json.dumps({
        "training_sentences": len(training), "holdout_sentences": len(holdout), "predictions": total,
        "eligible_category_switches": eligible,
        "smart_aac_p95_backend_ms": round(percentile(latencies, 0.95), 2),
        "methods": {name: {**counts,
            "top_1_pct": round(100 * counts["top_1_hits"] / total, 1),
            "top_3_pct": round(100 * counts["top_3_hits"] / total, 1),
            "coverage_pct": round(100 * counts["covered"] / total, 1),
        } for name, counts in results.items()},
    }, indent=2))


if __name__ == "__main__":
    main()
