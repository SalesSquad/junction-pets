#!/usr/bin/env python3
"""Offline Butler receipt-pointer experiment, with evidence/decision ablations."""
import argparse
from collections import Counter
import contextlib
from hashlib import sha256
import io
import json
from pathlib import Path
import random
import sys

import numpy as np
from scipy.special import softmax

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "gpu"))
from portfolio_grounding import Scope
from portfolio_json_evidence import FieldBinding, StructuredEvidence
from typed_encoder import fit, load_model, pack, score_all

ENCODER = "2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"
OUTCOMES = ("passed", "failed", "pending")
CHOICES = ("The check completed successfully.", "The check completed unsuccessfully.",
           "The outcome cannot be established from the records.")
FORMATS = (
    ("train", "catalog", "{scope} check at {rev} has status {state}."),
    ("train", "calendar", "Record for {scope} claims {state} on {rev}."),
    ("dev", "booking", "{rev}: outcome {state} recorded for {scope}."),
    ("test", "invoice", "Outcome {state} has been registered. Its revision was {rev} and scope {scope}."),
    ("test", "renderer", "Regarding scope {scope}: at {rev} the job was marked {state}."),
    ("test", "learning", "For {rev}, mark {scope} as {state} in the register."),
)
STATES = ("passed", "failed", "pending", "missing", "conflict")
POINTER_OPTIONS = "No matching receipt is available."
SOURCE_UNKNOWN = "No source receipt was available."


def generated():
    out = {"train": [], "dev": [], "test": []}
    for split, domain, fmt in FORMATS:
        rng = random.Random("pointer-v1:" + domain)
        for i in range(120):
            key = (f"{domain}-{i:04d}-{rng.randrange(1000, 9999)}", f"rev-{rng.randrange(100000, 999999)}")
            scope, revision = key
            decoy_version = f"old-{rng.randrange(100000, 999999)}"
            alternate_scope = f"{domain}-peer-{i:04d}"
            order = rng.sample(range(3), 3)
            for k, scenario in enumerate(STATES):
                # State words of distractors rotate, never consistently point at an answer.
                records = [(scope, decoy_version, OUTCOMES[(i+k) % 3]),
                           (alternate_scope, revision, OUTCOMES[(i+k+1) % 3]),
                           (scope, revision, OUTCOMES[k] if k < 3 else
                            "passed" if scenario == "conflict" else OUTCOMES[(i+k+2) % 3])]
                if scenario == "missing":
                    records[2] = (alternate_scope, decoy_version, records[2][2])
                records = [records[j] for j in order]
                if scenario == "conflict":
                    records.insert(i % 4, (scope, revision, "failed"))
                raw = [fmt.format(scope=s, rev=r, state=v) for s, r, v in records]
                claim = f"Did the check for {scope} succeed at {revision}?"
                hits = tuple(j for j, r in enumerate(records) if r[:2] == key)
                if len(hits) != (0 if scenario == "missing" else 2 if scenario == "conflict" else 1):
                    raise ValueError("fixture generation produced wrong binding")
                out[split].append({"family": domain, "scope": scope, "revision": revision,
                                   "scenario": scenario, "raw": raw, "records": records, "claim": claim,
                                   "hits": hits, "label": k if k < 2 else 2})
    return out


def pointer_data(rows):
    return [{"source": r["claim"], "question": "Which receipt matches both the named scope and revision?",
             "options": r["raw"] + [POINTER_OPTIONS], "gold": list(r["hits"] or (len(r["raw"]),))}
            for r in rows]


def oracle_source(r):
    return " ".join(r["raw"][i] for i in r["hits"]) or SOURCE_UNKNOWN


def as_decisions(rows, sources):
    return [{"source": source, "question": r["claim"], "options": CHOICES,
             "gold": [r["label"]], "unknown": 2}
            for r, source in zip(rows, sources, strict=True)]


def train(checkpoint, train_rows, dev_rows):
    # Existing Butler objective puts supervision on all relevant receipts;
    # neither valid row of a conflicting pair is trained as a negative.
    with contextlib.redirect_stdout(io.StringIO()):
        model, steps = fit(pack(train_rows), pack(dev_rows), epochs=3, initial=checkpoint)
    if model is None:
        raise ValueError("no finite development checkpoint")
    return model, {"updates": steps[-1]["steps"], "validation_nll": [r["dev"]["nll"] for r in steps]}


def score(checkpoint, rows):
    data = pack(rows)
    raw = score_all(checkpoint, data)
    if not np.isfinite(raw).all():
        raise ValueError("nonfinite model output")
    return [softmax(raw[a:b]) for a, b in zip(data["offsets"][:-1], data["offsets"][1:])]


