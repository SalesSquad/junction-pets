# Butler Intelligence — evidence and uncertainty programme, 3 December 2026

Continuation of existing PR #407; source base 1b52a8f731c7b7093e79fe9d57de3a04480230d2. Tested portable planner code commit 4c36e1243f8212479b58116687553bbc6ae717c1. No production activation, new authority, separate task registry, new infrastructure, new paid inference calls or external writes.

## Implementation plan (eight complementary lanes)

The 3.9-million-example target is a capacity goal, not permission to inflate counts or train evaluation labels. Reuse the current V3 task/evidence engine, existing Data Hub intake and Knowledge OS. Every source requires rights, provenance, immutable snapshot or recorded access limitations, grouped splits, usable format and independent evaluation. Keep legal decisions, permissions and external reconciliation deterministic; model outputs advise, never authorize.

| Lane | Original goal | Reuse/acquisition and gate | Current execution |
|---|---:|---|---|
| Evidence intelligence | 500,000 | Human-annotated NLI; source-linked ContractNLI CC BY 4.0 with annotated spans; original compiled Butler comparisons eval-only. Compare lexical, hypothesis-only, pretrained semantic and independent typed judges. Separate source documents and domain holdouts. | SNLI actual sampled pilot 2,153 admitted pairs; no promotion. |
| Research trajectories | 250,000 | V3 mission and task state; real authorized read-only trajectories; missing/contradictory evidence coverage. Do not use proprietary provider-output labels absent separate admission. | Uncertainty-aware planner implemented; live read trajectory qualification pending. |
| Temporal | 200,000 | TimeLaw, V3 fictional bitemporal tables, official dated sources. Separate event, publication, effective and knowledge dates; article-level exceptions. | Existing guards reused; positive real metadata qualification pending. |
| Action | 500,000 | Butler/Chibi durable task transitions, exact budgets, revoked permissions and uncertain effects. | Bounded read planning; no real receiver execution authority. |
| Adversarial | 200,000 | Existing source/injection/tamper cases and security tables; held-out attack families; false-accept and false-quarantine controls. | Existing deterministic gates retained; no new live adversarial benchmark in this wave. |
| Multilingual retrieval | 1,000,000 | EN/FI/DE mission compiler, MIRACL human retrieval judgments; underlying Wikipedia corpus licensing separately. | MIRACL viewer unavailable; not trained. |
| Outcome learning | 250,000 | Existing task receipts and verified effects, not usefulness votes as truth. Real data needs owner-approved purpose and privacy boundary. | Actual real-world outcome corpus pending. |
| Computational planning | 1,000,000 | Exact stochastic dynamic programming and permutation-equivariant action-value learning. | Full 2,066,012 feasible synthetic histories, with 1,169,642 train-only rows; exact solver and neural comparisons executed. |

## Stochastic planner implementation

`src/research/stochasticPlanner.mjs`: bounded exact memoized finite-horizon planning with up to 8 distinct hypothetical read tools and 8 evidence facets, two resource budgets, explicit uncertain success outcomes, separate verification cost and probability, and an abstain/hold option. Input masks and probabilities are caller-supplied planning assumptions; they are not facts or calibrated live provider success statistics. Recommendation cannot execute any tool or grant permission. The existing public research, durable task and Council routes are unchanged. `scripts/plan-research.mjs --input=assumptions.json` is an offline-only client. It produces recommendation, option utilities and modeled resource costs with `assumptionsOnly:true`, `executionAuthorized:false`, `evidenceVerified:false`.

Exact Linux-tested Git blobs (all verified by GitHub readback): planner `3e7d9a00902e156813ee7e2ce68a737e285c967e`; CLI `dcc6a5b4148d1b965f9358bc854538bd3b0fd2b4`; tests `8d220a042a414deb281c21b3bba4a36f50561f1d`. Owner catalog SHA-256 `5d09f6475dcc32c3d37d5dd999684d72d00ecfbc1124071ff8eedd38416ac5a5`; only pinned Node 24.22.3 restored and used. Seven tests passed, including 1,000 separate exhaustive finite-tree cases. Cross-language parity: 4,096 held-out/shift scenario root values, max absolute error 1.055290506091211e-7, 255.82 ms total on observed executor, max 375 memo states; not a provider latency benchmark. No full new-head standalone or monorepo verdict claimed.

## Actual synthetic training and evaluation

