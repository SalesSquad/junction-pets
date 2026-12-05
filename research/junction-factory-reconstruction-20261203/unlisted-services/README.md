# Unlisted services reconstruction — 2026-12-03

This lane reconstructs the seven directories omitted by the prior registry. The actual local Git `HEAD` was verified as `4f487d9a242838c0e751f418ee360b3b0d35b8da` before analysis. Every `ir.json` pins each inspected implementation/test with its Git blob SHA-1 and labels the result an **intermediate contract**, because no reusable Factory IR was present in this checkout.

## Contents and execution

Each unit contains machine-readable `ir.json` plus an independent candidate (it imports no original service). The candidates intentionally implement a small executable algorithmic core rather than wrapping Junction. Run the Node differential suite with `node --test research/junction-factory-reconstruction-20261203/unlisted-services/differential.test.mjs`; run the Python differential suite with `python3 -m unittest research/junction-factory-reconstruction-20261203/unlisted-services/provider-pilot/differential_test.py`.

## Evidence from the pinned originals

| unit | command | observed outcome |
|---|---|---|
| chibi-bridge | `node --test services/chibi-bridge/bridge.test.mjs` | 23 pass, 0 fail/skip/todo |
| eval-runner | `node --test services/eval-runner/runner.test.mjs services/eval-runner/public-behavior-capture.test.mjs services/eval-runner/haiku-public-smoke.test.mjs` | 40 pass, 0 fail/skip/todo |
| experiment-registry JS | `node --test services/experiment-registry/registry.test.mjs services/experiment-registry/inbox.test.mjs` | 27 pass, 0 fail/skip/todo |
| experiment-registry Python | `python3 -m unittest services/experiment-registry/test_auto_sync.py services/experiment-registry/test_verda_collect.py` | environment-blocked: 7 setup errors because `/private/tmp` is absent on this Linux executor; no test body ran |
| fleet-control | `node --test services/fleet-control/index.test.mjs` | 11 pass, 0 fail/skip/todo |
| pet-adapters registry | `node --test services/pet-adapters/registry.test.mjs` | 45 pass, 0 fail/skip/todo |
| pet-adapters Aiven | `node --test services/pet-adapters/aiven/adapter.test.mjs` | 29 pass, 0 fail/skip/todo |
| provider-pilot | `python3 -m unittest services/provider-pilot/test_pilot.py` | 22 pass |
| submission-gate | `node --test services/submission-gate/gate.test.mjs` | 21 pass, 0 fail/skip/todo |

## Known gaps

* Candidates cover a differential-testable core, not every effectful path. In particular they do not reconstruct Chibi cryptography/replay storage, model invocation/capture, registry filesystem transactions/auto-sync, provider HTTP, authenticated fleet adapters, the 34 imported pet algorithms, or full Git tree submission verification.
* Junction callbacks and receipts are injected claims; these services cannot independently authenticate Chibi, provider, GitHub, cloud, or model identity. Source SHA syntax is not source provenance.
* The pet registry is an intermediate routing contract dependent on 34 algorithms outside its directory. The Aiven candidate reconstructs only deterministic ranking, not optional public fetching.
* Experiment registry duplicate-key/path-race/distributed-lock limitations and submission gate heuristic-DLP/TOCTOU limitations remain. Fleet runtime eligibility is deliberately always false. Model evidence remains unqualified.
* No network, secret, provider, deployment, promotion, remote write, live capture, or publication action was performed.
