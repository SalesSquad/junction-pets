# Sovereign Search V3 — federated publisher snapshots and Internet Radar

Reuse V1/V2: the existing owner-admitted corpus, BM25, release adapter, two
technical crawlers, source provenance and corpus delta; no new model, crawler,
scheduler, database, provider registry or external notification system.
A complete federated snapshot contains original technical bundles, the
release metadata corpus, exact source scope and the existing search corpus.
A selected family failing validation or acquisition refuses the entire
snapshot. Up to 16 pages per technical family, up to 5 stable release rows per
registered repo. Execute serially across shared publisher origins.
Snapshot content and exact local file bytes have independent hashes; neither
authenticates publisher bytes or an operator. Release metadata is not
authenticated by the offline verifier. Preserve V2 per-source retention when
needed; this is a read-only aggregate/export, not a second durable task service.

One owner-authorized manual cycle (private directory, new output filenames;
do not overwrite previously pinned files). No Exa key or call:

```sh
umask 077
plan='{"technical":[{"sourceId":"rust-book","limit":2},{"sourceId":"rust-reference","limit":2}],"releases":["rust-lang/rust"]}'
node scripts/owned-portfolio-cycle.mjs capture "$plan" > before.json
sha256sum before.json
# Later, use exactly the same scope:
node scripts/owned-portfolio-cycle.mjs capture "$plan" > after.json
sha256sum after.json
node scripts/owned-portfolio-cycle.mjs export after.json <after-file-sha> > corpus.json
sha256sum corpus.json
node scripts/butler-mcp.mjs --owned-corpus /absolute/corpus.json --owned-corpus-sha256 <corpus-file-sha>
node scripts/owned-portfolio-cycle.mjs radar before.json <before-file-sha> after.json <after-file-sha> '[{"id":"rust","query":"Rust release"}]'
```

The pinned-corpus or pinned-portfolio-snapshot MCP now offers
`butler_owned_research_brief` with
`{"scope":"public","query":"Rust ownership","limit":3}`.
This one call reuses the existing lexical search, the selected-source fetch
(maximum three) and `butler_public_brief`'s excerpt reviewer; no caller-supplied
URL, path, provider, filter or automatic follow-up. It returns the original
search and selected fetch captures, the existing reviewed brief and an outer
integrity digest. `no_match_in_snapshot` has null fetch and brief; title-only
discovery can instead return `no_matching_excerpt_in_selected_sources` with
the actual empty reviewed brief and unmatched terms. Neither absence is a
real-world claim. The tool is not exposed without an explicitly pinned
owned corpus/snapshot or in legacy public-search mode. Existing multi-call
tools and exact source pins remain unchanged. No network, provider, model,
external action, semantic support, publisher authentication, training or
publication authority follows.

For an explicit multiple-record export, the same pinned MCP also offers
`butler_owned_public_dataset`. Pass the same public query and limit (1–3),
the independently retained `expectedCorpusDigest` and
`expectedBriefDigest` from the exact selected research brief, and a plan:
`columns:[{key,type}]` (text, integer or boolean; at most 10),
`rows:[{key,cells:[{column,selections:[{url,excerptSha256,start,end}]}]}]`
(at most 12 caller-labeled rows and eight selections per cell). Selections
are literal UTF-16 ranges against the reviewed exact excerpt. Omitted
cells and empty selection arrays are unknown; multiple distinct selected
typed values remain conflict choices. Row labels do not establish entities.
The tool replays the same pinned search/fetch/brief, refuses mismatched pins,
unselected URLs, invalid literals and no-match input instead of inventing
records, and delegates all typed choices/witnesses to the incumbent
`butler_public_fields` reviewer.

The `butler.public-field-dataset-bundle/v1` returns canonical
`dataset.json` and formula-inert `evidence.csv` with exact file lengths,
SHA-256 digests and complete citation witnesses (including source and literal
digests and offsets). Both are in-memory read-only results; export of
additional unselected corpus text is not part of this tool. JSON remains
authoritative because spreadsheet formula protection can prefix displayed
text cells. The complete escaped bundle is limited to 2 MiB. A shared early budget
counts each distinct retained witness's canonical UTF-8 bytes once per
cell choice, before retaining it. Because every such witness is exported
in both JSON and CSV, exceeding half the existing bundle cap by witnesses
alone guarantees refusal; duplicate selections do not consume additional
budget. The final escaped-size check still limits smaller totals. No entity
inference, external acquisition, persistence, real-world completeness,
publisher authenticity, semantic support, model/provider use, training or
publication follows.

The radar only ranks new/changed retained excerpt captures, using the existing
BM25. It reports at most five matches per rule, total candidate count and
selection truncation. Rules are explicit, bounded and do not generate queries.
Candidate IDs hash rule, source URL and old/new capture digests for downstream
idempotency. Raw changes after the excerpt boundary are separate observation
differences, not synthesized new evidence. A row absent from one bounded
snapshot does not establish a removal. Pairing is caller-declared, same scope
only, no verified time, provider authentication, semantic relevance, world
change, training or publication eligibility, or action authorization.

Use the incumbent Research Tasks/Signal OS only after its owner qualifies an
advisory-only consumer and deduplication using candidate IDs. The legacy
provider-bound research task receipt validator currently requires an approved
Exa search and typed judge; do not disguise this local path as that receipt.
Current MCP search/fetch tools work with the exported corpus; no hosted
activation or seamless legacy relay migration. E5 #467 and other model
experiments remain separate. Nexus Browser and SAMPO/Knowledge OS hosted
binding still need source-pinned, authorized integration and receiver readback.

## Direct agent surface

The existing stdio MCP can also open a complete pinned snapshot directly:
```sh
node scripts/butler-mcp.mjs --owned-snapshot /absolute/after.json --owned-snapshot-sha256 <after-file-sha> --owned-previous-snapshot /absolute/before.json --owned-previous-snapshot-sha256 <before-file-sha>
```
Search/fetch uses the current corpus. Only an explicit compatible prior/current
pair exposes `butler_owned_radar` with bounded rules. It accepts no paths at
tool-call time, reads no further files, makes no network requests and emits no
notifications. One current snapshot alone exposes search/fetch but not radar.
Conflicting provider flags, failed pins and unequal scope fail startup.
