#!/usr/bin/env python3
"""Train Butler's existing encoder for offline, advisory audit triage.

Holdout answers are never accepted by this process. No tools, model authority,
network, repo access, automatic action or production promotion are provided.
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import multiprocessing as mp
import os
from pathlib import Path
import random
import sys

for env in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ[env] = "1"
import numpy as np
from scipy.optimize import minimize
from scipy.special import softmax

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "gpu"))
import typed_encoder as enc

TASKS = (
    "Which audit disposition is supported by the exact record?",
    "Limit the review to the stated evidence. What is the correct audit disposition?",
    "Select the bounded audit judgment, not a release decision.",
    "What can a reviewer conclude from this case alone?",
)
OPTIONS = {
    "finding": "A concrete defect or false verification claim is demonstrated in the stated scope.",
    "clear": "The provided check supports the stated narrow behavior, without a defect shown in scope.",
    "gap": "Evidence is insufficient to decide or verify the requested behavior.",
}
SEEDS = (20261207, 20261208, 20261209, 20261210, 20261211, 20261212)

def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":"), allow_nan=False).encode()).hexdigest()

def file_digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def save(path, value):
    with path.open("x", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write("\n")

def inputs(path, labeled):
    with path.open("rb") as f:
        raw = f.read(128 * 1024 + 1)
    if len(raw) > 128 * 1024:
        raise ValueError("case budget exceeded")
    data = json.loads(raw)
    if not isinstance(data, list) or not 1 <= len(data) <= 200:
        raise ValueError("scenario count out of bounds")
    if any(not isinstance(r, list) or len(r) != (4 if labeled else 3)
           or any(not isinstance(x, str) or not x.strip() or len(x) > 3000 for x in r)
           or (labeled and r[3] not in OPTIONS) for r in data):
        raise ValueError("unexpected payload or label")
    return data

def verify_split(rows):
    for col in (0, 1, 2):
        groups = [set(x[col] for x in part) for part in rows]
        if len(set.union(*groups)) != sum(map(len, groups)):
            raise ValueError("case ID, scenario group or exact text crosses split")
    if any(len({x[0] for x in part}) != len(part) for part in rows):
        raise ValueError("duplicate case ID")

def order_for(case, variant):
    seed = int(digest([case, variant])[:16], 16)
    labels = list(OPTIONS)
    random.Random(seed).shuffle(labels)
    return labels

def packed(rows, variants):
    result = []
    for case, group, text, *truth in rows:
        for i in variants:
            labels = order_for(case, i)
            result.append({"source": text, "question": TASKS[i % len(TASKS)],
                           "options": [OPTIONS[k] for k in labels],
                           "gold": [labels.index(truth[0])] if truth else [0],
                           "unknown": labels.index("gap"), "cluster": group})
    return enc.pack(result)

def fit_arm(args):
    seed, train, dev, epochs = args
    before = enc.init(seed)
    with open(os.devnull, "w") as stream, contextlib.redirect_stdout(stream):
        after, hist = enc.fit(train, dev, epochs=epochs, seed=seed, batch=16, initial=before)
    return seed, float(hist[-1]["steps"]), min(row["dev"]["nll"] for row in hist), after

def fit_lexical(train):
    def objective(w):
        loss, grad = enc.loss_gradient(train["lex"] @ w, train)
        return loss + .01 * np.dot(w, w), train["lex"].T @ grad + .02 * w
    result = minimize(objective, np.zeros(12), jac=True, method="L-BFGS-B")
    if not result.success or not np.isfinite(result.x).all():
        raise ValueError("lexical baseline optimization failed")
    return result.x

def predictions(rows, d, scores, threshold):
    scores = enc.checked_scores(scores, d)
    out = {}
    for j, (case, *_rest) in enumerate(rows):
        low, high = d["offsets"][j:j+2]
        p = softmax(scores[low:high].astype(float))
        top = np.flatnonzero(p == p.max())
        labels = order_for(case, 7)
        if len(top) != 1 or p.max() < threshold:
            out[case] = {"disposition": "abstain", "confidence": float(p.max())}
        else:
            out[case] = {"disposition": labels[int(top[0])], "confidence": float(p.max())}
    return out

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--frozen-suite", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=4, choices=range(1, 7))
    parser.add_argument("--epochs", type=int, default=6, choices=range(1, 13))
    args = parser.parse_args()
    train, dev, blind = [inputs(args.data / (name+".json"), name != "blind")
                         for name in ("train", "dev", "blind")]
    verify_split((train, dev, blind))
    suite = json.loads(args.frozen_suite.read_bytes())
    suite_hash = suite.pop("suite_sha256")
    if digest(suite) != suite_hash or suite.get("source_kind") != "synthetic" or len(suite["cases"]) != len(blind):
        raise ValueError("frozen suite identity mismatch")
    limits = suite["conditions"]["limits"]
    if (limits["trainerSha256"] != file_digest(Path(__file__))
            or limits["trainSha256"] != file_digest(args.data / "train.json")
            or limits["devSha256"] != file_digest(args.data / "dev.json")
            or suite["conditions"]["initial_source_sha256"] != file_digest(Path(enc.__file__))):
        raise ValueError("training or encoder bytes changed after freeze")
    if {r["case_id"]:r["task_sha256"] for r in suite["cases"]} != {r[0]:digest(r) for r in blind}:
        raise ValueError("blind inputs differ from frozen suite")
    # Dev selects all fitted parameters before any holdout encoding/inference.
    train_data, dev_data = packed(train, range(6)), packed(dev, [6])
    with mp.Pool(args.workers) as pool:
        arms = pool.map(fit_arm, [(seed, train_data, dev_data, args.epochs) for seed in SEEDS])
    seed, _, _, winner = min(arms, key=lambda x: (x[2], x[0]))
    lexical = fit_lexical(train_data)
    args.out.mkdir(parents=True, exist_ok=False)
    model = args.out / "audit-advisory-research-model.json"
    enc.save_model(model, winner, {"experiment":"audit-review-synthetic",
                   "calibration":{"yesno":{"temperature":1,"threshold":1.01}},
                   "datasetSha256":digest(train), "seed":seed})
    restored, _ = enc.load_model(model, expected_sha256=file_digest(model))
    holdout = packed(blind, [7])
    candidate = enc.score_all(restored, holdout)
    if not np.array_equal(candidate, enc.score_all(winner, holdout)):
        raise ValueError("checkpoint changes inference")
    report = {
        "schema":"butler.audit-predictions/v1", "productionEligible":False,
        "suiteSha256":suite_hash, "weightsSha256":file_digest(model),
        "encoderSha256":file_digest(Path(enc.__file__)), "seed":seed, "workers":args.workers,
        "training":{"uniqueTrain":len(train),"trainViews":len(train)*6,"uniqueDev":len(dev),
                    "devSelection":"minimum dev NLL, deterministic seed tiebreak",
                    "fits":[{"seed":a,"optimizerUpdates":int(b),"bestDevNll":c} for a,b,c,_ in arms]},
        "prediction":{
            "baseline":predictions(blind,holdout,enc.score_all(enc.init(seed),holdout),0.),
            "candidate":predictions(blind,holdout,candidate,0.),
            "lexical":predictions(blind,holdout,holdout["lex"] @ lexical,0.),
        },
        "policy":{"evaluationOnly":True,"activationThreshold":1.01,"mayDispatch":False},
    }
    save(args.out/"predictions.json", report)

if __name__ == "__main__":
    main()
