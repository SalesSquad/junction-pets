# Verified Change Memory — exact reviewed repair trajectory (WP4)

Reuse the existing [reviewed repair intake](REVIEWED-REPAIR-ROWS.md), not
a new corpus, authority or automatic training lane. This single exposed
development example is the original Sites Sync bridge #18 → #22 repair,
rather than assistant-authored PR-body classifications.

The [owner-associated historical review](https://github.com/SalesSquad/sites-sync-bridge/pull/18#issuecomment-7435531160)
reports exact original compiler failures on both source and test files,
and a precise correction: replace the literal backslash+n followed by
eight spaces with a real newline and the same indentation. Actual
Python 3.13.5 compilation after correction and normal/optimized 7/7
test groups are **reported by that independent Linux review**, not rerun
in this Dot. It is an owner-associated connector comment, not human
gold or an immutable provider test attestation.

Authenticated GitHub reads reconstructed exact original, repaired,
candidate and landed source at the four referenced commit IDs.
Comparison checked all exact file bytes, seven replacements (3 source,
4 test), no other change in those files, unchanged dependency, and
identical accepted candidate/merge tree plus exact merge parents.
The original draft and replayed branches are separate; this is
artifact continuity, not a claim that all prior branch ancestry
or unrelated files are identical. #21 was superseded after a conflict;
#22 landed. No live sync, publish or operational qualification follows.

[Minimized source proof](receipts/reviewed-repair-trajectory-sites-20261205.json)
has exact repo, revision and blob pointers, source-interval offsets,
original receipt ID, observed outcomes and limitations. It stores
no raw source or private payload. The original compact JSON pointer is
1,246 UTF-8 bytes versus 51,477 bytes for the respective full original
and accepted source/test/dependency files. The review body was 1,227 bytes.
These are actual serialized/source sizes, **not** token, latency, billing,
matched answer accuracy or a context compression performance result.
A compact pointer loses the ability to independently verify no other
source edits without rehydration. No paid provider or model inference
is performed. No independent held-out labels, task-level answer truth,
abstention coverage, paired Jev/Exa evaluation or model training applies.
Preserve existing Butler qualification and incumbent.

## Exact-source checks

Current repo baseline `420780f1c07dd3b6f592fdec0927ded5a85b87ca`; research code is
separate from previous #423 context-budget diagnostic. Actual hosted V8
loaded the precise verifier and test source with injected module objects
and connector-read private capture. 18 assertions passed, including 13
invalid owner, review, source, changed dependency, or merge rejections.
The independently fetched source/test/dependency bytes exactly matched
the deterministic correction. The initial hosted run did not execute the native Node CLI. The follow-up
qualification below executes the actual native CLI and library API. Full
monorepo checks remain unrun; no model promotion.

To reproduce, use the original authorized GitHub route to capture
`{repo,review:{id,author_association,updated_at,body},refs:{[commit]:{tree,parents,files:{[path]:{sha,content}}}}}`
for only the pinned paths and refs in the report. Keep that transient
capture private; do not store it in Git or send it to a model without
independent scope/admission. From Butler bench:
```sh
node verify-reviewed-trajectory.cjs PRIVATE_CAPTURE.json
node test_reviewed_trajectory.cjs PRIVATE_CAPTURE.json
```
Next: admitted real source-family/time-disjoint trajectory collection and
separate independent adjudication of compact/expanded answer correctness
at measured matched token/time/cost budgets; reject any promotion if
simple deterministic control ties or wins. No new training until that
evidence and the current V4 gate are satisfied.

## Native API integrity follow-up

The exported `verify()` previously checked the supplied blob labels and
textual repair relation, but did not recompute Git blob hashes. Coherently
modified bytes in all four stages could pass the library while the CLI
rejected them. The native Node library now verifies every pinned blob's
UTF-8 roundtrip and Git object SHA-1 before accepting the textual relation;
the CLI retains its existing check of all supplied files. No claim that
caller-supplied review metadata or commit graph labels are authenticated by
this function. Keep authenticated connector capture and historical review
provenance separate. The native library now requires Node crypto.

Qualification on 5 December 2026: original PR #424 head
`9441ca04086c3b3eced13aee657dcbe43f5e37aa`; candidate verifier and test
Git blob hashes `a1730c6cdc1bd7522831429cd0ff198d9ced43ff` and
`43ed4587db5cd9231638190c46e3a28f89643560`. Chat Linux Node v22.16.0
syntax checks and four independent processes, seeds 4241–4244, rejected
10,000 intentionally fabricated captures (original library accepted all
10,000; all were negative cases, not a population failure rate). Actual
MacBook Pro Node v26.13.0 exact native CLI receipt equality (old CLI =
new CLI = committed receipt); 21 assertions including 16 refusals;
two additional coherent mutations of the real capture reproduced the
original library bug and were rejected by the new library. Five code/
receipt blobs and twelve source-stage blobs locally hash-verified; all
five native subprocesses exited 0. Native receipt log SHA256
`cab2d278b6a3611831adbac369390ad7c3cfbfe0b391f5bf838217af5de9b561`.
Synthetic harness SHA256
`6d5e796e0af1e1e36036ba836b6fe00044a055aafa9024141dff6dbb22d71007`.
No full monorepo gate, model inference, learning, live synchronization,
external effects, or production eligibility demonstrated. Retain the
original development-only classification and model admission boundary.
