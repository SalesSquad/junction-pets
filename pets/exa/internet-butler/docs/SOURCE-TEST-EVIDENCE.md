# Source and named test evidence

Optional read-only tool **butler_source_test_evidence**, available in the existing
Butler stdio server with `--source-test-evidence`. Default tools are unchanged.

Provide an exact selection and a separately recorded `expectedSelectionSha256`,
an implementation and test source snapshot, and optionally the original terminal
record. Both snapshots carry repository, full commit SHA, path, and complete
UTF-8 text. The selection binds exact SHA-1 Git blob and SHA-256 text digests,
a bounded line range, and a literal declaration per role. The terminal must be
from the selected environment/run, bind the test path and both blobs, and contain
a complete single-case Node TAP transcript. Read the original CI result and
expected digests through an authorized original source. Computing a digest
from unverified input and passing it back is not authentication.

Return states are `held_no_terminal_receipt`, `held_test_failed`, and
`matched_source_and_named_test`. Invalid or contradictory inputs refuse.
A match returns exact source URLs, ranges, byte digests, the named test and the
original run ID. It does not evaluate arbitrary semantic claims or grant authority.
It does not authenticate a provider, fetch content, run tests, write files,
modify defaults, or prove production. Search results are only candidates.

The initial receiving fixture is the actual no-provider Internet Butler
public-brief path. Original Conductor job `aebfda9467600f72` exited 0 on
`junction-pets@b65996802f0aea0c5774f10fed1eec4b59f34d4d` with one exact
named test selected (domain/date filtering before ranking). Separate stdio
processes check its retained TAP, exact implementation and checked test.
Controls reject missing, failed, skipped, wrong-job, foreign, modified,
and unrelated green evidence. A broader receiving product or hosted rollout
requires separate qualification on the actual approved route.

Run: `node --test test/source-test-evidence-consumer.test.mjs test/publicCaptureBrief.test.mjs test/system-audit.test.mjs`
from this Butler subtree, using the existing pinned Node toolchain.


## Find an original receipt without entering a job ID

Opt into `--original-test-receipt` on the same stdio server. An authorized host
reads the original GitHub PR and its complete bounded discussion. Call
`butler_locate_original_test` with that data and the intended repository, PR,
source owner, test path and test name. The result is a short list of readback
locators only, never commands or proof. The host can look up those fixed
CI host/job pairs through the existing read-only Conductor receipt connector.
Then send the original responses and exact GitHub tested/merged commits to
`butler_review_original_test`. No new worker, arbitrary URL, execution,
provider authentication or write is available from the stdio process itself.

The pilot is Taimi-native #1474. The owner discussion yielded three candidates
without an entered job ID. One receipt belonged to a superseded revision,
one did not contain the named test path, and one included the named Guardian
Calendar test. Its suite reported 15 passed and 2 skipped. The tested and
merged Git trees were identical. The connector-side source inspection read all
seven listed test files at the tested commit; only the declared test file
contained that test title (line 13, Git blob
e9fa2cc6a684585fde9bf6290ad1d102d3be6be4). This direct pilot inspection is not
a generic same-suite uniqueness proof for every other request.

The original run covered a staged public-event review → guardian approval →
one Calendar command. Neither a real payment timeout nor a live Calendar write
was established. Keep the missing evidence explicit. Different Git trees hold
the reuse decision until the owning system can independently establish the full
relevant dependency set; do not infer unchanged dependencies from matching files
or a merge comment. No hosted tool activation is implied.

### Check the current destination separately

Pass optional `target: {repository, expectedRevision, commit: {sha, tree}}`
to `butler_review_original_test` after reading that exact destination from
the authorized GitHub connector. Pin the expected revision separately; never
derive it from pasted evidence. Keep the original result separate from the
target's `targetApplicability` and `originalState`: a later tree holds at the response's top level with
`held_target_tree_changed` even though the original named case still passed.
Matching whole Git trees preserve only the historical evidence for that case,
not validity of current providers, data, environment, or deployment. Changed
trees require separately qualified dependency proof or a fresh owner test.

### Cargo integration-test receipts

Set `request.runner` to `cargo-libtest` and provide the repository-relative
`tests/<file>.rs` path and exact Rust case name. Nested packages include their
path prefix. This first adapter accepts one complete, unambiguous Cargo
integration binary section with one executed named case: no ignored,
measured, filtered-out, or competing sections. It checks the original terminal
source binding plus a compatible binary path and suite summary. It never
interprets diagnostic JSON or provides build, deployment, transport, or
whole-job test coverage; the authenticated caller must verify the exact
test declaration in GitHub and acquire the actual original CI receipt.
Unrecognized or truncated sections hold. Default Node behavior is unchanged.

### Bind the existing authenticated host

`src/research/receiveOriginalTestReceipt.mjs` composes the owner PR,
complete discussion, exact Git blob bytes and test declaration and bounded original CI reads in
one host call. The request names only the repository, PR, source owner,
test path/name, runner and optional exact destination revision. The host—not
the request—supplies the already authorized GitHub/Conductor read callbacks
and the current actor, repository and permission epoch. The adapter checks
authority before work, before CI reads and before disclosure; absent, changed
or incomplete read scope holds. It does not expose a network listener,
create a credential, start jobs or publish a production tool. For deployment,
bind it behind the existing owner-admitted authenticated ingress and verify
two separately admitted clients and revocation without widening source scope.
