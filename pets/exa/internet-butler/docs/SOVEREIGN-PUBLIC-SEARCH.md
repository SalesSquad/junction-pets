# Sovereign public search — independent local provider (2026-12-20)

Continue the canonical Butler MCP and reuse its existing public-source-excerpt contract, canonical evidence digests, local BM25 ranker and public brief. No proprietary UI or private search implementation is copied.

```sh
# Input is an existing operator-reviewed array of butler.public-source-excerpt/v1 rows,
# not arbitrary web URLs. Each already has its original canonical captureDigest.
node scripts/build-owned-public-corpus.mjs < reviewed-excerpts.json > owned-corpus.json
sha256sum owned-corpus.json
node scripts/butler-mcp.mjs --owned-corpus /absolute/owned-corpus.json --owned-corpus-sha256 <exact-file-sha256>
```

Use existing `butler_search`, `butler_fetch_sources` and `butler_fetch` names. Search uses the incumbent local BM25; fetch returns original source rows from observed URLs in the same immutable corpus. `butler_owned_search_status` provides corpus size and scope. Feed `publicSources` into `butler_public_brief` with empty searchCaptures/fetchCaptures. Existing Exa captures remain honestly labelled; explicit legacy `--public-search` is mutually exclusive with owned mode. Missing matches and absent snapshots are not live web absence, and no fallback leaves the machine.

Scope: explicit public excerpt intake, source hash verification, corpus SHA pin, bounded deterministic search, source-attributed context and independent local brief. Does not authenticate original publisher bytes, grant data rights, fetch arbitrary URLs, run semantic models, publish, train or trigger actions. Never point at private material. Existing private research tasks/history/temporal tool and published vendor comparison remain distinct; no production migration.

Next gated slices (reuse existing owners, no new registry/scheduler):
- Admit licensed/owned public technical source snapshots from authorized acquisition; per-origin robots rules, public-scope policy, bounded fetch, conditional caching, content provenance, link frontier and failed/unknown distinct from empty. Reuse acquisition components only after their source-specific authorization and tests.
- SHARD/SAMPO indexed corpus with incremental generations and independent lexical/dense reranking; compare against current ranker on frozen source-family multilingual holdouts, report recall/MRR/nDCG and cold/warm latency, no synthetic parity claim.
- Reuse Research Tasks and Evidence Kit for signed durable source-diff observations and signal handoff; automatic action remains outside scope.
- Adapt relay and portfolio provider routes with honest provider IDs and receipts; migrate existing callers by exact source-bound acceptance. Do not remove the legacy route until independent live acquisition, coverage, failure, cost and security tests pass. No automatic paid fallback.
