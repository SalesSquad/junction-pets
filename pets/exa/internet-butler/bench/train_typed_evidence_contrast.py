#!/usr/bin/env python3
"""Warm-start the maintained Butler encoder, offline and without runtime changes."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np
from scipy.special import softmax

from train_evidence_contrast import (CAD_REV, PINS, cad_splits, calibration,
                                     evaluate, flatten, own_splits)

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "gpu"))
from typed_encoder import backward, forward, load_model, pack, score_all, select

ENCODER = "2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"
OPTIONS = ("The source contradicts the claim.", "The source supports the claim.",
           "The source does not establish whether the claim is true.")


def packet(groups):
    rows = []
    order = []
    for group in groups:
        # Same order across the contrast, varied across claims and label-free.
        start = sha256(group[0][1].encode()).digest()[0] % 3
        perm = [(start + i) % 3 for i in range(3)]
        reverse = np.argsort(perm)
        for premise, claim, gold, _ in group:
            rows.append({"source": premise, "question": "Classify using only the supplied source: " + claim,
                         "options": [OPTIONS[k] for k in perm], "gold": [int(reverse[gold])]})
            order.append(reverse)
    data = pack(rows)
    return data, np.stack(order)


def fit(initial, groups, dev, dev_rows, pair_weight):
    data, _ = packet(groups)
    params = {k: a.copy() for k, a in initial.items()}
    avg = {k: np.zeros_like(v) for k, v in params.items()}
    sq = {k: np.zeros_like(v) for k, v in params.items()}
    rng = np.random.default_rng(4307)
    steps, best, best_nll, chosen, history = 0, None, float("inf"), None, []
    for ep in range(3):
        order = rng.permutation(len(groups))
        for lo in range(0, len(groups), 24):
            idx = (order[lo:lo + 24, None] * 3 + np.arange(3)).ravel()
            batch = select(data, idx)
            raw, cache = forward(params, batch, True)
            logits = raw.reshape(-1, 3)
            y = np.eye(3)[[r["gold"][0] for r in batch["rows"]]]
            grad = softmax(logits, axis=1) - y
            if pair_weight:
                cube = logits.reshape(-1, 3, 3)
                labels = y.reshape(-1, 3, 3)
                if not (labels.sum(1) == 1).all():
                    raise ValueError("invalid group labels")
                grad += pair_weight * (softmax(cube, axis=1) - labels).reshape(-1, 3)
            deriv = (grad / len(logits)).astype(np.float32).ravel()
            steps += 1
            for key, g in backward(params, batch, cache, deriv).items():
                g = np.clip(g, -1, 1)
                avg[key] = .9 * avg[key] + .1 * g
                sq[key] = .999 * sq[key] + .001 * g * g
                params[key] -= .004 * (avg[key] / (1 - .9 ** steps)) / (
                    np.sqrt(sq[key] / (1 - .999 ** steps)) + 1e-8)
        d = infer(params, dev)
        truth = np.array([r[2] for r in dev_rows])
        nll = float(-np.log(np.clip(d[np.arange(len(d)), truth], 1e-30, 1)).mean())
        if not np.isfinite(nll):
            raise ValueError("nonfinite development loss")
        history.append(nll)
        if nll < best_nll:
            chosen, best_nll = ep + 1, nll
            best = {k: v.copy() for k, v in params.items()}
    metadata = {"steps": steps, "selected_epoch": chosen, "human_validation_nll": history,
                "pair_weight": pair_weight}
    return best, metadata


def infer(params, sealed):
    data, permutation = sealed
    z = score_all(params, data).reshape(-1, 3)
    if not np.isfinite(z).all():
        raise ValueError("nonfinite inference")
    return softmax(np.take_along_axis(z, permutation, axis=1), axis=1)


def run(root, model_path):
    human, audit = cad_splits(root)
    own = own_splits()
    incumbent, _ = load_model(model_path, ENCODER)
    dev, test, syn = (packet(x) for x in (human["dev"], human["test"], own["test"]))
    d, t, s = (flatten(x) for x in (human["dev"], human["test"], own["test"]))
    out = {}
    for name, corpus, weight in (
        ("frozen", [], 0), ("human_rows", human["train"], 0),
        ("mixed_rows", human["train"] + own["train"], 0),
        ("mixed_contrast", human["train"] + own["train"], .5),
    ):
        m, meta = fit(incumbent, corpus, dev, d, weight) if corpus else (incumbent, {"steps": 0})
        dt, tt, st = (infer(m, q) for q in (dev, test, syn))
        cut = calibration(d, dt)
        fingerprint = sha256(b"".join(m[k].astype("<f4").tobytes() for k in sorted(m))).hexdigest()
        out[name] = {**meta, "training_groups": len(corpus), "tensor_sha256": fingerprint,
                     "human": evaluate(t, tt), "human_selective": evaluate(t, tt, cut),
                     "synthetic_transfer": evaluate(s, st), "human_validation_cutoffs": cut}
    return {"schema": "butler.typed-evidence-contrast/v1", "cad_revision": CAD_REV, "pins": PINS,
            "encoder_sha256": ENCODER, "numpy": np.__version__, "audit": audit, "arms": out,
            "synthetic_sha256": sha256(json.dumps(own, sort_keys=True).encode()).hexdigest(),
            "production_qualified": False, "hosted_calls": 0,
            "hans_tested_here": False}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", type=Path, required=True)
    p.add_argument("--encoder", type=Path, default=Path("bench/models/typed-encoder-v2.json"))
    a = p.parse_args()
    print(json.dumps(run(a.data_dir, a.encoder), sort_keys=True, indent=2, allow_nan=False))
