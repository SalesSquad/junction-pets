# Butler — owned public research, data and monitoring product (8 Dec 2026)

Continue the canonical Butler subtree. Benchmark [TinyFish product capabilities](https://www.tinyfish.ai/blog/reintroducing-tinyfish-products) as public workflows, not proprietary copies. Existing Butler V2/V3 research missions, durable tasks and validated observations, Council, temporal/conflict review, knowledge adapter, and existing owned encoder studies are the foundation. Existing Evidence Kit owns snapshot lineage. Keep active #418, #422, #426 and #427 research lanes separate; no duplicate model, scheduler or registry.

First product slice: an authenticated, read-only dataset export from the existing /api/agent/tasks endpoint. Request:
```json
{"op":"export","id":"<existing task ID>","expectedRevision":2,"observationDigest":"<exact stored evidence digest>"}
```
The existing task verifier confirms all original claim/source/receipt bindings before creating an Evidence Kit dataset. Metadata records exact result and evidence digests, source URL and quote/highlight hashes, advisory claim and confidence, observation time and current task state. Source text/quote is not copied into the exported rows; capture mode is retained; rights are unknown; training and publication are ineligible. Stale revisions and tampered captures refuse, held historical observations are explicitly labelled. Export makes no external calls, no new task, no writes, no live provider or customer claim.

Next intended product scope: (1) reusable public research datasets and changes, with exact source citations, explicit rights and independently qualified extraction; (2) same-source historical comparisons and topic/page evidence watches through existing durable task owner; (3) bounded public-source search and fetch interoperability with permitted providers; (4) private on-device document retrieval and owned decision scoring behind existing Council; (5) portfolio data/knowledge bridge using exact accepted source references; (6) benchmark like-for-like against Exa/Jev/TinyFish for benign research, monitoring and structured output, preserve negative results. No unrestricted browser actions, authentication bypass, paid calls, collection of personal data, external messages, public publication or automatic model promotion. Product release requires actual independent end-to-end provider, browser, and data rights qualification.

Baseline 472a34e08b9109f3de504d2624b327cf7161305d. Existing full task test passed on UpCloud with Node26.14 and locked offline dependencies before final HTTP export tests were added; exact final test commands and result recorded in checkpoint.


## Durable observation history (next delivered slice)

The same authenticated task endpoint exposes read-only, revision-bound operations:
- `{"op":"history","id":"<task>","expectedRevision":7}` lists retained snapshot digests and metadata.
- `{"op":"snapshot","id":"<task>","expectedRevision":7,"snapshotDigest":"<digest>"}` reconstructs a historical Evidence Kit dataset with identical source binding.
- `{"op":"diff","id":"<task>","expectedRevision":7,"fromDigest":"<older digest>","toDigest":"<newer digest>"}` compares captured citation bindings (added, removed, unchanged). This is not a claim of real-world change.

Each successful, verified observation appends to the existing owner-private SQLite task database in the same transaction as task completion. The bounded task attempt budget caps retention at 30 entries. Failed, uncertain, superseded and expired attempts cannot invent observations. Snapshot identities bind task/spec, sequence, original result/evidence/receipt digests, predecessor and committed revision. Historical bodies are rechecked by the incumbent verifier before any read; deletion or corruption is refused. Legacy history is explicitly incomplete; the next qualifying observation preserves the one existing retained capture (unknown committed revision), never fabricates previous body history. No new provider calls, external writes, scheduler, training rights, publication authority or model promotion.

## Multi-task collections and typed evidence table

The existing authenticated task endpoint now supports collecting 2–6 explicitly pinned snapshots from distinct task IDs into one deterministic read-only collection, retaining each original Evidence Kit dataset and its right/authority annotations. All selected tasks must still match their supplied revision; missing, duplicate, stale or corrupted bindings reject the collection. No new provider request. Exact landed source aef611f08e83a388b0f2aadbfb2324960c42777a; 17/17 focused and 324/327 full tests (3 declared native skips); typecheck/build passed.

An independent owner-local consumer now produces a typed evidence table from a collection and explicit selection plan. It never discovers entities, estimates unsupported values, or makes external requests. Columns are named, typed text/integer/boolean; row identity is supplied by the caller and is not a verified real-world identity. Each selected value is a literal excerpt of the captured advisory claim at explicit UTF-16 offsets, not an independently verified fact. Integers/booleans require a complete typed token. Every candidate carries the restored source record reference, snapshot digest, exact offsets and excerpt digest; identical values collect their supporting references. Different values remain conflicts and missing cells are unknown.

```sh
node scripts/research-table.mjs < collection-and-plan.json
```

The input contains exactly `collection` (a previously captured, pinned collection export) and `plan` containing `columns` and `rows`. Each column is `{key,type}`; each row `{key,cells}`; each cell `{column,selections}`; each selection `{taskId,claimId,start,end}`. Empty/omitted cells are unknown. Maximum 10 columns, 50 rows, 8 selections per cell; CLI input ≤8 MiB. This is a consistency check of supplied data, not authenticated transport, third-party factual verification, or proof of source rights. No publication, training eligibility or autonomous action.

Exact landed code cc631addf84235b4e2f0a102d22724cd9f712f9c; UpCloud job f12e506113ac127d, Node26.14; full standalone 327/330 pass/3 declared native dependency skips, typecheck and build passed. Three additional table tests cover conflict, unknown, exact reference, deterministic reordered selections, tampering, wrong binding, missing member, invalid/partial types and CLI success/refusal. Synthetic evidence only; no live external provider or browser deployment.

## Public TinyFish comparison, 8 December

An actual TinyFish public MCP search returned 10 ranked results on its official domains; its fetch tool returned four public official documents (developer docs, Research/Set announcement and both technical descriptions). The competitor describes ranked search, clean fetch, cited research, page/topic change detection, field enrichment and typed dataset creation. Source: [official product description](https://www.tinyfish.ai/blog/reintroducing-tinyfish-products), [developer docs](https://docs.tinyfish.ai/), [Research/Set](https://www.tinyfish.ai/blog/introducing-tinyresearch-and-tinyset). These are vendor product claims; the actual comparison covered public search/fetch only. Butler collection, history and typed table are verified owned features using local fixtures. Live breadth/retrieval quality, report completeness, automated source acquisition and production UI are not proven equivalent. No paid competitor Research/Set invocation or authenticated browser automation performed. Butler's original Evidence Kit integrity and missing/conflict preservation are its distinct scope, not a competitor-superiority claim.

## Integrated acceptance, 09:10 UTC

The read-only history consumer landed at [9ffc9eac](https://github.com/SalesSquad/junction-pets/commit/9ffc9eac307d615d2b83e92b45bedaa500d3b30e). It independently restored 4 and 30 synthetic observations, compared all 32 adjacent diffs, refuses corrupt/deleted/foreign/duplicate snapshots and supports manual local CLI. The complete union passed 24/24 focused and 331 full tests, 3 native skips.

Final local HTTP acceptance landed at [b291a75d](https://github.com/SalesSquad/junction-pets/commit/b291a75d8a8a4ee64ec8b4f9797b91bc5cc1203e), UpCloud job a8753e420f19f4fa, exit0, 332 passed/0 failed/3 optional native skips; log SHA256 cae23312aebe2f51ebb86967991ff6670c41faeabdc7bb2b2c7ad209b14fd1ab. Real local HTTP relay with injected synthetic transport: one direct research run, two durable task runs, two restored historical datasets, two typed table rows, two explicit unknown cells; separate CLI output equals the direct projection, collections stable across ordering and restart. Three injected searches, 12 injected judgments, zero additional export/collection provider calls. 455ms fixture, not live product latency. No external provider access, actual arbitrary browser automation, commercial publication, production or model quality claim.
