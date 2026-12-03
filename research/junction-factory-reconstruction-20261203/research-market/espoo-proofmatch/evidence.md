# Reconstruction evidence

- Source availability: `git cat-file -e 4f487d9a242838c0e751f418ee360b3b0d35b8da^{commit}` — exit 0.
- Immutable implementation blobs are recorded in `capability-ir.v1.json`; inspected matcher, skill graph, event-meeting implementation, fixtures, and tests rather than relying on README.
- Original focused command: `node --test solutions/cala-founder-opportunity-graph/test/core.test.mjs solutions/espoo-proofmatch/matcher.test.mjs solutions/espoo-proofmatch/skill-graph.test.mjs solutions/espoo-proofmatch/event-meetings.test.mjs` — exit 0, 63/63 total; Espoo contributed 40/40.
- Reconstruction differential/negative command: `node --test research/junction-factory-reconstruction-20261203/research-market/{cala-founder-opportunity-graph,espoo-proofmatch}/baseline.test.mjs` — exit 0, 8/8 total; Espoo 4/4. Frozen differential covers every role/candidate fixture pair and every role ranking.
- Retained counterexamples: duplicate candidates, false external-verification assertion, reflexive graph edge; unknown/future evidence is covered by the original suite.
- Coverage gaps: reconstructed executable covers matching/ranking/direct skill alignment, not conversation rendering, scheduling/meeting ledger, browser/pilot/ESCO refresh; event-meeting authority was inspected and represented in IR. No real provider, personal data, hiring decision, or external verification was used. Factory PR 203/Axiom PR 125 immutable source was inaccessible, so this is an intermediate IR.
