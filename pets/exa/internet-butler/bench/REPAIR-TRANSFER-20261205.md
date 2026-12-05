# Repair-span transfer diagnostic — 5 December 2026

Research only, extending the existing repair-span diagnostic and reviewed repair adapter. No new trainer architecture, production activation or data admission.

Prior weak-label packet SHA256 `aaf123c8148655cb3e6faba1ab96a5a1fd4a558f34f0782fb9d4b0aeaf378f55`; previous experimental checkpoint `62d843a842997dc8e2f8a3e62b4d564245c8c19e010cf2eda0ba6dff6e9d153e`. Move the three previously exposed test families into training, preserve the original dev/cal partition, freeze 12 new PR source families with 24 exact passages and 48 correlated bilingual questions. All 24 passage offsets/lengths and UTF-16 checksums matched the authorized GitHub readback at the manifest's exact observed heads. SHA256 pins in the manifest computed from the copied excerpts; reconstruction used padded private fixture bodies and matched the full packet byte-for-byte, not a second full-body API reconstruction. 11/3/2/12 families, 44/12/8/48 rows (train/dev/cal/test). The new test is repository-disjoint from all 16 prior source families, but some PRs were previously inspected by agents. Labels are assistant-authored judgments of historical author text, **not independent human gold**, fact verification, or approved training data. Two known passages per question; no full retrieval, unknown or conflict evaluation. No raw PR text committed.

Actual Chat Linux CPython 3.13.5, NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0, four effective CPU quota, 12 actual processes, six warm and six scratch trials, seeds 7400–7405, 16 epochs, 576 optimizer updates per run. Dev-only selection of model and blend, fixed grid before test. Selected warm 7402 and scratch 7403. Strict accuracy counts ties incorrect.

| New test scorer | Correct / 48 | EN / 24 | FI / 24 | NLL |
| --- | ---: | ---: | ---: | ---: |
| Char TF-IDF | 36 | 21 | 15 | .666403 |
| Word TF-IDF | 14 | 14 | 0 | .678014 |
| Train-fitted lexical + sparse features | 35 | 18 | 17 | .590829 |
| Prior experimental encoder | 31 | 13 | 18 | .642181 |
| Warm encoder | 31 | 14 | 17 | .593689 |
| Scratch encoder | 27 | 14 | 13 | .630059 |
| Dev-selected blend (75% warm, T=.5) | 31 | 14 | 17 | .600554 |

Warm vs char family macro delta -10.42 percentage points; descriptive grouped bootstrap 95% [-35.42,+12.50] pp, 12 groups, not independent inference. Char remains strongest on strict accuracy; don't tune on this newly exposed test. Warm reduced NLL but did not improve strict accuracy vs prior. Candidate-only weights remain disabled, threshold 1.01, trainingAdmitted false, productionEligible false. Initial full fit completed but report generation failed because packed rows omit id; report corrected to use separate provenance, reran identical fit and both checkpoint hashes matched the initial attempt. Added focused regression for this bug. 13/13 tests passed (10 existing +3 new), log SHA256 `39ee260e33bb291736fedfca0f8c0663546ef74cd49258a9406bb8142edcb914`. Exact save/load score equality. No full root npm suite, paid call, live provider, deploy, automatic repair loop activation or model promotion.

## Exact reproducibility pins

Evaluated revision `9e59e7625c053d97c77323d1c209d3e202b66429`. Landing parent `aebf41ea08b9c74ad8fa8fbfe1202a00b323a8a8` has unchanged encoder, reviewed adapter, previous trainer and reconstruction blobs: `bccd40a5f53658076e9aecfdad8da89f935fa8f3`, `1a46684a9b55a519c260152df46badb8e45aa64d`, `30370166e4a89313ff316c8edf398f3f9702d04a`, `f62ec0eda8543230eca7d8ea25d136290d7510ac`. New train, preparation, tests, pointer blobs respectively `9d5f5b1aad2264a173141d98676a8d4d689de37c`, `ca104629ec29fcda4f208a47b22551c7ed458fd1`, `7841b3ee4d801acb333d81b8e527c05b7ec6206a`, `6818a05552902ff5efd9f14b165f7636e9c64586`.

- Combined packet SHA256 `b03bdb6a04624e9c155cb824609eb9b343c9c2d663a130de549af64cab89ec11`.
- Pointer JSONL SHA256 `3394b35aebcf43753fd3db620560e6460eee098a13c6e4d54e05a1365c6b0852`.
- Full local receipt SHA256 `91ab2a7e8dc340f76d0e3f9bdc361d9b7b252470557b774e2ef5fdc97e36de85`.
- Warm checkpoint SHA256 `1f5a776d3b112d56d90e60fee092ca89c45c8bee47112b02aad4a194ce2d2cca`.
- Scratch checkpoint SHA256 `27be0aafbb78f4c7315cd392d9265359bc686a185f352cf1fdc99936efe72f4b`.

Full model files and receipt remain local research scratch, no approved durable artifact-store readback. Reproduce in the existing bench directory with authorized private original PR-body snapshots and pinned prior packet/model:

```sh
python prepare_repair_transfer.py --prior PRIOR_PACKET.json --prior-sha256 aaf123c8148655cb3e6faba1ab96a5a1fd4a558f34f0782fb9d4b0aeaf378f55 --pointers repair-transfer-test-pointers-20261205.jsonl --bodies PRIVATE_NEW_BODIES.json --out NEW_PACKET.json
python train_repair_transfer.py --packet NEW_PACKET.json --sha256 b03bdb6a04624e9c155cb824609eb9b343c9c2d663a130de549af64cab89ec11 --initial PRIOR_MODEL.json --initial-sha256 62d843a842997dc8e2f8a3e62b4d564245c8c19e010cf2eda0ba6dff6e9d153e --out NEW_DIR
python -m unittest -v test_repair_span_diagnostic.py test_reviewed_repair_rows.py test_repair_transfer.py
```

Next: existing Data Hub independent adjudication, genuinely new source families and hard negatives/unknowns, actual multilingual retrieval and matched reranking against strongest sparse baseline, calibrated selective risk, V4 qualification. Keep incumbent production path unchanged. Separate ContractNLI retrieval-transfer #418 remains its original owner's lane. No new scheduler or queue.
