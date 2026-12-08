# Original typed encoder v2 — entity/source-field scope training (2026-12-08)

**Actual training completed; neural candidate rejected.** Deterministic
caller-bound scope control wins. No runtime/default model changes.

## Exact original model and execution closure

Source `SalesSquad/junction-pets@277eee79ed38a8f3b25555327677fb0c79e20994`,
`gpu/typed_encoder.py` Git blob
`bccd40a5f53658076e9aecfdad8da89f935fa8f3`,
SHA256 `a4825d1299caf74858fd89a501ca8d7c508a672d7308e9674f6f00c4b03a4a1e`.
Existing incumbent `bench/models/typed-encoder-v2.json` exact
SHA256 `2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f`.
Actual load, dimensional checks and nine existing stability/checkpoint
tests normal and optimized passed. Original scorer/fit code unchanged.

Recovered independent task-local Python3.12.3 environment on existing
UpCloud CI04: 5 official PyPI binary wheels, publisher digests verified,
`--no-index --require-hashes --no-deps`, pip check clean. NumPy1.26.4,
SciPy1.14.1, sklearn1.5.2. Lock and exact wheel digests retained; no
global install, paid provider inference, protected devices or new resources.
Actual CPU fit only, not GPU/ANE training.

## New training data and independent split

Pre-fit recipe and source artifacts frozen
[8cec634a](https://github.com/SalesSquad/junction-pets/commit/8cec634a384de4e4811b48af8e33cf45ae98b619).
39 pinned public npm package versions queried through official publisher
registry/tarball path; 27 admitted, 12 rejected for incomplete identity,
rights or scope. Exact tarball SHA512 registry integrity verified before
reading only package.json and license bytes; no dependency/code execution.
MIT/BSD-2/BSD-3/Apache-2.0 declared license and matching license text checked
per admitted tarball. Metadata includes publisher revision/version,
repo family, exact manifest and license digest/source URL; no raw package
archives or source code committed. Publication/release rights and broader
source-corpus eligibility remain separate. Source record hash
`7eb7bad585a4f7da67dcc1d5f32f8ceee765ab257d29e13b9ab9715c64c444e9`.

Prospective group split by canonical source repo hash: 19 train families
(648 rows), eight development families (210 rows), no family crossing,
all distractors sourced from their own partition. 286 source-derived
positive rows and 572 explicitly synthetic matched source-withdrawal or
counterfactual same-entity conflicting-value controls, balanced three
states within each split and EN/FI question pairs. These are deterministic
construction labels, **not independent human semantic gold**. No exposed
Notes56/fresh40/selector38/TyDi rows used. Input hash
`cf10b311bef7cc652c46f06032410b44b0b43a5f980f33bffb75ab2e2b9e5359`.
All options and same query across matched state variants predeclared,
source records serialized with entity/field/value; no expected answer
value in question. Source evidence-blind control removes all records,
not only target facts.

Actual original `enc.fit` prescribed five epochs/seed20261208/batch64
(55 optimizer steps each) for scratch, warm-start from incumbent and
evidence-blind scratch. Actual normal and Python optimized runs produced
byte-identical three checkpoint files and metric receipt except elapsed
seconds. Checkpoint shape and SHA checked on save/load; no weights promoted.

| Development arm | Correct / 210 | Wrong present |
| --- | ---: | ---: |
| Lexical cosine | 70 | 0 |
| Existing incumbent | 72 | 59 |
| Scratch | 70 | 140 |
| Warm | 71 | 81 |
| Evidence blind | 70 | 4 |
| Caller-bound exact scoped | 210 | 0 |

Predeclared minimum development NLL chose scratch (1.09839; almost chance
3-way); scratch train NLL1.10214→1.09827, warm1.16867→1.08142, blind1.10165→1.09868.
Warm development NLL1.11350, evidence-blind1.09864; no substantive
transfer improvement. **Selected checkpoint is not qualified.** Freeze
[041bbbfa](https://github.com/SalesSquad/junction-pets/commit/041bbbfa4e879f3b3d5aa375e3f7bf556aa7fb05)
before independent heldout input disclosure, receipt SHA
`7eaa6665810d9c68493ca7c0a81a7ac15ba6df3e787b27cad0276a279fae067c`.
New checkpoints retained task-local (not distributed), reproducible from
exact recipe/inputs; scratch
`4f84367f1a805d42564077366747c34ac3ee5228a45ef0ac1c207b76ebba11be`,
warm `480bf2878b4f2ca1121eb3be0e76865486662f7b1d2199221ccf70eacb4d83e5`,
blind `aa5a070c33290d66de9ef2eabf585473d70f9bb4c4811b50a6558ec0f506d143`.

## Independent source-group evaluation

Separate data worker froze public-licensed source projections from CLDR,
Vega-Lite, Chart.js and D3 (four distinct evaluation families excluded
from model training/development by design). 18 exact source blobs,
six publisher license texts independently replay verified, 48 participating
records of 54 extracted, 70 EN/FI questions (35 each), source scope
including authentic version-related conflicts, not synthetic real claims.
Independent heldout label-free Notes
[6ac5c97d](https://github.com/SalesSquad/Taskupankki-Notes/commit/6ac5c97d4e7a2e7af2842b12635041e311a3a247)
wrapper SHA `6f89e2cc1b9340f6d51541a17a9f36962a013e90e6d2c745d48daa5842830ad7`.
Exact Git readback and unwrapped list SHA
`faa4ff758066c1bc9a0b16d1335163a6cb005f725a9073d832f19bd99beca632`.
No expected state/gold before inference, no training on this cohort.
Actual exact `score_prepared`, lexical and scoped controls normal/-O
raw predictions byte-identical, committed/read back
[ea80f95d](https://github.com/SalesSquad/junction-pets/commit/ea80f95d70e303fc6cbedbda1938f17cfef27b0a)
SHA `97e05d21e505fcd2c0978ecd13a8818cb9f955dbdaa7d94b06b6325c0de0309e`
**before** original sealed labels released by independent worker.
Notes labels
[fcdff600](https://github.com/SalesSquad/Taskupankki-Notes/commit/fcdff60054c9bf898e0b38ae8457c335203c55f4)
SHA `28cf2663c2bc490560b983ccd303ac870f38cd4650c475b8e41950a1558e5ce5`,
42 present, 20 unknown, eight authentic scoped conflicting version cases.
Label and prediction state/index mapping validated, no relabel/tuning.

| Frozen heldout arm | Correct / 70 | Present /42 correct | Unknown /20 correct | Conflict /8 correct | Wrong present |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lexical cosine | 8 | 0 | 0 | 8 | 0 |
| Incumbent | 8 | 0 | 0 | 8 | 0 |
| Scratch (selected by dev NLL) | 42 | 42 | 0 | 0 | 28 |
| Warm | 15 | 5 | 2 | 8 | 6 |
| Evidence blind | 20 | 0 | 20 | 0 | 0 |
| Caller-bound exact scoped | 70 | 42 | 20 | 8 | 0 |

Scratch's apparent 60% accuracy is pure all-present majority prediction,
not evidence reasoning; 28/70 false presents. Incumbent and lexical
predict all-conflict, blind all-unknown. Warm 4/35 EN,11/35 FI, no useful
support advantage. Exact scoped algorithm simply checks **caller-supplied
entity + field identity** against source-native record values; its 70/70
is correctness on a structured, source-derived status task, not proof of
autonomous semantic entity extraction, arbitrary claim accuracy or
production safety. Distinguish label construction and source metadata
from human gold. The prior unscoped E5 anchor result was unsafe; this
independent result supports explicit scope binding, not new neural
acceptance authority.

## Reproduction and disposition

Actual dependency/fit/replay/heldout jobs `ce2cba9fec31baeb`,
`5836db0e4e32533a`, `2d2769ca127abb93`, `d732f452c6b4b759`,
`71a8b2283c6eaab6` terminal successful (individual test evidence retained).
No default runtime changed. Exact evaluator normal/-O byte-identical
SHA `bedb70d81d1e091d1266bafcc6e465709b20de189929f733e992271c3c6b16ba`.
Persist metadata-only source records, wheel locks, generation/training
source, fit and frozen prediction/evaluation receipts. No user data,
external action or release. Do not promote; use the original deterministic
scope control only in research until product-specific source-intake and
independent semantic evaluation gates are qualified.
