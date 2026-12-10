# Progress

Lives at pets/exa/internet-butler/ (the Exa pet's own line; not part of the pet package digest). Imported from SalesSquad/internet-butler at 582bcfc99efd (15 Nov 2026). Development now continues here; SalesSquad/internet-butler is history and the demo Mac copy.
Run: `npm ci && npm run dev:live` (needs local keys, see README). Tests: `npm test` (99 tests, 96 pass, 3 skipped at import).
Not imported: model weights, datasets, local indexes (git-ignored; copies in iCloud `Events/Junction-2026/`).
15 Nov 2026: listwise clause judge synced from internet-butler #1 (d0e71d7) and #2 (ce48cc0): `gpu/train_list.py`, `gpu/train_group.py --dump-scores`, `gemma/mlx_list*.py`, `gemma/mlx_lk_eval.py`, `gpu/verda/`, `bench/situations/listwise/` (protocol, policy selection, results: test 77.9 % vs B0 73.2 %, on-device 77.5 %). Adapters and run outputs: iCloud `Events/Junction-2026/Models/gemma4b-judge3-20261115`.
Next: public address for the butler page; Chibi app slot is SalesSquad/chibi PR 139.

## 3 December 2026 — V2 wave 2, execution integration

Owner lane: existing Butler V2 PR #407; resume exact head `23de902fce51e110b6c1848a70682e9c7b8f3d22`; base `4f487d9a242838c0e751f418ee360b3b0d35b8da`. Owned paths: `relay/public-research.mjs`, `relay/server.mjs`, `relay/research-tasks.mjs`, `test/researchTasks.test.mjs`, retrieval experiment under `bench/`, `docs/BUTLER-V2-WAVE2.md`, this progress file. Preserve #406 as experimental, existing council/Authority, no deployment, no external writes, no automatic provider spending, no private task inputs. Acceptance: focused restart/idempotency/revocation-equivalent admission, observation-integrity and scheduling tests; existing standalone suite/typecheck/build where dependencies are available; retrospective ranking experiment on actual checked-in labels. Record exact head and limits. Next task in progress; no result asserted yet.

Wave 2 implemented and tested at `dc52644141c2ff38124b3c3ede16b89b4bb5ed30`: 138/138 standalone tests, typecheck/build pass; 380-source replay and 1,927-row compiled runtime replay executed, no provider calls. See [Wave 2](docs/BUTLER-V2-WAVE2.md). Remaining production gates are stated there; no external-action activation.

## 3 December 2026 — V2 wave 3

Code `10c498dfe7d75488c6cca577b1d92d9d2c0cffee`: 146/146 standalone tests, focused 28/28, typecheck/build pass. Temporal applicability/response guards, complete captured-source bindings, authenticated bounded task discovery, and strict enrolled-warrant verification implemented. Actual keyless Exa search 3 results in 1032 ms; full research fails closed without reviewer (503). Live official publisher metadata remains unqualified. Root rerun at prior wave 2 head timed out (2375 pass, 2 fail, 2 cancelled, 10 skipped); Arduino and ESCO pass in isolation, ops progress still unresolved. See [Wave 3](docs/BUTLER-V2-WAVE3.md) for precise evidence and resume gates. No deployment, merge or external action.

## 3 December 2026 — V3 research missions and planning learning

Tested executable head `67cbfa34e25a540a5dbba440b3046fe2b3d6e149`. Bounded multilingual investigation client, exact observed source cover, opt-in parallel dual retrieval and real SQLite mission integration. 156/156 standalone tests, 10/10 focused, typecheck/build and root validate pass; Linux pinned Node 24.22.3 7/7 plus 1000 exhaustive cases. Synthetic policy training three seeds, 107485 exact Q parity; exact solver beats neural in distribution shift. Full artifact and resume notes in [Wave 4](docs/BUTLER-V3-WAVE4.md). No model promotion, deployment or new paid provider calls.

Previously unresolved operations qualification: isolated `node --test --test-concurrency=1 tests/ops-development-progress.test.mjs` at exact executable head `67cbfa34e25a540a5dbba440b3046fe2b3d6e149` passed 11/11, 0 failures or skips, wall 68.325 s, test duration 68161.949 ms, log SHA-256 `13e43c4c524bd607a12d021b845744216cfda48e9cc3df7680d44a86b70e2e25`. All three previously affected root test files have passed isolated reruns (Arduino/ESCO on earlier code, operations on this exact head); this is not a full monorepo pass.

## 3 December 2026 — Butler Intelligence, uncertainty and data programme

Portable advisory planner tested at `4c36e1243f8212479b58116687553bbc6ae717c1`; 7/7 focused tests, 1,000 exhaustive cases and 4,096 cross-language parity cases. Full synthetic curriculum 2,066,012 histories (1,169,642 train) with independent scenario splits; four initial neural runs and two fine-tune runs, exact planner strongest, mined model not promoted. Actual SNLI pilot 2,153 pairs, 51.16% best test accuracy, all models fail selective acceptance. Private evidence and 44-member research bundle pinned in [Intelligence programme](docs/BUTLER-INTELLIGENCE-20261203.md). Full new-head suite, real provider calibration, rights-admitted larger corpus and storage transfer remain pending. No new paid calls, merge or deployment.


4 Dec 2026 — Butler consolidation complete: all identified open Butler PRs merged, canonical tested product tree 6d17974db9b4de67a936b57d195814c9554d87a3. Read [docs/CHECKPOINT.md](docs/CHECKPOINT.md) for exact evidence, remaining gates and direct-main workflow. No production activation.

## 10 December 2026 — System Audit V3 protocol and persistence follow-up

Preserve canonical recursive runtime and coverage at `2f268471714e96abca62c5dcca4584a8ff4c2982`. Add offline GraphQL, protobuf/gRPC and MCP inventory/delta adapters and an actual loopback HTTP/SQLite fixture with separate CLI processes. Focused 38/38; eight unique fixture attempts, no replay attempts. See [System Audit](docs/SYSTEM-AUDIT.md) and [qualification](bench/receipts/system-audit-v3-protocol-20261210.json). No product relay, external providers, production deployment, model promotion or owned-engine runtime bridge qualified. #418 checkpoint untouched.

## 10 December 2026 — System Audit repository structure follow-up

Parent `b7dba0bda0a1b6b620b9b316b93a9d1b613d4458`. Added source-bound multi-file JS/TS inventory, exact-path dependency edges, missing-source frontier and existing audit delta reuse. Focused 42/42. Actual canonical research subtree: 15 metadata entries, nine exact source blobs parsed, 453 symbols, 16 syntactic dependencies. See [method](docs/SYSTEM-AUDIT.md) and [receipt](bench/receipts/system-audit-v3-repository-20261210.json). No semantic completeness, Rust parser, actual product relay, live providers or production qualification. #418 remains separate.
