# Internet Butler consolidation checkpoint — 2026-12-04

**Source consolidation complete.** All three identified open Butler PRs are merged. The standalone repository has zero open PRs; an open-Butler search in junction-pets returned zero. This is a source milestone, not a production release.

Canonical maintained source: [SalesSquad/junction-pets:main/pets/exa/internet-butler](https://github.com/SalesSquad/junction-pets/tree/main/pets/exa/internet-butler). Standalone SalesSquad/internet-butler is historical/demo source. No parallel product fork or new PR for routine owned changes. Follow [AGENTS.md](../AGENTS.md) for owner-authorized direct-main landing, expected-head checks and retained material-risk gates.

## Landed revisions

| Change | Main commit |
| --- | --- |
| Canonical ownership, main-first policy, initial checkpoint | 57beb75f585e7a337214a616cec8ffa96e219b00 |
| Junction #406 experimental Exa research | e72cd93af984405d761d5f05a8efc1f26d01ba58 |
| Standalone #4 seven-file canonical transfer; benchmark helper moved to bench/lib | 494930feb5b19c42dc7c2905c788577d557ba21d |
| Strict Exa type safety and question preflight fix | 266ee4afb64116e4b647bd93b84da18aa97beda1 |
| Junction #407 Butler V3 | 000fcfcbc2c0e5ef950f12f0996219758bc8eed8 |
| Standalone #4 historical source merge | e4557d8c6cfb1461249d8e1ce0b8bc18ca40e470 |
| Standalone redirect/ownership checkpoint | 13af318b46d7106d44b0af042da56d3843c8141d |

Historical standalone #1–#2 were synced to canonical #296; #3 is navigation. Canonical #302/#304 established the maintained location, #305 retained historical test configuration, #348 superseded #311. The latter is not a missing implementation.

## Qualified source

Tested combined commit `b57dc669911920fea944e75a9bc51bb11d59ffc9`, tree `6d17974db9b4de67a936b57d195814c9554d87a3`. GitHub readback proves the #407 merge has **the identical tree**. Checkpoint-only documentation follows the tested product tree.

| Gate | Actual result |
| --- | --- |
| Chat Linux pinned Node 24.22.3 relocated parity validation | 6 passed, 31 existing synthetic checks |
| Chat Linux pinned Node 24.22.3 exact stochastic planner | 7 passed incl. 1,000 exhaustive independent cases |
| Mac mini exact combined decision tests, Node 24.22.1 | 19 passed, no skips/failures |
| MacBook Pro Node 26.13.0 exact integrated Butler typecheck/build | both passed; 68 modules, nonfatal static/dynamic import warning |
| Butler npm test | 180 passed, 0 failed, 3 skipped (optional Kättely/libsodium unavailable) |
| Junction root validate | passed: 34 packages, 26 solutions, 204 authored evaluation cases |
| Junction root npm test | 2,436 + 23 passed = 2,459; 0 failed, 7 skipped, exit 0 |

Evidence SHA256:
- Linux catalog: 5d09f6475dcc32c3d37d5dd999684d72d00ecfbc1124071ff8eedd38416ac5a5
- Linux parity log: 6119b6e02d94a1464efb497321122b7dd4da340a84f4a926a6b662687854b1fa
- Linux planner log: 76dd97740267e186790fb181e490900326463ebc025460a6c10ae4e1a7d3767c
- Mini combined log: 32c9427a168e40e8fb110116ec7fc31cacc262ca701a72a4f84fc46fd775b2dd
- Butler typecheck log: a0860afbe2bd5b868a98652c4d574830110c2df4793e1f263be4a10fe2364bbd
- Butler test log: a2488df63502e90acf28ab0c603dd406f356b2fec8f66bf9f7c58b6cc1dd0c90
- Butler build log: 43f74900e38efecdc8a1ea3d85fc8c3063db6b359a0b40a2649f7047e45f66ae
- Root validate log: bd99d888ca98417725adb1b6bd0dc19e5ace22602cbd330aee371d7af30b6a17
- Root final test log: 7b9abc3e013c2061a71dd53dcfc19f31bd2e1dfdd7712372fb4c250e00a25b78

Earlier typecheck failed with six indexed-access errors in Exa Decisions; fixed with safe narrowing and strict input preflight plus regression tests. First root test: 2,429 pass, 3 failures (temp directory inside source, missing locked Eve dependencies), 7 skips; log c275a14f55ba1f834ad2f8a0bf2b837a84f2c1c54bf45bb734db9dd1130701a0. Final run used an external temp directory and separately installed exact public registry lock dependencies with scripts disabled. No assertions relaxed. No GitHub Actions, paid provider calls, activation, credentials or deployment. Local Chat had no private GitHub DNS route, so the exact full dependency closure used authorized Mac scratch; Linux focused tests used verified pinned binaries.

## Maintained source layout

- src/decide: one typed provider contract; search-scoped Exa experiment advisory only; compiler and typed programme.
- src/authority and src/lib/council.ts: existing consent, grant, and egress boundaries.
- src/research, relay: opt-in research, explicit bounded tasks, evidence state; default-off production paths.
- src/warrant, src/timetravel: dated evidence verification.
- src/memory, src/eval: retention and replay.
- gemma, gpu: local judge/training source; weights external.
- bench/lib/exaParity.mjs: benchmark-only public parity metric and validation helper (not a registered production provider).
- bench/results, bench/receipts: preserved historical source-bound evidence; do not bulk-move, delete or rewrite.
- test, scripts, docs: qualification, operation, and this single checkpoint.

Tested canonical subtree contained 430 tracked files; no tracked Python bytecode cache. Bench evidence dominates storage (~24.6 MB); preserve pinned history. New large generated outputs and private cassettes belong in existing approved private artifact stores referenced by digest.

## Resume — do not repeat consolidation

1. Recheck canonical main and this checkpoint, then inspect exact source owner and any new concurrent changes. Ordinary owned changes land directly on main per AGENTS.md.
2. Keep the existing Luna/Jev search route; do not promote Exa search-scoped experiment or any learned policy from the small repeated public probes or synthetic results. Use the already existing held-out comparison methodology, own encoder/local judge and strong matched baselines.
3. Qualification remaining: live positive CELLAR metadata/reviewer and authenticated enrolled receiver, durable production runtime, real provider calibration, full independent release/security acceptance. The source review covered changed authority, task lease, public research and warrant boundaries; it is not a complete independent production security certification. Preserve all live/default-off fences.
4. Reuse the V3 research planner, typed programme and existing MLX/listwise components; no duplicate agent runtime, no private data egress, no model or production promotion without actual gates.


## 5 December 2026 — Portfolio quality encoder canary

Source base `0d07cd68b7d86287a8d6a9fbc084a0a2b109e28e`; exact incumbent encoder blob `b0e705af5272bf2d0999b4487e501368ad73219a`. Replace clipped multi-gold NLL and conditional gradient with centered log-sum-exp and independent gold softmax; reject duplicate, negative, out-of-range and non-integer gold indices in pack. This affects experimental training/evaluation only; inference weights and existing routing/authority unchanged. Candidate encoder blob `25c71ea13600d6b3560ee84424a2cc8257aac664`, regression blob `8530160e373d14fbecbeb47c2380d0d60efd3674`, reproducible curriculum blob `d3a5bcc15f9dbe208c35a7e6e6b6690a73e16482`.

Actual isolated Linux: NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0; `python bench/test_typed_encoder_stability.py` 3/3 pass, incumbent red (six failed assertions). Extreme multi-gold loss 2000 rather than clipped 27.631; finite-difference and zero-sum gradient checks pass. No full monorepo or original data qualification.

`python bench/train_portfolio_quality.py --out /tmp/portfolio-quality-canary --workers 4 --trials 12 --epochs 4`: 12 freshly initialized instances of the actual existing 137,888-parameter architecture, four CPU processes, 720 updates, synthetic construction labels with disjoint field families and formats (960 train, 240 dev, 360 test). Selected seed 20261211 on dev NLL, test used afterward. Test accuracy uniform 33.33%, fitted lexical 33.33%, initial neural 33.89%, trained neural 38.33%; NLL 1.098614 → 1.084203. Weak selective accuracy 46.15% at default diagnostic threshold, coverage 28.89%; **not qualified, no promotion**. Saved and reloaded scores exactly equal. Existing trained weights not loaded in this session; no claimed improvement over the deployed or previous trained encoder. Original TimeLaw corpus absent. No external paid work or provider calls.

Experimental checkpoint SHA256 `2a672b0e96de55c4884dd82d07bf90aab9d6f6d823ae413ca089f0643bcb6af4`; local run receipt SHA256 `1c56479745cdf986fae013ecf28fe9cf4b9a1ccb96bf788f8cc59454cc0436d5`. Local sandbox outputs only, no durable private artifact store receipt. Default saved threshold 1.01, productionEligible false. Next: use admitted prior checkpoint and original grouped held-out families, actual evidence-binding hard negatives and a typed exact reference; retain negative results rather than optimize for model age. Frontier transfer pattern: pinned baseline, dev-only selection, untouched test, bounded evidence. No live model or deployment changes.

## 5 December 2026 — exact BM25 lexical baseline optimization

Base `bba5ee53b38247832299c36af26017847ef53999`; concurrent encoder canary preserved. Query-term counts and document frequencies now collected once; IDF cached per term, score accumulation and tie order retained. Existing retrieval/authority/model routes unchanged. Linux Chat Node 22.16.0 with experimental type stripping: focused ranking tests 3/3, 12 worker threads (4 CPU quota), 2,400 randomized exact score-map comparisons to original source, zero differences. Synthetic 5,924 documents x 100 tokens, three interleaved repetitions per query length; median speedups 2.85x, 2.80x, 2.14x, 2.91x, 3.28x for 1,4,12,30,80 terms respectively. First larger run timed out; no full monorepo or production performance claim. Tested source blob b17ebdcce57cd9b71342afdaf9021debd765baed, test blob 0b2ffddf117e2fcbf3aa793705dcc244ab8d5c60. No model weight update, external calls or live activation from this change. Keep lexical scores frozen for matched encoder evaluation; speedup is not a relevance gain.


## 5 December — revision-evidence learning and gold-boundary follow-up

Rebased onto concurrent main's stable loss / portfolio curriculum (do not duplicate or replace that work). Prior source blob `25c71ea13600d6b3560ee84424a2cc8257aac664`; candidate `918c7608b5beda603a1cc08d32135c68a6baf9bb`, tests `c6093efc1e76632637e282b394a79b39c99d72fa`, distinct revision-evidence experiment `8fd943e12da9364ff42c6439433388bafb21008b`. Gold option validation is now reused by pack, direct loss, and direct metrics; malformed labels cannot silently truncate or count twice. Existing centered log-sum-exp preserved. Focused Linux tests: baseline direct-boundary suite failed (8 assertion failures, 5 errors), candidate 3/3 direct boundary and 4/4 additional numerical tests. NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0. No full npm monorepo or original corpus qualification.

Twelve actual Linux OS processes (four CPU quota, one BLAS thread each) trained the existing v2 encoder architecture from random initialization on a distinct fictional revision/evidence status curriculum: fixed train 1,200, dev 240, held-out 400; disjoint fictional project families and templates, randomized option order, equal class counts. Seeds 301–312, 3 epochs, 57 updates per trial, dev-only epoch selection, report all seeds without selecting a test winner. Dataset digests: train `21753e421712f1136b62f38e95a463b9e832df3d50350ef33e6bf444e343a59b`, dev `7efd73c4eb5b04ee84192b01db388d78bbbcadd169f537437f25a36942567688`, test `9279d9653ab1119a4aa0adcd2aefef7fc82908c04be3ef87161392857499a8f7`. Exact candidate rerun (12 additional processes, PIDs 5310,5311,5312,5314,5316,5317,5321,5322,5324,5325,5327,5329) reproduced all 12 weight hashes from earlier training. Test mean accuracy: random initial 29.854%, fitted lexical 75%, trained neural 41.583% (range 27.75–67.25%), independent fixed-grammar parser 400/400. Same 400 test cases across seeds, not 4,800 independent items. Neural remains inferior; no model selected or promoted. Existing TimeLaw/ContractNLI models not changed or resumed. Model candidates and per-seed receipts are local experimental artifacts only; no durable store readback.

Reproduce from Butler subtree: `mkdir -p /approved/new-run; export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1; seq 301 312 | xargs -P12 -I{} python bench/train_revision_evidence.py --seed {} --out /approved/new-run`; `python -m unittest discover -s gpu -p test_gold_boundary.py -v`. The grammar oracle is for the frozen toy template, not a general document parser. Do not delegate exact SHA equality, observed test status, or merge authorization to probabilistic inference. Use deterministic typed source and receipt checks; train on separately admitted reviewed semantic tasks. No provider calls, runtime activation, external actions or authority changes.

## 2026-12-05 • Embedded copy fallback and encoder research

- Product commit `6f97f29969b05f7ca86e2d3e4e1947c7fe71f9f5`, tree `b11b3fd21bb687c0516a8420845c73dba7f882f0` (exact main at landing). Copy fallback preserves keyboard focus and the previous selection, including backwards selections, and removes its temporary field even on failure. Node 24.22.3: 3 baseline passes/4 failures, 7/7 candidate; strict focused TypeScript passed. Real isolated Chromium 143.0.7499.0: 3 baseline failures/3 candidate passes with a page stub for denied/throwing clipboard, no actual clipboard/provider traffic. No live browser deployment.
- Separate local CPU experiment on Butler source `511cd5692423f510ccca553a4e02dcaa3e7ebadb` and the existing 137,888-parameter research checkpoint (Git blob `7d13e16cf1dd313b55c5f7cb07ad693cb3c316b4`). Three warm-start and three scratch trials, three epochs each and 270 total updates. Synthetic splits: 960 training, 240 development, 360 legacy holdout, 480 independently authored hard-negative holdout (480/480 labels checked by a separate parser); selection by development NLL only.
- Fresh holdout top-1: checkpoint 33.3%, continued checkpoint 33.3%, scratch 38.3%, lexical 33.3%. Legacy holdout: checkpoint 33.3%, continued checkpoint 37.5%, scratch 36.7%. Warm NLL 1.3865 to 1.1151 on the fresh holdout, still worse than uniform (1.0986). Existing conservative policy accepted zero cases before and after. No production model or policy changes, retained weights, real repository training data or paid/provider runs. Keep the existing ranking route. Next qualification requires a provenance-checked holdout from approved real cases and exact boundary scoring.

## 5 December — exact shared lexical feature reuse

Base fee97e2f591e344abf016ab26d71bb0975cb6503; exact Git blob baseline 918c7608b5beda603a1cc08d32135c68a6baf9bb, candidate 7f76a84502f98d55b1430fb8a98cc28f87218206, new test 7718a24ee915f8a392eb288b975fc062377fa680. Reuse per-call lowercased source, tokens, unique/numeric tokens and bigrams across all options in pack and score_prepared. Public lexical API, features, model shapes, trained weights, authority and existing provider routing unchanged; no cross-call cache or new data retention.

Actual Chat Linux, NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0; local full original and candidate source bytes matched Git blobs. Focused Python unittest 8/8 (new lexical 2, existing gold 3, existing stability 3), existing test Git blobs c6093efc1e76632637e282b394a79b39c99d72fa and 8530160e373d14fbecbeb47c2380d0d60efd3674. Four distinct processes PIDs 1730–1733, seeds 401–404, one BLAS thread each: 6,685 exact feature comparisons and 400 groups with 2–32 options, Finnish/Unicode/digits/negation; exact packed features, forward scores and prepared inference parity against baseline. Eight real fits (four pairs of baseline/candidate), 72 optimizer updates, 192 fictional relation queries train, 64 dev, 96 held-out (same held-out cases across seeds); identical histories, all parameter arrays and test scores for each pair. Training from scratch, initial mean test accuracy 36.979%, trained 33.594%, no gain or promotion. Weight hashes for equality only; no durable model checkpoint or real-data/model resumption. This is not a new task-learning benchmark claim.

Isolated lexical phase benchmark: fixed synthetic source, 7 alternating paired repetitions each averaging 10 calls, source preparation included; 120/1200/3000 words and 2/8/32 options. Median speedups respectively 2.07/4.41/6.56x, 2.22/7.61/18.63x, 2.16/7.60/24.00x. At 1200 words and 32 options, 12.407 -> 0.666 ms. Only lexical work, not whole pack/inference/training/production latency. No paid calls, live data, model activation or root npm suite. Preserve concurrently landed training evidence and existing policy; next meaningful training remains provenance-checked real held-out cases and calibrated exact-source boundaries.


## 5 December 2026 — source-bound portfolio evidence continuation

Continue the **prior local experimental canary**, not the original TimeLaw checkpoint or a production model. Reuse Knowledge OS root projection blob `452fd101984cd479041f19eb3473021ec0b79f1e` ([source](https://github.com/SalesSquad/Taskupankki-Notes/blob/main/system/portfolio/source-projections/repository-quality-root-20261205.json)); the exact 60-row subset was reconstructed independently from the pinned projection through the GitHub connector, and matched local Git blob `99bc72e9bcf6689d84a70e1d7a49de946af01fb6` and input SHA256 `d62a8aeba61b7e212d2d7da809732f12a14e7478e2eaba62b63a7648fff1168e`. Six root-marker observations per repo, not evidence that tests passed or that a release is qualified. Generated balanced supported/contradicted/unobserved-revision questions; same labels and option order in both arms. Five train families (30 repos, 540 questions), two dev families (12 repos, 216), three test families (18 repos, 324); disjoint repo names and assigned family IDs, different source/question formats. Historical dated metadata, not current HEAD. Not a complete portfolio review or human-labeled dataset.

Exact source for final confirmation: `2cc18ecc485b821a3d5a8d0cf0c0dc40568ccb0e`, encoder blob `7f76a84502f98d55b1430fb8a98cc28f87218206`, experiment blob `41d8d4ba6fbe3ecc2b7cae1964ecb6d0b68c084e`, test blob `884986bdafab3fad338cff2d27897f1ab10df476`. Three focused unittest tests pass. Linux NumPy 2.3.5 / SciPy 1.17.0 / sklearn 1.8.0. Four sandbox CPU processes, six seeds per arm, six epochs each, 648 total updates per run. Prior experimental checkpoint SHA256 `2a672b0e96de55c4884dd82d07bf90aab9d6f6d823ae413ca089f0643bcb6af4`. No original TimeLaw weights fetched into sandbox (raw GitHub DNS unavailable). The library's pending-admission repair observations were not used. Original run, repeat with input digest guard, and repeat with latest concurrent lexical/gold-boundary changes produced identical two checkpoint hashes and complete receipt.

| Matched test (324 questions, 18 repos) | Initial | Continued | Test NLL after |
|---|---:|---:|---:|
| Unscoped raw evidence | 37.037% | 37.037% | 1.088452 |
| Exact repo/revision preselection | 29.938% | 68.210% | 0.481275 |

Selected by dev NLL separately per arm (seeds 20261208 and 20261206). Bound arm's diagnostic selective accuracy is only 52.315% at 66.667% coverage (uncalibrated); deterministic typed lookup defines the constructed labels and is 100% by construction, not an independent natural-language benchmark. The deterministic binding produces explicit missing observation text; this makes that class easier and does not establish neural reasoning parity. Neither arm promoted; saved threshold 1.01, productionEligible false. No production path changes, provider calls, spending or release. Local outputs only, no durable model artifact store receipt. Checkpoint SHA256 raw `87ef52da5bdc446e1db8d77de76a1fc4638b395b270c46cf4ce9e4b2771c2458`; bound `68cf1f629cd14d8d83180cf9b07352791402c240aee163ab771bf35fac3b10f2`; full receipt `839ee5388505d1b07c2b74fa8e37c28a1d0e8a4300a9b6f7d239e06ac18b1767`.

Reproduce from Butler subtree: `python bench/test_snapshot_evidence.py`; `python bench/train_snapshot_evidence.py --snapshot bench/snapshot-evidence-observations-20261205.tsv --initial /approved/prior-canary.json --out /approved/new-canary --workers 4 --epochs 6`. Preserve the exact lookup for exact metadata questions; next qualification needs admitted original encoder checkpoint, independently annotated semantic evidence spans and a new grouped holdout. Do not select or promote using this reused test. No full npm monorepo suite; experiment-only code.

## 5 December — encoder score-batch integrity

Preserves concurrent lexical reuse and synthetic entity identity correction. Exact incumbent source blob 7f76a84502f98d55b1430fb8a98cc28f87218206; candidate 503098787de4831b13d04fbd0612b45243b01e89; new regression 02e3bc83a5a5db0a695a33eccb2d258a78772aeb; differential harness a0b52e2a0a33510a262da5c8ab4384b87a73f3. Experimental loss and metrics reject malformed score shapes, nonfinite values, inconsistent offsets, empty batches, invalid calibration and unrepresentable losses. Integer logits no longer truncate gradients. Common-offset overflow fallback retains representable calibrated scores; existing threshold 1.01 abstain-all preserved. No production decision or release authority changes.

Actual Chat Linux: before concurrent lexical update, first three new tests failed against original source (17 failures, 4 errors); exact rebased candidate 12/12 focused tests (gold 3, lexical 2, score boundary 4, stability 3). Twelve OS processes, 1,200 randomized valid-batch comparisons; exact same losses, gradients, metrics. Four paired two-epoch fresh initializations of actual encoder (eight fits, 64 optimizer updates total; 240 train / 60 dev / 120 held-out fictional examples, separate object families and templates); identical per-pair histories, weight arrays and scores. Mean initial held-out accuracy 33.333%, trained 48.125%; same 120 items across seeds, no claim of generalization or improvement versus incumbent training algorithm. No retained model weights, real data or deployment; no full monorepo tests. Synthetic labels derived by construction; color assignment correlated with index, so only a numerical training regression, not a relevance benchmark. Exact re-run output SHA256 0e0551dd24e45bb71d483e091d6a484e1492181b803cfeef6f2d266fd76a28d5 (local receipt). Reproduce in isolated scratch: copy incumbent source (commit 5de644a7eb8f328676624056dbaa2caa3ff46354, gpu/typed_encoder.py) as gpu/baseline.py, candidate gpu/typed_encoder.py and bench/compare_score_boundary.py; python bench/compare_score_boundary.py. Keep research-only hold and use approved real grouped semantic evaluation before model promotion.


## 5 December 2026 — root-scope binding continuation (research only)

Recovered interrupted prior run from local scratch: 12 fits / 1,188 optimizer updates, 114/42/36 repos (2,052/756/648 constructed questions), pinned projection blob 452fd101984cd479041f19eb3473021ec0b79f1e. Prior raw warm/scratch accuracy 54.32%/64.20%; lexical 66.05% under fractional tie scoring, but 216 tied decisions; strict exact accuracy 49.38%. Original TimeLaw checkpoint 30.40%, 19 unsupported outcome claims. Prior results preserved in private archive.

New experiment `bench/train_root_scope_binding.py` (blob 3f6db1ac439c889cd7f455e99ef2e7a5f99f44a5) and tests (blob f63809da4da67acf6698bee57ea82dd803f8207f). Exact base 0db188afab4e94231212a7182ced7b87bc133dcd, encoder blob 79881214fb1c24b8fbad44df1aedb9c228e42c68 unchanged. Parse only the closed benchmark grammar, bind exact repository/revision and marker; do not read gold/class/field metadata for binding. Unsupported outcomes, unknown revision or unrecognized queries abstain in typed reference. Do not equate root marker presence with successful execution. Strict metrics count unique exact choices, ties, known recall, coverage and unsupported outcome claims separately; uniform ties receive zero strict credit (random guess expectation 1/3).

MacBook Pro, four OS workers, eight actual fits, 792 updates; original train 2,052, previous development families split into 396 dev / 360 cal, previously exposed test 648. Dev NLL selects each arm. Prior warm/scratch, strict lexical, original model and typed reference all compared. Both bound warm and bound scratch achieved 648/648 on this constructed test, 432/432 known markers and 216/216 unknown outcomes, zero unsupported outcome claims. Typed exact reference also 648/648 by construction; binding canonicalizes to a small fixed relation task, not independent general-language proof or a neural advantage. No fresh holdout or matched provider evidence, no calibrated production coverage; all saved thresholds 1.01, productionEligible false. 23/23 focused regression tests (new 5, checkpoint 6, stability 3, gold 3, lexical 2, score 4), log SHA256 9509e3769dc96694429d9d0a44f80a08b87f08df8c3ff0e9e308b58627c39a67. No full npm suite or production path changes.

Private [complete receipts](https://github.com/SalesSquad/work-archive/blob/57fca3c1a75dee26b78146b35d54fe271aa8acab/dot-recovery/2026-12-05/butler-root-scope-binding-0430.json); current receipt SHA256 d165c54d3a01ec35af1dc6444f32257f832584fd83bf147f1363262e87c5ab89. Checkpoints warm bff3f55f51b8fd5256671875aa64104c00d6d5659dc60ff304a890a21dd9c6ac; scratch d3301ee18df53e21219ff69fa11e20c952b31f614274745f9ad335efd2402120. Prior/current files copied and locally digest verified in existing private iCloud Models/butler-root-scope-binding-20261205-0430; independent cloud synchronization not verified. Reproduce in isolated environment with pinned inputs and previous receipt/checkpoints: `python bench/train_root_scope_binding.py --snapshot PATH --prior PATH --initial PATH --previous PRIOR_RUN_DIR --out NEW_DIR`; `python -m unittest discover -s bench -p test_root_scope_binding.py -v`. Next: freeze independently annotated actual source-span and ambiguous natural-language cases grouped by source family/time, compare exact typed reference and matched existing retrieval/semantic model; never promote on these exposed constructed labels. No paid calls, authority changes or deployment.

## 5 December — research qualification numeric integrity

Base `d733a6f85ad9f6b61a5c7261d1870adae41262c5`; exact prior gate blob c0c617e4a0ef405490f638254a8b06543595043e, candidate 6cf8680ffee1ea2c43bfcf021685323e5975f3ce, existing tests abb3be1eb51a27f856c7dd7e98c57c4a08a83366, new tests 7e37bcafe91b81e87884ba8b308267c177d363c2, differential harness 3060a22134c9e4d9ec8cc0b45cd84a35f2ad3e18. Reject bool/float zero counters, impossible paired accuracy deltas above one, and huge integer overflow in the research-only qualification/rollback path. No new release authority, deployment, permissions, model or acceptance thresholds. Independent signed source verification remains separate. Kind semantics unchanged.

Actual Chat Linux: old source 4 new tests, 8 assertion failures and 4 errors; candidate existing plus new unittest 8/8 pass. Twelve CPU processes (4 CPU quota), 12,000 valid-range randomized receipt comparisons identical and 12,000 single malformed-field mutations rejected; incumbent accepted 3,802 malformed receipts and raised 4,199 overflow errors. These are synthetic inputs to exact gate source, not a measured live approval or attack rate. Receipt SHA256 b8be01b26ca81a1a596b24f66e6628997ae9a8dfc27ff9db8778ac04bb119a57. Reproduce in scratch by copying old gate from the pinned base as baseline.py, current gate and gpu/test_qualification_boundary.py plus bench/compare_qualification.py into the same directory; python compare_qualification.py. No full root test or actual independent model qualification. No provider calls or model weight changes.


## 5 December 2026 — source-pinned local portfolio knowledge

The existing Knowledge OS registry owns membership and project routing; the capability-source projection owns dated path/blob declarations; reviewed capability observations are a separate historical evidence lane. Butler adds a local read-only adapter, not a second registry, provider, authorization, scheduler, or model. Stable GitHub repository ID and matching owner/name join the catalogs; reject duplicate IDs/paths, missing membership, invalid source pins and inconsistent archived/default-branch states. Missing optional byte counts in six catalog pointers are not guessed. Search uses the existing BM25 ranker, defaults to non-archived repositories and excludes candidate-only reviews unless explicitly requested. Return repository revision/tree and individual pointer/review revision/blob, separately; source ranking places relevant pointers ahead of generic ones and discloses truncated pointers. All results are advisory, historical, and not production qualification.

From the canonical Butler subtree, use local, owner-authorized copies of the three exact files from the same immutable Notes commit `cc00b7f1e53ef77665203e2c988666e56524d2a5` (do not copy raw registry into Git or an external provider):

| Local input | Notes path | Git blob |
|---|---|---|
| registry.json | system/portfolio/registries/projects.json | 0b010e59ab6c96ff41f4c388b2e1924f6f9c61e3 |
| catalog.json | system/portfolio/source-projections/github-capability-source-20261204.json | 29ee3d40a51dc57171f2a13a9aee151c820a6815 |
| reviews.json | system/portfolio/source-projections/repository-capability-review-20261205.json | c7235c280edf3a19d94bd1db0a2358adb8a334cd |

```sh
node --experimental-strip-types scripts/portfolio-knowledge.mjs \\
  --registry /approved/registry.json --registry-blob 0b010e59ab6c96ff41f4c388b2e1924f6f9c61e3 \\
  --catalog /approved/catalog.json --catalog-blob 29ee3d40a51dc57171f2a13a9aee151c820a6815 \\
  --reviews /approved/reviews.json --reviews-blob c7235c280edf3a19d94bd1db0a2358adb8a334cd \\
  --query 'parametric GLB export' --limit 8
```

Use `--repo SalesSquad/loom` for exact lookup, `--project ID` to scope, `--archived` to include archived history and `--candidates` to explicitly include labeled candidate reviews. These controls are not access grants; the caller must already be authorized for all supplied files. Refresh by reading the actual owner projection and supplying the new exact blob pins; do not silently substitute a mismatched snapshot. The CLI has no network access, no persisted derived index, and reads each bounded input once. Verify the current owning Git revision and actual test receipt before reuse or a readiness claim. Programmatic consumers can import buildPortfolio/searchPortfolio from src/memory/portfolio.mjs with the existing lexicalRank. No live relay/UI/default hook changed.

Evidence: connector-executed builder joined all 192 identities (117 projects in registry, 115 distinct mapped projects, 13 archived repositories, 756 source pointers, 215 declared IDs, 13 reviews); 192 exact repo lookups. Exact source on MacBook Pro Node 24.22.2: 5/5 focused tests, no failures/skips; focused log SHA256 58bcbe83d8c90b88cc0a3c33350591d776c08736122d0a0e45a84a768daac8e3. Actual pinned data replay 1,141 checks: 192 identity lookups, 192 archive/candidate-default checks, 756 revision/blob pointer checks and one no-match query. Five authored source-derived queries ranked game-engine, bim-register, AuroraHome, factory, and juuri first (candidate lane explicitly enabled for replay). Wrong blob refused; CLI exact LOOM lookup verified. Not an independent relevance benchmark, not live Knowledge OS ingestion, not encoder training or model activation. Source blobs 7c7c4e7b1c9186a5dee4c774dc1b6dc5a5118508 (adapter), 64bad5e79fb85922bd5f22f52766289a0ae514eb (CLI), 33ffdc3b492df3542920e414820e963a693f3b01 (tests); incumbent BM25 b17ebdcce57cd9b71342afdaf9021debd765baed. No full root npm suite, network, external calls or production deployment. Next: existing Nexus/Knowledge OS owner live projection adapter and independent Finnish/English held-out routing cases; only train/re-rank against independently reviewed judgments, keep exact identity and source checks deterministic.

## 5 December — annotated ContractNLI span-pair diagnostic

Reuse the actual ContractNLI-transfer checkpoint and pinned CC BY 4.0 archive from the existing programme. No new provider, decision authority or deployed model. Exact evaluated source revision 6568c7e6c8db837d94becc6e72f028c68719453a; encoder blob 79881214fb1c24b8fbad44df1aedb9c228e42c68; script blob c1d37f4cc56fdb799e8886fd4ff6e9f560ba1f8e; receipt blob 3f3b9a085e8603cde6e3c2e93fe5cdea16c1b6a9, SHA256 bf5cdb867bdd2b6a6b586eed707cf297ad0f8eeb9d58cd18a7f069db21790662. Read-only existing archive and checkpoint verified, exact source copied to isolated native scratch; no Chat Linux access to the archive. MacBook Pro four OS processes, two scratch and two warm starts, 200 optimizer updates. Actual 1,600 training pairs, 233 development pairs, 225 diagnostic calibration pairs across 23 document clusters; 423/23/23 source documents. Test split was not opened. Previously exposed dev/cal documents are not an independent new test. Unmarked negative spans are not exhaustive irrelevance labels; deliberately use the strongest lexical unmarked negative, so TF-IDF is a hard-negative comparator, not a representative retrieval benchmark. Existing per-hypothesis trained retriever is the strong comparator.

| Diagnostic pair accuracy | Result |
| --- | ---: |
| TF-IDF | 16.89% |
| Incumbent ContractNLI encoder | 43.56% |
| Scratch trained encoder | 84.44% |
| Warm continued encoder | 84.44% |
| Existing learned retriever | 94.67% |

Group-weighted warm minus learned retriever delta -8.10 pp, grouped bootstrap 95% interval [-13.97, -2.48] pp, 23 groups. No candidate promotion. Actual save/reload score equality, both saved checkpoints reread and SHA256 verified: scratch a733cc27012b4e9ce0b7cc5bdc1c3b8e3bbe6a7b56cf8a52b0936fb595de9ea2; warm be2f6b027160a1132dba9596a973f148a28ed236f2ef6c300d08925aad42b86d. Existing iCloud Models folder `Events/Junction-2026/Models/butler-span-pair-diagnostic-20261205/` contains the exact script, receipt and both research-only checkpoints. No production provider calls or changes. Script and receipt retained in bench/; no raw document text or model bytes committed. Reproduce in new approved scratch/output with `python bench/train_span_pair_diagnostic.py --archive VERIFIED_CONTRACT_NLI_ZIP --initial VERIFIED_CONTRACTNLI_TRANSFER_JSON --out NEW_DIR` at pinned evaluated source plus this script. Next: use a genuinely untouched source-family/hypothesis holdout and compare full span ranking against existing learned retriever; preserve negative comparison and refusal policy. No full root test; experiment-only addition.


## 5 December 2026 — semantic ensemble and grouped selective qualification

Research-only continuation on evaluated base 6568c7e6c8db837d94becc6e72f028c68719453a; landing base 3df2eb9d6602fbaed7ec2f9579be29c5586255b3 preserves separately landed span-pair research. Encoder blob 79881214fb1c24b8fbad44df1aedb9c228e42c68 unchanged. New trainer blob 7f35bf0d60525ca1ed42f8a8b43144275fccca7d and test blob df00256b478e4f7fe24cede399150db6a1e7a4eb. Verified original ContractNLI archive e03fc77bbf8b53e2976a250e81d8a294bc3d5e5fb014521e477dee9340d6287b and original transfer checkpoint a34f1fd47b0032af3e09902e7a2cf7d91f3dcc26ee2074bd59aad7a5b2285dba. Existing grouped near-duplicate screening and out-of-fold evidence retrieval reused; disjoint clusters train/dev/cal/test 321/23/23/83, examples 7,191/391/391/1,462. Known 17 hypotheses, previously exposed test. Four actual warm fits, 128 optimizer updates, four MacBook Pro CPU workers. Train-only word/character hypothesis-specific sparse models and prior global sparse baseline; dev NLL selects blend (75% hypothesis-specific + 25% warm, T=1). Configs use distinct seeds; no causal isolation of learning rate vs hard fraction.

| Diagnostic test | Accuracy |
|---|---:|
| Original transfer | 75.17% |
| Warm continuation | 76.20% |
| Global sparse | 70.25% |
| Hypothesis-specific sparse | 80.10% |
| Ensemble | 80.85% |

Ensemble vs original +5.68 pp, paired source-cluster bootstrap 95% +3.66 to +7.61 pp, descriptive on reused test. Unknown recall 76.65%, false unknown 10.73%, NLL .48010. No 95% or Frontier parity claim. Calibration grid uses any accepted error per cluster, Bonferroni-adjusted one-sided bounds, >=70% total coverage and <=5% cluster risk. No threshold passes; threshold 1.01, zero authorized coverage. At .90 diagnostic threshold: 93 accepted/391, one wrong across 19 accepted clusters; upper cluster risk 32.68%. Only 23 calibration clusters, too small even if all correct. Fixed preselected threshold needs at least 59 independent zero-error clusters, nine-threshold adjusted gate at least 102. Coverage and unknown handling remain separate release concerns.

28/28 focused regression tests passed (5 new + 23 previous), log SHA256 0c1c9f406bc15e7a3054ed32eeea7d2546a8de11a1e639185ab68b0bd4b87610. Full receipts [private archive](https://github.com/SalesSquad/work-archive/blob/2eea0db32d93f0fd65f9b39e8a847ad3467b5f6d/dot-recovery/2026-12-05/butler-semantic-ensemble-0437.json), receipt SHA256 f5d51d67d4dd4c09524475689d91835d80872931d060e57b7be43f4618ffcdfa, warm checkpoint aec6f114f3d85bf77f963661617b1251f886da9711f531e2658b28acdf130323. Ten files locally digest verified in private iCloud Models/butler-semantic-ensemble-20261205-0437; cloud sync unverified. Sparse estimators not exported: reproducible training diagnostic, not deployable ensemble. Reproduce `python bench/train_semantic_ensemble.py --archive VERIFIED_ZIP --initial VERIFIED_TRANSFER --out NEW_DIR`; `python -m unittest discover -s bench -p test_semantic_ensemble.py -v`. Next: independent newly annotated source families, held-out hypotheses, source-span accuracy, disagreement-guided retrieval and matched stronger-model escalation, export exact safe estimator format only after evidence. No paid calls, runtime/provider changes, full npm test or model promotion.
