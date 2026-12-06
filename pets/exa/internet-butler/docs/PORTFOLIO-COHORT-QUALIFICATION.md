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
