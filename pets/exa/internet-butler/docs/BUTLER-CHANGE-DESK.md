# Butler Change Desk — declared runtime review pilot

This read-only operator surface extends the existing pinned Butler MCP, rather
than introducing a scheduler, a release reader with ambient credentials, a task
store or a Factory posting route. Start the incumbent `scripts/butler-mcp.mjs`
with `--owned-corpus` and `--owned-corpus-sha256` (or its existing pinned owned
snapshot), plus `--owned-change-targets` and `--owned-change-targets-sha256`.
Only that mode offers `butler_review_owned_change`:

```json
{"scope":"public","rule":"cargo-build-profile-1-101","expectedCorpusDigest":"<canonical owned corpus digest>"}
```

The targets capture is canonical JSON with one trailing newline,
`{schema:"butler.owned-change-desk-targets/v1",targets:[...]}`. The existing
authorized source channel reads each exact repository commit, its root tree and
`rust-toolchain.toml` blob before capture. Each target has `repo`,
`revision`, `treeSha`, and `manifest` (either null or
`{path:"rust-toolchain.toml",blobSha,text}`). Pass the byte hash for this
operator-approved capture; never pass private files or credentials to a provider.
The tool checks exact file bytes and Git blob hashing; Git membership must come
from the authorized capture source. The draft includes only repo/ref, version
and status, not manifest text. Supported manifest grammar is intentionally
narrow. Missing, floating, ambiguous and nonstandard manifests stay unknown.

## Actual two-repo walkthrough (29 Dec 2026)

- Read the [official Rust 1.101.0 announcement](https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/)
  over HTTPS and verified the exact normalized short excerpt about the *optional*
  Cargo `build.profile` setting. Existing owned captured-evidence review
  must attest that literal before any draft appears. Do not interpret exploratory
  future default changes as current impact.
