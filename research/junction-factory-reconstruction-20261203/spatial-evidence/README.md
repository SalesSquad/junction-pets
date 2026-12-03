# Spatial-evidence reconstruction (2026-12-03)

This directory is bound to Junction commit `4f487d9a242838c0e751f418ee360b3b0d35b8da`.
The requested commit is the actual checkout `HEAD` and an immutable local commit object.

No Factory PR 203 or Axiom PR 125 Product IR / Agent IR schema or artifact is present in
this checkout or its searchable local history. Consequently the two candidates are explicitly
**intermediate contracts**, not claims of Factory/Axiom compatibility. The Meta solution is only
a scaffold and its referenced PR60 object is absent locally. `apps/meta-resume-web` is recorded as
an executable synthetic successor, not silently substituted as the missing original.

The Stoa candidate is a clean-room grounding subset. Its tests invoke the original only as an
oracle and independently invoke the candidate; candidate source imports none of the original.
The frozen differential set covers label count, cross-checked area, unit-outline count and four
abstentions. Retained constructed counterexamples cover area conflict, unknown units and an open
unit ring. The Meta intermediate candidate has no original behavior to freeze; its tests therefore
only freeze the newly declared contract and retain stale, spatial mismatch, source replay and
missing-consent counterexamples.

## Reproduce

```sh
git rev-parse HEAD
git cat-file -t 4f487d9a242838c0e751f418ee360b3b0d35b8da
node apps/meta-resume-web/scenario.mjs
npm test --prefix solutions/stoa-blueprint-studio
npm test --prefix services/evidence-kit
npm run benchmark:check --prefix services/evidence-kit
npm test --prefix research/junction-factory-reconstruction-20261203/spatial-evidence
```

No provider, device, company data, deployment, model promotion or remote write is involved.
