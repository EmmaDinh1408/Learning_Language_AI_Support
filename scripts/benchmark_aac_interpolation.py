"""Compare interpolated contexts on disjoint chronological synthetic AAC data."""

import json
from collections import Counter, defaultdict
from datetime import timedelta
from itertools import product
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory
from uuid import UUID

from backend.server import Database
from backend.smart_aac import suggestions
from backend.workspace import CONTENT, Workspace
from scripts.benchmark_smart_aac import START


PREFERENCES = {
    ("I", "want", "drink"): ("water", "milk"),
    ("I", "want", "eat"): ("rice", "banana", "bread", "soup", "apple", "cookie"),
    ("I", "want", "play"): ("friend", "more"),
    ("I", "want", "read"): ("more", "please", "friend"),
    ("I", "hurt"): ("help", "rest"),
    ("I", "want", "rest"): ("please", "more"),
    ("I", "want"): ("bathroom", "home", "school"),
    ("please", "help"): ("I", "more", "stop"),
    ("I", "no", "want"): ("stop", "eat", "more"),
    ("please", "eat"): ("rice", "bread", "soup"),
    ("please", "drink"): ("water", "milk"),
}


def corpus(seed, count, first_day, days, cards, variation):
    random = Random(seed)
    rows = []
    for index in range(count):
        prefix = random.choice(tuple(PREFERENCES))
        choices = PREFERENCES[prefix]
        preferred = (index % days + variation) % len(choices)
        word = choices[preferred] if random.random() < 0.66 else random.choice(choices)
        sentence = (*prefix, word)
        if not all(card in cards for card in sentence):
            raise ValueError(f"Unknown card in benchmark: {sentence}")
        day = START + timedelta(days=first_day + index * days // count)
        rows.append((day, sentence))
    return rows


def fit(training):
    counts = defaultdict(Counter)
    for _, sentence in training:
        for position, expected in enumerate(sentence):
            for size in range(min(position, 3) + 1):
                counts[tuple(sentence[position - size:position])][expected] += 1
    return {context: {card: count / counter.total() for card, count in counter.items()}
            for context, counter in counts.items()}


def predict(prefix, weights, probabilities):
    scores = Counter()
    for size, weight in enumerate(weights, start=1):
        evidence = probabilities.get(tuple(prefix[-size:]), {}) if len(prefix) >= size else {}
        for card, likelihood in evidence.items():
            scores[card] += weight * likelihood
    if not any(scores.values()):
        scores.update(probabilities[()])
    return sorted((card for card in scores if scores[card] > 0), key=lambda card: (-scores[card], card))[:3]


def cases(rows, cards):
    return [(day, sentence[:i], expected, cards[sentence[i - 1]] != cards[expected])
            for day, sentence in rows for i, expected in enumerate(sentence[1:], start=1)]


def metrics(samples, rank):
    hits = Counter()
    for day, prefix, word, crossing in samples:
        ranked = rank(day, prefix)
        hits["covered"] += bool(ranked)
        hits["top1"] += list(ranked[:1]) == [word]
        hits["top3"] += word in ranked
        hits["eligible"] += crossing
        hits["saved"] += crossing and word in ranked
    return {**hits, "predictions": len(samples), "top1_pct": round(100 * hits["top1"] / len(samples), 1),
            "top3_pct": round(100 * hits["top3"] / len(samples), 1)}


def main():
    cards = {card["id"]: card["category"] for card in CONTENT["cards"]}
    train = corpus(71, 144, 0, 12, cards, 0)
    validation = corpus(72, 64, 12, 7, cards, 1)
    test = corpus(73, 64, 19, 7, cards, 2)
    assert train[-1][0] < validation[0][0] <= validation[-1][0] < test[0][0]
    probabilities = fit(train)
    validation_cases, test_cases = cases(validation, cards), cases(test, cards)
    # Learn weights on validation; inspect the test cases once after selecting them.
    options = [tuple(value / 10 for value in values) for values in product(range(1, 9), repeat=3) if sum(values) == 10]
    def validation_score(weights):
        result = metrics(validation_cases, lambda _, prefix: predict(prefix, weights, probabilities))
        return result["top1"], result["top3"], weights
    selected = max(options, key=validation_score)
    with TemporaryDirectory() as directory:
        workspace = Workspace(Database(Path(directory) / "aac.sqlite3"))
        workspace.authorize_parent("123456", "Synthetic")
        with workspace.database.connect() as con:
            con.executemany("""INSERT INTO device_events(id,profile_id,kind,local_day,created_at,dirty,card_ids)
                VALUES (?,1,'aac',?,?,0,?)""", [(str(UUID(int=index + 1)), day.isoformat(), index, json.dumps(sentence))
                for index, (day, sentence) in enumerate(train)])
            baseline = metrics(test_cases, lambda day, prefix: suggestions(con, day, prefix, cards))
    print(json.dumps({"sentences": [len(train), len(validation), len(test)], "weights": selected,
                      "baseline": baseline,
                      "interpolation": metrics(test_cases, lambda _, prefix: predict(prefix, selected, probabilities))},
                     indent=2))


if __name__ == "__main__":
    main()