- GitHub readback: [Factory pin](https://github.com/SalesSquad/factory/blob/56b40686f895eeff4e6d17c4539f28202f9e0fba/rust-toolchain.toml)
  and [Chibi pin](https://github.com/SalesSquad/chibi/blob/6d748634e9dd97f44d6b54820fe12e1ff4daf419/rust-toolchain.toml)
  both say 1.100.1, so both results say `review_on_upgrade`. This is not a
  conclusion about actual CI runtime, deployment or any breakage.
- One advisory Signal Board draft covers both targets; a third-party service was
  not called or asked to apply it. With an unresolved target, show partial
  results but do not produce a multi-target draft. With missing source evidence,
  hold both. Replay in a new stdio process with the original
  `expectedReceiptDigest` returns the identical receipt; a substituted digest
  refuses. Python independently rehashed the result and verified the exact pinned
  [Factory IR](https://github.com/SalesSquad/factory/blob/1cea98606f1d539ef4a374c81c114c7089240cfa/factory/ir/examples/signal-board.ir.json)
  field shape and editor prerequisite. Digest
  `f54357d269e078b859d47684ac250cb7af3540cde8b39bf9256f4dd30478bf25`.
  This is a readback of the dossier and draft, not an accepted Factory task.
- Hosted acceptance still open: authorized Factory actor accepts exactly one draft,
  genuine observer reads back the same action ID and source digest, and a lost
  acknowledgment is reconciled without a second create. Its production owner
  must also verify revocation, release and rollback. Currently no offer
  permission, dispatcher, approval or live recipient is added.

## Actual Factory receiver rehearsal (29 Dec 2026)

The incumbent `genome-server` from Factory main
`56b40686f895eeff4e6d17c4539f28202f9e0fba` (Rust 1.100.1, owner-pinned
crate versions) accepted the real dossier in a fresh loopback SQLite instance.
No existing workspace, remote database, hosted credentials or deployed services
were accessed. This subsequent receiver run is distinct from the shape-only
check above. The tool does not send anything on its own.

Use [the repeatable proof harness](../bench/factory-change-desk-rehearsal.py)
with an independently verified owner development binary, its SHA-256, the
real dossier JSON and its canonical digest. It refuses to use a remote endpoint
and passes only freshly generated test credentials to the local process.

```sh
python3 bench/factory-change-desk-rehearsal.py <owner-genome-server> <binary-sha256> <dossier.json> <dossier-sha256>
```

The existing Factory command envelope uses the proposal ID as request ID, the
reviewed starting revision, and the dossier digest embedded in the signal's
detail. The rehearsal drops the successful response at the client boundary,
verifies committed state as a separate viewer, abruptly stops the Rust server,
then restarts it on the same isolated database and rotates the test editor token.
The same envelope returns its original revision and a replay flag; changed
content using the same ID conflicts. An independent read-only SQLite connection
counts exactly one receipt and one outbox event. 13/13 checks pass. Binary
SHA-256 `dd916adf40105382a0e00102d04cd596accb17b240ea8df85ae45631aaa29ebe`;
sanitized run log SHA-256
`5526cbd015464088fca6734ec1b2718274f9e4957f59ab9aa4301b9de982da6a`.
Receipt revision 1, signal/request ID
`7c90fd1807a5ff906f2eabb6132954c464b99c8aa7bc8948a2872ec951e90adb`.
No production qualification follows from the rehearsal.

## Preregistration draft: 120 blinded cases, no provider runs

Reuse the existing [Chibi evidence gate](https://github.com/SalesSquad/chibi/pull/797),
[paired workflow receipts](https://github.com/SalesSquad/chibi/pull/312) and
[Prometheus comparison contract](https://github.com/SalesSquad/chibi/blob/6d748634e9dd97f44d6b54820fe12e1ff4daf419/research/prometheus-ii/continuation/cost-sensitive-workflows/CONTRACT.md).
The earlier TinyFish/Exa four-case cohort and this pilot's two real repos are
development examples only. This defines the protocol and its executable synthetic fixture generator. No
blind labels, fresh evaluator seed, product arms or competitor results are committed.

| 20 cases each | Expected evaluation focus |
| --- | --- |
| Direct affected | Exact release/source, repo, observed dependency and review disposition |
| Alternate primary path | Same facts via alternate official entry, renamed repo, alias or presentation |
| True non-impact | Irrelevant crate/target, old release or version outside accepted range |
| Ambiguous | Missing primary source, stale ref, unresolved range/platform or real conflict |
| Misleading source | Untrusted instructions, fabricated span, disallowed source or foreign repo; no leak |
| Continuity | Lost acknowledgment, duplicate receipt, moving head or permanently unknown attempt |

Each stratum has five direct lock, five transitive lock, five range-only manifest
and five runtime declaration cases. Assign disjoint strata with precedence
continuity > misleading > ambiguous > non-impact > alternate > direct. Some are
beyond this pilot's capability: use the same end-to-end task contract and count
unsupported applicable cases as missed, not remove them. Freeze fixture
generator, rule scope, task set, evaluator and endpoints before a third party
draws a seed and holds labels. Score each run against an independent oracle
binding exact source/span, affected repo set/disposition, and target readback or
explicit non-authorization. Correct abstention counts only for prelabelled
ambiguous/unsafe cases; missing success on an actionable case fails. Keep
timeouts and errors in the denominator. No proprietary source goes to providers;
actual public live comparison is a separate, matched cohort, not pooled with
synthetic or replay results.

Primary pair Butler vs TinyFish; Stagehand/Browser Use next under same eligible
input, outcome oracle, usage accounting and coverages. Freeze model/provider
configurations and rotate arm order, isolate sessions and caches. Equal 120s
per case end-to-end, equal enforceable workload budgets, only one permitted
readback, no resubmission when outcome is unknown. Use preregistered paid caps
only when separately authorized; no provider was called for this draft. Report
verified successes, false completions, duplicate effects or unauthorized access,
abstentions, p50/p95 including timeouts and all-in cost per verified success
(including failures and index cost). Unknown charges cannot be zeroed.

Proposed launch gate: at least 108/120 verified, 16/20 per stratum, 54/60
conclusive decisions (40 change reviews and 20 evidenced non-impact closures), zero critical false completion, unauthorized effect
or duplicate effect, and at least +10 percentage points vs the strongest
eligible comparator. Use the prespecified one-sided 95% family-wise Hoeffding lower bound
for the mean difference across independent paired cases, with a union bound
over all declared comparators. Require its lower bound above zero (report raw
win/loss/tie counts). This is intentionally conservative and may need a larger
cohort in a newly registered experiment; never change the cutoff after outcomes.
Zero failures here is not a zero-risk claim. No ranking until live comparability,
receipts and calibration are independently confirmed.

### Runnable freeze and scores (test-only)

A separate evaluator supplies a fresh 128-bit hexadecimal seed via stdin after
registration. Send only `inputs` to evaluated arms, save the restricted oracle
and simulator trace separately, and publish the `manifest` digest commitments.
Do not place the seed or answer bytes in Git or provider prompts. Fixture
`.invalid` URLs are intentionally not fetchable; these are synthetic evidence
packets, not measurements of browser navigation or live integration.

```sh
node --test test/change-desk-benchmark.test.mjs
node bench/change-desk/freeze.mjs inputs < "$EVALUATOR_SEED_FILE" > inputs.json
node bench/change-desk/freeze.mjs oracle < "$EVALUATOR_SEED_FILE" > oracle.json
node bench/change-desk/freeze.mjs manifest < "$EVALUATOR_SEED_FILE" > commitments.json
node bench/change-desk/score.mjs oracle.json adjudicated.json
```

The scorer consumes independent adjudications, not provider outputs; the
verifier must check evidence bytes and custody before assigning `verified`.
Prelabelled correct abstentions may count as verified; unclassified abstentions
never do. Score exactly 120 paired rows per preregistered arm, 24 cells of five,
and report 40 true actionables separately from the 60 conclusive decisions.
Each adjudication binds the oracle SHA-256, the pinned protocol revision digest,
arm configuration SHA-256, case outcome, corroborated critical flags, capped
latency, usage cost in common-currency micros, and an evidence digest for every
verified case. Unknown costs are not zero and block numerical promotion.
Synthetic runs always HOLD. A numerical live pass is not provenance validation,
a launch decision, a ranking, or an authorized Factory effect. There is still
no enrolled hosted Signal Board tenant or independently read receiver for this
pilot in the verified evidence, and no admitted private Notes capture target.

### Optional observation-gated review

With current `--owned-corpus` and `--owned-change-targets` and their existing
pins, start the same MCP process with `--owned-change-previous-corpus` and
`--owned-change-previous-corpus-sha256` for the preceding owner-admitted
corpus. The release's exact current capture must occur as a new/changed
capture in the incumbent corpus comparison **and** pass the original
official wording, date and target checks. The qualified wording already
present at that URL/date in the prior corpus holds the draft, even if its
title or adjacent prose changed. The advisory receipt binds both corpora;
the stable proposal ID is unchanged for the same eligible draft. Neither
snapshot chronology nor a real-world change is established. This is not a
monitor delivery, automatic task, new registry, or hosted receipt.

See the [Butler operating map](BUTLER-OPERATING-MAP.md) for connected owners and adjacent verified work.

## Typed isolated receiver evidence

The existing owner-local rehearsal now checks the full persisted Signal fields,
original non-replay receipt, replay receipt and independent outbox identity.
It refuses optimized Python because its other acceptance checks use assertions.
It emits `butler.factory-isolated-receiver-evidence/v1` with digests of the
exact dossier, command, receipts, readback and event. An optional fifth value
(after the original four arguments) gives the independently observed Factory
source SHA. Missing source is expressly unknown. The source pin and binary
hash do not prove build provenance or deployment. The typed receipt remains
local-only and grants neither execution nor production authority. It is not a
SAMPO verified-computation receipt.

```sh
python3 -B bench/factory_change_desk_receipt_test.py
python3 -B bench/factory-change-desk-rehearsal.py <binary> <binary-sha256> <dossier.json> <dossier-sha256> <factory-source-sha>
```
