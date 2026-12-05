# Butler: evidence bundle completeness and sensitivity

This offline benchmark uses the published [ContractNLI archive](https://stanfordnlp.github.io/contract-nli/)
by Koreeda and Manning ([Findings of EMNLP 2021](https://aclanthology.org/2021.findings-emnlp.164/),
CC BY 4.0 with upstream terms). The existing loader pins the archive, screens
document clusters at cosine .90 across splits and keeps training and dev separate
from test. The test is the same known historical holdout as earlier waves,
not a new independent test. No contract text or weights are written to the
receipt.

The experiment refits the existing word and character rankers on the training
contracts. It compares default reciprocal rank fusion, redundancy-aware
selection from at most 32 candidates (penalty chosen on dev only by full recovery
of multi-span evidence), and an annotation-assisted upper control. All use
at most eight nonempty source spans in document order. This matches the span
budget, not exact token counts. The same pinned frozen ContractNLI-transfer
encoder makes all verdicts; no release threshold is fitted.

The additional sensitivity test only admits answerable cases where the same
number of annotated or non-annotated spans can be replaced. The placebo drops
the closest-length non-annotated spans, then both conditions receive the same
replacement spans from outside the shortlist. Removing the annotated spans
is a controlled probe, **not** a new gold-neutral labeling: the remaining
document spans might still imply the answer. Measure how much the original
decisive preference changes, not accuracy on the edited sources.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/eval_contractnli_bundles.py --archive contract-nli.zip
```

Measured with NumPy 2.3.5, SciPy 1.17.0, scikit-learn 1.8.0. See the
[aggregate receipt](../bench/receipts/contractnli-evidence-bundles-20261205.json).

## Result

On 1,462 historical test questions, 811 had annotated evidence. Default
retrieval found some evidence on 802/811 (98.9%), but found the complete
annotated set on only 675/811 (83.2%) and on 321/452 (71.0%) of the multi-span
cases. At the eight-span limit two complete annotated bundles could not
fit. Development selected penalty 0; no tested nonzero redundancy penalty
improved full multi-span recovery. Do not change the default retriever
on this evidence.

The annotation-assisted input increased complete recovery to 809/811,
but the unchanged reader went from 1,099/1,462 to 1,096/1,462 correct forced
labels. At a fixed .80 score 405/454 unassisted decisive answers were correct.
Of the 49 errors, 42 were on cases labeled as unknown. This is a diagnostic
cutoff, not a calibrated 95% or deployment claim.

The paired intervention covered 788 questions. Removing annotated source
spans cut mean probability of the original gold label by 13.55 percentage
points, versus 1.39 for the placebo, and flipped 157 labels versus 66.
Nevertheless, 631/788 predictions did not change class. The placebo's
selected removals totaled 276,309 characters versus 333,749 for the
annotated spans; the intervention controls passage count and replacement
content, not total lengths, so it cannot isolate the effect of evidence
exactly. Nor can an unchanging label by itself prove shortcut use.

Keep the exact structured verifier for admitted receipts. For unstructured
contracts, prioritize training the reader on independently reviewed
evidence-present and evidence-absent variants, with document-level split
boundaries and a separate, never-tuned acceptance cohort. Don't label every
annotation-deletion as unknown without checking the remaining evidence.
