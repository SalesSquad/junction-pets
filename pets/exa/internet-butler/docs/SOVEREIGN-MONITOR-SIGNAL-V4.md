# Sovereign Monitor & Signal V4 — reuse-first Exa capability comparison

Current canonical Butler base: `6ea0dd18bb841ccef1f838a66f17dcfe4d79523e`.
Official Exa docs consulted 2026-12-20:
[Search](https://exa.ai/docs/search/quickstart),
[Websets](https://exa.ai/docs/websets/quickstart),
[Monitors v2](https://exa.ai/blog/monitors-v2),
[FAQ](https://exa.ai/docs/admin/faqs),
[API deprecations](https://exa.ai/docs/reference/deprecations). Exa provides hybrid web discovery, extracted content, research/enrichment, recurring search or URL monitoring with per-monitor dedup and webhook results. No claim about private implementation or full catalog completeness. Historical single-target RFC2606 100-question Exa evidence in `bench/receipts/exa-parity-20261204-rfc2606-100.json` is a typed question benchmark, not public search recall.

| Exa public contract | Existing owned source | Status / missing gate |
| --- | --- | --- |
| Search & highlight | Sovereign Search V1–V3, pinned excerpts/BM25; SAMPO dense+lexical RRF | Live bounded publisher sources; no broad web index or semantic parity |
| Contents | V2 licensed Markdown, fixed release API, existing exact literal spans and evidence kit | Source-specific, no general URL render or freshness controls |
| Agent | existing Butler research missions, durable tasks, Council | legacy task receipt requires Exa and typed judge; separate authority-qualified consumer required |
| Websets criteria & enrichment | public field proposals, typed evidence spans, review tables | no independently verified arbitrary-entity list or generalized model outputs |
| Monitors | V3 radar and V4 one-shot owner monitor observation ledger | deterministic CAS, baseline, replays, same-scope delta and persisted dedup; external scheduling not installed |
| Webhooks / downstream | Factory Signal Board source-pinned create command draft | no outbound POST, editor authorization and revision/readback required |
| Knowledge compounding | SAMPO, Goldfish, Notes reranker, Knowledge OS | owner host admission/receiver and source-rights review remain |

## Model and training inventory (pinned source/receipts, not model promotion)

- Butler trained ContractNLI per-hypothesis retriever, archived eight b64 chunks and model SHA256 in `bench/receipts/contractnli-retriever-replay.json`. Replay 1,462/1,462 rank matches, NLI accuracy 75.17%, zero authorized coverage. `contractnli-span-pair-20261205.json`: 225 calibration span pairs, prior learned ranker 94.67%, scratch/warm 84.44%; test not loaded. Do not equate span accuracy with general web recall.
- Butler typed encoder V2: `bench/receipts/typed-encoder-v2-20261204.json`: 26,370 source rows, 13,500 training including 3,000 synthetic, two epochs, model hash `2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f`, zero external cost, experimental labels/no human gold. Not deployed.
- Existing Gemma 4 E2B LoRA MLX: `gemma/TRAINING.md`. 1,168 constructed cluster-disjoint test situations, 71.0% untrained, 84.3% one-order LoRA, 88.8% three-order; clause judge not general neural web search. Preserve advisor-only calibration and review.
- Third-party multilingual E5-small pinned revision `614241f622f53c4eeff9890bdc4f31cfecc418b3`, not an own pretrained model. `semantic-retrieval-v3-e5-20261205.json`: 78 passages, 32 exposed weak queries, BM25 6/32 top1; dense and hybrid 17/32; hybrid recall5 22/32, MRR .60675; not production eligible. Keep open [#467](https://github.com/SalesSquad/junction-pets/pull/467) independent; no duplicate encoder training.
- [SAMPO W297](https://github.com/SalesSquad/sampo/blob/0ef19d27d97ebffc3175d90fa7c82772ecaaf73d/docs/W297_NEXUS_CAPABILITY_RETRIEVAL.md): immutable lexical updates. [W325](https://github.com/SalesSquad/sampo/blob/0ef19d27d97ebffc3175d90fa7c82772ecaaf73d/evidence/w325-nexus-rank-study-20261205/README.md): 29/32 lexical top1 vs 3/32 prior, 4/32 warm, 10/32 scratch; weak source-derived questions, no promotion. [W326–336](https://github.com/SalesSquad/sampo/blob/0ef19d27d97ebffc3175d90fa7c82772ecaaf73d/evidence/w326-336-collective-intelligence-20261205/README.md): four training processes, component-family split, 55 test rows; lexical R@1 12/55, char 15/55, adapted 0/55. Preserve negative result. [RAG adapter](https://github.com/SalesSquad/sampo/blob/0ef19d27d97ebffc3175d90fa7c82772ecaaf73d/adapters/rag/README.md) provides dense mxbai vectors from external pinned encoder plus BM25/RRF; not a new local encoder.
- [AXIOM Rank](https://github.com/SalesSquad/axiom-neural/blob/2b173cdb3abd4ee2f7457d08ef34776e0df60153/docs/AXIOM_RANK.md): native exact signed vector ranking CLI, 48 workspace tests in historical qualification; rank kernel, not trained LLM. [Guarded scale qualification](https://github.com/SalesSquad/axiom-neural/blob/2b173cdb3abd4ee2f7457d08ef34776e0df60153/crates/execution/src/guarded_rank/QUALIFICATION.md): synthetic paired arithmetic, not model relevance.
- [Notes reranker source](https://github.com/SalesSquad/Taskupankki-Notes/blob/60aecfc880a5bfca3d689efb9cfc21d902ef5b21/scripts/lib/reranker.mjs) and [Goldfish source projection](https://github.com/SalesSquad/agents/blob/988599ff00c90a4be862384b341b04b080c5576a/lib/goldfish_startup_context.py) are reusable code references, not proof of available hosted model endpoint.

## One-shot monitor worker (no second scheduler)

Use existing owner-private research database admission and external Automations/Conductor schedule. Explicit monitor ID scopes a fixed plan/rules; first successful observation is a baseline without events. Subsequent snapshots must have identical source scope and rules. Each receipt has sequence, previous receipt hash, snapshot digest, draft candidates and suppressed exact event IDs. Append-only bounded ledger, 100 monitor IDs/30 distinct observations each, no automatic garbage collection or retries. Readback rederives every retained receipt and unique draft from the pinned snapshots, not a mutable delivered flag; this is integrity replay, not an authenticated signature/time claim. Same current snapshot is replayed rather than stored again. Concurrent acquisitions may repeat public reads but stale CAS prevents duplicate retention. Old data beyond limits requires an owner-reviewed retention plan.

Example existing scheduler/operator one-shot (new monitor uses `none`; subsequent run gets exact current head from status). Use an existing owner-only 0700 directory and absolute 0600 DB:

```sh
node scripts/owned-monitor.mjs status /absolute/private/research.sqlite rust-release
node scripts/owned-monitor.mjs tick /absolute/private/research.sqlite rust-release none '{"technical":[],"releases":["rust-lang/rust"]}' '[{"id":"rust","query":"Rust release"}]'
node scripts/owned-monitor.mjs drafts /absolute/private/research.sqlite rust-release <head> 0 25
# Alternatively import previously acquired exact snapshot without network:
node scripts/owned-monitor.mjs observe /absolute/private/research.sqlite rust-release <head-or-none> /absolute/snapshot.json <file-sha256> '[{"id":"rust","query":"Rust release"}]'
```

Drafts use exact existing [Factory Signal IR](https://github.com/SalesSquad/factory/blob/1cea98606f1d539ef4a374c81c114c7089240cfa/factory/ir/examples/signal-board.ir.json) `signal.create` shape, 64-hex monitor/event identity and source capture hash, normal urgency, advisory-only language and proposed stable request ID. No sender, editor or receiver grant, expected revision, actual command dispatch, delivery acknowledgement, or priority escalation. A future authorized editor must obtain current Factory revision, review the candidate and explicitly submit through existing replay-safe runtime, then verify exact receiver readback. Do not treat a draft as a completed signal or webhook.

Next qualifier: frozen source-family disjoint English/Finnish query set including missing/contradictory records, BM25 vs E5 vs hybrid vs existing reranker, recall@k/MRR/latency/false alert and independent relevance labels. Use own records only after explicit training/data-rights admission; no training on competitor outputs or source text by default. Hosted model, broad crawling, signed delivery, schedule activation and full Exa cutover remain open.

Concurrent main change [#469](https://github.com/SalesSquad/junction-pets/commit/acac37b0a5972858a0863795bdcedb5fc91be538) is retained: new catalog declaration for Gemma clause judge reports 91.1% on a 90-case stratified independent-test subset and local Decisions API about 120 ms/answer. This is source-reported catalog evidence, not a fresh run here. The catalog producer/readback is separate; preserve its owner.
