# Unlisted Aiven reconstruction

This directory reconstructs the two previously omitted Junction trees at the required immutable source commit `4f487d9a242838c0e751f418ee360b3b0d35b8da` (observed tree `d9d0bd43f8c5c98d90a29fcc874615c8877f0719`). It is scoped to deterministic, offline behavior. Nothing here connects to Aiven, a model, a judge, or any provider.

## Artifacts and lineage

- `reconstruction.ir.json` is the machine-readable typed state, behavior, algorithm, source-path, and blob-pin record. No Factory IR was present anywhere in this checkout, so its contract is explicitly **intermediate**, derived from Junction source and tests rather than claimed as Factory PR 203 or Axiom PR 125 validation.
- `candidate.mjs` is an independent executable implementation. It does not import either original solution. It reconstructs decision hashing/admission/binding plus the tournament's offline comparison, injection, confidence interval, RNG, fault simulation, exact bin-packing, and fenced-JSON algorithms.
- `differential.test.mjs` is the only artifact that imports originals: it compares the candidate with immutable source behavior. The candidate remains independently executable without that harness.

## Original versus candidate

The original decision bridge additionally owns schema/Ajv validation, hostile JavaScript object rejection, URL policy, high-risk rules, and lint diagnostics. The candidate intentionally starts at the documented intermediate boundary **already schema-validated plain JSON response**; this avoids pretending that an incomplete validator is equivalent. It still independently enforces nonblank host context and exact trusted-intent equality before emitting a pending action. Neither implementation executes an action at this layer.

The original tournament also owns 18 prompt/truth/score generators, provider-facing runners, and historical receipts. The candidate reconstructs the reusable pure algorithms, not prompt prose or provider orchestration. The private original `minBins` cannot be imported for a direct differential; its reconstructed subset DP is checked against a separately implemented exhaustive assignment oracle.

## Evidence (2026-12-03 UTC)

| Command | Outcome |
|---|---|
| `git rev-parse HEAD HEAD^{tree}` | required HEAD matched; tree `d9d0bd43f8c5c98d90a29fcc874615c8877f0719` |
| `node --test solutions/aiven-decision-bridge/tests/*.test.mjs solutions/aiven-model-tournament/tests/*.test.mjs` | PASS: 27 tests, 27 passed, 0 failed |
| `node --test research/junction-factory-reconstruction-20261203/unlisted-aiven/differential.test.mjs` | PASS: 9 tests, 9 passed, 0 failed; includes all 100 bridge vectors |

The original 27-test count breaks down as bridge 9, lint 7, scoring 4, and tasks 7. The bridge fixture additionally contains 100 generated vectors, all exercised by the differential harness. All commands are local Node processes and make no provider calls.

## Known gaps

- Factory PR 203 and Axiom PR 125 metadata/IR were not available in the local repository and no remote exists in this task, so those PR states were not independently verified.
- Safe-JSON depth/node/string boundaries, proxies, getters, cycles, schema errors, official-host URL oddities, and all lint regex branches remain original-only.
- Canonicalization preserves observed JavaScript UTF-16 key sort and `JSON.stringify` number behavior. Despite the fixture's “RFC 8785 (JCS)” label, this reconstruction claims byte parity with observed vectors, not independent standards certification.
- Injection parsing depends on a shared source outside the two omitted trees; that shared file is pinned in the IR and its behavior is independently reconstructed, but remains an intermediate cross-tree contract.
- Task generators, scoring closures, timezone reconciliation prompt generation, and replay prompt generation are documented in IR but not duplicated. Live/model outcomes are deliberately untested and unclaimed.
