# Prior model reuse — frozen retrieval replay (2026-12-05)

Continue Semantic Retrieval V3. The existing [Knowledge OS Model Library](https://github.com/SalesSquad/Taskupankki-Notes/blob/18d1223f8c9c7f6894c5a29f6970d6c185ad5ef2/system/portfolio/model-library/catalog.json) has 636 metadata entries, 367 distinct blob hashes, 33 trained-model entries, 13 adapter entries and 30 Butler-owned entries (17 distinct blob hashes). Counts include intermediate checkpoints, exports and replicas; coverage partial. Not proof of runnable or qualified models.

Separate recent iCloud Butler folders: 16 observed JSON checkpoints, 15 unique hashes. Actual readback matched earlier receipt pins and existing typed encoder loader. Four worker processes; no model updates. Same exposed V3 cohort: 32 bilingual weak-label queries, 78 passages, 8 source families; training overlap not excluded. Four lineages: semantic (1), ContractNLI (8), scope (4), span (2). Equal weighting of lineages avoids dominance by related checkpoints. Existing frozen E5 vectors and reciprocal-rank implementation reused. No paid calls or external inference.

| Arm | Strict Hit@1 /32 | Recall@5 | Recall@10 | Recall@20 | MRR |
| --- | ---: | ---: | ---: | ---: | ---: |
| E5 | 17 | 21 | 22 | 25 | .6017 |
| V3 hybrid | 17 | 22 | 23 | 24 | .6068 |
| Prior groups alone | 3 | 12 | 14 | 16 | .2291 |
| E5 .50 + char .25 + prior .25 | 16 | 22 | 23 | 27 | .6046 |
| .75 V3 hybrid + .25 prior (post-hoc matched control) | 15 | 22 | 22 | 27 | .5777 |
| E5 2/3 + char 1/3 (post-hoc no-prior control) | 17 | 22 | 23 | 24 | .6127 |

Matched additive loses two previously correct first ranks and corrects none. It increases shortlist recall by three hits vs V3 hybrid. Do not select or promote a model from these data. Older encoders may be valuable as separate candidate lanes or in their original trained task, not as a general reranker. The four families are not statistically independent.

[Receipt](receipts/prior-retriever-replay-20261205.json) SHA256 aed347dab030c5ba9f63fcf05de0013cecfc2d3961978dd8d093056626d4544d records all individual model and historical receipt hashes and scores. Evaluator SHA256 836af9be280f54f4b95699030699ed328a6b9deb8f59ba241a590fb070809665. 3/3 focused tests normal and optimized; actual 15 model loads and ranking over all 32 queries. MacBook Pro CPU, Python 3.15. Evaluated base 933b9cc446a03fb3265b5cc4dd1b50df589de488; reconciled against 7b5ae18c240e2793eb6d4be5d1d3b82174e85e1f (unrelated search comparison files). No root suite or live auth qualification. Weights, private bodies and vectors not in Git. Relative paths in research script identify observed historical fixtures, not a new registry. No claim of independent backup readback or full portfolio inventory.

Reproduce from bench with V3 private inputs and existing approved local model directory:

```sh
python replay_prior_retrievers.py --self-test
python -O replay_prior_retrievers.py --self-test
python replay_prior_retrievers.py --manifest semantic-retrieval-v2-pointers-20261205.json --manifest-sha256 78b32d1ca938c8d1b4ae539c9bee80fe9d635c95b2600d6237cc87c84fd2d8c6 --bodies PRIVATE_BODIES.json --bodies-sha256 97448826a43adf84cdd0c0dfd93499c3242542186e3118284299ab76f6fd37e8 --vectors PRIVATE_VECTORS.json --vectors-sha256 38697f9d1d57439b9f737e256ed95a297f02cbbf25da04dcc975ccc6ec27b2c1 --model-root APPROVED_LOCAL_MODEL_ROOT
```

Next: existing Model Library and Axiom model/graph artifacts, verify runtime and base pairing for Gemma listwise/choice adapters and archived Qwen3 embedding, evaluate on newly frozen independent cohort with multi-positive and genuine no-answer labels. Preserve incumbent and V4 qualification; no new model admission, runtime route, calibration or deployment.
