# Semantic Retrieval V2 — multi-passage target and refusal diagnostic (5 December 2026)

Research-only continuation of #419 and scoped Hybrid V1. Reuse the existing typed encoder, reviewed repair adapter and fusion implementation. No new production model, provider, authorization or access-control layer. No pretrained multilingual foundation weights available in this scratch; both trained arms use the existing hashed character-feature encoder. This is a negative experiment, not evidence of multilingual semantic parity.

## Source sets and method

Historical packet SHA256 `b03bdb6a04624e9c155cb824609eb9b343c9c2d663a130de549af64cab89ec11`, prior experimental warm model `1f5a776d3b112d56d90e60fee092ca89c45c8bee47112b02aad4a194ce2d2cca`. Keep historical train/dev/cal/test families separated. All candidate pools are within a research split; not a tenant access check. The new cohort is eight different repositories, 78 passages from eight complete historical PR descriptions and 32 assistant-authored bilingual questions. Full UTF-8 byte intervals cover the source body except whitespace separators; explicit anchor digest and source body/head pin checked. Eight PR heads and complete copied body lengths/rolling UTF-16 checksums matched a second authenticated connector read. Local SHA256 pins computed from the copied full bodies. Manifest contains pointers and questions, no raw PR bodies. Source author statements are not independently validated facts; labels are weak target-span annotations, not human gold. Some sources have been seen by agents in other work. Whole PR descriptions, not complete repository/document collections.

| Split | Repos | Passages | Known queries |
| --- | ---: | ---: | ---: |
| Train | 11 | 22 | 44 |
| Dev | 3 | 6 | 12 |
| Cal | 2 | 4 | 8 |
| Historical test (exposed) | 12 | 24 | 48 |
| New repository cohort | 8 | 78 | 32 |

For each query create present and target-family-withheld variants. Withheld means the annotated source family was removed; it does not prove that no other passage could answer. Select up to seven real candidate texts using the train-fitted char TF-IDF hard negatives, retaining gold and same-family alternative(s) when present, plus a separate missing-target option. Shuffle options with fixed seeds. Train 88 groups, dev 24. Six warm and six scratch trials, seeds 8810–8815, eight epochs, 48 updates each (576 total), 12 distinct OS processes, one BLAS thread/process, four effective CPU quota. Dev NLL selects warm 8812 (1.398612) and scratch 8815 (1.495664); evaluate full candidate pools without retraining. Actual Chat Linux CPython 3.13.5, NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0. Training and evaluation completed in 13.322s in this one run, not a latency benchmark. Sparse vectorizers fit only on historical train passages/questions, fitted lexical comparator uses the expanded train groups. Strict Hit@1 excludes ties, MRR and Recall@5 use worst rank in ties. For retrieved targets only; confidence proxy is not a calibrated probability.

## Results: full candidate pool

| Method | Historical Hit@1 / 48 | Historical R@5 / 48 | New Hit@1 / 32 | New R@5 / 32 | New MRR | New EN/FI Hit@1 (16 each) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Char TF-IDF | 19 | 31 | 11 | 17 | .4428 | 9 / 2 |
| Word TF-IDF | 4 | 12 | 1 | 6 | .1184 | 1 / 0 |
| Fitted lexical | 16 | 29 | 7 | 11 | .2999 | 6 / 1 |
| Prior experimental encoder | 6 | 16 | 4 | 7 | .1887 | 3 / 1 |
| Warm hard-negative model | 4 | 19 | 0 | 5 | .0796 | 0 / 0 |
| Scratch hard-negative model | 7 | 13 | 0 | 2 | .0416 | 0 / 0 |
| Fixed Hybrid V1 | 16 | 32 | 8 | 15 | .3646 | 6 / 2 |

New cohort: warm accepted before calibration on 29/32 present queries, refused only 3/32 withheld; scratch 24/32 present, 12/32 withheld refused. Fitted lexical refused all present and withheld before calibration; char accepted all. No model selection or threshold tuning on the new cohort. All seven methods fail the 70% known coverage / 5% family-wise risk upper bound on the two-family cal set (nine fixed thresholds, Bonferroni-adjusted one-sided Clopper-Pearson). The accepted-family unit is any error among accepted variants. This bound is illustrative, assumes independent families and cannot prove that assumption. All chosen thresholds 1.01, zero accepted cases. Keep existing incumbent routing and sparse baseline; both new model checkpoints saved research-only with threshold 1.01, productionEligible=false. No approved data admission.

