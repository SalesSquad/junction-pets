#!/usr/bin/env python3
"""Evaluate evidence bundles and paired evidence sensitivity on public ContractNLI."""
import argparse
from collections import Counter
import json
from pathlib import Path

import numpy as np
from scipy.special import softmax

from train_contractnli import (load, retrieve_data, train_retrievers, annotations,
                               SEED, LABELS, OPTS, pack, score_all, load_model)
from train_contractnli_retrieval_transfer import prepare_char, fit_char, ranks, pin, MODEL_BLOBS

K = 8
GRID = (0., .05, .10, .20, .30)


def bounded(rows, rank, redundancy):
    """Keep relevance; penalize repeated source wording, not source proximity."""
    relevance = 12. / (12. + np.arange(len(rank)))
    similarity = (rows[rank] @ rows[rank].T).toarray()
    overlap = np.zeros(len(rank))
    alive = np.ones(len(rank), bool)
    selected = []
    for _ in range(min(K, len(rank))):
        index = int(np.argmax(np.where(alive, relevance - redundancy * overlap, -np.inf)))
        selected.append(int(rank[index]))
        alive[index] = False
        overlap = np.maximum(overlap, similarity[index])
    return selected


def make_case(doc, h, hypotheses, a, word, char, penalty, views):
    ranked = list(map(int, ranks(doc, h, word, char)["word_char"]))
    ranked = [i for i in ranked if doc["_spans"][i].strip()]
    if not ranked:
        raise ValueError("empty evidence ranking")
    gold = set(a["spans"])
    if any(not 0 <= i < len(doc["_spans"]) for i in gold):
        raise ValueError("malformed evidence offsets")
    row = {"key": (doc["id"], h), "cluster": doc["_cluster"], "gold": gold,
           "label": LABELS.index(a["choice"])}
    result = {"top8": ranked[:K],
              "diverse": bounded(doc["_xc"], np.asarray(ranked[:max(32, K)]), penalty),
              "annotated_priority": list(dict.fromkeys([i for i in ranked if i in gold] + ranked))[:K]}
    if not views:
        return row, {k: v for k, v in result.items() if k != "annotated_priority"}

    spans = doc["_spans"]
    question = "Does the evidence support the following statement: " + hypotheses[h]["hypothesis"] + "?"
    options = {"question": question, "options": OPTS, "unknown": 2, "gold": [row["label"]]}
    def render(ids):
        context = "\n".join(spans[i] for i in sorted(ids)).strip()
        if not context or len(context) > 24000 or len(ids) != len(result["top8"]):
            raise ValueError("different context span budget or unbounded input")
        return {"source": context, **options}
    contexts = {k: render(ids) for k, ids in result.items()}
    base = result["top8"]
    selected_gold = [i for i in base if i in gold]
    selected_other = [i for i in base if i not in gold]
    outside = [i for i in ranked if i not in set(base) | gold]
    count = len(selected_gold)
    if row["label"] != 2 and count and len(selected_other) >= count and len(outside) >= count:
        # Same replacement spans in both interventions. Select placebo
        # removals with lengths closest to the removed annotated spans.
        controls = selected_other[:]
        removed = set()
        for i in selected_gold:
            best = min(controls, key=lambda x: (abs(len(spans[i]) - len(spans[x])), x))
            controls.remove(best)
            removed.add(best)
        contexts["without_annotated"] = render([i for i in base if i not in gold] + outside[:count])
        contexts["placebo"] = render([i for i in base if i not in removed] + outside[:count])
        row["perturbation"] = {"spans_replaced": count, "annotated_chars": sum(len(spans[i]) for i in selected_gold),
                               "placebo_chars": sum(len(spans[i]) for i in removed)}
    return row, result, contexts


def docs_cases(documents, hypotheses, word, char, penalty, views=False):
    return [make_case(doc, k, hypotheses, a, word, char, penalty, views)
            for doc in documents for k, a in annotations(doc).items()
            if k in hypotheses and a["choice"] in LABELS]


def completeness(cases, variant):
    c = Counter({"annotated": 0, "any": 0, "complete": 0, "multi_annotated": 0, "multi_complete": 0,
                 "unreachable_at_budget": 0, "annotated_spans": 0, "retained_spans": 0})
    for row, rank, *_ in cases:
        g = row["gold"]
        if not g:
            continue
        selected = set(rank[variant])
        c["annotated"] += 1
        c["any"] += bool(g & selected)
        c["complete"] += g <= selected
        c["multi_annotated"] += len(g) > 1
        c["multi_complete"] += len(g) > 1 and g <= selected
        c["unreachable_at_budget"] += len(g) > len(selected)
        c["annotated_spans"] += len(g)
        c["retained_spans"] += len(g & selected)
    return dict(c)


