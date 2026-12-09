"""Compare a local embedding experiment with the shipped bilingual retriever."""

import argparse
import hashlib
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen

from model.knowledge import CATALOG, retrieve
from scripts.benchmark_knowledge import CASES, FOLLOWUP


def embed(url, sentences):
    vectors = {}
    for start in range(0, len(sentences), 8):
        batch = sentences[start:start + 8]
        request = Request(url, data=json.dumps({"input": batch}).encode(),
                          headers={"Content-Type": "application/json"})
        with urlopen(request, timeout=90) as response:
            records = sorted(json.load(response)["data"], key=lambda row: row["index"])
        if [row["index"] for row in records] != list(range(len(batch))):
            raise ValueError("Expected one ordered embedding for each input.")
        for sentence, row in zip(batch, records, strict=True):
            values = row["embedding"]
            norm = math.sqrt(sum(value * value for value in values))
            if not math.isfinite(norm) or not norm:
                raise ValueError("Embedding has an invalid norm.")
            vectors[sentence] = tuple(value / norm for value in values)
    return vectors


def rank(query, references, vectors):
    results = {}
    for label, phrase in references:
        score = sum(a * b for a, b in zip(vectors[query], vectors[phrase], strict=True))
        results[label] = max(score, results.get(label, -1.0))
    first, second = sorted(results.items(), key=lambda row: (-row[1], row[0]))[:2]
    return first[0], first[1], first[1] - second[1]


def evaluate(data, predict):
    rows = [{"locale": locale, "question": question, "expected": expected,
             "retrieved": predict(locale, question)}
            for locale, cases in data.items() for question, expected in cases]
    known = [row for row in rows if row["expected"] is not None]
    ood = [row for row in rows if row["expected"] is None]
    return {"in_scope": len(known),
            "correct": sum(row["retrieved"] == row["expected"] for row in known),
            "known_abstained": sum(row["retrieved"] is None for row in known),
            "known_wrong": sum(row["retrieved"] not in (None, row["expected"]) for row in known),
            "outside_scope": len(ood), "rejected": sum(row["retrieved"] is None for row in ood),
            "cases": rows}


def baseline(locale, question):
    reply = retrieve(question, locale)
    return reply.entry_id if reply else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18184)
    args = parser.parse_args()
    references = {locale: [(entry["id"], question) for entry in CATALOG["entries"]
                           if entry["review_status"] == "approved"
                           for question in entry["questions"][locale]] for locale in CASES}
    sentences = list(dict.fromkeys(
        [phrase for rows in references.values() for _, phrase in rows]
        + [question for data in (CASES, FOLLOWUP) for rows in data.values() for question, _ in rows]))
    vectors = embed(f"http://127.0.0.1:{args.port}/v1/embeddings", sentences)
    scores = {(locale, question): rank(question, references[locale], vectors)
              for data in (CASES, FOLLOWUP) for locale, rows in data.items() for question, _ in rows}

    def candidate(locale, question, score_floor, margin_floor):
        label, score, margin = scores[locale, question]
        return label if score >= score_floor and margin >= margin_floor else None

    best = None
    # Freeze the confidence gates using only the known 3.7 regression set.
    for minimum_score in [0.50, 0.55, 0.60, 0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 0.99, 1.01]:
        for minimum_margin in [0.0, 0.01, 0.025, 0.05, 0.075, 0.10, 0.15, 0.20, 0.30]:
            metrics = evaluate(CASES, lambda locale, question: candidate(locale, question, minimum_score, minimum_margin))
            quality = (metrics["rejected"], -metrics["known_wrong"], metrics["correct"], minimum_score, minimum_margin)
            if best is None or quality > best:
                best = quality
    score_floor, margin_floor = best[-2:]

    def frozen_candidate(locale, question):
        return candidate(locale, question, score_floor, margin_floor)

    print(json.dumps({
        "catalog_sha256": hashlib.sha256(Path("model/knowledge.json").read_bytes()).hexdigest(),
        "score_floor": score_floor, "margin_floor": margin_floor,
        "calibration": evaluate(CASES, frozen_candidate),
        "new_baseline": evaluate(FOLLOWUP, baseline),
        "new_candidate": evaluate(FOLLOWUP, frozen_candidate),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
