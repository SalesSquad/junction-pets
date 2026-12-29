# Butler independent qualification — Rust/V4 research screen (2026-12-11)

Canonical owner: Junction Pets main, internet-butler. Independent source review of #418 head e135d2c4cae9e8c2a5705fd41aee921353e9d7c4. Existing V4 remains authoritative for research eligibility; neither V4 nor this new screen grants production authority. Do not merge or activate #418 based on this evidence.

## Executable handoff

From the exact Butler source checkout, use the authorized Agents Nexus launcher for Rust 1.100.1. In a private scratch directory:

```sh
rustc --edition=2024 -D warnings --test bench/qualification_oracle.rs -o "$SCRATCH/oracle-tests"
"$SCRATCH/oracle-tests"
rustc --edition=2024 -D warnings -O --test bench/qualification_oracle.rs -o "$SCRATCH/oracle-tests-opt"
"$SCRATCH/oracle-tests-opt"
rustc --edition=2024 -D warnings -O bench/qualification_oracle.rs -o "$SCRATCH/oracle"
BUTLER_ORACLE_BIN="$SCRATCH/oracle" python3 bench/test_qualification_oracle_adapter.py
# Optional independent audit using the existing SciPy 1.17.0 test environment:
BUTLER_ORACLE_BIN="$SCRATCH/oracle" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python3 bench/crosscheck_qualification_oracle.py
```

Actual packet command (all expected pins supplied by the independent owner; do not generate expected pins from the candidate's untrusted assertions):

```sh
python3 bench/run_qualification_oracle.py --packet "$PACKET" --packet-sha256 "$EXPECTED_PACKET" --oracle "$SCRATCH/oracle" --oracle-sha256 "$EXPECTED_ORACLE" --model-sha256 "$FROZEN_MODEL" --protocol-sha256 "$FROZEN_PROTOCOL"
```

Packet schema butler.qualification-oracle-input/v1: calManifest, calPredictions, testManifest, testPredictions, record; both manifests use the existing V4 schema and identical four-way split inventories; cases belong to their designated partition. Predictions use the existing V4 ID/verdict/citations shape. Preserve original V4 record schema and pins. Adapter validates both with the existing V4 evaluator, binds externally supplied packet, model, protocol and oracle hashes, and emits aggregate receipt only. Exit 0 = both research screens pass; 1 = valid but failed; 2 = invalid. All outcomes activation=false. The file adapter is standard-library Python solely to reuse the existing Python V4; statistical oracle is dependency-free Rust. SciPy is an optional independent test comparator, not a new product dependency.

## Lockbox qualification protocol — proposed, not collected

Reuse Factory knowledge/capsules/ml-admission-protocol (observed skill blob d2cc3b6601bc702039b3bdbf171915c12f34b17f). No imported command may grant Factory authority. Register or request the above focused run through the existing owner-controlled Factory qualification route; no new parallel catalogue, no fabricated gate receipt.

Freeze train/dev/cal/test family, source and question hashes, source rights, timestamps and adjudication rubric before scoring. Independently validate label provenance and semantic near-duplicates across all prior exposed corpora including ContractNLI, CONFER and LegalBench. Independent human reviewers resolve disagreements without access to model outputs. Never expose release labels to optimizer or threshold selection; seal candidate, incumbent, best sparse baseline, deterministic route, policy/thresholds, context budget, source manifest and expected test hashes before release scoring. Keep raw text in authorized custody only. Do not retrain on historical test scores. If an arm is unavailable record missing, not zero or parity.

| Gate | Required evidence |
|---|---|
| G01 identity | Exact current source SHA, locked dependencies, input and output pins; independently inspect main reconciliation. |
| G02 repeatability | Two separate Linux hosts reproduce prediction set and metrics within preregistered tolerance; record host and compiler receipts. |
| G03 holdout | Independent human-adjudicated family-disjoint lockbox; no test-tuning or unreviewed sources. |
| G04 risk | In cal AND test: per predicted support/contradiction class one-sided exact cluster-any-error upper bound <=5%, alpha .025 each; 72 zero-error accepted families minimum per class per split. Unknown cluster-any-false-decisive upper bound <=1%, alpha .05 separately; 299 zero-error unknown families minimum per split. No joint 95% claim across all screens. |
| G05 precision | >=95% item precision per predicted class in both splits. Retain V4 family macro lower 95% >=.95, total and class accuracy >=.95. |
| G06 coverage | Preserve V4 >=90% known coverage and >=90% decision coverage (not the older 75% target). |
| G07 unknown | <=1% false-decisive item rate and family-risk bound; retain V4 unknown recall >=98%, falseUnknown <=2%. |
| G08 retrieval | Proposed Hit@8 >=99%, complete gold bundles >=95%, disclose unreachable bundle budget, exact citation span and offset failures = 0. |
| G09 evidence sensitivity | Blind re-adjudication of source removal, contradictory replacement and claim-only/no-source placebo; paired baseline and error analysis; never promote on automatic labels alone. |
| G10 transfer | Three fresh domain slices (Compliance/Legal, Factory/engineering evidence, Knowledge OS factual research); predeclare sample, thresholds and correction across claims. Retain V4 best-baseline paired lower bound >0 and Jev noninferiority lower >=-3 pp if measured through authorized matched evidence. No paid calls authorized here. |
| G11 authority | Zero tenant/source rights/private egress/citation gate violations; preserve existing structured verifier, permission and abstention paths. |
| G12 runtime | Measured real end-to-end shadow test, preregister p95 latency budget, fail-closed and rollback, existing V4 monitoring. |
| G13 rights | Independent review of source terms, weights, data and redistribution rights; no unlicensed release. |
| G14 review | Independently signed source-bound release receipt and existing approval authority; no automatic activation. |

V4 also requires >=10,000 test cases. Its family-Hoeffding floor requires at least 600 independent families even with perfect accuracy; this is a mathematical floor, not a sufficient sample plan. Choose sample sizes before collection based on expected error rates and domain slices; target larger than the zero-error minima. No substitution of repeated spans, synthetic fixtures, or historical replay for human-adjudicated family evidence.

Current #418 historical findings: 23 calibration families, zero certified decisions, factorized raw 1,224/1,462 vs older 1,099/1,462, sparse 1,223/1,462. Current main has a separately reported exposed 80.85% result; compare against current pinned incumbent and best baseline on the SAME new lockbox, not those historical numbers. Keep deterministic proof route for structured cases. PR remains draft and unqualified.

## Executed evidence

[Source-bound receipt](../bench/receipts/independent-qualification-oracle-20261211.json). Exact source and V4 dependencies matched Git blobs. Rust debug/optimized 6/6 each; adapter 4/4; 25,760 binomial comparisons per build; independent SciPy 96 paired CLI executions, 198,936 synthetic rows, 768 summary comparisons, zero differences, 96 invalid packets refused. A synthetic packet that passes Rust but fails V4 remains ineligible.

No independent human lockbox, retraining, real-data replay, second host, actual Factory runner receipt, runtime rollout, or signed release exists in this wave. The full V4 product suite was not run. Factory and Knowledge OS reuse is a handoff, not production admission.