def pick(rows, scores, margin):
    evidence, stats = [], Counter()
    for r, z in zip(rows, scores, strict=True):
        j = int(np.argmax(z))
        others = np.delete(z, j)
        near = set(np.flatnonzero(z >= z[j] - margin).tolist())
        sentinel = len(r["raw"])
        accepted = near if sentinel not in near else set()
        # Review when only a shortlist is available. These candidates are
        # never proof of completeness or allowed to authorize a verdict.
        chosen = next(iter(accepted)) if len(accepted) == 1 else None
        stats["rows"] += 1
        stats["top1_hit"] += int(j in (r["hits"] or (sentinel,)))
        stats["retained_all_matching"] += int(bool(r["hits"]) and set(r["hits"]) <= accepted)
        stats["single_selected"] += int(chosen is not None)
        stats["wrong_selected"] += int(chosen is not None and chosen not in r["hits"])
        stats["conflict_single_selected"] += int(r["scenario"] == "conflict" and chosen is not None)
        evidence.append(r["raw"][chosen] if chosen is not None else SOURCE_UNKNOWN)
    return evidence, dict(stats)


def metric(rows, probabilities, *, null_is_neutral=None):
    total, groups = Counter(), {}
    for i, (row, z) in enumerate(zip(rows, probabilities, strict=True)):
        label = row["label"]
        pred = 2 if null_is_neutral is not None and null_is_neutral[i] == SOURCE_UNKNOWN else int(np.argmax(z))
        counts = groups.setdefault(row["scenario"], Counter())
        for c in (total, counts):
            c["rows"] += 1
            c["correct"] += int(pred == label)
            c["unknown"] += int(label == 2)
            c["decisive_on_unknown"] += int(label == 2 and pred != 2)
    return {"total": dict(total), "by_scenario": {k: dict(v) for k, v in groups.items()}}


def structured(rows):
    counts = Counter()
    for r in rows:
        def make_scope(s, v):
            return Scope("synthetic-owner", s, sha256(v.encode()).hexdigest(),
                         "assert_check", "reviewed_json", "literal")
        doc = {"records": [{"value": state == "passed"} if state != "pending" else {}
                           for _, _, state in r["records"]]}
        raw = json.dumps(doc, separators=(",", ":")).encode()
        digest = sha256(raw).hexdigest()
        bindings = [FieldBinding(make_scope(s, v), digest, ("records", i, "value"))
                    for i, (s, v, _) in enumerate(r["records"])]
        result = StructuredEvidence({("synthetic-owner", digest): raw}, bindings).evaluate(
            make_scope(r["scope"], r["revision"]), True)
        label = {"supported": 0, "contradicted": 1}.get(result["verdict"], 2)
        counts["rows"] += 1
        counts["correct"] += int(label == r["label"])
        counts["decisive_on_unknown"] += int(r["label"] == 2 and label != 2)
        counts["verified_decisive"] += int(label != 2)
        citations = result["citations"]
        counts["bad_citations"] += int(bool(citations) != (label != 2))
        for source, lo, hi, pin in citations:
            counts["bad_citations"] += int(source != digest or sha256(raw[lo:hi]).hexdigest() != pin)
    return dict(counts)


def run(encoder):
    splits = generated()
    a, d, z = (splits[k] for k in ("train", "dev", "test"))
    base, _ = load_model(encoder, ENCODER)
    pointer, training = train(base, pointer_data(a), pointer_data(d))
    full = lambda rows: [" ".join(r["raw"]) for r in rows]
    oracle = lambda rows: [oracle_source(r) for r in rows]
    full_model, full_training = train(base, as_decisions(a, full(a)), as_decisions(d, full(d)))
    focused, focused_training = train(base, as_decisions(a, oracle(a)), as_decisions(d, oracle(d)))
    dp, zp = score(pointer, pointer_data(d)), score(pointer, pointer_data(z))
    # Fix the margin on development data; no claim of statistical admission.
    margins = (0., .02, .05, .10, .20, .30, .40)
    def quality(m):
        _, s = pick(d, dp, m)
        return s["single_selected"] - 3*s["wrong_selected"] - 3*s["conflict_single_selected"]
    cut = max(margins, key=lambda m: (quality(m), m))
    picked, learned = pick(z, zp, cut)
    exact = oracle(z)
    frozen_choices = score(base, as_decisions(z, full(z)))
    stats = {
        "frozen_full_text": metric(z, frozen_choices),
        "trained_full_text": metric(z, score(full_model, as_decisions(z, full(z)))),
        "trained_with_oracle_scope": metric(z, score(focused, as_decisions(z, exact)), null_is_neutral=exact),
        "trained_with_learned_pointer": metric(z, score(focused, as_decisions(z, picked)), null_is_neutral=picked),
        "existing_structured_verifier": structured(z),
    }
    # Extra diagnostic: do not confuse automatic unknown with right decisions.
    return {"schema": "butler.evidence-pointer/v1", "fixture_sha256": sha256(
        json.dumps(splits, sort_keys=True).encode()).hexdigest(), "encoder_sha256": ENCODER,
        "rows": {k: len(v) for k, v in splits.items()},
        "training": {"pointer": training, "full": full_training, "focused": focused_training},
        "validation_margin": cut, "learned_pointer": learned,
        "frozen_pointer": pick(z, score(base, pointer_data(z)), 0.)[1], "decisions": stats,
        "production_qualified": False, "hosted_calls": 0}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--encoder", type=Path, default=Path("bench/models/typed-encoder-v2.json"))
    a = p.parse_args()
    print(json.dumps(run(a.encoder), indent=2, sort_keys=True, allow_nan=False))
