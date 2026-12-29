# EvidenceShift v1: source-pinned version and withdrawal diagnostic
Date 2026-12-08. Owner-private source research only. Source facts are narrowly projected scalar declarations from 11 actual SalesSquad project repositories, not claims about production readiness, real-world outcomes or current deployment. No raw manifests, credentials, personal data, external provider outputs, QASPER text, or human labels. This is a closed-world deterministic evidence corpus, not independent semantic gold, not training clearance, and not a qualified model.

The same exact question and target value are retained across five cases: current observed source, prior observed source (eight first-parent ancestors, exact Git commit), explicit synthetic withdrawal, explicit synthetic changed scalar, and explicit synthetic contradiction. Field absence means unknown about the proposition from that supplied evidence only, never globally false. The synthetic evidence source reference is the observed basis; it does not certify the manufactured replacement. Prior missing files are tree-pinned with exists=false and null blob/byte hash, not invented source hashes. Only exact typed scalar or collection cardinality is extracted. String, integer, and boolean are distinct. The question requires equality, not inference.

11 distinct project-family splits: six reserved train families (25 pairs), two dev families (6), three test families (14); training is not admitted. There are 45 source-field question units, not 225 independent samples: 225 paired cases are expected, 90 observed snapshot cases and 135 constructed counterfactual controls. Prior observed labels: 38 stable supports, two genuine refutations, five unavailable fields/files. Current questions all support their exact target by construction. This small held-out set is far below product qualification size; common manifest/fixture conventions may recur across projects, and source-family independence does not imply independent human annotation or disjoint model pretraining. This is for regression/ablation only.

The actual history includes Diagram Studio version 0.4.0 -> 0.5.0, native modes 7 -> 15, newly present NativeDesignLab Kide composition and calendar manifest, and newly present RiveMotionKit motion-genome manifest. These are observed source changes, not fabricated versions. Others are retained stable controls. No promotion, training or autonomous decisions.

Verification performed on permitted CI03 Linux Python 3.12.3. Source builder verifies exact current/prior tree, Git blob SHA-1 and raw SHA-256 on the scoped source files, or exact absent path in tree. Same source dataset reproduced byte-for-byte using explicit stored pins. Independent oracle recomputes all labels from typed evidence values and rejects invalid provenance, foreign source refs, family collisions and altered research boundary. Eight tests passed in normal and optimized modes.

Replay with authorized task-local checkouts of exact pinned source commits, arranged as OWNER_DIR/<familyId>:
```sh
python3 bench/datasets/evidence-shift-build-v1.py --owners OWNER_DIR --pins bench/datasets/evidence-shift-v1.json --out /tmp/evidence-shift-replay.json
cmp bench/datasets/evidence-shift-v1.json /tmp/evidence-shift-replay.json
python3 -m unittest discover -s bench -p test_evidence_shift_dataset.py
python3 -O -m unittest discover -s bench -p test_evidence_shift_dataset.py
```
The generator never downloads source or invokes model providers. No unrelated project code is copied into the dataset.
