# Frozen-behavior evidence

- Immutable Junction source: `4f487d9a242838c0e751f418ee360b3b0d35b8da` (actual `git rev-parse HEAD`, exit 0).
- Original: `(cd solutions/bahn-freight-optimizer && python3 -m unittest -v test_optimizer.py)` — exit 0; 13 passed (2026-12-03 UTC).
- Differential/negative reconstruction: `(cd research/junction-factory-reconstruction-20261203/industrial-motion/bahn-freight-optimizer && python3 -m unittest -v test_candidate.py)` — exit 0; 3 passed. The independently implemented planner is compared with the imported immutable original for full quote row data and three abstention classes.
- Retained counterexamples: driver reliability 8900 => `ABSTAIN`; cancelled request => `ABSTAIN`; nonempty dealer note => `ABSTAIN`; extra top-level schema field => `ValueError`.
- Source blob bindings and coverage gaps are in `capability-ir.v0.1.0.json`. This is an intermediate candidate because no existing Factory Product IR or Axiom Agent IR was found in the inspected workspace. It does not qualify official simulation, dispatch, company data, nested-schema completeness, event replay, release fees, or UI behavior.
