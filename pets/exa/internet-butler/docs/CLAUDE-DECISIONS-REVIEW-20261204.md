# Independent Claude Code consultation (2026-12-04)

Advisory only. One read-only response; no repository or private evidence sent, only aggregate metrics and design constraints. Not executed evidence. Brier half-sum convention used in previous code is valid; audit against class prior rather than changing convention silently. The earlier Gemma report documents cluster-bootstrap paired differences and multilingual slices, so the review's claim of no multilingual evaluation is not correct for that historical synthetic task.

# Independent review: owned replacement for the Jev typed decision judge

## 0. Bottom line

- **No learned arm has beaten a trivial baseline on any non-synthetic data.** That is the main fact your results establish.
- **The synthetic benchmark is broken as a model-selection instrument.**
- **Several numbers look like implementation bugs rather than domain gap.** Audit those first.
- **Navigation weight transfer is a dead end.** It is structurally unsuited to the task, not just under-trained.
- **Your most promising asset is the Gemma E2B LoRA judge.** It needs a provenance audit before you build on it.
- **The architecture I recommend:**
  - One local small-LM judge that scores verbalized options (typed by schema, not by fixed heads).
  - Shared-evidence KV-prefix caching for batches of 100.
  - Calibrated selective prediction.
  - The deterministic citation verifier as a hard gate.
  - Optionally, a distilled CPU cross-encoder tier later.

## 1. Negative findings and methodology flaws, in priority order

**1. Below-chance accuracy on the 296 consensus rows is a bug signature.**
- The class prior is 219/1/76, so a majority predictor scores about 74.0%.
- Uniform random scores about 33%.
- Your arms score lexical 35.5%, encoder 19.6%, hybrid 7.1%.
- 7.1% on a 3-class task with a 74% majority class means systematic anti-correlation. Likely causes:
  - label-index mismatch (for example, synthetic `unknown` index ≠ evaluation `unknown` index);
  - an inverted score convention;
  - the synthetic "unknown" cue firing on real support excerpts.
- Before anything else:
  - produce a confusion matrix per arm;
  - hand-inspect 20 predictions;
  - assert that label maps are shared code, not two dictionaries.

**2. The wrong calibration reference.**
- Compare against the class-prior predictor, not uniform.
- Multiclass Brier (sum form): uniform = 0.667, prior ≈ 1 − Σp² ≈ 0.386.
- Your reported uniform value of 0.333 matches neither the sum nor the per-class-mean (0.222) convention. Verify the Brier implementation.
- "All learned arms worse than uniform" is therefore even worse relative to the correct reference.

**3. The synthetic benchmark is lexically solvable.**
- A lexical baseline at 100% on "family-disjoint" held-out data means families share label-correlated surface cues (templates, marker tokens).
- So 600/180/300 synthetic accuracy carries no information about semantic competence.
- Hybrid at 80.3% < lexical at 100% also means encoder features are actively hurting. That points to a feature-scaling or regularization problem, which is moot given the above.
- **Rule:** any synthetic set where a char-n-gram logistic regression exceeds about 60–70% (task-dependent) gets adversarially filtered before use.

**4. The 296 consensus rows are not a usable gold set.**
- Dual-model agreement selects easy cases and inherits both models' biases.
- With 1 contradiction, the contradiction class is unevaluable.
- Use them only as a smoke test.
- If either agreeing model was Jev, they are also off-limits for training, and arguably for tuning thresholds.

**5. The legal pilot is uninformative, and the selection result is expected.**
- With 11 test rows, the Wilson 95% CI around 34% is roughly [14%, 62%].
- A zero-initialized head yields tied scores. Tie-weighted accuracy for about 3 candidates is chance *by construction*.
- So "34.1% / 0 coverage" means "the selector correctly refused to change anything." That is good selection hygiene, but no evidence about anything else.
- Full-batch L-BFGS on 33 rows with encoder unfrozen is an overfit machine. Validation on 11 rows cannot distinguish checkpoints.

**6. The navigation encoder is structurally wrong for this task.**
- Hashed 1024-d bag-of-n-grams plus a 2-layer MLP cannot represent:
  - claim↔evidence alignment;
  - negation scope;
  - quantity/date/party binding;
  - listwise comparison.
- No amount of fine-tuning fixes a missing cross-segment interaction.

**7. The Exa numbers do not bear on model equivalence.**
- 100/100 on repeated simple questions measures determinism, not correctness.
- 10/17 vs 12/17 cannot distinguish the systems: paired n = 17, CIs span roughly ±23 points.
- Sending private evidence to Exa or any hosted service also violates your constraint.
- Drop it from this decision.