Original V3 archive SHA-256 `2d1da9452887389af4b91a55f105e5b4ce07dd2912b7ace1f37cc6bcec5d061d` and all 1,550 manifest entries verified. New simulator independent of that earlier generator; assumes six known hypothetical coverage masks, independent Bernoulli tool outcomes, integer token/time budgets, verification step and utility equal to expected success minus 0.015 times modeled spent resource units. It is not a real-world provider probability model.

Initial 13,312 scenarios, 1,808,950 feasible counterfactual histories; 316,664 training-state sample, 39,572 dev-state sample. Two dense and two DeepSets/equivariant training runs, eight epochs, CPU PyTorch. Selected dense 19,592 parameters and equivariant 20,643 parameters by dev regret. Mean dev oracle regret 0.00867344 vs 0.00132269 (84.75% reduction); dev zero-regret fraction .91845 vs .97951; many histories have no profitable action, so this is not task accuracy. Independent 128 recursive oracle checks, max root-value difference 8.13e-8. Equivariance test max error 1.19e-7.

| Policy | Held-out successes /65536 | Mean utility | Shift successes /65536 | Mean shift utility |
|---|---:|---:|---:|---:|
| Greedy | 21431 | .154801 | 5686 | -.093082 |
| Reserve greedy | 22561 | .204513 | 5792 | -.043596 |
| Certainty optimizer | 24146 | .260473 | 6321 | .026877 |
| Dense neural | 22173 | .219642 | 5103 | .016719 |
| Equivariant neural | 24540 | .258362 | 5194 | .033065 |
| Exact stochastic | 26025 | .283509 | 5866 | .046662 |

32 matched outcome replicates per scenario; 2,048 scenarios in each held-out split. Utility, not raw success alone, is optimized. Shift certainty optimizer has more successes but higher modeled cost. No invalid actions across these runs. Paired scenario-cluster bootstrap 95% exact-minus-equivariant mean utility: [.022519,.027806] holdout; [.012018,.015264] shift. No live costs or accuracy claims.

### Full history release and training-only hard-example mining

Materialized 15,360 scenarios / 2,066,012 feasible histories in NumPy NPZ, with explicit legal masks and exact Q targets:
- train 1,169,642 histories / 8,192 scenarios
- dev 137,190 / 1,024
- original held-out 292,180 / 2,048 and shift 209,938 / 2,048
- fresh final held-out 151,192 / 1,024 and final shift 105,870 / 1,024
Zero exact scenario-byte overlap across partitions; no duplicate scenario/history indices; all arrays finite, full readback with allow_pickle=False and independent feature/target mask parity. Siblings are correlated counterfactual histories, not independent families or customers. Original sampled-state arrays overlap full histories and must not be added as independent rows. Original 17-table Parquet/Zarr external standard-reader admission remains pending.

Mined 29,408 nonzero-regret training cases, built balanced 129,487-state subset with matched random-size comparator; five fine-tune epochs each, selection by dev root regret plus 0.5 positive-utility regret. The 2,048 new final test scenarios used separate seeds 20261230 and 20261231, no training or selection. Evaluated entire fixed policy by exact expected-value recurrence, not sampled rollouts. Exact policy dominates each scenario under the same modeled objective.

| Policy | Fresh expected utility | Fresh shift expected utility |
|---|---:|---:|
| Certainty | .250178 | .027295 |
| Incumbent equivariant | .248382 | .029959 |
| Matched random fine-tune | .246333 | .028154 |
| Mined fine-tune | .248916 | .028711 |
| Exact stochastic | .276988 | .045736 |

Negative finding: hard mining slightly improves normal utility but degrades shifted utility; do not promote either fine-tune. Stronger exact solution remains the default research recommendation, not an unattended execution policy. Four selected synthetic weight archives exported as safetensors, bit-exact roundtrip against NPZ. Initial training/rollout wall 69.870s and full expansion/fine-tune 38.210s on observed CPU, not hardware performance promises.

## Actual natural-data pilot (separate licensed source)

