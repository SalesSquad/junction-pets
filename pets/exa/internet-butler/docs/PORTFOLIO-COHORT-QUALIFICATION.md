# Paired portfolio qualification across markets

Do not pick a model from one accuracy number. Compare both models on exactly
the same frozen V4 cases, with separate precision, useful coverage, new wrong
answers and citation errors for each product/language cohort. The reviewer
locks required cohorts and exact assignments before either prediction run.
A missing cohort stays visible, rather than disappearing from the rollup.

Use the maintained Butler V4 manifest, not an aggregate receipt reconstructed
as if it contained labels. The existing V4 qualification still controls
eligibility. This command neither authenticates the declared provenance nor
grants training, release, private-data ingestion, or runtime authority.

```sh
python3 gpu/portfolio_cohorts.py \
  --manifest decision-v4.json --manifest-sha256 <file-sha256> \
  --cohorts cohorts.json --cohorts-sha256 <file-sha256> \
  --incumbent baseline.json --incumbent-sha256 <file-sha256> \
  --candidate candidate.json --candidate-sha256 <file-sha256>
```

All input pins are SHA-256 of exact file bytes. The JSON `datasetSha256`
inside the three overlays is the existing V4 canonical JSON digest.
Predictions use `{schema: "butler.portfolio-predictions/v1", modelSha256,
datasetSha256, predictions}` with the existing V4 per-case prediction rows.
The cohort file has `schema: "butler.portfolio-cohorts/v1"`,
`datasetSha256`, `requiredCohorts` (rows `{domain, language}`), and
`cohorts` (rows `{id, domain, language}` for every case). Expected markets
must be declared explicitly; no country, user or organization ID is collected.
Language tags are diagnostic labels, not a feature coverage claim.

Apply first to owner-approved examples: Taimi school messages and deadlines;
Lens extraction from a reviewed document; Factory build vs. test receipts;
architecture or energy claims about a particular revision; Legal and
Compliance source scope. Keep the whole source family and derived rewrites in
one split. Use synthetic, licensed public, or separately approved evidence.
Do not collect private documents, excerpts, or tenant IDs into Knowledge OS.
Publish only aggregate diagnostics and exact run pins. Fix indicated gaps
with distinct **training** examples, never by training on the flagged holdout.
A fresh, separately adjudicated holdout is needed to measure improvement.

The report orders cohorts by new wrong actionable answers and new citation
failures. Five families here is a warning threshold, not an eligibility
sample-size or confidence claim. A source split can still repeat semantic
templates: the existing 2026-12-05 root split diagnostic found that 15 of 18
held-out rows shared a training marker pattern. Address this before scaling
the same generator or interpreting it as independent evidence.

## 2026-12-05 synthetic transfer run

`python3 bench/train_portfolio_revision_transfer.py --initial bench/models/typed-encoder-v2.json --out run`

[Exact run receipt](../bench/receipts/portfolio-revision-transfer-20261205.json).
Three local CPU arms; choose on dev NLL, choose any confidence threshold on
calibration, then score the frozen transfer split. Five product domains
(family, Lens, Factory, energy, legal) and four languages (en, fi, de, es).
1,440 train, 360 dev, 360 calibration and 480 transfer cases; group IDs and
exact source text are disjoint between splits. The semantic rules and outcome
generator are shared, so this is not independent product-quality evidence.
The model verdict has no qualified citation. The benchmark reports raw
classification separately from selective operation; it does not call V4
qualification with unverified citations.

| Transfer metric | Incumbent | Lexical baseline | Candidate |
|---|---:|---:|---:|
| Raw accuracy | 32.71% | 33.33% | 41.46% |
| Raw NLL | 1.24185 | 1.09768 | 1.06456 |
| Answers after calibration requirement | 0 / 480 | 0 / 480 | 0 / 480 |

The candidate lost one correct answer in energy/fi and one in family/de
(each 8/24 vs 9/24). No arm is promoted. The locally replay-verified candidate
checkpoint was issued with a disabled 1.01 acceptance threshold.
Next use distinct, independently adjudicated evidence with exact cited spans,
rather than treating larger batches from this generator as proof.

## Structured evidence rather than another confidence threshold