## Exact evidence and reproduction

Evaluated base `456d595fbb5df20fa1654b23199f603e1f6e4500`; landing parent `2f382079f87883206d80e250b8afe1849376f58d` has unchanged affected dependency blobs:
- gpu/typed_encoder.py bccd40a5f53658076e9aecfdad8da89f935fa8f3
- gpu/portfolio_hybrid_ranker.py 45be639d2d3b28115b2baf5242bca12aae5af050
- bench/train_repair_span_diagnostic.py 30370166e4a89313ff316c8edf398f3f9702d04a
- bench/reviewed_repair_rows.py 1a46684a9b55a519c260152df46badb8e45aa64d
- bench/reconstruct_repair_packet.py f62ec0eda8543230eca7d8ea25d136290d7510ac
- bench/test_reviewed_repair_rows.py 6d2f6fb3dd1db7ba2e9b9b1040313701adc4ab2b
- bench/test_repair_span_diagnostic.py 213dd884a39cd0caf9f8a1d49d26ae4b709c290d
New train/test/pointers blobs: 6a54a35812d5d70da5d06104735e6a9cac246e1c, 107c34e352c4115643d158459b1adcccf293a6a4, 6cd1562bd47d806881d5a914ba52fc1c5c7bd154.
- Prior packet and warm model pins above.
- New manifest SHA256 `78b32d1ca938c8d1b4ae539c9bee80fe9d635c95b2600d6237cc87c84fd2d8c6`.
- Private source body snapshot JSON SHA256 `97448826a43adf84cdd0c0dfd93499c3242542186e3118284299ab76f6fd37e8`. Reconstruct exact private JSON map owner/repo#PR -> {head, body}, manifest order, UTF-8 ensure_ascii=False, indent=2, terminal newline; refuse changed body or head.
- Receipt SHA256 `26d5b1ee8a5f0f84ee3ff9dbd16f2917c76ac9c0e09cbd3b0181b715c7df2cb9`.
- New warm `c316b5eb5deba7292aea9dd105c969ebd54cbbc7b5db2711c3d1756f35c93499`, scratch `bc7c868f3c35b79bda1683187e7e78eba65f2570dc27f6939cb0bb1471d54c09`. Save/reload equality on dev.
- 16/16 focused tests (six new plus ten existing), test log SHA256 `8e7b5c788d84a968793aacb5e095ccf8ec00a77f529ea0ed041081e0352058b6`.

```sh
cd pets/exa/internet-butler/bench
python -m unittest -v test_semantic_retrieval_v2.py test_reviewed_repair_rows.py test_repair_span_diagnostic.py
python semantic_retrieval_v2.py --packet PRIOR_PACKET.json --packet-sha256 b03bdb6a04624e9c155cb824609eb9b343c9c2d663a130de549af64cab89ec11 --manifest semantic-retrieval-v2-pointers-20261205.json --manifest-sha256 78b32d1ca938c8d1b4ae539c9bee80fe9d635c95b2600d6237cc87c84fd2d8c6 --bodies PRIVATE_BODIES.json --bodies-sha256 97448826a43adf84cdd0c0dfd93499c3242542186e3118284299ab76f6fd37e8 --model PRIOR_WARM.json --model-sha256 1f5a776d3b112d56d90e60fee092ca89c45c8bee47112b02aad4a194ce2d2cca --out NEW_DIR
```

No actual independent human adjudication, live repair, real tenant permission test, full monorepo suite, approved persistent artifact store readback, paid inference, product deployment or model promotion. Preserve this negative evidence. Next use existing authorized multilingual pretrained embedding/retrieval capability if available, separately compare lexical shortlist recall, multilingual dense retrieval and a proper reranker on newly independently adjudicated complete source collections; use hard negatives and authentic no-answer cases, not this exposed cohort. Do not duplicate ContractNLI owner #418. Preserve V4 gate and current defaults.
