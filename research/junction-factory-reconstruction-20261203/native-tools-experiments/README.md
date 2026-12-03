# Junction → Factory → Axiom: native/tools/experiments lane

## Binding and status

This evidence is bound to actual Git `HEAD` and required source
`4f487d9a242838c0e751f418ee360b3b0d35b8da` (verified as a commit).  There are
no Factory PR 203 or Axiom PR 125 refs/artifacts in this isolated checkout, so
`registry.json` is explicitly an **intermediate, newly derived contract**, not a
claim of Factory IR reuse.  It records a Git tree for each of 13 units and the
exact path, mode, and Git blob OID for every source file in scope.

`reconstruct.py` is an independent standard-library Python candidate, not a
wrapper: it translates representative catalog selection, HF normalization,
RML1 fault transitions, Rokoko lockbox admission, Eve telemetry allowlisting,
Knowledge module admission, and shared canonicalization contracts.  Its CLI is
JSON-in/JSON-out, for example:

```sh
python reconstruct.py catalog.read_selection '"?pet=junction-meta"'
```

`test_reconstruction.py` compares candidate behavior to original Node, Python,
and Rust implementations and re-verifies every recorded blob.  Units without a
portable behavioral oracle (notably the collaboration DOM, Apple integrations,
and host/provider adapters) remain registry-only intermediate IR; this is a
known gap, not silently treated as qualification.  Browser-exported entries
are intentionally left to the browser-bundle lane.

## Derived typed unit/behavior inventory

| Unit | Portable algorithm/state | Native/host boundary or gap |
|---|---|---|
| catalog | selection and WebMCP projection; 11 tests | UI/browser export excluded |
| collaboration-demo | transcript/team projection IR | DOM/browser; no dedicated root test |
| knowledge-os | fail-closed handler and exact snapshot selector; 8 tests | real private authorization/readers |
| meta-lens-apple | Core evidence/epoch/session state | macOS/iOS CryptoKit, ARKit, SwiftUI, DAT/device |
| mission-control | status normalization/filter and projection; 19 tests | Playwright/DOM smoke |
| craci-repo-audit | bounded bundle/scan/cloud admission; 16 declared tests | release/provider/analyzer effects forbidden |
| earned-trust | packet build/attach/integrity; 10 Python tests | macOS TrustCore/SwiftUI (11), pinned .NET harness |
| rml1-sim | deterministic Rust faults + Python reconcile/campaign; 19 tests | Factory/Chibi checkout integration |
| hf-intents | normalization, grouped split/config, cloud lifecycle; 33 tests | dataset/ML deps and expired provider campaign |
| rokoko-headtohead | split lockbox, source/weight verification, paired bootstrap; 20 tests | real run needs frozen external checkouts/weights |
| eve-chibi-agent | proposal-only capabilities and telemetry sanitizer; 15 tests | Node 24/pinned Eve; real model/OTLP forbidden |
| lib-shared | artifact/catalog/eval/collaboration/export/link projections | shared intermediate contracts; tests live elsewhere |
| pet-collaboration-contract | closed request/receipt shapes and host adapter | shape checks are not authorization |

## Actual source-suite evidence (safe local runs)

The source/test audit inspected implementations as well as READMEs. No real
provider, credential, deployment, publication, model, device, or external
checkout action was performed.

| Command | Outcome |
|---|---|
| `node --test apps/catalog/src/webmcp.test.mjs` | 11 passed |
| `node --test apps/knowledge-os/host-adapter.test.mjs` | 8 passed |
| `node --test apps/mission-control/status-model.test.mjs apps/mission-control/server-projection.test.mjs` | 19 passed |
| `python -m unittest discover -s tools/craci-repo-audit -p 'test_*.py'` | 14 passed, 1 failed, 1 error: missing `certifi` and scanner command infrastructure |
| `python -m unittest tools.earned-trust.packet.test_packet_integrity` | 10 passed |
| `python -m unittest discover -s tools/rml1-sim -p 'test_*.py'` | 14 passed |
| `cargo test --offline --manifest-path tools/rml1-sim/Cargo.toml` | 5 passed |
| `python -m unittest discover -s experiments/rokoko-headtohead -p 'test_*.py'` | 20 passed |
| `python -m unittest discover -s experiments/hf-intents -p 'test_*.py'` | 29 passed, 3 errors, 1 skipped: hard cutoff and missing `pyarrow` |
| `node --test templates/eve-chibi-agent/tests/*.test.mjs` | 9 passed, 2 failed before 5 exporter registrations: Node 22 and missing pinned Eve/OTel dependencies |
| `swift test --package-path apps/meta-lens-apple` | pre-test host failure: Linux lacks CryptoKit; 20 declarations not executed |
| `swift test --package-path tools/earned-trust/macos --filter TrustCoreTests` | pre-test host failure: Linux lacks CryptoKit; 11 declarations not executed |

Counts above retain failed/skipped/pre-registration distinctions rather than
inflating portable coverage. Generated Cargo/Swift build output is not part of
this evidence directory.