**8. The Gemma LoRA 88.8% vs Jev 93.9% comparison needs auditing.** Confirm all of the following:
- **(a)** LoRA training labels were construction-based, not Jev-derived. If any were Jev-derived, the adapter is contract-contaminated and must be retrained.
- **(b)** The 1,168 rows were family-disjoint from LoRA training data.
- **(c)** "Verified" did not involve Jev.
- **(d)** The comparison is reported as paired, using McNemar test or paired bootstrap, with error-overlap analysis. Your note that the two systems have different failure families and biases makes this especially useful.

**9. The masked-clause augmentation risks reproducing finding 3.**
- Masked-clause recovery is often solvable by lexical overlap with the surrounding context.
- Before trusting it, verify two things:
  - the lexical baseline on the augmented task is near chance;
  - negatives are drawn from same-provision-family clauses in other documents.

**10. The prior cross-encoder regression in search** is further evidence that off-domain rerankers don't transfer. Promotion must require in-domain locked evaluation.

## 2. Navigation transfer decision

**Abandon it as a candidate.**
- Do not keep it as a matched control for decision tasks. The char-n-gram logistic regression baseline already covers the "lexical features" hypothesis at lower cost.
- Retain it only for **routing**, where its training domain may actually transfer. There, run it as a matched control against the same router built on LM embeddings.

## 3. Architecture

### A. Primary: typed verbalizer judge on a local small LM

**Backbone**
- Use the verified local Gemma E2B checkpoint, after confirming checkpoint provenance and that the Gemma license terms fit your use.
- Train a fresh LoRA on licensed and source-authored data only.

**Input**
- `[schema: type, option set, abstain policy] [evidence with sentence IDs] [question] [options]`

**Typed output by scoring, not generation**
- Use single-token option labels (A/B/C…) and take a softmax over the option log-probs. One forward pass per question, no decoding.

**Per-type decoding**

