## Claim-to-citation completeness diagnostic (9 December 2026)

Current parent `cf9fa816aaed6bb0c5da65d86ba7ce71235e1bc2` after #428/#429.
This is an evaluation-only extension; no production behavior, retrieval,
judge, authority, or provider change. [ALCE](https://aclanthology.org/2023.emnlp-main.398/)
motivates joint citation sufficiency and necessary/alone-supporting evidence;
[RAGChecker](https://arxiv.org/abs/2408.08067) motivates separating retrieved
evidence from answer correctness. This is neither implementation's score: no
model judge or external data was used.

The fictional public-style fixture was frozen at
`dba8e14fa8950c9ece21e4dc80983df1599e5a9e` with SHA256
`678cfe5e7198609ff822e3a495279137a636c77936e361e69f1974bd664d1db5`
before executing the test. Two development and twelve distinct holdout source
families, manually authored claim, excerpts, support sets, contradictors and
selected evidence. This is not independently blinded or real publisher data.
The actual report contract receives exact source bytes and independently
computed source/quote/highlight/excerpt digests via the existing evidence-kit;
its selected literal tokens are compared with the fixture-only claim oracle.
The fixture calls tokens integers; the diagnostic projects them as literal
text after the initial integer-arm run correctly refused sentence-final
punctuation under existing conservative typed-neighbor policy. No case, gold
label, selected byte span or production parser changed after the initial run.

Holdout: 12/12 report literal states and selected citation bindings matched
their respective expected projection, with all exact selected source/excerpt
hashes checked. A deliberately naive consumer treating captured literal as
semantic support matched only 7/12 and claimed support falsely on 5/12: partial
joint support, same-ID contradiction, irrelevant same token, withheld retained
contradiction, and refuted-only claim. Across 17 distinct selected citations,
13 were alone-supporting, necessary for joint support, or explicitly
contradictory under the authored oracle. This is citation usefulness, not truth
or automated semantic precision. Removing either necessary source from the
joint case yields unknown; omitting a known retained counter-source yields
unknown; independently sufficient redundant citations remain sufficient. Exact
duplicate citation selections deduplicate. Actual report retains explicit
selected-only scope, unknown rights, advisory-only and no completeness,
publication or action authority; these are why a naive mapping is invalid.

CI01 Node24.22.3 actual local changed-risk suite:

`node --experimental-strip-types --test test/claim-citation-completeness.test.mjs test/researchTable.test.mjs test/typed-evidence-boundaries.test.mjs`

13/13 tests; 86 prior multilingual excerpts with 23 expected refusals and zero
discrepancies retained. No model/NLI, provider, login, source retrieval, live
deployment or parity assertion.
