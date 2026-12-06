"""Produce a bounded, immutable paired-evaluation report using the existing V4 evaluator."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile

from portfolio_cohorts import compare, pinned_file

NAMES = ("manifest", "cohorts", "incumbent", "candidate")


def refresh(paths, pins, receipt_dir):
    # Caller owns the original approved receipt directory; no discovery, labels, or inference.
    inputs = [pinned_file(paths[name], pins[name]) for name in NAMES]
    report = compare(*inputs)
    binding = {name: pins[name] for name in NAMES}
    fingerprint = hashlib.sha256(json.dumps(binding, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    receipt = {"schema": "butler.portfolio-eval-refresh/v1", "inputFileSha256": binding,
               "fingerprint": fingerprint, "diagnostics": report,
               "activation": False, "authorization": "none"}
    raw = (json.dumps(receipt, sort_keys=True, indent=2, allow_nan=False) + "\n").encode()
    root = Path(receipt_dir)
    if not root.is_dir():
        raise ValueError("existing receipt directory required")
    target = root / ("portfolio-eval-" + fingerprint + ".json")
    # Publish once, without replacing any prior or concurrent receipt.
    with tempfile.NamedTemporaryFile(dir=root, prefix=".portfolio-eval-", delete=False) as f:
        stage = Path(f.name)
    try:
        with stage.open("wb") as f:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
        try:
            os.link(stage, target)
            state = "created"
        except FileExistsError:
            if target.is_symlink() or not target.is_file() or target.read_bytes() != raw:
                raise ValueError("conflicting existing receipt")
            state = "unchanged"
        return {"fingerprint": fingerprint, "state": state, "receipt": target.name,
                "sha256": hashlib.sha256(raw).hexdigest(), "activation": False}
    finally:
        stage.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in NAMES:
        parser.add_argument("--" + name, required=True)
        parser.add_argument("--" + name + "-sha256", required=True)
    parser.add_argument("--receipt-dir", required=True)
    a = vars(parser.parse_args())
    try:
        print(json.dumps(refresh({n: a[n] for n in NAMES},
                                 {n: a[n + "_sha256"] for n in NAMES}, a["receipt_dir"])))
        return 0
    except (ValueError, OSError, TypeError, KeyError, OverflowError, RecursionError):
        print('Evaluation refresh refused incomplete, changed, or conflicting input.')
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
