# Shared-services reconstruction handoff (v1)

This directory is bound to immutable Junction commit
`4f487d9a242838c0e751f418ee360b3b0d35b8da`. At task start, both `git rev-parse
HEAD` and `git cat-file -e <sha>^{commit}` resolved that exact commit with exit
code 0. The original implementations, schemas, fixtures, and tests were
inspected; the candidates do not wrap or call the originals at runtime.

No Factory Product IR or Agent IR schema exists in the pinned Junction tree.
Consequently every JSON document here is explicitly an **intermediate IR
candidate**, not a Factory- or Axiom-conformance claim. Factory PR 203 and
Axiom PR 125 were named as reconstruction context but their immutable bytes
were not supplied by this checkout, so this handoff does not infer their
formats or claim to reproduce them.

## Inventory

| Unit | Machine-readable IR | Independent executable | Frozen/boundary test |
|---|---|---|---|
| pet-voice | `pet-voice/contract.json` | `pet-voice/reconstructed.py` | `pet-voice/test_reconstruction.py` |
| nemotron-vl | `nemotron-vl/contract.json` | `nemotron-vl/reconstructed.mjs` | `nemotron-vl/reconstruction.test.mjs` |
| stoa-nvidia | `stoa-nvidia/contract.json` | `stoa-nvidia/reconstructed.mjs` | `stoa-nvidia/reconstruction.test.mjs` |
| meta-spatial | `meta-spatial/ir.json` | `meta-spatial/reconstruction.py` | `meta-spatial/test_reconstruction.py` |
| lens-learning | `lens-learning/ir.json` | `lens-learning/reconstruction.py` | `lens-learning/test_reconstruction.py` |
| demo-host | `demo-host/ir.json` | `demo-host/reconstruction.py` | `demo-host/test_reconstruction.py` |
| aiven-platform | `aiven-platform/router.ir.json` | `aiven-platform/untrusted-framing-reconstruction.mjs` | `aiven-platform/differential.test.mjs` |
| evidence-kit | `evidence-kit/legacy-preserver.ir.json` | `evidence-kit/legacy-preserver-reconstruction.mjs` | `evidence-kit/differential.test.mjs` |
| council | `council/capability-ir.v1.json` | `council/candidate_v1.py` | `council/differential_test.py` |
| dispatch-ledger | `dispatch-ledger/capability-ir.v1.json` | `dispatch-ledger/candidate_v1.mjs` | `dispatch-ledger/differential.test.mjs` |

Each IR records exact original paths and Git blob SHAs, preconditions,
state/data, operations, outputs, failures, authority boundaries, dependencies,
control flow, an executable baseline reference, and explicit coverage gaps.
Counterexamples are retained in unit tests plus `counterexamples.json` and
`pet-voice/evidence.json`; check results for the Meta/Lens/Demo group are in
`verification.json`, and the other units carry results alongside their IR or
unit evidence.

## Qualification boundary

All executions were synthetic/local. No provider, private/company data,
deployment, model promotion, host grant, production PostgreSQL, secret, or
public remote write was used. Green differential tests establish only the
covered contract slices. They do not establish full replacement equivalence,
live model quality, device behavior, SQL concurrency, provider behavior, or
Factory/Axiom admission.
