# Butler portfolio-native evidence intelligence — 2026-12-16

This is a research continuation in the existing #445 branch, not a new service,
registry, qualified provider, live route, or general model upgrade. Keep #418
and the existing V4 admission gates intact.

## Reuse map and ownership

| Existing owner | Source | Use and current status |
|---|---|---|
| Butler structured evidence | [portfolio_grounding.py](../gpu/portfolio_grounding.py), [portfolio_json_evidence.py](../gpu/portfolio_json_evidence.py), [portfolio_decision_verifier.py](../gpu/portfolio_decision_verifier.py) | Original extraction and verdict used in actual exact-route replay. Conflict remains unknown/withheld in owner output, mapped only to a diagnostic label. The production verifier remains unchanged. |
| AXIOM native compute | [DenseHead at ff530b76](https://github.com/SalesSquad/axiom-neural/blob/ff530b76e175c1fe5b8294b3920a5b0e93603940/crates/execution/src/dense_head/mod.rs) | Existing two-layer FP32 head retained; new narrow f64 three-class linear research head is not a replacement or generic runtime. |
| Agents/Knowledge OS | [offline E5 owner](https://github.com/SalesSquad/agents/blob/83474e3531d10567b836121408d5fb1c00de4247/runtimes/upcloud-knowledge/offline_e5_onnx.py) | Pinned donor already used by the E5 experiment; real model recovery outstanding. |
| Vaisto | [Plus experiment](https://github.com/SalesSquad/openai-plugins/blob/3710849cedd86fe40bc030db269275ebf4181603/first-party/vaisto/plus/README.md) | Reuse existing routing and abstention contract in a future named caller. No model or live integration performed. |
| Warpfield | [V4 results](https://github.com/SalesSquad/warpfield/blob/fb8e087ba16714859873aefbbd0bbca82628087c/neural/v4/RESULTS.md) | Adopt frozen-encoder vs simple linear/centroid comparisons; not equivalent tasks or transferred weights. |
| AXIOM Cortex | [specialist routing](https://github.com/SalesSquad/axiom-neural/blob/ff530b76e175c1fe5b8294b3920a5b0e93603940/research/specialist-cortex-20261127/README.md) | Keep simpler centroid incumbent alongside candidate; not a new live router. |
| Factory | [#356](https://github.com/SalesSquad/factory/pull/356), [#357](https://github.com/SalesSquad/factory/pull/357) | Core AI E5/Swift templates already owned there. Native product/cross-runtime acceptance not executed here. |
| UDF | [dataset compiler](https://github.com/SalesSquad/app-builder-workspace/blob/22cb0c9540d39073e45b879ca04b8a76d624aa8e/backend/pipelines/research/training_intake/DATASET_COMPILER.md) | Reuse source-family split and training-data intake; no missing archive replaced with exposed test data. |
| Conductor | [training V5](https://github.com/SalesSquad/axiom-neural/blob/ff530b76e175c1fe5b8294b3920a5b0e93603940/docs/CONDUCTOR_TRAINING_V5.md) | Existing owner/training/checkpoint semantics; current cloud execution not exposed. |
| Goldfish, Mnemosyne, Knowledge OS | [existing Butler cumulative intelligence](../docs/BUTLER-CUMULATIVE-INTELLIGENCE.md) | Reuse scoped negative knowledge and refresh; no new memory or live publication. |
| Taimi Intelligence | [Decision Intelligence V1](https://github.com/SalesSquad/Taimi/blob/37df7fc1e5c4d82df1f5151f119e8346152dda96/docs/architecture/decision-intelligence-v1.md) | Existing provider-neutral interface; no product adapter activation. |
| Genome, Nexus Zero, SAMPO, Taika QA | Existing project owners | Numerical performance, verified cache, independent proof and product test lanes remain owner-specific. No new integration claim. |

## Reproduce the actual native scope

From the Butler bench directory, using the existing approved Rust 1.100.1
toolchain and the Python ML research dependencies:

```sh
rustc --edition 2024 -D warnings --test core_native_head.rs -o /tmp/butler-core-tests
/tmp/butler-core-tests
rustc --edition 2024 -D warnings -O core_native_head.rs -o /tmp/butler-core-native
BUTLER_NATIVE_BIN=/tmp/butler-core-native OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 \
  python -m unittest -v test_core_e5_experiment.py test_core_native_replay.py
BUTLER_NATIVE_BIN=/tmp/butler-core-native OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 \
  python -O -m unittest -v test_core_e5_experiment.py test_core_native_replay.py

# Use the actual independently verified binary digest for the replay.
python core_exact_route_eval.py --dataset datasets/evidence-shift-v1.json \
  --owner-dir ../gpu --binary /tmp/butler-core-native --binary-sha "$BINARY_SHA"

# For a separately admitted real E5 run, add to the existing test phase:
# --native-bin /tmp/butler-core-native --native-bin-sha "$BINARY_SHA"
```

The exact-route script also accepts the independently pinned compact projection
used in this run; it does not pretend those bytes are original repository
snapshots. The native wire receives only already-admitted owner verdicts or
bounded numeric features. Caller must independently admit owner inputs and
pin binary bytes. All native responses remain withheld. The numeric parity
check rejects mismatches against the original Python head, not an independent
semantic oracle. The Rust executable is research-only; wasm32 compilation
does not qualify its stdio runtime. No E5 inference, service, production
model, source admission, training rights, or live workflow was activated.

Results: 9 Rust tests, 12 normal and 12 optimized Python tests; 1,024 random
case/threshold evaluations, 12,264 probability comparisons, max delta
4.551914400963142e-15, no verdict mismatch. Real synthetic-vector logistic
fit control: 32/32 held-out artificial rows. Exact owner replay: 225/225
closed-world cases, zero semantic calls, all withheld; test class counts
23/16/14/17. Original model baseline 22/70 Nano and 17/70 Scratch on the
same exposed test, but with different input representation: exact typed
source fields versus language prompts. No general accuracy gain or new
independent gold is claimed.

See [receipt](receipts/core-portfolio-native-20261216.json) for exact
source/toolchain/artifact pins and remaining gaps. E5 weights, independent
rights-approved semantic cohort, full Node/repository suite and named
product integrations remain open; keep #445 draft.
