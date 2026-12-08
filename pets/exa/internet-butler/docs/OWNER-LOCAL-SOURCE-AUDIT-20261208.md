# Owner-local source answer audit (2026-12-08)

The existing Butler/Evidence Kit path now accepts an explicitly supplied local document bundle and typed literal answer plan. It does not masquerade as an Exa/public provider capture, query the internet, perform actions, store a new note database, or modify Notes. The result is a source-bound advisory answer/audit packet suitable for the existing Evidence Kit review and replay; human review is required and none is fabricated.

Run from the Butler directory with Node >=22 (22.16 uses explicit TypeScript stripping):

```sh
node --experimental-strip-types scripts/local-source-audit.mjs < /path/to/caller-audit-request.json > /path/to/new-audit.json
node --experimental-strip-types scripts/local-source-audit.mjs < /path/to/caller-replay-request.json
node --experimental-strip-types --test test/localSourceAudit.test.mjs
```

The audit request is `{mode:"audit",input:{sources,fields,challenger}}`. Replay takes `{mode:"replay",input,audit}` with the same source/plan and actual audit result. Source rows contain `id,repository,revision,path,blobSha,sha256,text`; each exact UTF-8 text body has an independently supplied SHA256 and Git SHA1 object digest checked at intake. The path is identity metadata only; no file is opened by the CLI, and no arbitrary path/network access exists. The exact commit/path claim is caller-supplied identity, not publisher authentication; an external readback is necessary to establish that binding. Duplicate coordinates refuse.

Field rows contain `id,question,language,query,type,selections`; language en/fi, type integer/boolean/text. Each selection contains `sourceId,start,end,sha256,contextStart,contextEnd,contextSha256` with **UTF-8 byte offsets** and separately supplied literal and surrounding context pins. Values remain exact typed literals, not model-generated prose. No selection is unknown; multiple distinct selected typed values are conflict, even if they track versions intentionally, and no winner is inferred. Captured means a literal was selected in the declared local source, not semantic support or current product truth. Conflict and unknown emit Evidence Kit abstained claims; conflict choices/canonical references remain visible separately.

The existing BM25 source ranking produces discovery hints only. `challenger:"fi-nominal-research"` optionally returns the previously qualified research-only Finnish lexical fallback for Finnish queries; `"none"` is allowed. Neither ranking nor challenger selects spans or changes answer choices. No runtime ranking installation, activation, calibration, model, training or provider use.

The existing Evidence Kit source/dataset/claim/review/packet modules are used directly. The canonical audit input bundle (sources and plan) is separately hashed and admitted as a local source; individual source SHA/blob pins remain in entity locators. The packet contains selected literal/context excerpts, source descriptors, canonical references, and an **unreviewed** review genesis, not full source bodies. Treat packets as private if source text is private. Replay rebuilds from the same original exact input, compares the entire audit, runs Evidence Kit's actual extraction/claim replay for every packet and checks review genesis. It does not record a new human review or write Notes; the caller controls any downstream storage in its approved note owner.

## Actual pinned source readback

At baseline Junction Pets main cd3f68492c5fc59cf8403a1f3e879779959766df, the test reads all six independently pinned Git blobs with `git show` and checks Git object IDs and SHA256. These are actual owner docs, not invented provider responses:

- English repository README and Finnish COMPANIONS: 34 documented independent companions (two citations).
- Finnish EVENT_GUIDE and CHIBI_INTEGRATION: 90 documented maximum trial days (two citations, not live entitlement).
- Finnish EVENT_GUIDE: 204 written behavior cases (one citation; not executed model tests).
- Current and earlier Exa pet.json: 0.1.2 and 0.1.3 under an unspecified revision question; explicit conflict and abstention, not simultaneous real-world contradiction.
- Actual live adoption count: unknown, no selected literal. Single Finnish query `tiedosto` has no BM25 rank but the challenger finds COMPANIONS from inflected text; unknown stays unknown.

Actual isolated UpCloud CI04 Node22.16: direct module plus real CLI repeat and offline replay on exact owner source. 5 fields (3 captured, 1 conflict, 1 unknown), 7 exact selected spans, 5 Evidence Kit packets replayed; all remain unreviewed. The test independently recomputes each reference/quote/context hash from original Git bytes and rejects source/quote/UTF-8/duplicate/path/packet tampering. Audit digest 2983d704af99a8497c0f41944d71e312b67145f5576c573f06803a96b19bdb05; replay digest d49a5baceb277c12b04391c49f3e0bcf9fb2ff1126e7a9f2fd7e83fe00493b89. Source authority, current-state truth, human review, product deployment and release eligibility remain explicitly unestablished. Nothing sent externally and no paid call.
