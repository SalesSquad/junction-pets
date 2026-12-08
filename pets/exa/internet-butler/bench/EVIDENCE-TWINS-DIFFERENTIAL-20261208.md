# Evidence Twins differential harness (2026-12-08)

Run from this Butler directory using repository-supported Node >=22 (22.16 requires the explicit type-stripping flag):

```sh
node --experimental-strip-types --test bench/datasets/evidence-twins-test.mjs bench/test_validate_evidence_datasets.mjs bench/datasets/evidence-twins-differential.test.mjs
node --experimental-strip-types bench/datasets/evidence-twins-differential.mjs > /path/to/new-report.json
```

The immutable fixture is validated by the existing six-schema validator and its independent source-pinned UTF-8 replay test. 96 diagnostic observations: 24 source-derived question groups, each EN/FI and present/withdrawn; 12 document families, split by document, not by project. No source content or gold labels are input features beyond the question and candidate snippet; labels are used **only** for grading. The report contains per-case identity/outcome, not copied source text. The test set had already been exposed as a previous lexical diagnostic, so no independent blind benchmark or human-gold claim.

The incumbent is the unchanged production lexicalRank; character is a new fixed set-trigram cosine comparison (word boundaries; no fitting, translation or tuned threshold). The fusion arm uses existing RRF and reports ranking separately from the conservative acceptance heuristic: lexical and character top-1 identifiers must agree. Baseline and character accept every nonempty ranking for this diagnostic only. Missing-evidence acceptance is false acceptance; selecting an incorrect candidate on a present question is wrong acceptance. Overall accuracy counts correct present acceptances and correct missing abstentions, not rank-only accuracy; accepted precision is correct acceptance divided by all acceptances. Coverage and recall are reported independently. All arms are invoked under the same fixed input, rotated order, deterministic checks and 15 timed rounds (1,440 calls per arm); latency is local ranking only, not end-to-end retrieval, source fetch or network latency.

Observed on isolated UpCloud CI04 with Node 22.16.0; 16/16 real tests, no skips. Source baseline c7c335d9dabc4bb80230c7842b0f8aca08e0180d, fixture SHA256 6e947c29e00ad207a1ad4229bc8b83eb324d7134a91ee96a49db00b79eb556b3.

| Arm | Hit@1 (48 present) | Correct acceptance | Wrong acceptance | False acceptance (48 missing) | Overall correct / 96 | Coverage | Local p50/p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Incumbent lexical | 26 | 26 | 4 | 25 | 49 | 57.3% | .004/.008 |
| Character | 37 | 37 | 6 | 42 | 43 | 88.5% | .011/.017 |
| RRF + agreement | 34 | 26 | 1 | 18 | 56 | 46.9% | .016/.027 |

Test EN raw Hit@1 lexical/character/fusion = 11/12, 12/12, 11/12; test FI = 2/12, 8/12, 7/12. The agreement candidate retained only 2/12 correct FI acceptances, but reduced test FI false acceptance from 1/12 to 0/12. Across all 96 observations, agreement has seven paired overall-correctness improvements, zero losses, 89 ties, with lower overall coverage and substantially slower local ranking. Character alone improves candidate retrieval but harms overall correctness. Both remain experimental diagnostics and neither supplies calibrated evidence sufficiency. The 18/48 withdrawn cases still falsely accepted by agreement disqualify any deployment inference.

No training, external provider call, cost, runtime wiring, release, production/model activation, or rights grant. No test-result overclaim: the existing independent source replay establishes exact literal spans and synthetic withdrawal; no fresh independent human labels. The existing V4 portfolio evaluation admission remains mandatory. The report's time samples are execution-specific and not byte-stable; all other report fields must be repeatable.
