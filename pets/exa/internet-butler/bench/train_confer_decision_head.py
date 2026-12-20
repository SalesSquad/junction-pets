#!/usr/bin/env python3
"""Offline CONFER decision head. Publishes aggregate diagnostics, never weights or rows."""
import argparse
from collections import defaultdict
import csv
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import unicodedata

import numpy as np
from scipy import __version__ as scipy_version
from scipy.sparse import hstack
from sklearn import __version__ as sklearn_version
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from eval_confer_transfer import DATA, ENCODER, OPTIONS, REV, SCHEMA, EncoderBackend, analyze, stats, summarize, update

PINS = {
    "train": ("9b3e45cee136da05c34873275d991bb039b9820332c721f27cc1bdfd2d493138", 6981),
    "validation": ("f9fc142e9709ffe9750666b526deb232717623a456bea6da866c181e7a9ed444", 2367),
    "test": (DATA, 2348),
}
EMPTY_HYPOTHESES = {"train": 2, "validation": 0, "test": 0}
LABELS = np.array(["C", "E", "N"])
CUTS = (.65, .70, .75, .80, .85, .90, .95, .975, .99)


def normalized(value):
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def load_splits(root):
    splits, seen_premises, seen_ids = {}, set(), set()
    for split, (digest, size) in PINS.items():
        raw = (root / f"{split}.csv").read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError(f"{split} digest mismatch")
        rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8"), newline="")))
        ids = {r["uid"] for r in rows}
        premises = {normalized(r["premise"]) for r in rows}
        if (len(rows) != size or len(ids) != size or seen_ids & ids
                or seen_premises & premises or "" in premises
                or sum(not normalized(r["hypothesis"]) for r in rows) != EMPTY_HYPOTHESES[split]
                or any(r["gold_label"] not in LABELS
                       or not re.fullmatch(r"type[1-5]_(again|possessive)", r["type"])
                       for r in rows)):
            raise ValueError(f"invalid or overlapping {split}")
        seen_premises.update(premises)
        seen_ids.update(ids)
        splits[split] = [r for r in rows if normalized(r["hypothesis"])]
    return splits


def frozen_scores(core, rows):
    output = []
    for row in rows:
        # Keep the prior frozen evaluator's prompt and permutation exactly.
        order = ["E", "C", "N"]
        offset = sha256(row["uid"].encode()).digest()[0] % 3
        options = {k: OPTIONS[k] for k in order[offset:] + order[:offset]}
        question = {"kind": "choice", "name": "entailment", "options": options,
                    "instructions": "Classify this statement using only the supplied passage: " + row["hypothesis"]}
        answer = analyze({"schema": SCHEMA, "mode": "shadow", "source": row["premise"],
                          "questions": [question]}, [core])
        report = answer["reports"][0]
        if report.get("error") or answer["productionEligible"] or not answer["answers"][0]["refused"]:
            raise ValueError("unexpected frozen encoder result")
        detail = report["diagnostics"][0]
        output.append([detail["probabilities"][k] for k in LABELS] + [detail["unknownProbability"]])
    result = np.asarray(output)
    if not np.isfinite(result).all():
        raise ValueError("invalid encoder evidence")
    return result


def view(row, kind):
    premise, hypothesis = normalized(row["premise"]), normalized(row["hypothesis"])
    if kind == "premise":
        return premise
    if kind == "hypothesis":
        return hypothesis
    # Corpus metadata and IDs never enter the classifier.
    words = set(re.findall(r"\b\w+\b", premise))
    bits = ["overlap_" + str(int(w in words)) for w in re.findall(r"\b\w+\b", hypothesis)]
    return " ".join(bits)


def fit(train, train_frozen, kinds, use_frozen=False):
    maps = {}
    for kind in kinds:
        for analyzer, grams in (("word", (1, 3)), ("char", (3, 5))) if kind != "overlap" else (("word", (1, 3)),):
            vectorizer = TfidfVectorizer(analyzer=analyzer, ngram_range=grams, min_df=2, sublinear_tf=True)
            maps[kind, analyzer] = vectorizer.fit([view(r, kind) for r in train])

    def matrix(rows, frozen):
        columns = [v.transform([view(r, k) for r in rows]) for (k, _), v in maps.items()]
        if use_frozen:
            columns.append(frozen)
        return hstack(columns, format="csr")

    targets = np.asarray([r["gold_label"] for r in train])
    data = matrix(train, train_frozen)
    # First decide whether the evidence is sufficient, then learn its polarity.
    known = targets != "N"
    sufficient = LogisticRegression(C=2, max_iter=500, random_state=0).fit(data, known)
    polarity = LogisticRegression(C=2, max_iter=500, random_state=0).fit(data[known], targets[known])
    if max(sufficient.n_iter_.max(), polarity.n_iter_.max()) >= 500:
        raise ValueError("decision head did not converge")

    def predict(rows, frozen):
        inputs = matrix(rows, frozen)
        q = sufficient.predict_proba(inputs)[:, 1]
        return np.column_stack((q[:, None] * polarity.predict_proba(inputs), 1 - q))

    return predict


