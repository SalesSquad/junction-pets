# Sovereign Search V2 — publisher Markdown crawler and durable observations

Continues merged PR #466, not a second search engine. PR #467 owns multilingual encoder experiments; untouched. Existing public-source-excerpt, canonical digest, BM25, public brief, owner-private research DB and corpus delta are reused.

The first publisher adapters admit only Rust Book and Rust Reference mdBook Markdown frontiers. Their public repositories identify MIT/Apache-2.0 licences ([Book](https://github.com/rust-lang/book), [Reference](https://github.com/rust-lang/reference)); the implementation reads both licence files at the same commit, retains URL and digest, confines acquisition to explicit relative Markdown list links in `src/SUMMARY.md`, and does not infer a right to train or republish. It queries fixed public repository metadata and branch SHA, reads raw Markdown at that exact SHA, stores a stable logical source URL plus the actual revision-specific raw URL, raw and excerpt hashes, source capture digest, and explicit truncation. No arbitrary URL, authentication, cookies, HTML/JS execution, personal data or paid search. The raw body is not committed to Git. Robots checked on both origins, no redirects, per-origin delay, conservative disallow, noindex/nofollow and incomplete/failed runs rejected. 404 robots is treated as absent rather than explicit approval; 200 rules are conservatively enforced across all groups and unsupported directives may block acquisition.

Use a separately created existing private directory and database. For each cycle write **new** bundle/corpus paths so a failed run cannot overwrite the previous generation. One manual cycle (no scheduler, no production effect):

```sh
node scripts/owned-crawl-cycle.mjs list
node scripts/owned-crawl-cycle.mjs crawl rust-book 8 > crawl-new.json
sha256sum crawl-new.json
node scripts/owned-crawl-cycle.mjs status /absolute/private/research.sqlite rust-book 8
node scripts/owned-crawl-cycle.mjs retain /absolute/private/research.sqlite none crawl-new.json <file-sha256>
# Subsequent retain supplies exact previous head instead of none.
node scripts/owned-crawl-cycle.mjs export /absolute/private/research.sqlite rust-book 8 <retained-bundle-head> > corpus-new.json
sha256sum corpus-new.json
node scripts/butler-mcp.mjs --owned-corpus /absolute/corpus-new.json --owned-corpus-sha256 <file-sha256>
```

Promotion is transactional compare-and-swap per source and page limit, bounded to 30 immutable generations, duplicate replays return the original retained generation. Both current bundle and its immediate predecessor/delta are rechecked on status. No auto-delete, no automatic retry or promotion of partial acquisition. Captured raw-byte changes are distinct from excerpt changes, and only-in-one-bounded-frontier is not proof of actual removal. Existing MCP reads an exported pinned corpus with unchanged search/fetch names, no Exa. Generation storage is the existing private research SQLite owner, not a public source publication. No deployment, scheduler, webhook activation, generalized internet coverage, SAMPO server enrollment, semantic equivalence, or model training. Next: existing SAMPO exact adapter and active encoder evaluation #467, source-rights admitted broader adapter registry, existing Research Tasks/Signal OS event delivery with source-bound scoped idempotency, and independent scale/coverage/failure tests.
