# Fixed uncertainty harness: exposed bilingual evidence retrieval (2026-12-08)

Run in the Butler directory with repository-supported Node >=22:

```sh
node --experimental-strip-types --test bench/datasets/evidence-twins-test.mjs bench/test_validate_evidence_datasets.mjs bench/datasets/evidence-twins-differential.test.mjs bench/datasets/evidence-twins-metamorphic.test.mjs bench/datasets/evidence-twins-uncertainty.test.mjs
node --experimental-strip-types bench/datasets/evidence-twins-uncertainty.mjs > /path/to/new-report.json
```

This reuses the original exact structural/source replay validators, unchanged incumbent BM25 and existing fixed-character and RRF-consensus comparison. Only the bench character scorer is factored to expose its existing ordered score list; no runtime source changes. The margin is a relative ranking separation `(top-second)/top`, zero for no positive rank, with zero for an absent runner-up. Consensus uses the smaller margin of its two lanes, preserving its existing agreement requirement. This is **not** a probability or sufficient evidence, especially when a single tiny positive match receives margin 1.

The fixed six-point sweep (0, .25, .5, .75, 1, always abstain) is predeclared; no threshold is selected. All 96 previously exposed observations remain diagnostic, with development and historical test separately reported for EN/FI. Neither is a new blind release sample, and independent calibration is not admitted. Thresholding never restores an already abstaining arm, and ranking is evaluated separately from support acceptance. Wrong support combines accepted wrong literals in present cases and any acceptance of withdrawn evidence; its rate uses all accepted decisions. Unknown recall is the fraction of withdrawn cases abstained; coverage is acceptance fraction of all rows, known recall counts exact correct acceptance, and no accepted decisions gives null precision/risk, never zero risk. These are local fixture metrics, not source sufficiency.

Actual UpCloud CI04 Node22.16, source base ca6bf19bfe015ee3f940f4f31f10be76d1206c4d: 24/24 tests, no skips. Source replay, existing differential and metamorphic regressions remain green. Across all 96 rows (48 known, 48 withdrawn), the fused arm gave:

| Margin | Coverage count /96 | Correct known acceptance | Wrong known | False withdrawn acceptance | Unknown recall | Wrong-support rate |
|---|---:|---:|---:|---:|---:|---:|
| 0 | 45 | 26 | 1 | 18 | 62.5% | 42.2% |
| .25 | 38 | 23 | 1 | 14 | 70.8% | 39.5% |
| .5 | 33 | 21 | 1 | 11 | 77.1% | 36.4% |
| .75 | 20 | 12 | 1 | 7 | 85.4% | 40.0% |
| 1 | 6 | 3 | 0 | 3 | 93.8% | 50.0% |
| Always abstain | 0 | 0 | 0 | 0 | 100% | undefined |

Lexical margin 1 retains 16/48 false withdrawn acceptances (12/48 correct known), character margin 1 retains 13/48 (8/48 correct known). All three score-1 policies still falsely accept evidence somewhere. The highest margin does not certify support, and raising it is not monotonic improvement in accepted precision. For exposed historical test EN (12 known, 12 withdrawn), fused margin 0 accepts 11 correct and 5 unsupported; margin .5 retains 9 correct, 3 unsupported; margin 1 accepts nothing. Historical FI margin 0 and .5 each accepts 2 correct, zero unsupported; margin 1 retains only one. This narrow exposed result does not support a language-general acceptance threshold.

No fitting, fresh human-gold labels, paid provider calls, network fetches, runtime wiring, or model activation. Preserve existing V4 portfolio admission. The reproducible detailed report contains only case IDs, score margins and outcome flags, no copied source text; full metrics by language/split are generated directly by the script.
