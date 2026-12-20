# Butler: put source selection ahead of the decision

Reuse the existing typed encoder and multi-positive objective. In a separate
ranking call, candidates are the individual receipt texts plus a no-match
option. Valid competing rows are both positives; a contradictory valid row
is not a negative merely because another one was selected first. The margin
for choosing a unique row was selected on one development source family.
The model sees only the claim and row text, not the fixture's gold binding.

Generate 3,600 fictional cases: 1,200 train, 600 development, 1,800 test.
The three test layouts are absent from fitting. Each group changes source
evidence for the same claim: passed, failed, pending, missing and conflicting.
The test includes 360 rows per scenario, i.e. 720 decisive and 1,080 unknown
gold outcomes. The resolver is not evaluated against real documents here.
This fixture measures controlled errors, not independent population precision.

| Research arm | Correct / 1,800 | Decisive answers on 1,080 unknowns |
| --- | ---: | ---: |
| Frozen V2, full text | 856 | 269 |
| Warm-trained V2, full text | 1,163 | 188 |
| Warm-trained V2 with learned source pointer | 1,317 | 13 |
| Warm-trained V2 with the correct source supplied | 1,330 | 0 |
| Existing structured receipt verifier (exact binding supplied) | 1,800 | 0 |

The learned pointer selected a unique candidate in 748 cases; 16 of those
candidates were not an exact match. On 360 conflicting cases it handed off
a single row 3 times. A shortlist is not proof of completeness. The neural
arm with correct scope still got only 250 of 720 known results right; the higher total
comes from abstaining more: known correct answers fell from 271 to 250. No encoder or threshold is
eligible for release. No external calls, no weights published.

The structured control executes the existing Butler JSON adapter and
same-scope evidence index, not a bespoke fixture classifier. Input consists
of an exact, synthetic schema binding, revision and canonical bytes.
Pending outcomes are missing values, and contradictory rows use the same
exact scope so the existing index must return unknown. Verified 720
decisive answers with the exact source digest and byte-span citations.
That is an exact-field contract, not proof of real source authority or a
method for accepting prose.

Practical split: use exact receipt verification whenever an owner has
admitted the structured source and schema. An unstructured evidence
ranker can propose candidate spans, but should not provide the warrant.
Next, evaluate span retrieval on human-annotated documents where rankers
can find more than one relevant source. Measure evidence recall and
per-polarity precision independently.

From the Butler root:

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/eval_evidence_pointer.py
PYTHONPATH=gpu python -m unittest discover -s gpu -p test_portfolio_json_evidence.py
```

[Aggregate receipt](../bench/receipts/evidence-pointer-20261205.json)