def predict(model, rows):
    z = score_all(model, pack(rows)).reshape(-1, 3)
    if not np.isfinite(z).all():
        raise ValueError("bad predictions")
    return softmax(z, axis=1)


def outcome(prob, labels, fixed=.80):
    p = prob.argmax(1)
    y = np.asarray(labels)
    yes = p != 2
    selected = yes & (prob.max(1) >= fixed)
    return {"rows": len(y), "forced_correct": int((p == y).sum()),
            "forced_decisive_on_unknown": int((yes & (y == 2)).sum()),
            "fixed_decisive": int(selected.sum()), "fixed_decisive_correct": int((selected & (p == y)).sum()),
            "fixed_decisive_on_unknown": int((selected & (y == 2)).sum())}


def paired_intervention(base, placebo, dropped, y):
    rows = np.arange(len(y))
    def diff(reference, altered):
        probability_shift = reference[rows, y] - altered[rows, y]
        return {"mean_original_label_probability_loss": float(probability_shift.mean()),
                "original_label_probability_loss_over_0_1": int((probability_shift >= .10).sum()),
                "prediction_flips": int((altered.argmax(1) != reference.argmax(1)).sum()),
                "switched_to_unknown": int(((altered.argmax(1) == 2) & (reference.argmax(1) != 2)).sum())}
    return {"base_correct": int((base.argmax(1) == y).sum()),
            "placebo": diff(base, placebo), "annotation_removal": diff(base, dropped),
            "annotation_removal_excess_vs_placebo": diff(placebo, dropped)}


def run(archive, checkpoint):
    docs, hypotheses, admission = load(archive)
    retrieve_data(docs, hypotheses)
    prepare_char(docs, hypotheses)
    word = train_retrievers(docs["train"], hypotheses, SEED)
    char, counts = fit_char(docs["train"], hypotheses)
    dev = {}
    for value in GRID:
        dev[value] = completeness(docs_cases(docs["dev"], hypotheses, word, char, value), "diverse")
    # Prefer full recovery of multi-span evidence on development only.
    penalty = max(GRID, key=lambda x: (dev[x]["multi_complete"], dev[x]["complete"], -x))
    cases = docs_cases(docs["test"], hypotheses, word, char, penalty, True)
    variants = ("top8", "diverse", "annotated_priority")
    frozen_pin = pin(checkpoint, MODEL_BLOBS["transfer"])
    model, _ = load_model(checkpoint, frozen_pin)
    labels = [r["label"] for r, _, _ in cases]
    probs = {key: predict(model, [texts[key] for _, _, texts in cases]) for key in variants}
    perturbed = [i for i, (row, _, _) in enumerate(cases) if "perturbation" in row]
    if not perturbed:
        raise ValueError("missing matched intervention cohort")
    changes = {key: predict(model, [cases[i][2][key] for i in perturbed]) for key in ("placebo", "without_annotated")}
    sh = paired_intervention(probs["top8"][perturbed], changes["placebo"], changes["without_annotated"],
                             np.asarray(labels)[perturbed])
    variants = {k: {"evidence": completeness(cases, k), "decisions": outcome(v, labels)}
                for k, v in probs.items()}
    budget = Counter()
    for i in perturbed:
        budget.update(cases[i][0]["perturbation"])
    return {"schema": "butler.contractnli-evidence-bundles/v1", "admission": admission,
            "prior_exposed_test": True, "test_rows": len(cases), "trained_ranker_counts": counts,
            "checkpoint_sha256": frozen_pin, "context_max_spans": K, "fixed_decision_threshold": .80,
            "development_grid": dev, "selected_diversity_penalty": penalty, "test": variants,
            "perturbation": {"rows": len(perturbed), "budgets": budget, **sh,
                             "labels_after_intervention_independently_reviewed": False},
            "hosted_calls": 0, "production_qualified": False}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive", required=True, type=Path)
    p.add_argument("--checkpoint", default=Path("bench/models/contractnli-transfer.json"), type=Path)
    a = p.parse_args()
    print(json.dumps(run(a.archive, a.checkpoint), indent=2, allow_nan=False, sort_keys=True))