`gpu/portfolio_json_evidence.py` adapts immutable JSON receipts into the
existing `EvidenceIndex`. A source/schema owner supplies the exact field path
and tenant/entity/revision/field/kind/unit binding. The adapter locates and
hashes the original UTF-8 scalar bytes; it does not accept a caller's
unverified transcription as the observation. Duplicate JSON keys,
unapproved files and malformed structures are refused. Conflicting admitted
values, missing required values, unsupported types and other scopes do not
produce a decisive verdict. Text comparison is literal; no unit conversion or
free-text extraction is claimed.

Reproduce with
`python3 bench/replay_portfolio_json_evidence.py --receipts bench/receipts`.
[Receipt](../bench/receipts/structured-json-evidence-replay-20261205.json):
128 queries on four pinned historical Butler receipts, with 64 decisive
correct answers and 64 correct refusals for wrong scope or revision;
960 synthetic queries, with 720 decisive correct answers, 240 correct
scope refusals and zero bad citations in both runs. These are replay checks
with reviewed mappings, not `n=128` or `n=960` independent evidence sources.
Only the structured lane is measured. No new weights, network path,
permissions, live product wiring or production eligibility. The 95% goal for
unstructured and independently adjudicated material remains unqualified.

## Automated refresh (2026-12-06)

The existing Butler training loop invokes `gpu/portfolio_eval_refresh.py` after each changed, independently approved evaluation input tuple. It accepts the same four file/pin pairs as the cohort CLI and `--receipt-dir` for the existing task-owned receipt directory. It computes the original V4 paired diagnostics, publishes a deterministic create-only report, recognizes byte-identical repeats, and refuses incorrect pins or conflicting prior reports. Frozen cohorts are not modified; newly adjudicated cohorts receive new manifests and pins. No inference, automatic labels, release approval, or model activation is granted.

Actual isolated CI04 Python 3.12.3 integration on parent `420780f1c07dd3b6f592fdec0927ded5a85b87ca`: paired original evaluator, idempotent replay, changed checkpoint, incorrect pin and tampered receipt all passed, synthetic fixture only. Tested script blob `285166607be3ab9b933c1362b0f3cd3cb5074e2c`, SHA256 `eec8f86a18adccc75354eb198c289013c959b21a226a2aa2f4ae664bd9d11791`. No actual candidate qualification or hosted auto-run demonstrated by this test.

## Work-phase advisory integration (2026-12-06)

`gpu/portfolio_work_advice.py` exposes a bounded read-only call to the existing StructuredEvidence adapter for an exact admitted Work/entity/revision before, during and after ordinary work. It returns supported/contradicted/unknown claims, review-required IDs and original citations, with no model/provider invocation or execution authority. Callers must independently establish source admission and exact Work binding; the phase label is not a workflow state transition. The CI04 Python 3.12.3 test at parent 5ea46fd960bb70aa9d0feb4a8cc495fc6a83e78c passed all three phases, three verdict paths, cross-tenant/stale revision and duplicate rejection with synthetic receipts. Script blob f0abdbf6360e76e859a411e89107684b835635d2, test 3fdda0f4e96f220942582ad9b7245ba8ea4cabfa. Existing Workbench/Agent Foundry runtime adoption and actual independent work outcomes remain separate; no live service claim.

## Historical #418 research appendix — held

The following original findings and recipes are preserved without changing the historical evaluation, model admission or source rights. The independent family-disjoint lockbox, real-receiving and signed review gates in [Independent qualification](INDEPENDENT-QUALIFICATION-20261211.md) remain unfulfilled. No new training or provider call accompanies this source reconciliation.

## 2026-12-05 annotated evidence retrieval transfer

