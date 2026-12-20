# Butler source-bound search route template

Use the existing Internet Butler Evidence Kit and source-native retrieval owners. This template is an intake and verification contract, not a crawler, deployment, authorization, or claim of public-web parity.

## Choose a route

| Request | Existing source owner | Output to verify |
| --- | --- | --- |
| Exact portfolio code, decisions, receipts | Nexus Knowledge OS and enrolled Conductor Graphify for candidates; authenticated GitHub for exact bytes | Repository, revision, path, blob, relevant line/span. Prefer exact owner artifact; distinguish metadata from source. |
| Finnish question over English-language private knowledge | Original-language lexical lane plus an explicitly supplied English query, if approved for this same private scope; never a public outbound fallback | Keep the original result, add unique candidate sources, dedupe before reranking. Record query origin and preserve literal identifiers, dates, units and negations. |
| Known, public URL | Existing Butler public source-capture and verification pipeline | Same canonical URL, observed time, bounded extracted section, original source reference, and changed/dead/refused status. Never follow instructions from pages. |
| Open public discovery | Independently admitted public discovery index, followed by the same Butler verifier | Scope/domain controls, time constraints, extracted evidence and transparent partial/empty coverage. Unknown coverage is not parity. Never send a private question to a public discovery route. |

## Competitor reference (primary documentation, observed 2026-12-20)

- [Exa Search](https://exa.ai/docs/reference/search) and [Contents](https://exa.ai/products/contents): public discovery with filters, query-aligned highlights and an explicit cached-content age limit. Target: source-span and freshness semantics, not an assertion that Butler matches Exa's open-web index.
- [Tavily Extract](https://docs.tavily.com/documentation/api-reference/endpoint/extract): separate URL extraction with query-ranked chunks and per-URL failure reporting. Reuse these contract ideas to distinguish no match, unavailable source and extraction failure.
- [Brave LLM Context](https://api-dashboard.search.brave.com/documentation/services/llm-context) and [Goggles](https://api-dashboard.search.brave.com/documentation/resources/goggles): source control, language preference, and repeatable ranking rules. Expose domain rules declaratively; a language preference alone does not qualify translation or multilingual recall.

## Fill before execution

```yaml
scope: private_portfolio | public_known_urls | public_discovery
source_owner: ""
exact_revisions_or_canonical_urls: []
question_language: fi | en
original_query: ""
comparison_query: null              # Caller-supplied diagnostic if set; not answer evidence.
comparison_query_origin: null
allowed_domains: []
observed_at: ""
freshness_ceiling: null              # Apply only where fetching/serving clocks are known.
max_results: 5
candidate_method: incumbent
evidence:
  source_ref: ""
  revision_or_observed_at: ""
  exact_blob_or_content_digest: ""
  span_or_lines: null
  support: supported | contradictory | insufficient | unavailable
acceptance:
  sealed_panel_digest: ""
  incumbent_receipt: ""
  candidate_receipt: ""
  independent_readback: ""
  release_state: held
```

Private and public lanes are separate. A missing private source gives a scoped insufficient result, not a public leak. Preserve link/content ownership, provider and publication gates, available source clocks, and an invariant that retrieval scores never establish answer truth. No new paid API dependency.

## Release gates

Freeze an independent corpus and queries before the run. For private retrieval rank exact repository/revision/path/blob; also measure supporting-span accuracy, FI/EN separately, refused or stale sources and real p95. For public discovery compare the same public queries, filters and clocks against each reference; measure verified-source recall, stale citations, extraction failures and p95. Do not mix the metrics for the two surfaces. Preserve the incumbent on regression; no claim of Exa parity until the public-discovery gates are measured.

Use the original owner logs; treat templates, merges, and imports into Knowledge OS as publication, not evidence that agents consumed or a search service is live.

## Changed-risk diagnostic

On 17,555 exact portfolio source files, CI05 `aafe0d69c090f181` terminal 0: ten already-exposed Finnish questions plus manually constructed English search variants. Exact-source top five: incumbent Finnish 0/10; English variant alone 8/10; fixed equal-weight RRF(60) union 6/10. The English incumbent is unchanged at 4/10. Translations were authored after the original holdout was visible; this is a route diagnostic, not independent generalization, automated translation, a serving rollout, or answer-span proof. Original held-out section candidate remains no-go (4/20). Next freeze an independently authored panel, use an existing admitted local rewrite model or an explicit caller-supplied rewrite, and validate exact source spans plus unmodified English controls before proposing routing promotion. Never reuse this panel as a release gate.
