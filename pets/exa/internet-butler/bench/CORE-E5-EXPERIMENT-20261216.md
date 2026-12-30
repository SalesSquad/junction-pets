# Butler E5 evidence head: bounded research experiment

This is an offline benchmark, not an activated DecisionProvider. Reuse the original Agents offline E5 reader and Butler typed-encoder reference. Do not copy model weights into Git, use external inference, train on existing EvidenceShift or exposed Core test rows, or treat a digest or a reviewer declaration as authentication or production admission.

## Required inputs

- Exact Agents source `83474e3531d10567b836121408d5fb1c00de4247:runtimes/upcloud-knowledge/offline_e5_onnx.py` (Git blob `e25bfa616e74946af8d5a10331183dd67c3a269d`), recovered via the existing approved artifact/source route.
- Existing Butler `gpu/typed_encoder.py` (Git blob `bccd40a5f53658076e9aecfdad8da89f935fa8f3`); unchanged Nano and ContractNLI Scratch JSON checkpoints, pins in the experiment.
- Local canonical absolute E5 directory containing the exact ONNX model and tokenizer pinned by the donor. Publisher revision 614241f622f53c4eeff9890bdc4f31cfecc418b3, MIT per pinned model card. Model 470268510 bytes, tokenizer 17082730 bytes; the loader verifies SHA-256 and loads CPU ONNX Runtime. No network fallback. Install or restore dependencies only through the existing authorized environment/artifact path.
- Three separate, pre-frozen private JSON split packets. Require an independently supplied SHA-256 for the owner-reviewed research protocol, review/rights receipts and exact split digests. Independently validate the declarations and authorization before the run; the tool checks structure and byte bindings only. Do not manufacture an approval or reinterpret an exposed evaluation dataset as training data.

Protocol object fields: schema = butler.e5-core-protocol/v1; researchFitAuthorized = true only with actual owner research approval; productionEligible = false; rightsEvidenceSha256; reviewEvidenceSha256; splits = object with train, dev, test, each containing sha256, families (array of distinct strings), labelKind (independent_review or synthetic_fixture). All digests must be actual independently supplied SHA-256 pins.

Split packet fields: schema = butler.e5-core-cases/v1; split; labelKind; productionEligible = false; rows. Each row has id, family, claim, gold (supported/refuted/conflict/unknown), templateGroupSha256, reviewReceiptSha256, passages (at most eight). Each passage has text, sourceSha256, rightsEvidenceSha256. Training passages additionally have gold (supported/refuted/unknown); dev/test passages must not carry labels. Case gold is required for evaluation; no test packet is opened by the fit phase. The test packet SHA is frozen in the protocol before fitting. Family, case ID, normalized text, source, template group and review identities must not overlap between partitions. This is a conservative exact-leakage check, not a proof against paraphrase or pretraining overlap.

## Reproduce

From the Butler bench directory, using actual authorized private paths and SHA values (not placeholders):

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m unittest -v test_core_e5_experiment.py
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -O -m unittest -v test_core_e5_experiment.py

python core_e5_experiment.py fit \
  --protocol "$PROTOCOL" --protocol-sha "$PROTOCOL_SHA" \
  --train "$TRAIN" --dev "$DEV" \
  --e5-source "$AGENTS_E5" --typed-source ../gpu/typed_encoder.py \
  --model-dir "$E5_DIR" --nano models/typed-encoder-v2.json \
  --scratch models/contractnli-scratch.json --out "$NEW_LOCK"

# Freeze the generated lock through the existing independent receipt/owner path.
# Supply its trusted SHA-256, not an unreviewed digest of a substituted lock.
python core_e5_experiment.py test \
  --protocol "$PROTOCOL" --protocol-sha "$PROTOCOL_SHA" \
  --test "$TEST" --lock "$NEW_LOCK" --lock-sha "$LOCK_SHA" \
  --e5-source "$AGENTS_E5" --typed-source ../gpu/typed_encoder.py \
  --model-dir "$E5_DIR" --nano models/typed-encoder-v2.json \
  --scratch models/contractnli-scratch.json --out "$NEW_TEST_REPORT"
```

Features: normalized E5 claim and evidence vectors, absolute difference, elementwise product and cosine (1537 dimensions). Per-passage three-class logistic head, C in {0.1,1.0}, vote threshold in {0.5,0.7}. Select once on development correctness, then fewer false supports and known errors, then fixed arm order. Aggregate distinct support/refute votes into conflict, no confident vote into unknown. Reject truncation and nonfinite/invalid vectors. Baselines run the original pinned Nano and Scratch encoder on the same passages and claim with existing four-choice wording; this is a matched text comparison, not a claim of exact V8/native parity. Reports include raw class accuracy, ties, errors and false supports; all decisions remain withheld. Zero accepted is an enforced policy, not measured safe selective accuracy. The lock binds the experiment, runtime provenance, model pins and protocol; all outputs retain productionEligible=false and activation=false.

## Executed on 2026-12-16

- 9/9 normal and 9/9 optimized Python unit tests, exact source Git readback.
- Numeric controls only: 48 train, 24 dev, 32 held-out artificially separable vectors; locked 32/32 (8 each class), all withheld. These are deliberately class-coded unit vectors, not E5 text embeddings or independent semantic labels. The regression test reproduces the numeric mechanism.
- Prior locked Core actual-weight V8 comparator replay: 236 evaluations, four entire reports equal to the prior receipt. No new native Rust/Python score parity asserted.
- Actual E5 inference, independently reviewed corpus training, real CLI fit/test and full repository tests remain unexecuted. Current environment lacks exact E5 artifacts and ONNX dependencies; public DNS and direct Conductor route unavailable. See the accompanying receipt. No model promotion, service change, paid run or new registry.

Maintain the existing V4 admission requirements. Next real benchmark requires actual pinned model readback and genuinely new, independently adjudicated source-family-separated evidence (including contradictory and no-answer cases), not additional training on exposed evaluation fixtures.