[ContractNLI](https://stanfordnlp.github.io/contract-nli/) benchmark protocol
and [paper](https://aclanthology.org/2021.findings-emnlp.164/). Replay using
`python3 bench/train_contractnli_retrieval_transfer.py --archive contract-nli.zip --checkpoint-dir bench/models --out comparison`.
[Exact receipt](../bench/receipts/contractnli-retrieval-transfer-20261205.json).

The added 17 character-weighted rankers fit 8,341 annotated positives
and 120,042 same-document unmarked negatives on 423 training documents.
Unmarked does not mean adjudicated irrelevant. Select fusion on dev;
calibrate decision thresholds separately. Compare the same 1,462 historic
test queries in 86 held-out documents after the existing near-duplicate
screen. The test corpus has been used in prior project measurements, so
this is a paired replay, not an untouched release holdout.

| Evidence ranking | Hit@1 | Hit@8 | Mean recall@8 |
|---|---:|---:|---:|
| Lexical | 32.06% | 78.42% | 59.14% |
| Existing word-based fusion | 82.98% | 98.77% | 91.10% |
| Word + learned character fusion | 87.92% | 98.89% | 92.45% |

Hit@1 is measured on 811 queries with annotated evidence. Paired per-cluster
improvement is +4.62 percentage points, cluster bootstrap interval
[+2.09, +7.43]. It is not a legal decision or an independent confidence claim.
Same-query three-way decision accuracy: hypothesis prior 65.94%, existing
scratch checkpoint 75.24%, existing transfer checkpoint with word ranker
74.76%, same transfer checkpoint with new fusion 75.17%. The decision
difference interval [−0.93, +1.67] percentage points crosses zero; all
calibrated arms accept zero. No activation or claim of 95%.

## SWE-bench deliberately reported separately

[Official SWE-bench evaluation](https://www.swebench.com/SWE-bench/guides/evaluation/)
requires its containerized harness. This run used the public Lite SymPy case
`sympy__sympy-12454`, exact base, and the original evaluation tests, in a
local Python 3.12 compatibility run without Docker. Before reading the test
patch, the initial code change passed 1/2 target tests. After feedback, a
second independent edit passed both. Baseline and final candidate each
passed 115/134 regression functions, with the same 19 failures on this
environment. The gold patch was not used. No official SWE-bench score, no
live use, and no comparison of this partial replay with the leaderboard.
[Local replay receipt](../bench/receipts/swebench-lite-sympy-12454-local-20261205.json).

## Annotator-context decision diagnosis

Use the same [ContractNLI archive](https://stanfordnlp.github.io/contract-nli/)
and the existing duplicate-screened split. The eight-passage control keeps the
same document, query, checkpoint, and passage count; it inserts the marked
spans into that budget when they exist. Unknown questions keep identical
retrieved context. There is no gold signal or empty-context marker for
those questions. This is diagnostic information unavailable in deployment.
A secondary, explicitly exploratory one-passage comparison checks whether the
existing model is being distracted by the seven extra passages.

The optional local NLI comparator uses [MiniLM2-L6-H768](https://huggingface.co/cross-encoder/nli-MiniLM2-L6-H768)
(Apache-2.0) at revision `b95119ce93d3e065de6214e38cd4a97b0f2f2c6d`, the provider's
`onnx/model_quint8_avx2.onnx`, `tokenizer.json` and `config.json`.
Save those files as `model.onnx`, `tokenizer.json` and `config.json` in a
local comparator directory. The explicit [artifact pins](../bench/receipts/contractnli-oracle-minilm-pins-20261205.json)
are required. The model was run using ONNX Runtime 1.23.2 and Tokenizers
0.22.1, with a 256-token limit. Do not equate its available context window to
the full source text presented to the other models. No cloud requests used
contract text or labels.

```sh
python3 bench/compare_contractnli_oracle.py \
  --archive contract-nli.zip --checkpoints bench/models \
  --pretrained pretrained --pretrained-pins bench/receipts/contractnli-oracle-minilm-pins-20261205.json \
  --out oracle-comparison
python3 bench/compare_contractnli_single_span.py \
  --archive contract-nli.zip --checkpoint bench/models/contractnli-transfer.json
```

The sparse model trains on out-of-fold retrieved contexts. Model thresholds
and all-model agreement use the retrieved calibration split, never the
public test. That split has prior project exposure; neither diagnostic
supports a release claim. Decisive coverage for the product goal is measured
over questions with a supported or contradicted answer; the correct
`NotMentioned` response and incorrect yes/no calls on it are reported
separately. This prevents a false-affirmation increase from masquerading as
coverage.

[Paired decision receipt](../bench/receipts/contractnli-oracle-decision-20261205.json)
and [one-passage diagnostic](../bench/receipts/contractnli-oracle-single-span-20261205.json).
1,462 matched English NDA cases from 86 filtered test documents.

| Decision system | Retrieved context | Annotator-assisted context |
|---|---:|---:|
| Butler transfer checkpoint | 75.17% | 74.97% |
| Sparse char classifier | 70.79% | 71.07% |
| Local quantized MiniLM NLI | 44.46% | 45.08% |

All paired public-test interval estimates cross zero for the context swap.
Butler with one retrieved passage reduced false yes/no calls on the 651
NotMentioned questions from 187 to 98. Overall accuracy was 75.44%;
accuracy on answerable cases was only 67.82%. Replacing the one retrieved
passage with an annotated one raised that last figure only to 68.06%.
A narrower context trades false affirmative decisions for missed known
cases; it is not a production replacement.

Ungated three-model agreement had 90.38% precision (141/156), only 17.76%
coverage on answerable questions and 12 false yes/no calls on unknowns.
The predeclared confidence screen accepted zero. These outputs suggest
training or replacing the decision stage, with hard not-mentioned and
exception cases, rather than buying more retrieval capacity for this domain.
No frontier API was run; a matching first-party benchmark remains separate.

## Factorized decision training

`python3 bench/train_contractnli_factorized_decision.py --archive contract-nli.zip --checkpoint bench/models/contractnli-transfer.json --out factorized`

The two local supervised heads estimate (1) whether the document supplies
a decisive answer and (2) support vs contradiction when it does. They
use full eight-passage context, separate top-passage text, hypothesis
identity, and word/character retrieval signals. Decision-training contexts
are built from three document-cluster out-of-fold relevance models;
vectorizer vocabularies use the training documents only. The sparse
three-way classifier is trained on the same features. The incumbent blend
is selected on dev without supervised fitting on incumbent scores for
its own training documents. The threshold is chosen on calibration only.
The public test remains historically exposed, not a release holdout or
world-ranking claim.

[Run receipt](../bench/receipts/contractnli-factorized-decision-20261205.json).
7,191 supervised training decisions; 391 development, 391 calibration,
1,462 historic test decisions. The development-selected arm uses C=2,
unknown-class weight 2, and 25% incumbent logits. The original run trained
locally in 172.752 s. The flat sparse optimizer reached its iteration
limit; its reported checkpoint is a bounded comparison, not a fully tuned
upper bound.

| Model on the same retrieved evidence | Raw accuracy | Wrong yes/no on 651 unknowns | Passed selective calibration |
|---|---:|---:|---:|
| Current Butler transfer | 75.17% | 187 | 0 |
| Flat supervised sparse | 83.65% | 138 | 0 |
| Factorized candidate | 83.72% | 113 | 0 |

Paired improvement over the incumbent: +8.55 percentage points
(cluster bootstrap 95% [+6.42, +10.67]; 83 clusters). Improvement over the
matched flat baseline is negligible in raw accuracy; the tradeoff is
fewer false yes/no calls but slightly lower balanced accuracy against that
flat baseline. Report both. This run neither qualifies for deployment nor
verifies the 95% / coverage objective or a public top-10 rank.

### Per-answer-class confidence and coverage

The factorized trainer also compares separate dev-selected thresholds for
support and contradiction. Temperature and thresholds are chosen on dev;
the calibration partition is used once per answer class. A conservative
screen treats any wrong accepted answer in a document family as a family
failure. It uses two one-sided calibration bounds with a correction across
the answer classes. These are family-level diagnostics, not per-question
guarantees or deployment authority.

[Run receipt](../bench/receipts/contractnli-per-class-selective-20261205.json):
the dev-selected 95% candidate was support-only. It achieved 94.38%
(151/160) on calibration and 92.56% (510/551) on the historical public test,
covering 64.49% of answerable questions and giving 28 wrong decisive answers
on NotMentioned rows. No contradiction threshold qualified on development.
The looser advisory view achieved 88.56% precision at 72.87% answerable
coverage. Neither meets the target. Calibration-certified answers: zero.

There were 23 calibration document clusters. Even without any errors, a
5% upper bound under the two-class single-check policy would require at
least 72 independent selected clusters per class. Add independently annotated
contradiction, exception and missing-evidence families. Do not select or relax
thresholds on the historical test or confuse a review queue with answers
appropriate for autonomous use.

## One decision research spine: replay Jev and the owned encoder

Use the existing decision provider, compiled program, typed shadow and
qualification layers; do not make a new runtime or registry.

| Existing work | Keep and reuse |
| --- | --- |
| [Compiled runtime](../bench/results/butler-v2-compiled-runtime-replay.json) | Historical 1,927 matched binary examples and 14 fixed programs. Jev single 84.95%, Jev compiled 90.40%; Luna compiled 93.41%. The retrospective selective cascade was 95.23% on 88.17% of these exposed examples, not current held-out qualification. |
| [Own Decisions V2](OWN-DECISIONS-V2-20261204.md) | Pinned local model and read-only shadow interface. Real inference, no action/authorization. |
| [Structured evidence #417](https://github.com/SalesSquad/junction-pets/pull/417) | Exact typed fields should be read from reviewed source mappings; no fuzzy substitute for an available authoritative fact. |
| [Repair transfer #419](https://github.com/SalesSquad/junction-pets/pull/419) and [hybrid retrieval](../bench/HYBRID-RETRIEVAL-20261205.md) | Preserve the negative result and strongest char baseline (36/48 vs warm encoder 31/48 and fixed hybrid 33/48 on the exposed set). Do not train on the new sealed test. |
| [ChaosLab quality replay](https://github.com/SalesSquad/chaoslab/pull/20) and [Knowledge OS checkpoint](https://github.com/SalesSquad/Taskupankki-Notes/pull/622) | Exact mutation and compatibility evidence is not semantic ground truth or promotion approval. |
| [Marketing OS research intake](https://github.com/SalesSquad/marketing-os/pull/24) and [Taimi school excerpt handoff](https://github.com/SalesSquad/Taimi-native/pull/1120) | Consumers keep source custody and their own review. Taimi is an open draft and is not part of this source landing. No private inputs should be moved into a hosted model for this work. |

**New runnable integration.** `src/decide/programReplay.ts` pairs existing
trusted hosted receipts (e.g. Jev) and one pinned local shadow capture against
the same exact excerpt, predicates and program. The same AST calculates both
arms. Refusal remains an unknown interval; unallocated local mass remains
uncertain even if the scorer proposed a verdict. A model dial cannot turn
a shadow output into a provider authorized to judge a warrant. The output
contains bound digests and analytical predictions, not source text or grants.
Digests are not signatures or authorization. The caller must establish custody.

```sh
node --test test/program.test.ts test/localShadow.test.mjs test/programReplay.test.mjs
node bench/replay_program_pairs.mjs OWNED_PACKET.json EXPECTED_SHA256
```

The packet has `schema: "butler.program-paired-input/v1"`, `pins`
(`provider`, `hostedModel`, `localModelSha256`), a prespecified `threshold`
and `records`. Each record holds `program` (task, formula, questions),
`sample` (excerpt, existing hosted JudgmentReceipts, existing local
ShadowDecisionResult), and independent `gold` (yes, no, unknown).
The CLI rejects duplicate program/state pairs and emits only aggregate
precision, known coverage, per-polarity counts, unsupported decisive answers
and paired differences. It does not choose thresholds or call any provider.
Run the existing loopback shadow server with the pinned v2 checkpoint, then
`node bench/smoke_program_pair_local.mjs` to reproduce its protocol smoke;
the control side is synthetic and there are no gold labels in that smoke.

**Qualification remains open.** Historic Jev results are binary and already
exposed; the newer ContractNLI results include unknown, use a different split
and are not directly comparable. Run a common, unseen, independently reviewed
set partitioned by source family, with identical approved inputs and pinned
model revisions; include unknown/contradiction, language and task cohorts.
Measure per-polarity precision, coverage, cost and p50/p95 before any admission.
No model weights, provider routing, permissions or production policy changed.

## Exact same-excerpt Jev replay and fresh conditional transfer

Historical baseline: offline replay of **1,604** unambiguously matched
LegalBench binary labels with actual stored Jev 1.14.0 answers and newly
executed local V2 predictions, same excerpt, predicate wording and compiled
program for each pair. The two archived provider score vectors plus compiled
task identify the source request; the cassette request keys are recomputed
and all signature multiplicities checked. Exclude **323** rows with ambiguous
joins rather than guessing; **841** distinct exact excerpts in the retained
set, not 841 confirmed independent document clusters. At a prespecified .80
threshold, Jev answered 1,197, of which 1,146 correct (95.74% selective
precision; 74.63% coverage), 11 false yes, 40 false no. The own incumbent
artifact kept all 1,604 in review; its deployed-style shadow policy is
deliberately unqualified. The binary labels have no unknown class, the
stored Jev responses are historic, and the subset is selected by joinability.
Not a live provider/production claim. Historical latency is not compared;
local loopback is reported only for this execution.

Fresh to this wave: upstream [CONFER](https://github.com/Conditional-NLI/CONFER)
processed test, 2,348 conditional-presupposition examples (1,845 distinct
exact premises; E=760, C=727, N=861), 9 construction strata. CC BY 4.0,
credit the dataset authors. Public authored/curated benchmark, not a bespoke
independent human audit or proof of pretraining non-overlap. This set was not
used for threshold or weight selection here. Three genuine alternatives plus
the model's own separate uncertainty mass. Existing policy and an analytical
.80 threshold both predicted none. Forcing a known class produced 915/2,348
(38.97%) vs always neutral 861/2,348 (36.67%), and falsely marked 415/861
gold neutrals as entailment or contradiction. No current Jev result for this
dataset; do not compare this score with historical Jev. No corpus text committed.

Reproduce with the existing pinned loopback server and
`node bench/replay_jev_incumbent.mjs`, or with the external CSV pin via
`python bench/eval_confer_transfer.py --csv PINNED_TEST.csv`. See
[paired receipt](../bench/receipts/jev-incumbent-paired-20261205.json) and
[transfer receipt](../bench/receipts/confer-transfer-20261205.json).
Choose the next checkpoint on distinct development data; don't lower the
threshold or train against these test labels. Lock the three-way query format
and independent product-domain source-family sample before any new Jev calls.

## Conditional decision head with construction-family exclusion

Train an offline, factorized candidate: first infer whether a premise is
sufficient, then distinguish entailment from contradiction among sufficient
examples. Fit on 6,979 nonblank official CONFER training rows only (two
upstream empty hypotheses excluded); select operating points on its 2,367
validation rows only. The 2,348-row test had previously been used for the
frozen diagnostic above, not for fitting or cutoff selection. UID and
normalized exact premise are disjoint across the three splits. That alone is
not semantic or template independence. UID and construction labels are not
features for training; the UID is reused only for the already-fixed frozen
encoder answer-order control and the construction labels only for exclusions.

Forced decisions on the same test: unchanged frozen encoder 38.97%,
hypothesis alone 87.56%, premise alone 75.77%, supervised text pair 92.21%,
pair plus frozen scores 92.04%. A model that never reads the premise is
already strong on this benchmark. Adding frozen scores did not improve
accuracy over the text pair, so this is not evidence that the underlying
encoder became stronger. When each of the five construction families was
removed from training in turn, the target-family scores varied sharply.
Type 5 fell from 95.60% to 13.69%, on the same 840 examples. Do not equate
performance on new rows of known constructions with generalization. On 217
exact-premise groups containing both a neutral and a decisive gold label,
the candidate got every row right in 158 groups versus 19 for the frozen
encoder. Those groups still use known construction families.

At validation-selected thresholds .70 for contradiction and .65 for
entailment, the candidate got 1,370/1,458 decisions right (93.96% selective
precision) on test, and made a decisive prediction on 92.13% of test rows
whose gold label was answerable. Test precision was 709/784 (90.43%) for
contradiction and 661/674 (98.07%) for entailment; 88 of 861 gold-neutral
rows received false decisive answers. This fails the 95% goal. No weights
or runtime admission. Do not tune against this test again; next acceptance
requires genuinely new, independently adjudicated source families and
balanced matched examples that differ only in the supporting/counter
evidence. The test did not call Jev and cannot be compared to its binary
LegalBench replay.

Reproduce from the published [CONFER revision](https://github.com/Conditional-NLI/CONFER/tree/e466a2f794da51e3cfc624a51196d6051283da1d/data/processed)
(CC BY 4.0, Tara Azin, Daniel Dumitrescu, Diana Inkpen and Raj Singh).
Place its three processed CSVs in one local directory and run from the
Butler root, with the exact dependency versions in the receipt:

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python bench/train_confer_decision_head.py --data-dir CONFER_PROCESSED
```

[Aggregate receipt](../bench/receipts/confer-decision-head-20261205.json)
contains no row text, model weights, or new hosted calls.
