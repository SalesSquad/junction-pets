# Semantic Retrieval V3 — frozen E5 and corpus retrieval diagnostic (2026-12-05)

Research-only continuation of Semantic Retrieval V2. Preserve current production routing, weights, refusal policy and the V4 admission gate. Reuses V2's exact source reconstruction and passage identity and the existing rank fusion; no new runtime, provider, authority, or registry. Independent ContractNLI PR #418 is not part of this lane. Source evaluated at e87fbab0b748671d5c0a6262662f872a64020cb8; reconciled against ec0014f1faf8be1088aa2ec2cef86c81c84d5fb1 (only unrelated OpenAI discovery changes).

## Actual replay

8 PRs, 78 passages, 32 bilingual weak target-span queries; previously exposed V2 cohort, not independent gold. The authenticated connector returned all eight PR heads and bodies; reconstructed manifest/body digests match V2. Corpus character TF-IDF and BM25 fit the available document text, not the queries or labels. Equal-score ranks are conservative. Fixed three-way hybrid weights (0.25, 0.25, 0.50), not selected on this cohort. E5 receives only label-free query and passage text; no supervised update. All 110 texts were encoded locally with the existing cached multilingual-e5-small revision 614241f622f53c4eeff9890bdc4f31cfecc418b3, masked mean pooling, query/passage prefixes, CPU, four intra-op threads, 384 dimensions; no truncation. Local files, runtime and vector identities are pinned in the two receipts. No external model inference or paid calls.

| Arm | Hit@1 / 32 | Recall@5 | Recall@10 | Recall@20 | MRR |
| --- | ---: | ---: | ---: | ---: | ---: |
| V2 train-fit char (historical comparison) | 11 | 17 | not recorded | not recorded | .4428 |
| Corpus char | 10 | 17 | 18 | 23 | .4176 |
| BM25 | 6 | 11 | 11 | 12 | .2674 |
| Lexical RRF | 10 | 16 | 17 | 22 | .4111 |
| Frozen E5 | 17 | 21 | 22 | 25 | .6017 |
| E5 hybrid RRF | 17 | 22 | 23 | 24 | .6068 |

Finnish E5 and hybrid Hit@1: 7/16; English 10/16. Retrieval improves on this exposed cohort, not a population or leaderboard claim. Recall@20 remains inadequate; a reranker cannot repair missing candidates. Dense and fusion rankings are distinct arms; keep both. 32 target-family-withheld variants deliberately excluded from relevance metrics: removing a source is not proof of no answer. No confidence threshold fitted or unknown qualification. Minimum independent accepted families for zero observed errors at 5% risk and 95% confidence: 59 for a fixed threshold, 102 for nine Bonferroni-adjusted thresholds; a necessary bound, not a guarantee of independence or release validity.

## Exact receipts and reproducibility

- [Ranking receipt](receipts/semantic-retrieval-v3-e5-20261205.json) SHA256 04f6d9211bc9d43dff599f7ec5a07887c5ff9eb0141c16bbb6950ae2b113fb1c.
- [Model receipt](receipts/semantic-retrieval-v3-e5-model-20261205.json) SHA256 c66acf78965b6f1885d09a214bf7d9f241476a9b1c124c18659e655885ae0149.
- [Normal](receipts/semantic-retrieval-v3-tests-20261205.txt) and [optimized](receipts/semantic-retrieval-v3-tests-optimized-20261205.txt) Python tests, 9/9 each. SHA256 0633c1095eb0de62d2c4fa35ba04e4c9fd69eb539e3a52959c0cfc925321b603 and c256daf9a7752cda43fb87e5553e7f9d203508a0c13638fd992c459f3ab189b6.
- Evaluator source SHA256 f2d4ea6c0b51ce2d2b6579ec7eaeda0a40178273a36313ac3421c9783daf24fb; E5 runner source 492f8e6312e25b08c06d835bbc7f2e560dd5060cf11664caff16b97c1097abf1.
- Actual MacBook Pro Python 3.15 benchmark runtime; isolated Python 3.12 E5 environment with torch 2.8.0, transformers 4.56.2, numpy 2.2.6, sentencepiece 0.2.1. Chat Linux sandbox direct GitHub DNS unavailable; Mac used for actual pinned replay. No full root npm suite, device GPU measurement, model replacement, training, or live authorization test.
- Private PR bodies and vectors not committed. Reconstruct bodies with the exact V2 procedure; exported label-free input digest 98a4f53e36e0e8be8dc949b05e41f1dd34650d0dd8fea75001203ed691bd5853; vectors digest 38697f9d1d57439b9f737e256ed95a297f02cbbf25da04dcc975ccc6ec27b2c1. Model file pins are observed local artifacts, not independent upstream attestation. Re-run generation instead of assuming byte-identical floats across platforms.

From bench, with an approved private snapshot and the existing local model (see official model card https://huggingface.co/intfloat/multilingual-e5-small):

```sh
python semantic_retrieval_v3.py --self-test
python -O semantic_retrieval_v3.py --self-test
python semantic_retrieval_v3.py --manifest semantic-retrieval-v2-pointers-20261205.json --manifest-sha256 78b32d1ca938c8d1b4ae539c9bee80fe9d635c95b2600d6237cc87c84fd2d8c6 --bodies PRIVATE_BODIES.json --bodies-sha256 97448826a43adf84cdd0c0dfd93499c3242542186e3118284299ab76f6fd37e8 --export-inputs > PRIVATE_INPUTS.json
python semantic_retrieval_v3_e5.py --inputs PRIVATE_INPUTS.json --inputs-sha256 98a4f53e36e0e8be8dc949b05e41f1dd34650d0dd8fea75001203ed691bd5853 --model-dir LOCAL_MODEL_DIR --model-revision 614241f622f53c4eeff9890bdc4f31cfecc418b3 --weights-sha256 1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477 --out PRIVATE_VECTORS.json
python semantic_retrieval_v3.py --manifest semantic-retrieval-v2-pointers-20261205.json --manifest-sha256 78b32d1ca938c8d1b4ae539c9bee80fe9d635c95b2600d6237cc87c84fd2d8c6 --bodies PRIVATE_BODIES.json --bodies-sha256 97448826a43adf84cdd0c0dfd93499c3242542186e3118284299ab76f6fd37e8 --vectors PRIVATE_VECTORS.json --vectors-sha256 VERIFIED_VECTOR_DIGEST
```

## Next gate

Freeze a new repository/document-family-disjoint independent adjudicated cohort, with genuine unanswerable and multi-positive cases and a sufficiently large calibration split. Compare E5, existing Axiom retrieval, EmbeddingGemma and a stronger multilingual code-aware embedding + reranker on identical access and shortlist budgets. Compare local inference, context quality, and exact citation spans; qualify no model or new scope on this exposed replay. Keep the existing common checkpoint and #418 owner scope intact; this report is the V3 research continuation record.
