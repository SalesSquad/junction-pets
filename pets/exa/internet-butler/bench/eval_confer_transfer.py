#!/usr/bin/env python3
"""Frozen external conditional-entailment transfer check, independent of ContractNLI.
Dataset: Conditional-NLI/CONFER (CC BY 4.0); cite upstream README.
No training, provider calls, threshold fitting, or row text in reports.
"""
import argparse
from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path
import sys
import time
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "gpu"))
from typed_shadow import EncoderBackend, SCHEMA, analyze

REV = "e466a2f794da51e3cfc624a51196d6051283da1d"
DATA = "0daf1ce4b0f97cdd4eafda78f6c4da831cbeef8ee444f2050fd313dbf0436dc5"
ENCODER = "2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"
THRESHOLD = .8
OPTIONS = {
    "E": "The statement must be true if the passage is true.",
    "C": "The statement must be false if the passage is true.",
    "N": "The passage does not determine whether the statement is true or false.",
}


def stats():
    return {"gold": Counter(), "review": 0, "prediction": Counter(), "correct": Counter(),
            "falseDecisiveOnUnknown": 0, "confusion": {k: Counter() for k in OPTIONS}}


def update(s, gold, pred):
    s["gold"][gold] += 1
    s["confusion"][gold][pred or "review"] += 1
    if not pred:
        s["review"] += 1
        return
    s["prediction"][pred] += 1
    if pred == gold:
        s["correct"][gold] += 1
    if gold == "N" and pred in ("E", "C"):
        s["falseDecisiveOnUnknown"] += 1


def summarize(s):
    n = s["gold"].total()
    offered = s["prediction"].total()
    known = s["gold"]["E"] + s["gold"]["C"]
    known_decisive = sum(s["confusion"][g][p] for g in ("E", "C") for p in ("E", "C"))
    return {"count": n, **s, "accuracyAmongPredictions": s["correct"].total() / offered if offered else None,
            "nonReviewCoverage": offered / n,
            "knownDecisiveCoverage": known_decisive / known if known else None,
            "perLabelPrecision": {k: s["correct"][k] / s["prediction"][k] if s["prediction"][k] else None for k in OPTIONS}}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--csv", type=Path, required=True)
    p.add_argument("--encoder", type=Path, default=Path("bench/models/typed-encoder-v2.json"))
    args = p.parse_args()
    b = args.csv.read_bytes()
    if hashlib.sha256(b).hexdigest() != DATA:
        raise SystemExit("CONFER test pin mismatch")
    rows = list(csv.DictReader(io.StringIO(b.decode("utf-8"), newline="")))
    if len(rows) != 2348 or len({r["uid"] for r in rows}) != len(rows):
        raise SystemExit("unexpected test rows")
    core = EncoderBackend(args.encoder, ENCODER)
    forced, research, incumbent, neutral = stats(), stats(), stats(), stats()
    slices = {k: stats() for k in sorted({r["type"] for r in rows})}
    t0 = time.perf_counter()
    for r in rows:
        gold = r["gold_label"]
        if gold not in OPTIONS or not r["premise"].strip() or not r["hypothesis"].strip():
            raise SystemExit("bad test row")
        # Fixed, label-free permutation avoids systematically putting the same label first.
        offset = hashlib.sha256(r["uid"].encode()).digest()[0] % 3
        order = ["E", "C", "N"]
        options = {k: OPTIONS[k] for k in order[offset:] + order[:offset]}
        q = {"kind": "choice", "name": "entailment", "options": options,
             "instructions": "Classify this statement using only the supplied passage: " + r["hypothesis"]}
        req = {"schema": SCHEMA, "mode": "shadow", "source": r["premise"], "questions": [q]}
        result = analyze(req, [core])
        report = result["reports"][0]
        if report.get("error") or result["productionEligible"] or not result["answers"][0]["refused"]:
            raise SystemExit("bad shadow report")
        d = report["diagnostics"][0]
        scores = d["probabilities"]
        best = max(scores, key=scores.get)
        unique = sum(x == scores[best] for x in scores.values()) == 1
        selective = best if unique and scores[best] >= THRESHOLD and scores[best] > d["unknownProbability"] else None
        update(forced, gold, best if unique else None)
        update(research, gold, selective)
        update(incumbent, gold, d["choice"] if not d["wouldAbstain"] else None)
        update(neutral, gold, "N")
        update(slices[r["type"]], gold, selective)
    report = {"schema": "butler.confer-transfer/v1", "datasetRevision": REV, "datasetSha256": DATA,
              "dataset": "CONFER processed test / CC BY 4.0", "encoderSha256": ENCODER,
              "distinctExactPremises": len({r["premise"] for r in rows}), "threshold": THRESHOLD,
              "artifactCalibration": summarize(incumbent), "fixedResearchThreshold": summarize(research),
              "forcedLabelDiagnostic": summarize(forced), "alwaysNeutralControl": summarize(neutral),
              "byTypeAtFixedThreshold": {k: summarize(v) for k, v in slices.items()},
              "liveJev": False, "trainingUpdates": 0, "hostedCalls": 0, "productionEligible": False,
              "elapsedMs": round((time.perf_counter() - t0) * 1000)}
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
