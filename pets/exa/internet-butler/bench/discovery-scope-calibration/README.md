# Discovery score is not capability evidence

Reproduce in an empty scratch directory with Node 24.24.0:
`node /path/to/discovery-scope-calibration/fit.mjs`, then
`node /path/to/discovery-scope-calibration/counterbalanced.mjs`.
They emit `report.json` and `counterbalanced.json` in the current directory.
The incumbent is the repository's existing BM25 implementation, baseline Git
blob `eb953797563514f5b34250e1fe3033c3d113dd99`.

An authored synthetic corpus used 48 training, 24 development and 48 test
cases with disjoint capability families and 120 candidate settings. The fitted
filter reduced the 24 missing/denied/stale holdout false accepts to zero, but
only 6 of 24 known cases were accepted correctly (incumbent 18 of 24). On a
separate balanced falsification, every positive/negative pair had equal
scores/margins. The filter accepted 10 of 12 positives and 10 of 12 negatives.
Do not enable it. BM25 remains discovery, not semantic verification. Use
existing typed review surfaces to keep evidence, contradiction and unknown
separate from implementation admission. This was calibration of a heuristic,
not training a production neural model or independent real-user evaluation.
No private data or provider calls were used.

Expected exact SHA-256:
- report.json: bdc7af42e5c9d338c4d92ee02242b66f3d7f8132cb389e9750894cd447dfead5
- counterbalanced.json: ff4cd211a471f8bdeb7dd6182fa093340adaae8f01e9cf25d919b77e41698aa3
