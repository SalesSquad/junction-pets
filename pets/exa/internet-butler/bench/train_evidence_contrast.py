#!/usr/bin/env python3
"""Train offline decision candidates on human and controlled evidence contrasts."""
import argparse
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import io
import json
from pathlib import Path
import random
import re
import unicodedata

import numpy as np
import scipy
from scipy.optimize import minimize
from scipy.sparse import hstack
from scipy.special import logsumexp, softmax
import sklearn
from sklearn.feature_extraction.text import TfidfVectorizer

CAD_REV = "6f232a1d2a11462a30ce08fb4825b734ab30828e"
HANS_REV = "7299f6f657089ce06a0f98e7e81f8d0f5b7741ce"
PINS = {
    "original/dev.tsv": "27ef042f87b7181c79609b56734caed8fb9c09ba2627d0fe876f7248141fdff7",
    "original/test.tsv": "07154b31ea7cf1bb0ac33e37bec143b928edbf2c964a73988973e5c0fe039b07",
    "original/train.tsv": "016b1657b1c0eb89e163aa194e5e2da6ca890fd6e97ee42c33de914e7e0a7ce6",
    "revised_premise/dev.tsv": "71574ca354961e571c6d7008cbe1eabcc1c1e955a926db6d11a1cb9657cf5033",
    "revised_premise/test.tsv": "808f4689dcfe71da62bc9395260fe45dd6f3771f0d867783dff913cb8d2fe7aa",
    "revised_premise/train.tsv": "8d5875ce955c7f0f6a6e631c19feb2ca2cfdeb73042c8f507debcf0eb4e5947d",
    "hans.tsv": "c55b62feef9913070e88f38938dc2492018c945ac81f70139346472494124e79",
}
LABEL = ("contradiction", "entailment", "neutral")
RESEARCH_CUTS = (.60, .65, .70, .75, .80, .85, .90, .95, .975)
# Distinct source layouts, domains and entity prefixes for the three synthetic splits.
LAYOUTS = (
    ("train", "catalog", "record {rid} for {scope} outcome {state}.",
     "The catalog check for {scope} at {rid} succeeded."),
    ("train", "booking", "{scope} check reports {state} at revision {rid}.",
     "At {rid}, the booking check for {scope} succeeded."),
    ("train", "invoice", "{rid} result for {scope} is {state}.",
     "{scope} succeeded on the invoice check at {rid}."),
    ("dev", "schedule", "{scope} on {rid} has the outcome {state}.",
     "The schedule check succeeded for {scope} at {rid}."),
    ("test", "render", "Outcome {state} was reported on {rid} for {scope}.",
     "The render verification at {rid} for {scope} succeeded."),
    ("test", "learning", "{scope} has result {state} as of {rid}.",
     "The learning verification succeeded at {rid} for {scope}."),
)
STATES = ("failed", "passed", "pending")


def norm(s):
    return " ".join(unicodedata.normalize("NFKC", s).casefold().split())


def tokens(s):
    return re.findall(r"\b\w+\b", s)


def read(root, rel):
    data = (root / rel).read_bytes()
    if sha256(data).hexdigest() != PINS[rel]:
        raise ValueError(f"{rel}: digest mismatch")
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""), delimiter="\t"))


def cad_splits(root):
    pools = {}
    premises = {}
    for split in ("train", "dev", "test"):
        pool = defaultdict(list)
        for source in ("original", "revised_premise"):
            for row in read(root, f"{source}/{split}.tsv"):
                p, h = norm(row["sentence1"]), norm(row["sentence2"])
                label = LABEL.index(row["gold_label"])
                if not p or not h:
                    raise ValueError(f"{split}: empty text")
                pool[h].append((p, h, label, source))
        pools[split] = pool
        premises[split] = {r[0] for group in pool.values() for r in group}
    audit, result = {}, {}
    admitted = set()
    for split in ("test", "dev", "train"):
        opposite = set().union(*(premises[key] for key in admitted))
        h_seen = set().union(*(pools[key].keys() for key in admitted))
        audit[split] = Counter(input_groups=len(pools[split]))
        result[split] = []
        for h, group in sorted(pools[split].items()):
            if h in h_seen or any(r[0] in opposite for r in group):
                audit[split]["cross_split_group_excluded"] += 1
            elif (len(group) != 3 or len({r[0] for r in group}) != 3
                  or {r[2] for r in group} != set(range(3))
                  or sum(r[3] == "original" for r in group) != 1):
                audit[split]["ambiguous_group_excluded"] += 1
            else:
                result[split].append(sorted(group, key=lambda x: x[2]))
        audit[split]["retained_groups"] = len(result[split])
        admitted.add(split)
    return result, audit


