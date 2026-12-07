# Butler audit review canary

Offline engineering audit triage, not a feature launch. This uses the existing
Butler typed encoder, not a new inference service or model router, and the
existing Agent Foundry paired grader-input verifier. It never schedules tasks,
edits projects, interprets a finding as authorization, or opens network routes.

The curriculum reconstructs material mechanisms seen in the portfolio correction
wave: stale UI state, feedback erased by refresh, cursor starvation, evidence
loss after restart, Work/lease scope, canonical solver output and old receipts,
numerical estimates, and scope of runtime test evidence. Product, infrastructure,
and numerical workers supplied synthetic examples and separately reviewed answer
criteria. No private customer content, financial records or production traces
entered training. Controls include correct versions of similar cases.

## Reproduce

From the Butler subtree, use the existing research Python dependencies (NumPy,
SciPy, scikit-learn) and get `evals/benchmark.py` from exact Agent Foundry
[`e37b1f24`](https://github.com/SalesSquad/agent-foundry/blob/e37b1f24c6a68954a92d95f3a5222c10a7d284e5/evals/benchmark.py).
The qualification script rejects another Git blob. Set `FOUNDRY_BENCHMARK` to
the downloaded exact file. Copy `bench/audit_curriculum/{train,dev}.json` to a
private input area, load the sealed blind inputs into that area and keep the
answer key elsewhere. Use fresh output paths. The fitter accepts only blind
inputs without any answer field. The model and grader must not be registered
in the live Butler router.

```sh
PYTHONPATH=bench FOUNDRY_BENCHMARK="$FOUNDRY_BENCHMARK" \
  python3 -m unittest bench/test_audit_review.py
python3 bench/qualify_audit_review.py --foundry "$FOUNDRY_BENCHMARK" freeze \
  --blind "$DATA/blind.json" --oracle "$ORACLE" --encoder gpu/typed_encoder.py \
  --trainer bench/train_audit_review.py --training-data "$DATA" \
  --frozen-at "$(date -u +%FT%TZ)" --out "$OUT/frozen.json"
python3 bench/train_audit_review.py --data "$DATA" --out "$OUT/fit" \
  --frozen-suite "$OUT/frozen.json" --workers 4
python3 bench/qualify_audit_review.py --foundry "$FOUNDRY_BENCHMARK" grade \
  --suite "$OUT/frozen.json" --oracle "$ORACLE" --model "$OUT/fit/audit-advisory-research-model.json" \
  --predictions "$OUT/fit/predictions.json" --expected-predictions-sha256 "$PREDICTIONS_SHA256" \
  --out "$OUT/report.json"
```

Record `PREDICTIONS_SHA256` independently at inference completion before grading.
Case SHA, scenario group, oracle hash, corpus bytes, encoder, checkpoint and
prediction hash are checked in their respective stages. These are byte bindings,
not security or grader-identity attestation. Foundry's `fixture_only` label is
mandatory. Evaluation did not score reasoning quality, autonomous repair, SWE
acceptance, or real product behavior.

## Result on the frozen cohort (retired)

Six fits, four parallel CPU processes: 20 unique examples viewed with six prompt
/ option-order variants, 9 dev examples for selection only, then 24 independent
fixture inputs in 12 disjoint scenario groups. The test corpus is synthetic,
not statistically representative of the portfolio. The trained arm got 13/24,
compared with 8/24 from the same untrained initialization and 10/24 from the
fitted lexical reference. The trained arm introduced seven false findings and
missed two critical controls (one numerical certification claim and one GPU
evidence-limit case), with only 1/12 scenario groups fully correct. No model
was promoted. For a meaningful next evaluation use newly authored scenario
families, harder evidence-limit controls, and a matched rule-based incumbent;
do not select models or tune thresholds on this exposed cohort.

See [aggregate receipt](audit_curriculum/receipt.json). Research weights, blind
fixtures, and the separate answer key are retained as a private offline
evaluation package, not committed. All runtime grants, current routing and
production decisions are unchanged.
