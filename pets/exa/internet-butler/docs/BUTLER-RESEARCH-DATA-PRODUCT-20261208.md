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