def measure(rows, predictions):
    result = stats()
    for row, pred in zip(rows, predictions, strict=True):
        update(result, row["gold_label"], pred)
    return summarize(result)


def cutoffs(rows, probs):
    # Exploratory operating points, selected exclusively on validation.
    best = LABELS[probs.argmax(axis=1)]
    out = {}
    for k in ("C", "E"):
        column = probs[:, list(LABELS).index(k)]
        for cutoff in CUTS:
            picked = [r for r, keep in zip(rows, (best == k) & (column >= cutoff), strict=True) if keep]
            if (len({normalized(r["premise"]) for r in picked}) >= 40
                    and sum(r["gold_label"] == k for r in picked) / len(picked) >= .95):
                out[k] = cutoff
                break
    return out


def selective(scores, thresholds):
    return [LABELS[i] if scores[n, i] >= thresholds.get(LABELS[i], float("inf")) else None
            for n, i in enumerate(scores.argmax(axis=1))]


def diagnostics(rows, scores):
    return measure(rows, LABELS[scores.argmax(axis=1)])


def mixed_premise_groups(rows, scores):
    """Does the model get every alternative right when the source stays fixed?"""
    groups = defaultdict(list)
    for r, prediction in zip(rows, LABELS[scores.argmax(axis=1)], strict=True):
        groups[normalized(r["premise"])].append((r["gold_label"], prediction))
    mixed = [g for g in groups.values() if any(y == "N" for y, _ in g)
             and any(y != "N" for y, _ in g)]
    return {"groups": len(mixed), "rows": sum(map(len, mixed)),
            "groupsEntirelyCorrect": sum(all(y == p for y, p in g) for g in mixed)}


def run(root, encoder):
    splits = load_splits(root)
    train, validation, test = (splits[s] for s in PINS)
    core = EncoderBackend(encoder, ENCODER)
    a, b, c = (frozen_scores(core, rows) for rows in (train, validation, test))
    kinds = ("premise", "hypothesis", "overlap")
    results = {
        "neutral": measure(test, ["N"] * len(test)),
        "frozenEncoder": diagnostics(test, c[:, :3]),
    }
    for name, features, with_frozen in (
        ("premiseOnly", ("premise",), False), ("hypothesisOnly", ("hypothesis",), False),
        ("textPair", kinds, False),
    ):
        model = fit(train, a, features, with_frozen)
        results[name] = diagnostics(test, model(test, c))
    candidate = fit(train, a, kinds, True)
    val_scores, test_scores = candidate(validation, b), candidate(test, c)
    results["pairAndFrozenEncoder"] = diagnostics(test, test_scores)
    thresholds = cutoffs(validation, val_scores)
    families = {}
    for group in range(1, 6):
        name = f"type{group}_"
        idx = [j for j, r in enumerate(train) if not r["type"].startswith(name)]
        target = [j for j, r in enumerate(test) if r["type"].startswith(name)]
        subset = [test[j] for j in target]
        held = fit([train[j] for j in idx], a[idx], kinds, True)
        families[name[:-1]] = {
            "seenFamily": diagnostics(subset, test_scores[target]),
            "unseenFamily": diagnostics(subset, held(subset, c[target])),
        }
    return {
        "schema": "butler.confer-decision-head/v1", "datasetRevision": REV, "pins": PINS,
        "encoderSha256": ENCODER, "excludedBlankHypotheses": EMPTY_HYPOTHESES, "numpy": np.__version__, "scipy": scipy_version, "sklearn": sklearn_version,
        "forcedLabelDiagnostics": results, "validationSelectedThresholds": thresholds,
        "validationSelective": measure(validation, selective(val_scores, thresholds)),
        "testSelective": measure(test, selective(test_scores, thresholds)),
        "familyExclusion": families,
        "mixedPremiseGroups": {"frozenEncoder": mixed_premise_groups(test, c[:, :3]),
                               "candidate": mixed_premise_groups(test, test_scores)}, "productionEligible": False, "hostedCalls": 0,
        "testPreviouslyUsedForFrozenDiagnostic": True, "exactPremiseOverlapAcrossSplits": 0,
        "externalDomainQualification": False,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", type=Path, required=True)
    p.add_argument("--encoder", type=Path, default=Path("bench/models/typed-encoder-v2.json"))
    args = p.parse_args()
    print(json.dumps(run(args.data_dir, args.encoder), indent=2, sort_keys=True, allow_nan=False))
