# Owned Decisions v2 — executed research, not production admission

Date: 2026-12-04. Canonical project: SalesSquad/junction-pets, pets/exa/internet-butler.
This wave preserves PRs #406/#407 and existing deterministic warrants, Council, authority and provider routing.
Claude Code independent review: docs/CLAUDE-DECISIONS-REVIEW-20261204.md. Advisory only; no private documents or weights sent.

## Source and artifacts

| Artifact | SHA-256 |
| --- | --- |
| bench/models/typed-encoder-v2.json | 2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f |
| bench/models/contractnli-scratch.json | f4e8d139bffe4ed9a19ed4079328388c5131d6f21c25eeb73d8bac82c5c77591 |
| bench/models/contractnli-transfer.json | a34f1fd47b0032af3e09902e7a2cf7d91f3dcc26ee2074bd59aad7a5b2285dba |
| bench/models/contractnli-retriever/manifest.json | fc836fddf17fb51d7c82e1e6acf65efa5ac28cc9f8a0647b5c3ad7872d032e88 |

Retriever stores eight bounded base64 chunks of a gzip-compressed JSON tensor manifest. No pickle. All files are digest checked.
Original TimeLaw situations.parquet SHA-256 96a993b3b83a4a41e7bf7a75000f684624e7e6ef80c8522b54f5450083f9fa6f (26,370 rows). Original iCloud archive restored by read-only access. Construction labels only; train clean 10,500, separate dev 340/cal 831/test 2,190 after shared-clause exclusion. Multitask authored fictional training adds 3,000 rows, 450 per evaluation split. No Jev/Luna output used as a training target.
ContractNLI (Koreeda & Manning, Findings EMNLP 2021, https://aclanthology.org/2021.findings-emnlp.164/), original publisher archive https://stanfordnlp.github.io/contract-nli/resources/contract-nli.zip, CC BY 4.0 with upstream TERMS; pinned Git blob 757fd1dafd29a997fba00c60c6d40b2930a36159, archive SHA-256 e03fc77bbf8b53e2976a250e81d8a294bc3d5e5fb014521e477dee9340d6287b. Derived model artifacts are modified from training on that dataset, not republished source documents. Retain attribution and respect original license/terms. No raw contract corpus is committed. License and TERMS byte digests in receipt.

## Executed evidence

* Shared chunk attention: trained 13,500 rows, 422 updates, validation NLL checkpoint selection. On 2,190 held-out TimeLaw cases 49.59% vs lexical 50.86%; authored yes/no 82.67% vs 40%; choice 35.33% vs 26.67%; score 31.33% vs 23.67%. All selective gates fail (coverage 0).
* ContractNLI: original document splits, cross-split near duplicates removed (char 4-gram cosine >= .90, 15 dev and 37 test docs removed); train 7,191, dev 391, calibration 391, test 1,462 on 86 docs/83 clusters. Fixed 17 known hypotheses. Three-fold train-only span retriever OOF features, full retriever fitted on train only; no gold span selection at inference. Test any gold span 98.77% of 811 annotated-evidence cases, mean span recall 91.27%.
* Test accuracy: question prior 65.94%, sparse char TF-IDF 70.25%, own scratch 74.90%, own transfer 75.17%. Transfer vs sparse +4.92 pp, source-cluster bootstrap 95% [+2.60,+7.49]. Brier convention half sum squared errors 0.16988, top-label ECE 0.02622, balanced accuracy 73.35%. Unknown recall 70.97%, false unknown 14.55%; independent acceptance threshold fails. No live Jev comparison on these identical cases; not parity.
* Exported retriever + model replay: all 1,462/1,462 selected-span lists identical; same accuracy 75.17%. Full document HTTP inference on one actual public contract, all 17 queries, all candidate offsets independently hash verified. These offsets are candidates, not a proof of semantic entailment.
* Actual own model CPU batch test (20 repeats per size): 100 mixed yesno/choice/score, 366 option scores, one source encoding, p50 9.40 ms, p95 9.57 ms, sequential p50 30.93 ms, 3.29x; max probability difference 6.87e-8. Repeated short fixture, not open-world latency.
* 128/128 existing Butler tests, TypeScript and build pass on code 6c8c52669d2c6dd60158a99e9529ed634c638d00; four new Python qualification tests pass; ten actual local HTTP checks pass on 3e1aeced49262cf058c3ed3c37873861aec47ed7. HTTP server is stopped after smoke. No external model inference/paid search during this wave.

Receipts: bench/receipts/typed-encoder-v2-20261204.json, contractnli-receipt.json, contractnli-retriever-replay.json, typed-shadow-batch-20261204.json, typed-shadow-http-20261204.json.

## Reproduce

Use a verified local Python environment with numpy, scipy, sklearn, pyarrow; existing source package scripts. No network fetch by trainer. Use the existing authorized archive path, not private personal data.
- python bench/train_typed_encoder.py --parquet PATH_TO_VERIFIED_TIMELAW --out NEW_DIR --epochs 2
- python bench/train_contractnli.py --archive VERIFIED_CONTRACT_NLI_ZIP --initial bench/models/typed-encoder-v2.json --out NEW_DIR --epochs 3
- python bench/export_contractnli_retriever.py --archive VERIFIED_CONTRACT_NLI_ZIP --model bench/models/contractnli-transfer.json --out NEW_DIR
- python bench/eval_typed_shadow.py --model bench/models/typed-encoder-v2.json --sha256 2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f --out NEW_RECEIPT
- python bench/smoke_typed_shadow_http.py --archive VERIFIED_CONTRACT_NLI_ZIP --out NEW_RECEIPT
- python -m unittest discover -s gpu -p test_decision_qualification.py
- npm test; npm run typecheck; npm run build (use owner-pinned toolchain where required).

Local shadow server requires BUTLER_SHADOW_TOKEN (32+ random characters, process scoped), --encoder and --encoder-sha256. Optional contract path requires all four model/retriever path+digest flags. It binds 127.0.0.1, does not persist requests and never enables production. TS client localShadow.ts verifies exact response digest, pinned model identities, probability mass and all-refused authority response. Generic shadow API accepts 1–100 questions, yes/no, categorical and score (explicit unknown); scores are diagnostic, ordinal median/cumulative-link learning and image Box unsupported. Contract route uses only known 17 hypotheses and caller-supplied exact span ranges; new-document segmentation and unseen hypothesis generality not qualified.
Gemma verbalizer: offline local manifest-bound adapter implemented, no remote weights download, cold option-logit scoring and guarded cache implementation. Not run against real Gemma. Previous 52 MiB E2B LoRA metadata present in iCloud; Pro read failed Resource deadlock avoided, Mini returned SHA-256 of empty input rather than expected 1cf645fc79f9f0d5ec0ceecb57c69b4fb3a4d1fd7221d240fec18a93e049c282 from ML Model Library. Exact historical E2B base revision unverified; available Mini mlx_lm 0.29.1 lacks gemma4 model. Public HF base repo metadata available, not same as historical pairing. No large Mac downloads under storage constraints, no new GPU rental. Do not treat metadata placeholders as restored weights. Require verified base files and compatible runtime before measuring real cache parity or fresh LoRA training.

## Qualification boundary

All current candidate answers are deliberately refused; only raw diagnostic scores exposed. No production provider switch, legal allowlist or permission changes. Gate module is an advisory checker of independently authenticated evidence, never authority itself. Require independent human gold / source family holdout, classwise calibration, >=70% coverage and <=5% cluster-level selective-risk upper bound, non-inferiority vs Jev lower paired 95% CI >= -3 points, baseline improvement, unknown recall >=80%, false unknown <=10%, per-slice gates, no citation/privacy violations. Separate independent qualification and release authorization required. Real Gemma run, generalized unseen question/hypothesis suite, multilingual source inference, injection security, and same-corpus authorized Jev comparison remain outstanding. Historical Gemma clause 88.8% and Jev 93.9% are from a different synthetic dataset and cannot be compared to 75.17% ContractNLI.
