# Pet-package Factory reconstruction candidate

This isolated lane contains 34 versioned, machine-readable intermediate Agent IR
candidates reconstructed from Junction commit
`4f487d9a242838c0e751f418ee360b3b0d35b8da`. The commit is both the checked-out
HEAD and an available immutable Git object. No Factory Product IR or Agent IR was
present in this repository, so these files deliberately do **not** claim to be an
accepted Factory/Axiom contract.

Each candidate binds the actual pet manifest, schema, implementation, evaluation
fixture, instructions, generated plugin manifest, generated source manifest, and
generated skill to Git blob SHAs. It declares preconditions, data/state,
operations, output/failure/authority boundaries, dependencies, control flow, and
the original executable baseline. `runtime.mjs` is a separate effect-free
implementation: it validates and executes the intermediate envelope without
importing or wrapping the original implementation.

## Reproduction

```sh
node research/junction-factory-reconstruction-20261203/pet-packages/generate.mjs
node --test research/junction-factory-reconstruction-20261203/pet-packages/pet-packages.test.mjs
```

The tests freeze a bounded malformed-input probe against every original
implementation, validate every IR, verify every blob against the source commit,
round-trip the manifests, compare shared deterministic/no-effect semantics, and
retain negative counterexamples for unknown operations, executable values,
cycles, and oversized input.

## Coverage gaps

* No Factory PR 203 or Axiom PR 125 repository/objects/remotes are available in
  this checkout; equivalence to their private or external schemas is unverified.
* The differential freeze covers one malformed-input probe per pet, not every
  branch or all valid fixtures. Original per-pet tests remain the broader
  behavioral oracle.
* No provider, model, browser, network, host, credential, deployment, or company
  data call was made. Generated plugins remain skills-only source exports.
* The reconstructed executor proves contract mechanics and authority denial; it
  does not claim feature-output equivalence to all 34 specialized algorithms.
* Requested Luna Medium is not claimed as selector-verified; no model selector
  evidence was available or needed for these local deterministic checks.
