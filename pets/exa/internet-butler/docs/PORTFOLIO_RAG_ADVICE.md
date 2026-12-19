# Butler source-bound portfolio RAG advice

This opt-in local adapter consumes the existing Knowledge OS/Agents scoped
navigation packet, not a new retrieval service, registry, scheduler or tool
permission. It compiles explicitly owner-reviewed product-metadata fields into
the existing `StructuredEvidence` and `portfolio_work_advice` pipeline.
The existing exact-scope verdict remains authoritative within the narrow
reviewed field contract. The optional pre-existing typed encoder can order
already verified spans only; no model score authorizes a fact, execution,
promotion or release.

## Input boundary

`gpu/portfolio_rag_advice.py::rag_advice` receives:

- Original caller-admitted Work identity (project, repository, exact source
  SHA, Work ID, ledger SHA), and before/during/after context, tenant and
  exact repository entity/revision.
- Raw existing `nexus.federated-context-supplement/v1` bytes and an
  independently supplied expected supplement digest and graph/index digests.
  Canonical Agents JSON digest is recomputed. Graph and HQ coverage are
  separately retained, including missing queries/listings, omitted references
  and stale references. Navigation evidence never grants authority.
- Explicit current observed source pins for only allowed projects; source
  bytes for selected **benign product-metadata JSON files** with matching
  Git blob SHA1 and SHA256. The adapter reads no URL or arbitrary path and
  performs no source acquisition. The caller must independently authenticate
  the actual source and data-scope labels. A source digest identifies bytes,
  not truth, authorization or complete current source coverage.
- Schema-owner bindings from exact claim scopes to selected JSON paths;
  no text-derived field guessing. Selectors for obviously sensitive fields
  are rejected, but this is not a data-loss-prevention or anonymization
  guarantee. Unsupported scalar values, missing source refs/bytes/fields,
  stale versions, conflicts or foreign scopes cannot become supported.
  Any missing required source binding retires the whole exact scope even
  when another source would otherwise support it. Repeated identical-byte
  source identities cannot silently merge provenance.
- Optional explicit existing model path and digest. The existing
  `encoder_span_ranker` is loaded only when the exact scope gate actually
  permits scoring; no model load for unknown, incomplete or conflicting
  scopes. The fixed diagnostic ranking question includes the bound product
  repository and work phase. Only verified UTF-8 scalar spans are fed to
  the existing encoder, not arbitrary source instructions or raw documents.
  Model input/score digests are recorded, not evidence confidence or
  raw content. Current exact-scalar span ordering is narrower than
  semantic document inference; it is intentionally not a replacement
  for the existing stronger learned retriever.

Output retains existing `butler.work-advice/v1` and advisory-only authority
fields, source span offsets/digests, repository source provenance, separate
retrieval gap counts, and optional encoder invocation/digest evidence.
No default model or provider is activated. Invalid model/ranker fails closed
through the existing evidence index's abstention behavior.

## Actual cross-project source replay, December 6, 2026

Original immutable sources:
- Knowledge OS Notes #659 merged `afb133bd1b102fc2813c8ca49f23bfe845b9e5aa`,
  graph SHA256 `ea096d27acd6f51c236483aafb292fe586aeff0610d8e6f02e32dc1371137648`,
  index SHA256 `0fa87fa0e39a366e699cd3beba75afdd3cf2d7107f40857bccf579918d0f7d2e`;
  full 7,538-node committed snapshot. Actual scoped query-batch over
  Factory and Taimi-native, with two explicit independently acquired current
  Git trees, returned both requested source files.
- Agents #1238 merged `a532b2f4cfbf33397f435d7b1a5cebcfe4328723`,
  exact canonical `bin/federated-context.py compile`. Original synthetic
  Work envelope (not real Work activation), cutoff `2026-12-06T11:28:27Z`,
  two exact queries `application ui capability`, `FMKit plugin`,
  16,384-byte budget, empty HQ listings/searches. Actual supplement
  canonical digest `4f14951d8b54a4bddc02755b8fb957b7c4fa95a2b4a32a115790193d0b243033`;
  wire-byte SHA256 `db8a8fbd71eb7eaabba49c629b75ebe724dca01c5320d4861d852e7ae83ed85b`.
  Retained 41 navigation refs, 14 omitted, 13 stale references, two
  unavailable/missing HQ listings. No complete fleet coverage claim.
- SalesSquad/factory exact independently authenticated provider HEAD
  `9dea2026e95630ee56fe09a8ef1a002c265fbc00`,
  `knowledge/capsules/application-ui/capability.json` Git blob
  `c69dc1a71383d607d54df04d6eeb158ec0f437cb`, SHA256
  `d5fb89c78f9eb61d765fe97bb86072c7e966c7977b59763f319b119640ca1090`.
- SalesSquad/Taimi-native exact independently authenticated provider HEAD
  `82cb96e93f363353b0a08867eb6f224b84f6d954`,
  `agent-plugins/fmkit/plugin.json` Git blob
  `1d1014aa2b35dd8bdbeeee711400ab805b80a902`, SHA256
  `532ad755995788b97ec85fe773ece83f040588aad6eae60110b94ec1c3ba1ca2`.
- Existing typed encoder research model `bench/models/typed-encoder-v2.json`,
  Git blob `7d13e16cf1dd313b55c5f7cb07ad693cb3c316b4`, model SHA256
  `2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f`.

