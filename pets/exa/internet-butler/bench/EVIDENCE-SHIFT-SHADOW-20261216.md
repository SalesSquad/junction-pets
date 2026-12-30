# EvidenceShift shadow model replay

Research-only extension of the existing EvidenceShift v1 dataset and Butler localShadowClient. No new runtime, model registry, model weights, training, permission, external calls or production route. Preserve #418.

Use an owner-authorized local checkout and existing shadow server pinned to one encoder. Compute the dataset digest independently from the approved artifact. The test corpus is historical and partly synthetic; no admission or independent semantic gold is claimed.

```sh
node --experimental-strip-types --test bench/test_evidence_shift_shadow.mjs
node --experimental-strip-types bench/eval_evidence_shift_shadow.mjs bench/datasets/evidence-shift-v1.json DATASET_SHA256 MODEL_SHA256 test http://127.0.0.1:8792/
```

Set BUTLER_SHADOW_TOKEN using the existing local server's process-scoped token. Output is aggregate-only. The runner reports raw top-label accuracy, all-five-variants group correctness, withheld counts, raw known-label errors on unknown/conflicting gold and hypothetical selective coverage/false accepts, and per-variant/family diagnostics. Every backend answer remains refused by the existing client. The training split cannot be evaluated via the runner. No claims of deployment, latency, or model accuracy from deterministic controls.

Evidence from this delivery: original pinned dataset Git blob 8b860c7e80e4ae026e8c8bc9cc43aa9b27a6eee5; 480 actual V8 pure-core assertions plus one exact Git readback assertion across 225 cases, 45 paired groups, independent scalar oracle and simulated response controls, 225/225 oracle matches. Not a real encoder execution. The Node integration test and actual loopback model replay remain required before integration. No current UpCloud shell connector was exposed.
