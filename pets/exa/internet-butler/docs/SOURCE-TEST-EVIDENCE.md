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