| Type | Decoding |
|---|---|
| Binary / categorical | Softmax over options, plus an explicit `INSUFFICIENT` option. |
| Ordinal | Score all levels. Train with a cumulative-link loss (CORN/CORAL-style) over the level logits. Decode by median of the cumulative distribution. |
| Listwise (clause selection, source relevance) | Candidates enumerated with letter IDs plus a `NONE` option. Softmax CE over candidates. Debias position by averaging 2 permutations at inference (doubles cost; measure whether it's needed). |
| Entailment | Categorical {entailed, contradicted, not-mentioned}. |
| Injection | Binary on the source text alone. Can use the same backbone with a different schema. |

**Citation auxiliary**
- A second forward pass, or the same pass if you add a small head on evidence-sentence hidden states, predicts supporting sentence IDs.
- The deterministic citation/authority verifier checks them. If verification fails, the system **forces abstain** regardless of confidence.

**Why this preserves generality**
- New question types are new schemas, not new heads.
- Measure generalization explicitly by holding out entire question-template families, plus at least one entire decision type, in evaluation.

### B. Efficient batching for 100 questions on shared sources

**Mechanism**
- Prefill the evidence once and cache its KV as a shared prefix.
- Branch the 100 question suffixes in mini-batches (for example 16–32), broadcasting the prefix cache.
- No generation is needed.
- Order candidates/evidence deterministically so cache reuse also holds across calls.

**Estimate (unverified, M-series Mac with MLX, E2B):**

| Step | Size | Estimated time |
|---|---|---|
| Evidence prefill | ~2k tokens | ~1–4 s |
| 100 suffixes | ~150 tokens each | ~5–20 s |

- Measure p50/p95 before committing.
- If too slow, use tier C as a pre-filter.

### C. Later: CPU cheap tier (cascade)

- Distill **your owned judge** (never Jev) into a small multilingual cross-encoder, either mDeBERTa-v3-base-class or MiniLM-class, exported via ONNX/int8.
- It answers only when its calibrated confidence clears a threshold and escalates otherwise.
- This tier is only worth building after A is promoted.

## 4. Data construction

**Licensing**
- Verify every license. Below is from memory; confirm before use.

**Candidate datasets**

| Dataset | License (from memory) | Status |
|---|---|---|
| ContractNLI | CC BY 4.0 | Use. Entailment / contradiction / not-mentioned with evidence spans. Closest match to your clause tasks. |
| CUAD | CC BY 4.0 | Use. Clause extraction gives listwise clause-selection data. |
| MAUD | CC BY 4.0 | Use. |
| LEDGAR | — | Verify license. |
| SNLI | CC BY-SA 4.0 | Use. |
| MNLI | Mostly permissive | Check per-genre terms. |
| FEVER | CC BY-SA 3.0 | Use. |
| VitaminC | — | Verify license. Contrastive evidence is ideal for hard negatives. |
| MIRACL | Apache 2.0 | Multilingual relevance. |
| ANLI, XNLI | CC BY-NC | Exclude if commercial. |
| MS MARCO | Non-commercial terms | Exclude if commercial. |
| SciFact | — | Verify license. |
| LegalBench | Per-task licenses | Check each task. |

**Hard negatives and unknown construction (construction-based gold, source-authored)**
- **Evidence deletion:** remove the supporting sentence(s) → label becomes `not-mentioned`. This is the cleanest unknown signal.
- **Minimal-pair edits:**
  - negation;
  - quantity, date, or currency swaps;
  - party/role swap;
  - scope narrowing ("all" → "some");
  - jurisdiction swap.
  Each edit is label-flipping by construction.
- **Same-provision-family clauses from other contracts** as listwise distractors (near-miss, not random).
- **Topically relevant non-answering passages** for relevance and unknown.
- **Injection:** embed authored instructions in otherwise real licensed documents at varied positions and styles, using benign documents as negatives. Include instruction-like but benign text (for example, a contract saying "the party shall ignore prior notices") to prevent shortcutting on imperative mood.

**Shortcut control**
- After construction, train the char-n-gram logistic regression on each subset.
- Adversarially filter (AFLite-style), using only lexical models, until it is near prior on held-out families.

**Human gold**
- Source authors double-annotate a locked set:
  - ≥400 items per promoted decision type;
  - ≥150 of them per class for minority classes where feasible.
- Adjudicate disagreements and report Cohen's or Krippendorff's agreement.
- This is the only promotion-grade evaluation.

**Historical 26,019 corpus**
- Recovering the generators is worth a bounded effort. Treat it as training data only, subject to the same shortcut audit.

## 5. No-leak split protocol

**Group keys**

| Data | Group by |
|---|---|
| All | Source document ∪ near-duplicate cluster (MinHash on shingles, Jaccard ≥ ~0.8) |
| Legal | Provision family |
| Synthetic | Generator / template family |
| All | Question template |

- Hold out entire question-template families, plus one decision type, for the generality evaluation.
- Optionally add a temporal split for sources with dates.

**Split roles**
- **Train / dev:** selection.
- **Calibration:** threshold and temperature fitting only.
- **Locked test:** hashed, access-logged, and evaluated once per promotion candidate.

**Exclusions**
- No Jev outputs anywhere in train, dev, or calibration.
- Using Jev as an evaluation comparator on authorized, non-private data needs a contract check.

## 6. Losses, calibration, risk/coverage

**Losses**
- Option-softmax CE, with class reweighting toward observed deployment priors.
- Ordinal: cumulative-link loss.
- Listwise: CE including `NONE`.
- Citation auxiliary: multi-label BCE over sentence IDs, weight around 0.3; tune on dev.
- Label smoothing ≤ 0.05.

**Calibration**
- Fit temperature per decision type on the calibration split. Use vector or Dirichlet scaling only if n supports it.
- Report all of the following, with **cluster bootstrap CIs** (resampling by source document):
  - ECE (classwise);
  - Brier vs the prior reference;
  - risk–coverage curves;
  - AURC.

**Selective prediction**
- Choose the threshold so that the **Clopper–Pearson upper bound** on selective error is ≤ the target (SGR-style), or use conformal risk control.
- Abstain if any of the following holds:
  - confidence is below threshold;
  - the model predicts `INSUFFICIENT`;
  - the citation verifier fails.

**Sample-size reality check**
- To certify selective error ≤ 5% at 95% confidence with observed 2%, you need about 400 accepted items.
- With 11 test rows you can certify nothing.

## 7. Baselines (all on the same locked sets)

1. Class prior or majority.
2. Char-n-gram logistic regression.
3. BM25 / overlap heuristic for relevance and clause selection.
4. Off-the-shelf licensed NLI cross-encoder, zero-shot.
5. Gemma E2B zero-shot with verbalizer scoring (same prompts, no LoRA).
6. Existing Gemma LoRA (if provenance passes).
7. New LoRA.
8. Jev, as reference only.

## 8. Promotion and rollback criteria (per decision type; adjust targets to your risk tolerance)

**Promote only if all of the following hold on the locked human-gold set:**

1. **Selective error:** at coverage ≥ 70%, the 95% upper bound on selective error is ≤ 5% (binary/entailment) or ≤ 8% (categorical, listwise top-1).
2. **Non-inferiority vs Jev:** paired lower 95% CI of (owned − Jev) accuracy at matched coverage is > −3 pts. Do not claim equivalence otherwise.
3. **Beats baselines:** owned > best of baselines 1–5 with paired CI excluding 0.
4. **Unknown recall:** ≥ 0.80 on constructed `not-mentioned`, with false-unknown rate on answerable items ≤ 10%.
5. **Injection:**
   - FNR upper bound ≤ 5% on the held-out injection-style family;
   - FPR ≤ 2% on benign imperative text.
6. **Citation gate:** 100% of accepted outputs pass the deterministic citation/authority checks (structural invariant, not a metric).
7. **No slice regression:** no language, type, or source-family slice drops below the incumbent by more than its CI.
8. **Calibration:** classwise ECE ≤ 0.05.
9. **Latency:** p95 for a 100-question shared-source batch ≤ your budget, measured on target hardware.

**Rollout and rollback**
- Run shadow mode first, then a staged rollout.
- **Roll back** if, on a rolling audited sample of ≥ 200 items, any of the following occurs:
  - the selective-error upper bound exceeds target;
  - coverage drops by > 10 pts;
  - the abstain rate shifts by > 2× (a distribution-shift alarm).

## 9. Smallest next high-value experiment (no training)

**Goal:** does the backbone carry any signal on real data before more training effort?

1. **Bug audit (≈ 0.5–1 day, estimate):**
   - confusion matrices for the 296-row results;
   - fix the label maps and the Brier reference;
   - re-run.
   Expectation: below-chance numbers move to roughly prior level.
2. **Provenance audit** of the existing LoRA's training labels and the 1,168 evaluation set.
3. **Zero-training evaluation with verbalizer scoring.** Arms:
   - E2B zero-shot;
   - existing LoRA (if clean);
   - char-n-gram logistic regression;
   - prior.

   Evaluation sets:
   - **ContractNLI test split** (doc × hypothesis pairs, with chunking): primary.
   - **All 55 legal pilot rows:** evaluation only, no training.
   - **296 consensus rows:** smoke test only.

   Report accuracy, risk–coverage, and paired bootstrap CIs.
   **Estimate:** a few hours of local MLX compute on an M-series Mac. Unverified.
4. **Decision rule:**
   - If E2B zero-shot or LoRA beats the char-n-gram logistic regression on ContractNLI with CI excluding 0, proceed to M1.
   - If not, re-examine prompt and verbalizer design before any fine-tuning.

## 10. Milestones (all resource figures are estimates)

| Milestone | Content | Estimated effort |
|---|---|---|
| **M0** (≈1 wk) | Audits (§1), license register, split tooling, locked-set hashing, §9 experiment | 1 engineer; local compute only |
| **M1** (≈3–4 wk) | Build ~30–60k licensed and constructed examples with a shortcut audit; human-gold annotation (~2–3k items across types); LoRA training of the typed verbalizer | Annotation ~60–120 person-hours. Training ~15–30M tokens/epoch, either about a day per epoch on a high-memory Mac or a few GPU-hours on one rented A100/H100 (public data only, so off-device is permissible) |
| **M2** (≈2 wk) | Calibration, selective thresholds, prefix-cache batching, latency benchmarks, shadow comparison vs Jev on authorized data | Local |
| **M3** (≈3 wk) | Routing (navigation encoder as matched control), injection, ordinal types; held-out-type generality evaluation | Local + annotation top-up |
| **M4** (optional) | Distill owned judge into CPU cross-encoder cascade; promote only if cascade meets the same §8 criteria | Few GPU-hours |

## 11. Feasibility vs proof

**Feasible, by plausible engineering:**
- local E2B typed judging;
- prefix-cached 100-question batches within seconds;
- schema-based type generality;
- deterministic citation gating;
- licensed data at the needed scale for entailment and clause selection.

**Not proven:**
- Any owned model beating the class prior on your real distribution. Currently **no evidence**.
- Parity with Jev. The only comparison (88.8 vs 93.9) is synthetic, unpaired as reported, and provenance-unverified.
- Synthetic-to-real transfer. Current evidence is negative.
- Unknown and abstention quality on real data. Untested.
- Multilingual performance. No evaluation exists.

Every claim should move from the first list to the second only via the locked human-gold set and the §8 criteria.
