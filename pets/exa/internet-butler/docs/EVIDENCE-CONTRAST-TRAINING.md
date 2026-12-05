# Butler: same claim, different evidence

This is an offline research checkpoint, not a release. The previous CONFER
experiment exposed a shortcut: claims without sources predicted 87.56% of
rows. This wave makes the claim insufficient by construction and measures
whether all three answers in a group are right, not just row accuracy.

## Corpora and group boundaries

- [Counterfactually Augmented Data](https://github.com/acmi-lab/counterfactually-augmented-data/tree/6f232a1d2a11462a30ce08fb4825b734ab30828e/NLI),
  Kaushik, Hovy and Lipton ([ICLR 2020](https://openreview.net/forum?id=Sklgs0NFvr)).
  The repository is Apache 2.0; use the upstream source and its underlying
  corpus terms. Take the original and premise-revised variants only, group by
  normalized identical claim, and require three distinct premises with
  the three different gold labels and exactly one original. Purge whole
  groups on cross-split normalized claim or premise matches, favoring test
  over development over training. Kept 1,607 / 199 / 400 triples, respectively;
  8 training groups were removed for a cross-split text match, 44 training
  groups and one development group for ambiguity. No corpus text committed.
  Exact-text disjointness does not rule out overlap in semantic patterns or
  in an earlier pretraining corpus.
- **Butler Evidence Contrast v1**, created here: 1,440 triples / 4,320
  synthetic cases. The exact same claim and the same multiset of words in
  the evidence yield support, contradiction, or insufficient evidence
  depending on which receipt has the requested revision and scope. A
  stale-revision receipt and a wrong-scope receipt are both present in every
  triple. Receipt order is held fixed inside a triple, randomized across
  triples. Training uses catalog, booking and invoice sources (720 triples);
  schedule is reserved for development (240, unused in this experiment);
  render and learning are only tested (480). Different source layouts and
  entity prefixes per partition. Six synthetic layouts, not actual product
  providers, deployments, languages, or independently written source data.
- [HANS](https://github.com/tommccoy1/hans/tree/7299f6f657089ce06a0f98e7e81f8d0f5b7741ce),
  McCoy, Pavlick and Linzen ([ACL 2019](https://aclanthology.org/P19-1334/),
  upstream MIT): fixed external transfer, 30,000 binary cases, never used
  for fitting. Applied to sparse arms only. Convert the three-class
  prediction to entailment when its probability is at least .50, otherwise
  non-entailment. This does not distinguish neutral from contradiction.

## What was trained and measured

Same CPU runs, same examples across comparable arms. The contrast loss adds
half-weighted ranking within each triple: for each answer, give the correct
source a higher score than the two counterfactual sources. Compare flat row
loss, contrast loss, and adding the synthetic corpus. A hypothesis-only
classifier is a control. The maintained typed encoder is actually
warm-started from the exact published V2 tensors, not replaced with the
sparse classifier. Three epochs, with the checkpoint selected only on human
development NLL. Kept all candidates offline.

| Typed encoder candidate | Correct human rows (of 1,200) | Entire human triples right (of 400) | Correct synthetic transfer rows (of 1,440) |
| --- | ---: | ---: | ---: |
| Frozen V2 | 400 | 5 | 478 |
| Trained on human triples, row loss | 544 | 16 | 482 |
| Human and our fixtures, row loss | 515 | 5 | 480 |
| Human and our fixtures, contrast loss | 514 | 3 | 485 |

On human cases the contrast candidate still gave decisive answers to 221
of 400 gold-neutral examples in forced-choice mode. No typed arm reached the
development requirement for a 95% selective operating point with at least
40 decisions per sign. The frozen row is an offline forced-choice comparison,
not actual answers from the deployed shadow policy.

The sparse controls achieved 400/1,200 with claim only, 576/1,200 for human
row loss, and 577/1,200 for human contrast. Mixed sparse training reached
1,440/1,440 on both withheld synthetic layouts with or without contrast,
because its source features explicitly count status in segments containing
the claim's IDs. This is a useful diagnostic positive control, not a neural
or real-world result. The same sparse systems got 15,000/30,000 on HANS at
the fixed binary cutoff and found no selective operating point on the
human development data. They are not candidates for activation.

Next: bind structured receipts deterministically when projects already
emit exact revision, scope and status. For plain text, test an encoder that
scores individual candidate source rows jointly with the claim before
aggregating them; train with matched distractors and require evidence
selection as an auxiliary target. Qualify against new human-authored file
formats and project families, with full-triple success, missed evidence and
per-sign precision measured separately. Do not select by synthetic score
alone or tune on the seen test sets.

## Reproduce

From the Butler root, copy the pinned six public CAD TSVs to directories
`original/` and `revised_premise/` under `DATA`. Copy the pinned HANS
`heuristics_evaluation_set.txt` as `DATA/hans.tsv` for the sparse evaluation.
SHA-256 pins are in the runner. Weights and corpus text are not in the receipts.

```sh
python bench/train_evidence_contrast.py --emit-synthetic > butler-evidence-contrast-v1.json
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/train_evidence_contrast.py --data-dir DATA
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/train_typed_evidence_contrast.py --data-dir DATA
```

Receipts: [sparse](../bench/receipts/evidence-contrast-20261205.json) and
[trained Butler](../bench/receipts/typed-evidence-contrast-20261205.json).
