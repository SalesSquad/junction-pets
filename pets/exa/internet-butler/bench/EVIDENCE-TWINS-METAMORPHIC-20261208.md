# Metamorphic evidence retrieval diagnostic (2026-12-08)

Run the existing exact source replay, structural validator, differential and metamorphic tests on Node >=22 (22.16 requires the flag):

```sh
node --experimental-strip-types --test bench/datasets/evidence-twins-test.mjs bench/test_validate_evidence_datasets.mjs bench/datasets/evidence-twins-differential.test.mjs bench/datasets/evidence-twins-metamorphic.test.mjs
node --experimental-strip-types bench/datasets/evidence-twins-metamorphic.mjs > /path/to/new-report.json
```

The immutable Evidence Twins dataset is source-pinned and previously exposed (96 observations, 48 matched present/withdrawn groups by language). Original source bytes and candidate IDs remain unchanged. Synthetic transformed inputs are not new source evidence: IDs are retained solely to compare ranking/acceptance of the same underlying candidate. Candidate order reversal, NFC/NFD canonical equivalence, case normalization for these explicitly case-insensitive retrieval methods, query whitespace and combined transform have a specified ranking/acceptance invariance. Case changes are **not** assumed meaning-preserving for arbitrary code, case-sensitive symbols or identifiers. EN/FI is a distinct translated query observation; translation equality is not required.

On isolated UpCloud CI04 Node 22.16, baseline df241c98b047eee8a81366092309d617995e2e14, 20/20 real tests with no skips. Three unchanged comparison arms exercised 1,728 row-transform comparisons; 1,278 changed actual input bytes/order (per arm: 96 order, 0 NFC already canonical, 42 NFD, 96 lowercase, 96 spacing, 96 combined). There were zero ranking or acceptance changes. An additional independently specified accented matching-candidate control verifies nonvacuous canonical/case behavior. The report separately retains changed input counts to avoid credit for no-op transforms.

Evidence withdrawal shows that these invariant retrieval methods are not evidence validators:

| Arm | Matched pairs | Correct present acceptance | Missing false acceptance | Correct present then abstained | Correct present then false accepted |
|---|---:|---:|---:|---:|---:|
| Lexical | 48 | 26 | 25 | 6 | 20 |
| Character | 48 | 37 | 42 | 4 | 33 |
| RRF + agreement | 48 | 26 | 18 | 12 | 14 |

All 144 empty-pool controls (48 per arm) returned no ranking and no acceptance. Test translation present top-1 agreement was 2/12 lexical, 8/12 character and 6/12 fused; the fused arm's acceptance agreement was only 3/12. These failures remain visible, not hidden by metamorphic invariance. No model, evidence-admission, production or general semantic claim is implied; no fresh human gold, training, spend, live provider, network fetch, authority or deployment. Existing V4 admission remains mandatory.
