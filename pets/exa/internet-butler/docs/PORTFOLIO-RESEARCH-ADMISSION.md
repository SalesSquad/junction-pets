# Prospective Butler 90% research diagnostic — 2026-12-06

The existing V4 qualification (95%, independent authentication and release
review) remains unchanged. This optional overlay to the existing immutable
refresh records a prospective 90% **research target** only. It is not an
authority gate, model promotion, training admission or a new registry.
No real outcome labels are asserted by this work.

Use the existing four pinned input pairs and add
`--provenance review.json --provenance-sha256 <exact file SHA-256>`.
The optional file schema is butler.portfolio-eval-admission/v1, with
datasetSha256 (canonical existing manifest digest), frozenAt (UTC ISO
seconds), sources, reviews, predictionRuns. Source records cover every
existing split source exactly once: sourceSha256, family, projectSha256,
templateGroupSha256, sourceKind (independent_review, synthetic_fixture,
operational_receipt), rights (licensed_public, owner_approved,
synthetic_owned), rightsEvidenceSha256, observedAt. Project/family/template
groups are kept intact; all source periods must strictly increase from
train through dev and calibration to test. No future source, label or
calibration data may leak into training. Group IDs and time stamps are
reviewer declarations, not a near-duplicate detector or trusted clock.

Review records cover every test case: id, caseSha256 (existing canonical
case digest), reviewerSha256, producerSha256, reviewReceiptSha256,
outcomeEvidenceSha256, reviewedAt, labelKind (independent_adjudication,
fixture, operational_status), questionGroupSha256. Producer and reviewer
must differ; a review receipt cannot count twice. Review date follows its
source and precedes freeze; normalized semantic question families must be
assigned by reviewer, not inferred from the same model being measured.
Keep actual review decisions, disagreement adjudication and licensing
evidence in existing private custody; only digest metadata travels here.

Each predictionRuns incumbent/candidate declaration binds
predictionFileSha256, startedAt, providerRevisionSha256, sourceAccessSha256,
calibrationReceiptSha256. Both runs must postdate freeze and declare identical
source access. Independent owner validates the raw signed/approved reviews,
actual retrieval boundaries, calibration data, chronology, rights and
provider metadata before using aggregate metrics; hash assertions alone
authenticate none of those. Existing reviewer-held frozen test keys and
calibration-selected thresholds must not be used to fit/reselect on test.
A change of model, thresholds, baseline, source access or frozen cohort is a
new run. The frozen corpus never changes in-place.

Research diagnostic flags: all test cases must declare independent
adjudications on independently reviewed sources, at least 100 cases,
50 families, 5 projects, 2 reviewers; aggregate, family macro and project
macro >=90%, every project >=85%, one-sided existing family lower bound
>=80%, known coverage and overall decision coverage >=90%, known precision
>=98%, unknown recall >=95%, false unknown <=5%, false support on
contradicted/unknown <=2%, all three gold classes >=85%, zero citation
failures, no cohort regressions/gaps. Every fixture is explicitly
nonqualifying even if perfect. No source/reviewer authenticity, training,
production eligibility or activation can be asserted by the overlay.
V4 independent assessment and original 95% gate remain mandatory.

## Bounded real-source inventory (not a corpus)

Canonical parent 69551b2b41c58e6755549877cab767add64e99b9:
- bench/exa-decisions-live-20261203.summary.json, SHA256
  6253813f3a0582266d6c9613b47c10e00d2a7e574092bea98c41e64af0115324:
  actual prior 18-case pilot, 17 matched; single source-only assistant review,
  explicitly no independent human gold. Prior Exa pilot not current matched
  Jev/Exa control for a fresh held-out decision corpus.
- bench/receipts/portfolio-revision-transfer-20261205.json, SHA256
  d0b05f7446efd4abbc4e6ee936b0ac5f7bace2e49c7f5bb2d393a064c6fca39e:
  480 synthetic test transfer; 41.46% candidate, calibration disables all.
- bench/receipts/structured-json-evidence-replay-20261205.json, SHA256
  14ebd18c0ca9334bba6b21abfc0b15d36fc87fe8b866fe50798dda622207f9a2:
  historical real receipt bindings 64 correct and 64 refusals;
  deterministic checks, not independent labels.
- bench/REVIEWED-REPAIR-ROWS.md, SHA256
  4bfda3dcbb207cfb7a1508316eafc35ea492a978a2e749eb3b6671c5e58e8607:
  existing intake for approved source spans. Explicitly no actual
  independent review corpus; do not convert PR merge/red-green to gold.
- Knowledge OS conductor digest
  baca3bf758b0a62d2ec8f7db60b4fa625f348fff607b98026ea7608503a0d9ed
  returns agent-supplied reference to
  https://github.com/SalesSquad/conductor/blob/b6a1c3a8dce3afa0012206a3a4d34d9588720ec6/conductor_runtime/completion_review.py
  exact retrieved file SHA256
  6ab6b98944dc94c648b9a599c04df7170f814a288f71c286b3d159f9c3b86bff.
  Completion guard cannot upgrade a false owner outcome; operational
  receipt and native verifier binding are not independent semantic labels.
  The Knowledge OS metadata is expressly not independently verified.
  Other bounded receipt queries (agents 9d10f837..., factory df1d57c8...,
  conductor 2d3676a2...) returned no matching records. Butler project
  dataset listing empty; this is bounded discovery, not global absence.

Result: zero independently approved real outcome labels discovered in
this bounded audit, zero provider comparison reruns, no new paid calls.
Keep prior thresholds disabled. Next existing intake: independently
approved benign source excerpts with support/contradiction/unknown and
hard negatives (stale revision, equal wording wrong entity, inapplicable
scope, missing evidence); explicit reviewer disagreement resolution;
freeze project/family/time separated rows, then same source access for
incumbent/own candidate and separately admitted matched Jev/Exa. Measure
latency and cost only from actual comparable runs.

Focused actual Python 3 suite: six methods on 900 synthetic cases/300
families/10 test projects, 11 malformed declarations rejected; false support,
coverage, nonadjudicated operational label, replay, pin and fixture gates
checked. Six optimized-mode methods, eight original V4 methods, original
refresh create/replay/tamper tests pass.

Exact focused log SHA256: ad4126a80b7acad4652d0c7899705b00dee5952d4ecd58b8f852d44a0a56ff91.

### Owner product-design research evidence (8 December)
[Dated, source-bound original product research dossier](PRODUCT-DESIGN-RESEARCH-EVIDENCE-20261208.md): ten scoped design, document and creative-product sources, actual positive and negative results, original acceptance boundaries. Source reference and regression evidence only; no training eligibility or labels, no generalized decision policy or activation.
