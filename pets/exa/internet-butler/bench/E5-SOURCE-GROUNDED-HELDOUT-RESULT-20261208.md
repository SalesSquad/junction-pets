# E5 shortlist → exact source audit — sealed heldout result (8 December 2026)

**Rejected for support/decision use.** Better source retrieval did not solve
entity/field scope binding. Preserve current lexical and abstention policy;
this branch is a private research candidate only.

## Frozen candidate and independent experiment

- Model uses exact prior E5 INT8 CPU variant from
  [offline qualification](https://github.com/SalesSquad/junction-pets/commit/321f235ff507bd2596cc6a8d5b87f4231f664984),
  same official MIT model revision and verified task-local wheels/cache.
  No new installation, network/provider inference, cost, training, model
  weight change, default wiring or release.
- Candidate algorithm frozen `37b0e9cc590c44e727472815e27a1d9071f5e3c3`
  before independent worker input, source families or labels. Ranking and
  prediction harness frozen `6cb1a56ff0d4c0d095e814db33c03157955bf83f`;
  strict scoring code frozen `cee7c5493d0d7d072ee81963d19515f0982fd480`.
- Independent Notes owner label-free manifest frozen
  [32b6b4ae](https://github.com/SalesSquad/Taskupankki-Notes/commit/32b6b4ae2d22c4c45f928476239270273bf00f93).
  Four real source groups (3d-hahmot, Notes data schema, widget-lab,
  Pelipaja), three actual Git synthetic controls, 11 documents, 38 authored
  EN/FI rows. Exact source and answer byte replay independently checked,
  no training/development labels admitted. Materialized private input
  SHA256 `8c5e519de6c4afe62a37b20154226a6ad0d9d3455884f9b8c0030584e8342cb6`.
  Distinct source paths/groups from earlier Notes56/fresh40/TyDi; not
  independent human semantic gold or population-scale qualification.
- Exact CI04 raw predictions/commitment **written before label release**:
  [abb525fb](https://github.com/SalesSquad/junction-pets/commit/abb525fbb46691082e368654cc836ebbbe9f2f9c),
  commitment SHA256 `9946670e7f3aca619df5b153460f49540ac039791570106c549e6e1a81ffe7af`,
  normal full raw prediction SHA256
  `a7a7ec17f3851cd4f974e1b4360d3e72438e32c5a042c5f75da7bba4e9943343`,
  actual replay SHA256
  `7862e58e475398f9527510621b0341d74ca15b92af2a62591c6b5e1537ffb237`.
  Both E5 ranks/score rows, vector batch digests and source-audit predictions
  repeated identically excluding timing and timing-derived rank receipt
  digest. Only metadata + value/spans SHA retained in commitment; no raw
  source bodies, vector arrays or weights committed.
- Original sealed labels released after commitment readback at
  [Notes 5e70742b](https://github.com/SalesSquad/Taskupankki-Notes/commit/5e70742b747254b205c4af70fc4e65275c661ca8)
  with wrapper SHA256 `e019a6ff33b4ce2fa8697aedf01b61266cdd53fe5fddc487997681b39a417ee0`.
  Deterministic extraction of wrapper.labels, UTF8 JSON sort keys compact
  + LF: `ef0e80b2e0c9c24e967f6052f27cefeaa319ef27721921f720bd19431e60c2ea`.
  No answer relabel or algorithm change after release.

Actual 20 present, 16 unknown (including source-scoped withdrawals and
unsupported free-form control), 2 synthetic conflicts. Exact selected
source IDs, byte spans and literal values required; state-only agreement
insufficient. Same-value duplicate labels can require two citations.

## Actual result

| Arm | Strict correct / 38 | Correct known / 20 | Accepted | Wrong supports | Unknown correct / 16 | True conflict / 2 |
|---|---:|---:|---:|---:|---:|---:|
| Lexical top3 + exact guard | 23 | 9 | 16 | 7 | 12 | 2 |
| E5 top3 + exact guard | 23 | 9 | 17 | 8 | 12 | 2 |
| Full exact selector (no rank gate) | 24 | 10 | 18 | 8 | 12 | 2 |
| Evidence blind | 16 | 0 | 0 | 0 | 16 | 0 |

E5 raw present target rank improved: top1 14/20 vs lexical11/20,
top3 19/20 vs17/20. But exact support precision E5 **9/17 = 52.9%**,
lexical9/16 =56.25%, full10/18=55.56%. E5 correctly captured 4/10 EN and
5/10 FI, wrong supports 4 per language, 6/8 unknown correct each. Four
unknown → present errors, four present → wrong/extra exact spans, four
false conflict calls on source-scoped positive rows, three present →
unknown; no malformed input refusals. True conflict detection 2/2 is
not universal disambiguation. Model accepts source identity only as an
advisory retrieval hint; never semantic/current-state support.
The exact byte hash and Evidence Kit replay establish that a literal exists
in those source bytes, not that it answers the intended entity/question.

**Decision**: do not promote. A context field/anchor alone is insufficient:
same anchor or value can belong to a different widget/entity, scope or
source version. Whole-pool conflict scan also creates spurious conflict
when sources describe distinct entities. The next independently
evaluated design should require a caller-bound source/scope/entity identity
and source-native field key with explicit query scope, or remain unknown;
do not tune this now exposed panel or turn E5 confidence into proof.
No genuinely separate admitted training set was available in this task.

## Verification

UpCloud CI04, CPUExecutionProvider E5 ONNX1.24.3 / tokenizer0.22.1 /
NumPy1.26.4, 11 documents +38 questions = 49 valid vectors per pass,
zero truncated/invalid; first model load 213.05ms, passage batch248.35ms,
query84.71ms. Actual Node24.22.3 existing `localSourceAudit.mjs` blob
`ea9d5858fa26b64c9525a49073a49543f2391111`. All 8 synthetic regression
tests passed, actual three-state E5/lexical/full/evidence-blind smoke passed.
Normal and optimized 38-row actual model/prediction replay matched; terminal
job `8fb31dca1b738b1d` exit0. Existing audit+replay invoked for every arm
(all 152 rows), exact source bytes matched and extraction replayed, zero
invalids/no human review. Frozen scoring code normal/-O byte-identical
result SHA256 `01d99733c44a57763b9b678e5c361867cf1e65548e2ec363a124e1cef5be46bc`.
The metadata evaluation receipt holds all 38 case outcomes. This is negative
research evidence, not an authorization layer, trained model or completed
product integration.
