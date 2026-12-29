# Butler → Factory paired product experiments

Use Butler's already retained, reviewed research and Factory's existing
Opportunity Ledger/solution plan. No new queue, ledger, scheduler, model or
promotion route. Confirm the original owning Work and check main before
taking any action. Source references are identities, not proof someone
authenticated or approved them.

1. Start the existing Butler stdio MCP with `--product-experiments` and call `butler_freeze_product_experiment`
   with `spec` of schema `butler.product-experiment/v1`. Freeze Work identity,
   exact current product baseline and candidate, Factory request digest and
   plan digest, reviewed research digest, required guards, environment and
   runner hashes, and exact scenario fixtures before measuring. Scenario ids
   and fixture hashes are unique and the exact same fixtures are used for both
   revisions. The stable Work key excludes Git revision and prevents a new
   headline from becoming new work.
2. Run the existing owner procedure on each revision with the same runner and
   environment and keep each execution receipt. Supply those receipts and
   the current Work disposition to `butler_review_product_experiment`.
   Replayed or mismatched receipts, partial trials, missing work provenance,
   prohibited writes and regressions do not qualify. Commit only source
   references, measurements and evidence hashes; media fields are optional
   screenshot/video/audio SHA-256 references only. The runtime does not open,
   record or watch them.
3. `butler_project_factory_experiment` takes the same experiment arguments
   and an existing non-adopted `genome.opportunity-factory-handoff/v1`.
   It checks the consumer revision and exact Factory request digest, then
   projects only the review decision: `DEFER` or `NO_GO`. The caller must
   validate both input and output against Factory's current pinned
   `docs/OPPORTUNITY_FACTORY_HANDOFF.v1.schema.json`, authenticate artifacts
   and obtain owner review. All original Factory evidence remains unchanged.
4. Save the outcome and the failed alternatives in the same Work using the
   existing source-bound Knowledge OS handoff. No new worker, PR, approval or
   publish action follows from a computed result. A synthetic pass never
   becomes a tested product, and a competitor's documentation does not
   become a benchmark measurement.

## Pilot: Taimi shared ShoppingBook

- [Existing #1059](https://github.com/SalesSquad/Taimi-native/pull/1059) is
  intentionally held. A good comparison needs two authenticated browsers or
  devices, the approved native HTTP/PG path, lost-response replay and
  check-off visibility on a second client, revoked access, and no data leak
  to unrelated families. Run against equivalent synthetic family fixtures
  on both product revisions. The definition of ready has not changed.
- A separately executed staged SQL rehearsal against exact #1059
  `71059c5a5679a47f6f5fc02f486facec93aaec04`, PGlite 0.5.8, passed all 3
  incumbent staged tests. A new disk-backed rehearsal discarded the first
  response, reopened twice, saw no duplicate insert nor stale update, checked
  stored revision 2 and zero cross-family/unscoped rows. It used the real
  staged SQL, not the live application, simultaneous clients or product
  revocation. Do not populate paired browser timings from this rehearsal.
- [OpenAI's GPT-6.3 developer guide](https://developers.openai.com/api/docs/guides/latest-model?site_locale=en)
  describes long-running reasoning and native audio/video inspection.
  A separately permitted reviewer can use recordings to investigate what
  happened between screenshots; the repeatable case, exact source and
  structured observations remain the decision inputs. No model invocation
  is part of this qualification.
