This folder is the versioned, **sanitized** cross-project experiment index.

Initially imported historical pointers are explicitly incomplete and non-promotable.
`capturedAt` on these records is when the inventory was written, not when the
original GPU/Apple/Meta execution finished. Original immutable receipts remain
at their source. Do not add raw training video, model weights, user information,
credentials or private data here. See `services/experiment-registry/README.md`.

For new model work: register the exact frozen comparison policy **first** and
preserve it under `policies/policy.<sha256>.json` in an earlier Git commit.
A producer then writes an evidence-bound `run` JSON input, invokes the
registry CLI, and delivers these immutable source-pinned records in a task PR.
Failed cases are quarantined; a comparison never directly grants a release.

New producers may publish private envelopes for the source-agnostic one-shot
[inbox importer](../../services/experiment-registry/README.md#event-ready-private-inbox-experiment-auto-20261114).
An existing authorized owner job may invoke it after completion with explicit
`--inbox`, `--receipts-root` and `--root /canonical/checkout/ops/experiments`.
This code is not auto-scheduled and never copies private receipt/media bytes into
Git. Originals remain private and retained; only immutable sanitized run metadata
is written here. Model runs require preregistered policy and remain
`not-compared` with exit 2; importing evidence never approves a model or release.


Scheduled owner-side synchronization is implemented by
services/experiment-registry/auto_sync.py and the read-only Verda
coordinator adapter services/experiment-registry/verda_collect.py.
Only source-pinned sanitized run envelopes enter Git; no private
model weights or raw receipts. This is conditional on the Mac being
online and on real producer receipts. Apple/Meta and manual GPU
experiments remain unconnected until their own producers emit events.

## Historical source corrections

`source-reconciliations.json` is the separately reviewed correction index for
four immutable Verda capacity records from PR #409. The coordinator stored only
the commit SHA, and the original collector hardcoded SalesSquad/agents. For
these four run IDs, use `resolvedSource` for source navigation, matching the
original run ID, original source, and receipt SHA-256. All three exact commit
objects were independently read from their actual GitHub repositories;
all four retained private receipt byte digests matched their original records.
The original metadata and private envelopes are unchanged so archive/replay
identity remains intact. These are still incomplete, local-unverified
capacity observations, not GPU execution or model results.

New Verda coordinator specs must include an explicit
`source_repository` in SalesSquad/owner-repo form in addition to the full
commit SHA. Missing or invalid repository claims are not imported. The
collector validates shape, not remote authentication or provider attestation.
Already published exact receipt identities are preserved on replay.
