"""Produce a bounded, immutable paired-evaluation report using the existing V4 evaluator."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile

from portfolio_cohorts import compare, pinned_file
from portfolio_eval_admission import admitted

NAMES = ("manifest", "cohorts", "incumbent", "candidate")


def refresh(paths, pins, receipt_dir):
    # Caller owns the original approved receipt directory; no discovery, labels, or inference.
    inputs = [pinned_file(paths[name], pins[name]) for name in NAMES]
    report = compare(*inputs)
    binding = {name: pins[name] for name in NAMES}
    admission = None
    if "provenance" in paths or "provenance" in pins:
        declaration = pinned_file(paths["provenance"], pins["provenance"])
        admission = admitted(inputs[0], declaration, binding, inputs[3], report)
        binding["provenance"] = pins["provenance"]
    fingerprint = hashlib.sha256(json.dumps(binding, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    receipt = {"schema": "butler.portfolio-eval-refresh/v1", "inputFileSha256": binding,
               "fingerprint": fingerprint, "diagnostics": report,
               "activation": False, "authorization": "none"}
    if admission is not None:
        receipt["researchAdmission"] = admission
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
    parser.add_argument("--provenance")
    parser.add_argument("--provenance-sha256")
    a = vars(parser.parse_args())
    try:
        names = NAMES + ("provenance",) if a["provenance"] is not None or a["provenance_sha256"] is not None else NAMES
        print(json.dumps(refresh({n: a[n] for n in names},
                                 {n: a[n + "_sha256"] for n in names}, a["receipt_dir"])))
        return 0
    except (ValueError, OSError, TypeError, KeyError, OverflowError, RecursionError):
        print('Evaluation refresh refused incomplete, changed, or conflicting input.')
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
