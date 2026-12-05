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
