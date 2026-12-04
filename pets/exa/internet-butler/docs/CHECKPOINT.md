# Internet Butler consolidation checkpoint — 2026-12-04

Status: source/ownership checkpoint, not a release or completion certificate.

## Canonical repository and source layout

The owner-directed maintained location established by junction-pets #302 and #304 is `pets/exa/internet-butler/` on `SalesSquad/junction-pets:main`. The standalone repository is the historical/demo source. No separate product fork or duplicate runtime should be developed.

| Path | Responsibility |
| --- | --- |
| src/decide | Typed judgments and compiler; experimental search results are advisory |
| src/authority, src/lib/council.ts | Existing consent/grants/egress authority |
| src/warrant, src/timetravel | Source-bound verification and temporal legal evidence |
| src/memory, src/eval | Evidence retention and replay |
| src/ui, relay | Existing product UI and host transport |
| gemma, gpu | On-device and training workloads; model weights external |
| bench, test | Research fixtures, receipts, focused and product tests |
| scripts, docs | Existing operation and checkpoint guidance |

Keep tracked historical datasets/results in place. Do not bulk-move or delete pinned evidence. New bulky generated results belong in approved private artifact storage, referenced by digest.

## Exact observed PR inventory

| Repository | PR | Observed head | Disposition at checkpoint |
| --- | --- | --- | --- |
| internet-butler | #1, #2 | historical | merged in standalone and synced to junction-pets #296 |
| internet-butler | #3 | historical | merged navigation guide |
| internet-butler | #4 | cc74ef3e448b72a5dee7b87e9d8dad17b1eb4503 | open draft; exact Linux parity module 6/6 and 31 synthetic checks; canonical transfer/full adapter regression pending |
| junction-pets | #296, #302, #304, #305, #348 | historical | merged; #311 superseded by #348 |
| junction-pets | #406 | f1ce4a0668262dbab95b701fde03e09c33126c24 | open draft; separate experimental Exa research; no generic judge registration or production activation |
| junction-pets | #407 | ad1f8f2bb27fbbc839c2edb2412057851214985a | open draft; V3 product and research; independent changed-risk review, latest full suite and live readiness outstanding |

Observed canonical base: `4f487d9a242838c0e751f418ee360b3b0d35b8da`. Standalone base: `72828f6c1bbc042da48720b61b43f42d8993f40f`. Re-read all heads before integration.

## Integration order and acceptance

1. Reconcile #406 search-scoped research with #4's validation and public RFC benchmark. Preserve exact historical receipts and separate benchmark from production authority. Do not treat repeated questions as independent calibration. Use a single maintained search-scoped adapter; benchmark utilities are not providers.
2. Transfer the distinct #4 identity/missing-answer fixes into the existing canonical typed decision contract after exact source comparison and focused regression. Preserve all stricter canonical behavior.
3. Reconcile #407 against current main, preserve default-off research endpoints and grant/receipt/temporal fences, run exact changed-risk and existing required suite/review. Do not claim live authority, model promotion, or deployment from a source merge.
4. Record actual main commits, remaining blockers and reproducible evidence here. No new PR for ordinary Butler work; see ../AGENTS.md.

Evidence: [standalone #4](https://github.com/SalesSquad/internet-butler/pull/4), [canonical #406](https://github.com/SalesSquad/junction-pets/pull/406), [canonical #407](https://github.com/SalesSquad/junction-pets/pull/407). Knowledge OS prior Linux qualification: `287c3a914406a2b82851936e884355fe58796b5f02efaf6efe700018bab66d1d`.

No paid provider calls, activation, credentials, release, branch deletion or CI changes in this checkpoint.
