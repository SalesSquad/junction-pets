# Frozen-behavior evidence

- Immutable Junction source: `4f487d9a242838c0e751f418ee360b3b0d35b8da` (actual `git rev-parse HEAD`, exit 0).
- Original: `node --test solutions/arduino-green-edge/tests/core.test.mjs solutions/arduino-green-edge/tests/measurement.test.mjs` — exit 0; 29 passed, 0 failed/skipped (2026-12-03 UTC).
- Differential/negative reconstruction: `(cd research/junction-factory-reconstruction-20261203/industrial-motion/arduino-green-edge && python3 -m unittest -v test_candidate.py)` — exit 0; 2 passed. Four frozen original evaluations are executed through Node and compared on decision/action; malformed occupancy, energy arithmetic, and overlap refusal are negative checks.
- Retained counterexamples: disconnected sensor => `HOLD`/null action; fractional occupancy => `HOLD`; overlapping interval => `ValueError`; no opt-in manual-off => null action.
- Source blob bindings and coverage gaps are in `capability-ir.v0.1.0.json`. This is an intermediate candidate because no existing Factory Product IR or Axiom Agent IR was found in the inspected workspace. It does not qualify hardware, firmware, physical measurement, active ML, browser, R, or device-proof behavior.
