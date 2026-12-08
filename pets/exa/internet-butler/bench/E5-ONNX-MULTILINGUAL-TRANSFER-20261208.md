# Butler multilingual E5 ONNX transfer — 8 December 2026

Private pretrained-model inference diagnostic; not training or promotion.
Original E5 V3 source already had an exact MIT FP32 384-d checkpoint
(revision `614241f622f53c4eeff9890bdc4f31cfecc418b3`, 470,641,600 B,
SHA-256 `1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477`)
and CPU torch 2.8.0 / transformers 4.56.2 historical result. This run uses
the publisher's **distinct ONNX INT8 AVX512 VNNI variant**, not numerical
parity with that FP32 file. See [publisher model card and exact revision](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3).
Public/ungated MIT metadata at that exact revision independently verified;
118,346,824 B ONNX model with SHA-256
`dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88`,
and 17,082,730 B pinned tokenizer
`0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39`.
No raw model files included in this branch; underlying model training
data and license applicability remain separate from owned product rights.

## Recovered verified UpCloud CPU route

Prior cache-only checks found no usable exact E5 cache. Source-owned
Capsearch service path `/opt/capsearch` checked on search/fleet/CI/worker
without privilege escalation: executable/cache absent to caller; no service
state, credentials or index accessed. New independent ordinary publisher
download route succeeded (HTTP 200 after official redirect, exact LFS
weight digest). Actual CI04 task-local scratch venv Python3.12.3, pinned
20 official PyPI binary wheels independently hashed against publisher
metadata, local `--require-hashes --no-deps --no-index` installation,
`pip check` clean. Lock + receipt included for reuse. ORT 1.24.3,
tokenizers 0.22.1, NumPy 1.26.4, CPUExecutionProvider, four intra-op threads.
No paid provider inference, quota switches, protected-device changes,
global installs or remote-code model execution. Direct owner shell only,
not managed Work admission or production capacity claim.

Two actual model runs (normal and Python optimized) each encoded 103
documents/queries, all 384-d, zero invalid or truncated vectors. Exact
batch vector hashes and ranks/score rows identical excluding runtime
timings. Model load 173/260 ms, total encode batches 508/526 ms measured
on CI04 (not comparable against Apple hardware latency). Actual terminal
job `28351a65cb6267df` exit0. CPU inference only, no learned weight update.

## Frozen owner-private retrieval scope

- Notes main `398ef6d6757a27e13e783513d81ba7ced11ef013` original **exposed36 +
  prospective20** panels: same source-verified label-free packet digest
  `2b8fdc62b6c5196ffe2c3657d0dc7802c639409b38ce7a76fba1abb594268734`
  and exact previous lexical/Apple evidence. These panels were already
  exposed; no fit, selection or threshold tuning.
- **Fresh40:** predeclared source panel frozen and independently read back
  at `cd99c64ceb1ca2a69a4815da3a85d0ebded9fafc` BEFORE any model or lexical
  score. Five exact owner repos, four conservative source-family groups
  (Harmaja/Kisatuuli grouped wind), ten nonoverlapping exact owner excerpts,
  20 authored EN/FI questions against real EN and FI source passages, 20
  matched entire-family withdrawals. Source metadata, exact UTF8 byte spans,
  content hashes and literal-answer digest independently checked; no
  translations fabricated as source. Fresh source panel is project-disjoint
  from Notes56, not blind/human gold or a statistically representative
  benchmark. Some repo families were historically observed by other
  metadata-only tasks. No global contamination claim.
- Model processes only question and passage text with official E5 role
  prefixes, attention-mask mean pooling and L2 normalization, 512-token
  bound. Expected labels and answer values not used as ranking features.
  Every pool/whole-family withdrawal is ranked before evaluation join.
  Fresh English pool has six source excerpts; Finnish pool four, so top3
  is a loose shortlist metric. Missing/withdrawn means annotated target
  source absent, not human unanswerability or semantic refusal.

### Actual same-input results — raw target ranking (top1/top3)

| Panel / direction | Present | Exact lexical | Apple NL | E5 INT8 |
|---|---:|---:|---:|---:|
| Notes56 EN→EN | 14 | 13/13 | 7/13 | 12/14 |
| Notes56 FI→EN | 14 | 4/5 | 4/12 | 8/13 |
| Fresh40 EN→EN | 6 | 5/6 | not run | 6/6 |
| Fresh40 FI→EN | 6 | 1/1 | not run | 5/6 |
| Fresh40 EN→FI | 4 | 1/1 | not run | 4/4 |
| Fresh40 FI→FI | 4 | 1/1 | not run | 4/4 |

On the fresh panel E5 raw top1 19/20 vs lexical 8/20; Notes56 20/28 vs
17/28 (Apple11/28). Notes conflict both top3 6/6 vs lexical5/6 and Apple4/6.
However all 22/22 Notes missing and 20/20 fresh withdrawn cases receive
nonempty dense rankings versus lexical13/22 and6/20. This is only a candidate
retrieval advantage, not safe answer acceptance, conflict detection or
confidence calibration. No automatic model/policy activation, no training,
no production change. Retain lexical default and current abstention; future
hybrid comparison should use a larger separately admitted development set
and untouched source-family test, explicit false acceptance and coverage.

## Reproduction boundaries

The fresh manifest and materializer retain exact source pointers; retrieve
the five owner Git blobs at manifest pins in an authorized isolated caller,
and reconstruct the packet, not guessed text. The selector fixture stores
bounded authored query/literal-span recipes, no full source bodies.
Reuse Notes source-owned exact materialization and existing Apple receipt
(`b7c92a74aff39d948927bba4ce2ac162d394865c`).
The included model harness checks fixed inputs and both model files, loads
only local ONNX + tokenizer; no repository-owned package execution.
Evaluate with frozen fresh manifest, exact original lexical TS ranker
blob `eb953797563514f5b34250e1fe3033c3d113dd99` and prior Notes/Apple
metadata. Normal and optimized independent evaluation output equal.
The metadata-only receipt contains all evaluated 96 rank rows and actual
wheel/model/runtime pins. No raw passages, vector arrays, weights or
personal information committed. This experiment is private source evidence,
not a new agent execution or provider route.
