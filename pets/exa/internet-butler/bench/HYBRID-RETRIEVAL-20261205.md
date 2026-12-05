# Hybrid Retrieval V1 — scope-bound research adapter (5 December 2026)

Existing Butler EvidenceIndex performs exact tenant/entity/revision/field/kind/unit binding, full-scope conflict and budget checks before invoking its rank callback. This optional adapter reuses the existing typed encoder and fit-once lexical vectorizers. The caller must separately authorize the lexical corpus, model, observation set and question; the adapter does not establish access control, authenticate labels or prove receipt truth. Keep the instance within its authorized corpus/tenant boundary. It is not a new portfolio registry, search service or production decision provider.

The local char and word TF-IDF channels and existing passage-option scorer feed weighted reciprocal rank fusion, 1/(60+competition rank). Equal scores receive equal ranks. Default experimental weights 0.5/0.25/0.25, not calibrated confidence; all channels checked even if zero-weight. No candidate added/removed, no cross-scope ranking, and no change to the typed verdict. Invalid ranker output abstains through existing EvidenceIndex. Bounds: 4,096 corpus texts, 8 MiB UTF-8 corpus, 24,000 bytes/text, 256 candidate passages, 6,000 question characters. Model loaded with explicit SHA256. TF-IDF fitted only on supplied training corpus, no candidate-set IDF fitting. No new dependencies (existing NumPy/scikit-learn/SciPy). Ranker is explicitly opt-in:

```python
from portfolio_hybrid_ranker import HybridRanker
ranker = HybridRanker(admitted_training_texts, approved_model_path, model_sha256)
result = existing_evidence_index.evaluate(scope, claimed_value, ranker.for_question(question))
```

Source revision evaluated `d48419a6a1e305d9fcd015ffda8d0e6620793593`; landing parent `b1b4c21d02febb0c9976321f112c7c03871f8d23` has unchanged affected dependency blobs:
- gpu/portfolio_grounding.py 7d92acaa51f51bbe7045e6b6d88c3c9a6199b5b6
- gpu/typed_encoder.py bccd40a5f53658076e9aecfdad8da89f935fa8f3
- bench/reviewed_repair_rows.py 1a46684a9b55a519c260152df46badb8e45aa64d
- bench/train_repair_span_diagnostic.py 30370166e4a89313ff316c8edf398f3f9702d04a
- bench/reconstruct_repair_packet.py f62ec0eda8543230eca7d8ea25d136290d7510ac
- bench/test_reviewed_repair_rows.py 6d2f6fb3dd1db7ba2e9b9b1040313701adc4ab2b
- bench/test_repair_span_diagnostic.py 213dd884a39cd0caf9f8a1d49d26ae4b709c290d
New source/test/eval/stress blobs: 45be639d2d3b28115b2baf5242bca12aae5af050, 201b5a257a5fad03db2fc20c647bb7cb190f980b, 81a20312344c4311764386bb6df14155758cdc59, c020a989fc21043b9d3f0bbaf2195350ac7ca793.

Actual Chat Linux CPython 3.13.5, NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0, four effective CPUs. Six new tests and ten unchanged repair intake/reconstruction tests passed (16/16). Actual 12 OS processes x 500 generated cases, 6,000 synthetic scope/rank oracle comparisons, zero differences: 2,375 unknown (missing/conflict), 1,220 abstain (budget), 1,209 contradicted, 1,196 supported. Actual local warm encoder used for decisive cases, exact citation set matched direct scope scan, checked candidate texts and no ranker invocation on undecidable cases; independent reciprocal-rank formula and shuffled-order checks. This is constructed evidence isolation/ordering verification, not real tenant authorization or semantic accuracy. Test log SHA256 20081efd6efbab152de842ab0880e68521d6435678ae675acf36dcc8f94d83ab; stress JSON 076218acee456ac896e51c4101e762976c52f96edcf882b36a25cfb9b8d58751.

## Retrospective ranking replay (negative)

Reuse #419's exposed packet (44 train/12 dev/8 cal/48 test rows, 28 repo families) and exact warm experimental model. Corpus fit only on train, fixed weight grid with development accuracy selection (ties prefer char then word). All other splits scored descriptively, not an independent fresh test. Original labels are assistant weak judgments of PR author text, two known passages per row, correlated bilingual questions. No new model weights. Strict ties count as wrong.

| Method | Dev / 12 | Cal / 8 | Test / 48 | EN / 24 | FI / 24 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Char TF-IDF | 8 | 7 | 36 | 21 | 15 |
| Word TF-IDF | 2 | 3 | 14 | 14 | 0 |
| Warm encoder | 9 | 6 | 31 | 14 | 17 |
| Fixed hybrid | 8 | 7 | 33 | 18 | 15 |
| Dev-selected hybrid (0.25/0.25/0.5) | 9 | 6 | 30 | 13 | 17 |

Both hybrid variants have four test ties. Char remains strongest; do not activate hybrid or tune this exposed test. No 95% or Frontier parity claim. Retain the current production routing and existing V4 qualification contract. Packet SHA256 b03bdb6a04624e9c155cb824609eb9b343c9c2d663a130de549af64cab89ec11, warm model 1f5a776d3b112d56d90e60fee092ca89c45c8bee47112b02aad4a194ce2d2cca, derived train corpus 78098638a9fc120e99484ef322780ee5257a02005363449a7fdd202237594251, local evaluation receipt 59bca2f8c9651c1d3978a032cbe71dd991e163228fa55d401f3cb97b368fd86d. No approved durable artifact-store readback, full monorepo suite, full-document ranking, fresh independent human labels, live provider, paid inference, autonomous repair execution, new training or deployment.

Reproduce from Butler subtree with prior authorized private research artifacts:
```sh
(cd gpu && python -m unittest -v test_portfolio_hybrid_ranker.py)
(cd bench && python -m unittest -v test_reviewed_repair_rows.py test_repair_span_diagnostic.py)
python bench/eval_portfolio_hybrid.py --packet PRIOR_PACKET.json --packet-sha256 b03bdb6a04624e9c155cb824609eb9b343c9c2d663a130de549af64cab89ec11 --model PRIOR_WARM.json --model-sha256 1f5a776d3b112d56d90e60fee092ca89c45c8bee47112b02aad4a194ce2d2cca --out NEW_RECEIPT.json
python bench/stress_portfolio_hybrid.py --model PRIOR_WARM.json --sha256 1f5a776d3b112d56d90e60fee092ca89c45c8bee47112b02aad4a194ce2d2cca
```

Next: obtain independently adjudicated multilingual full-source candidates, hard negatives and no-answer cases through existing private Data Hub, freeze new source-family and time split, compare strongest sparse and learned retrievers on matched retrieval metrics and selective risk. Existing ContractNLI retrieval-transfer lane is separate. This adapter does not wire a live route or replace any authority.
