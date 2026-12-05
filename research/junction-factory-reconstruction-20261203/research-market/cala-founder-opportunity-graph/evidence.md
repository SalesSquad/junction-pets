# Reconstruction evidence

- Source availability: `git cat-file -e 4f487d9a242838c0e751f418ee360b3b0d35b8da^{commit}` — exit 0.
- Immutable implementation blobs are recorded in `capability-ir.v1.json`; inspected implementation, fixture, provider refusal, and tests rather than relying on README.
- Original focused suite (shared command in sibling evidence): exit 0; Cala contributed 23/23 passing tests.
- Reconstruction differential/negative command: `node --test research/junction-factory-reconstruction-20261203/research-market/{cala-founder-opportunity-graph,espoo-proofmatch}/baseline.test.mjs` — exit 0, 8/8 total; Cala 4/4.
- Retained counterexamples: missing lead, missing issuer, invalid event date, duplicate economic event, absent approval, and asserted provider credential.
- Coverage gaps: HTTP/UI/workspace restoration and provider replay were not reconstructed; live Cala is intentionally refused; no Factory PR 203/Axiom PR 125 immutable source was accessible, so this is an intermediate IR.