def own_splits():
    """Each three-way contrast has exactly the same claim and bag of source words."""
    out = defaultdict(list)
    for branch, domain, fmt, claim_fmt in LAYOUTS:
        rng = random.Random("butler-evidence-v1:" + domain)
        for n in range(240):
            rid = f"v{rng.randrange(1000, 9999)}"
            # One true source, one other revision, one other scope.
            scope = f"{domain}{n:03}"
            other = f"{domain}peer{n:03}"
            history = f"v{int(rid[1:]) + 10000}"
            keys = [(scope, rid), (scope, history), (other, rid)]
            order = rng.sample(range(3), 3)
            claim = norm(claim_fmt.format(scope=scope, rid=rid))
            group = []
            for rotation in range(3):
                entries = [(s, k, STATES[(i + rotation) % 3]) for i, (s, k) in enumerate(keys)]
                matching = [state for s, k, state in entries if (s, k) == (scope, rid)]
                if len(matching) != 1:
                    raise ValueError("fixture does not have one exact target")
                label = STATES.index(matching[0])
                source = norm(" ".join(fmt.format(scope=entries[i][0], rid=entries[i][1],
                                                  state=entries[i][2]) for i in order))
                group.append((source, claim, label, domain))
            if len({tuple(sorted(tokens(r[0]))) for r in group}) != 1:
                raise ValueError("synthetic contrast leaks outcome through source token counts")
            out[branch].append(group)
    return out


class Features:
    def __init__(self, rows, hypothesis_only=False):
        self.only = hypothesis_only
        self.vocab = []
        for text, analyzer, ngram in (
            ((1, "word", (1, 2)),) if self.only
            else ((0, "word", (1, 2)), (1, "word", (1, 2)), (0, "char", (3, 5)), (1, "char", (3, 5)))
        ):
            vector = TfidfVectorizer(analyzer=analyzer, ngram_range=ngram, min_df=3,
                                     max_features=6000, sublinear_tf=True)
            self.vocab.append((text, vector.fit([r[text] for r in rows])))

    def transform(self, rows):
        matrices = [v.transform([r[i] for r in rows]) for i, v in self.vocab]
        if not self.only:
            matrices.append(np.array([self.relations(r[0], r[1]) for r in rows]))
        return hstack(matrices, format="csr")

    @staticmethod
    def relations(p, h):
        pt, ht = set(tokens(p)), set(tokens(h))
        neg = {"never", "no", "not", "nobody", "none", "without"}
        out = [len(pt & ht) / max(len(ht), 1), len(pt - ht) / max(len(pt), 1),
               float(h.rstrip(".") in p), float(bool(pt & neg)), float(bool(ht & neg))]
        # Position-agnostic signals: status near zero, one or multiple IDs
        # named in the claim. No parsing of the generator schema or labels.
        anchors = {x for x in ht if any(c.isdigit() for c in x)}
        segments = [set(tokens(s)) for s in re.split(r"[.;]", p)]
        for status in ("failed", "passed", "pending"):
            for n in (1, 2):
                out.append(float(any(status in seg and len(seg & anchors) >= n for seg in segments)))
        return out


def flatten(groups):
    return [r for g in groups for r in g]


def train(groups, pair_weight, hypothesis_only=False):
    rows = flatten(groups)
    feats = Features(rows, hypothesis_only)
    x = feats.transform(rows)
    y = np.array([r[2] for r in rows])
    truth = np.eye(3)[y]
    m, d = x.shape
    if not np.all(truth.reshape(-1, 3, 3).sum(1) == 1):
        raise ValueError("expected one example per label in each group")

    def objective(vector):
        w = vector.reshape(d + 1, 3)
        score = x @ w[:-1] + w[-1]
        loss = np.sum(logsumexp(score, axis=1) - (score * truth).sum(1)) / m
        grad = softmax(score, axis=1) - truth
        if pair_weight:
            by_group = score.reshape(-1, 3, 3)
            # For each claim and label, rank the matching source above its
            # counterfactual alternatives. Claim-only features cancel here.
            loss += pair_weight * np.sum(logsumexp(by_group, axis=1)
                                         - (by_group * truth.reshape(-1, 3, 3)).sum(1)) / m
            grad += pair_weight * (softmax(by_group, axis=1).reshape(m, 3) - truth)
        penalty = .002
        loss += penalty * (w[:-1] ** 2).sum() / 2
        grad /= m
        return float(loss), np.vstack((x.T @ grad + penalty * w[:-1], grad.sum(0))).ravel()

    fitted = minimize(objective, np.zeros((d + 1) * 3), method="L-BFGS-B", jac=True,
                      options={"maxiter": 300, "gtol": 0.000002, "ftol": 1e-10})
    if not fitted.success:
        raise ValueError("optimization failed: " + fitted.message)
    w = fitted.x.reshape(d + 1, 3)
    return lambda rows: softmax(feats.transform(rows) @ w[:-1] + w[-1], axis=1), fitted.nit