SNLI corpus (Stanford NLP Group; Bowman et al. 2015) official source https://nlp.stanford.edu/projects/snli/ ; CC BY-SA 4.0; source metadata prechecked `cdb5c3d5eed6ead6e5a341c8e56e669bb666725b`. Hugging Face viewer is not revision-pinned; post-acquisition metadata check not run following rate-limit. 22/24 requested pages succeeded, 2 rate-limited; 20 invalid labels/rows and 24 truncated rows excluded; 3 duplicate pairs removed, zero cross-split group-fingerprint overlaps. 2,153 admitted human-labelled pairs: 1,473 train, 291 validation, 389 test; 640 normalized-premise fingerprints (noncryptographic dedup screening). No raw text retained. Models trained on numeric overlap/negation/syntax features, two seeds per configuration (linear, pair MLP, hypothesis-only MLP), calibrated/selected on validation only. Test correct counts: lexical rule 157/389 (40.36%), hypothesis-only 156/389 (40.10%), pair linear 199/389 (51.16%), pair MLP 192/389 (49.36%). None qualified for selective acceptance (validation upper 95% Wilson error bound <=10%, minimum 40 accepted); 0% acceptance at the defined gate. This is a small natural sentence-pair sample, not the full SNLI dataset, legal/source-authority proof or real web research generalization. Keep all models research-only; semantic pretrained model acquisition and wider natural data needed.

Numeric shards, code, exact admitted row IDs, weights and report retained in existing private SalesSquad/internet-butler evidence branch, commit `27f16402134b0539e912a8d03843c208e0aed9bb`. [Private report](https://github.com/SalesSquad/internet-butler/blob/27f16402134b0539e912a8d03843c208e0aed9bb/bench/evidence/butler-intelligence-20261203/snli-pilot-report.json); report blob 5760f00cbed0bafc037fde6f03f00ec4ee35c743, numeric shard blobs 57e1620a911dc782778ece876b686ffbc863fdea and f94246546077a7624f09652e345df197e66581f8, models blob 3c335e0e29359afc6d091805e8b00397cd4e5efa. Attribution retained; derived data under CC BY-SA 4.0; no public redistribution of weights or data here. ContractNLI official source https://stanfordnlp.github.io/contract-nli/ declares CC BY 4.0, original full acquisition not completed. MIRACL source https://github.com/project-miracl/miracl supplies human retrieval labels; underlying corpus rights need separate admission. No other external training source claimed.

## Artifact and exact resume

Research bundle delivered in originating conversation: `Butler-Intelligence-20261203.zip`, 13,935,321 bytes, SHA-256 `b2b01e22c56d9774e58677a5b1ccea25e5daf2ccb89cbf1aaaedf0db8c033178`; verified 44 manifest-listed members, manifest SHA-256 `f67edc6481c1ab974498ce769fd077ff7d4633704eda955a8e78df3484bfea3c`. Contents: full data arrays, all selected synthetic weights (NPZ/safetensors), exact Python source, portable runtime, reproducibility steps, training plan, logs, reports and private natural-data source reference. Exact hashes: `code/stochastic_planner.py` e68be4155ed72f0db8fa93d35491f93b2df6f791713d50959ad7271204dc9c2b; `code/train_stochastic.py` 2fbf5ed77b694f93a39104aa22cee42ce4f2ebb7ad0e55e1f683d9be83b88aa4; `code/expand_and_mine.py` 574abc07a28c2a24d52c373ffa07c7078f41d58cd4b78a21b00a7a4733ef69e2; `results/planner/report.json` 27780020a43038bd5af542c0a06fe79aab0ee473c97a6480417f4bc294538417; `results/curriculum/report.json` f1287e24613e876937a0bc4ab343156b68736b2ee7f2ece9563f12030e1014cb; parity b2156a209f6761993f550e20b1a72de54479cbbd5ab0d39fef052c31d9a5587c.

Blocked: Linux DNS for public package/dataset byte acquisition, original standard-reader qualification, direct admitted private UpCloud dataset writer/namespace, full natural corpus transfer, real reviewer and live probability qualification, full latest-head repository tests and independent review. MacBook Pro offline; Mac Mini command preflight failed ENOSPC, no deletion or other user storage change. Nexus asset exists but native direct execution not exposed; no verified Codex Cloud/Verda dispatch. Existing original Data Hub intake card and Knowledge OS are controlling discovery routes; do not invent a separate registry or infer storage entitlement. Source code in existing PR, no merge/deployment. Next: rights-admitted full natural dataset transfer, pinned semantic encoder training and independent source-family holdout; learn actual read-outcome probabilities before connecting stochastic recommendations to durable task advancement; then qualify full release gates. Preserve negative results.
