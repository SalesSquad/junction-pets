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