def evaluate(rows, scores, thresholds=None):
    labels = np.array([r[2] for r in rows])
    prediction = scores.argmax(1)
    if thresholds is not None:
        cut = np.array([thresholds.get(str(i), np.inf) for i in prediction])
        prediction[scores.max(1) < cut] = -1
    right = (labels == prediction)
    decisive = np.isin(prediction, (0, 1))
    known = labels != 2
    return {
        "rows": len(rows), "correct": int(right.sum()), "non_abstained": int((prediction >= 0).sum()),
        "group_count": len(rows) // 3,
        "groups_entirely_correct": int(right.reshape(-1, 3).all(1).sum()),
        "known": int(known.sum()), "known_decisions": int((decisive & known).sum()),
        "unknown": int((~known).sum()), "decisive_on_unknown": int((decisive & ~known).sum()),
        "by_label": {LABEL[i]: {"predicted": int((prediction == i).sum()),
                                "correct": int((right & (prediction == i)).sum())}
                     for i in range(3)},
    }


def calibration(rows, scores):
    label = np.array([r[2] for r in rows])
    pred = scores.argmax(1)
    out = {}
    for i in (0, 1):
        for cut in RESEARCH_CUTS:
            hit = (pred == i) & (scores[:, i] >= cut)
            if hit.sum() >= 40 and (label[hit] == i).mean() >= .95:
                out[str(i)] = cut
                break
    return out


def run(root):
    cad, audit = cad_splits(root)
    own = own_splits()
    extra = read(root, "hans.tsv")
    if len(extra) != 30000 or set(r["gold_label"] for r in extra) != {"entailment", "non-entailment"}:
        raise ValueError("unexpected HANS corpus")
    hans = [(norm(r["sentence1"]), norm(r["sentence2"]), r["gold_label"] == "entailment",
             r["heuristic"]) for r in extra]
    output = {}
    for name, corpus, weight, hypo in (
        ("hypothesis_only", cad["train"], 0, True),
        ("row_loss", cad["train"], 0, False),
        ("contrast_loss", cad["train"], .5, False),
        ("mixed_row_loss", cad["train"] + own["train"], 0, False),
        ("mixed_contrast_loss", cad["train"] + own["train"], .5, False),
    ):
        model, steps = train(corpus, weight, hypo)
        dev = flatten(cad["dev"])
        cutoff = calibration(dev, model(dev))
        test, synthetic = flatten(cad["test"]), flatten(own["test"])
        ts, syn = model(test), model(synthetic)
        hx = (model(hans)[:, 1] >= .5)
        gold = np.array([r[2] for r in hans])
        output[name] = {
            "training_groups": len(corpus), "optimizer_iterations": steps, "pair_weight": weight,
            "human": evaluate(test, ts), "synthetic_transfer": evaluate(synthetic, syn),
            "human_validation_cutoffs": cutoff, "human_selective": evaluate(test, ts, cutoff),
            "hans": {k: {"rows": int(sel.sum()), "correct": int(((hx == gold) & sel).sum())}
                     for k, sel in [("all", np.ones(len(hans), bool)),
                                    *[(n, np.array([r[3] == n for r in hans]))
                                      for n in sorted({r[3] for r in hans})]]},
        }
    return {"schema": "butler.evidence-contrast/v1", "cad_revision": CAD_REV, "hans_revision": HANS_REV,
            "pins": PINS, "discard_audit": audit, "synthetic_groups": {s: len(v) for s, v in own.items()},
            "synthetic_sha256": sha256(json.dumps(own, sort_keys=True).encode()).hexdigest(),
            "arms": output, "production_qualified": False, "hosted_calls": 0,
            "versions": {"numpy": np.__version__, "scipy": scipy.__version__, "sklearn": sklearn.__version__}}


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--data-dir", type=Path, help="Local copy of pinned public corpus files")
    args.add_argument("--emit-synthetic", action="store_true", help="Export generated fixtures, not public-corpus text")
    opts = args.parse_args()
    if not opts.emit_synthetic and opts.data_dir is None:
        args.error("--data-dir is required unless exporting synthetic fixtures")
    print(json.dumps(own_splits() if opts.emit_synthetic else run(opts.data_dir),
                     sort_keys=True, indent=2, allow_nan=False))