In each of three phases, actual exact-source claims produced two supported,
one contradicted and two unknown verdicts: current Factory implementation
kind, current FMKit name, intentionally wrong FMKit version, missing
runtime-qualification field, and stale Factory binding. The existing model
performed three real ranking invocations per phase (nine total), no failed
calls; the exact citation/verdict outputs were unchanged versus the
deterministic baseline. Unknown/stale/foreign/tampered inputs did not score;
three real-source negative controls rejected foreign context, changed source
bytes and wrong supplement pin. Existing checkpoint is used for wiring,
not a new training run, calibration, 90% accuracy claim or production
replacement. The exact result receipt is
`bench/receipts/portfolio-rag-advice-20261206.json`, SHA256
`cd9120dec4909c199d7c3c1798c0ac31dd229df801ec0f9a79dfdc8b94e3aecc`.
No raw source docs or full navigation packet stored in this receipt.

Reproduce against the original explicit source bytes and packet (obtained
through the already authorized source owners; the replay does not fetch):

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python3 bench/replay_portfolio_rag_advice.py \
  --supplement /task/supplement.json \
  --factory-doc /task/factory-application-ui.json \
  --taimi-doc /task/taimi-fmkit.json
```

Build that packet with the existing Notes `query-batch` using both pinned
repositories and both exact queries above, 10 results/repository and
explicit `--source-tree OWNER/REPO@REVISION=CHECKOUT` for the two current
source pins; then run the existing Agents private input compiler with
task projectId `factory`, repository `SalesSquad/factory`, sourceSha
`9dea2026e95630ee56fe09a8ef1a002c265fbc00`, workId
`synthetic-butler-rag-replay`, ledgerSha
`a532b2f4cfbf33397f435d7b1a5cebcfe4328723`, projects
[`factory`, `taimi-native`], maxAgeHours 24, maxSearches 4,
budgetBytes 16384, the fixed cutoff above, and exact scoped responses.
The caller supplies an explicitly mode-0600 original private input file.

Actual Linux CI03 Python 3.12.3 with task-local SHA256-verified wheels:
numpy 2.2.6, scipy 1.15.3, scikit-learn 1.6.1, joblib 1.4.2,
threadpoolctl 3.6.0. One BLAS thread. 31/31 focused tests normal and
31/31 optimized; existing original three-phase work-advice script
also passed. Commands:

```sh
cd gpu
python3 -m unittest -v test_portfolio_rag_advice test_portfolio_json_evidence \
  test_portfolio_encoder_ranker test_portfolio_hybrid_ranker test_portfolio_v4
python3 -O -m unittest -v test_portfolio_rag_advice test_portfolio_json_evidence \
  test_portfolio_encoder_ranker test_portfolio_hybrid_ranker test_portfolio_v4
python3 test_portfolio_work_advice.py
```

Logs SHA256 normal
`81d445219ad6041f845086ad6bb5ec0818fe27352dc6bfe830f309bbbd8b02d6`,
optimized
`5b3b01402348791032ec4d86015016b5c6427484d8995293946868b5c13b3897`,
original work script
`1185a2a04e086d88cde55633ee4adc96f76664f426aff63bd6bf20c103d0c62a`.
No live fleet adoption, model promotion, native hardware, hosted provider,
or 90% semantic qualification.

## Recipient verification join

Explicit independently supplied model probabilities and citations can be passed to the existing recipient verifier via `decision_proposals`, `decision_model_sha256`, and optional reviewed calibration. RAG source gaps are carried into independent reconstruction; a span-ordering score is never converted into a model decision probability. With no reviewed calibration, even a hypothetical 100% proposal is refused. This is a local opt-in seam, not a deployed semantic model or activation.


## Actual local encoder → recipient verification, 2026-12-16

Explicit `shadow_model_path` and `shadow_model_sha256` opt in to the existing
local typed encoder on exact, already verified citation spans. Neither the
incumbent RAG advice nor the external-proposal path changes by default.
The local shadow cannot inherit external proposals or reviewed calibration.
The recipient recomputes the original claim and complete citation scope and
retains threshold 1.01. Missing, stale, conflicting and unsupported source
claims do not load or invoke the model. Equal source bytes and citation sets
share a batch within the same request. Model failure does not alter source
advice. No new provider, store, registry, release or authority.

Actual restored Nano weights and original encoder: 148 exposed diagnostic
cases, 592 logits, zero argmax disagreements against the existing independent
JS implementation; max logit delta 1.0770878704491338e-6. Original model
correctness: dev 9/30, historical test 22/70, fresh synthetic fixture 7/48.
All withheld. Not a new model-quality or native parity qualification.

Actual historical Factory/Taimi source bytes, synthetic navigation/Work
envelope: five unique claims over three work phases, 15/15 exact owner
verdicts unchanged, nine model predictions all unknown (0/9 match known
exact verdicts), six held without inference. All 15 decisions withheld.
These are not live Work executions or new independent human labels.
Retain the deterministic route as incumbent; do not promote Nano for this
workload. The semantic E5 candidate, Vaisto/Cortex routing and live
cross-owner integrations remain open.

```sh
cd gpu
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m unittest -v test_portfolio_local_shadow.LocalShadowTests test_portfolio_rag_advice test_portfolio_decision_verifier test_portfolio_v4
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -O -m unittest -v test_portfolio_local_shadow.LocalShadowTests test_portfolio_rag_advice test_portfolio_decision_verifier test_portfolio_v4
cd ..
node --experimental-strip-types --test test/localShadow.test.mjs bench/test_core_candidate.mjs
node bench/replay_core_original.mjs | OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/replay_core_original.py
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/replay_portfolio_local_shadow.py --factory-doc "$PINNED_FACTORY_JSON" --taimi-doc "$PINNED_TAIMI_JSON"
```

Actual Linux runs: 35/35 normal and 35/35 optimized Python, 12/12 Node.
See [qualification receipt](../bench/receipts/portfolio-local-shadow-20261216.json).
Keep the existing source-hint and scoped-negative-knowledge consumers unchanged;
no live publication or current-state inference follows from this draft.
