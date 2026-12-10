# Native Expected SARSA — parity research checkpoint, 2026-12-10

Source-owned additive research for the original Rokoko 2D synthetic arena. Original source commit `7eb668b68ee5f294363f7d2ab2f0f7ad801db2f4`, `td_agent.py` Git blob `2a89f5a697acf7d1b4b011bbd236a14154b38665`, `arena.py` Git blob `3f64453144ef38008b42af1e3c10f02022cded74`. Both complete original source blobs were reconstructed and independently Git-hashed; the replay imported the original 6,238-byte training prefix, subsequently byte-compared against the exact full blob. No original owner source was changed.

The dependency-free Rust module ports sparse Expected SARSA, all 22 observable tile families, stable tie-breaking, guarded proposal, clipping, validation and bounded/atomic sparse updates. The parity driver retains the historical successor mask (seven non-abort actions); the generic kernel separately supports guard-aware successor masks. The original controller forces REOBSERVE when stale and ABORT when deadman is false, while its TD target can still use the seven non-abort moves. This is a target-policy inconsistency, not a physical-safety defect claim. The guard-aware candidate is not yet trained or qualified; the historical policy is not replaced.

Linux x86_64 Rust 1.100.1 (`20ddd01716a87c0fcf06ae4752d85a4abc15bcdf`), verified Nexus Artifact Bridge native archive SHA256 `95f28ed580d4aa686625eb5813276f71e1c2f32e1a1a449c11f3dcb51260495b`, WASM standard library archive SHA256 `8021de8ffd8f11cd1f745fc9ea3cb3f48f6f4de453684aea7fd6e6d75c37a1f1`; all five native component digests checked. Isolated prefix install, no Mac, new spend or UpCloud job. The full launcher was not run; its pinned Drive transport and component hashes were reused directly.

## Reproduction from this directory

```sh
rustc --edition 2024 --test expected_sarsa.rs -o /tmp/rl-tests && /tmp/rl-tests
rustc --edition 2024 -O --test expected_sarsa.rs -o /tmp/rl-tests-opt && /tmp/rl-tests-opt
rustc --edition 2024 --crate-type lib --target wasm32-unknown-unknown -O expected_sarsa.rs -o /tmp/rl.wasm.rlib
rustc --edition 2024 -O replay.rs -o /tmp/rl-replay
python3 verify_reference.py ../td_agent.py /tmp/rl-replay 6000
```

Python is only the original reference/test harness, not a dependency of the Rust learner. The replay compares the original training trajectory, not independently chosen closed-loop training actions. Results: normal/optimized 7/7 each; WASM compilation only, no browser execution. 6,000 original training worlds, 354,491 transitions, 15,597,604 tile comparisons, 5,671,856 Q comparisons, 0 tile/greedy/weight-count mismatches, max delta and Q error 2.4868995751603507e-14. 10,216 stale successor observations. Original training outcomes (3,516 successes, 823 unsafe) are not candidate generalization or safety qualification. The 1,024-world smoke run overlaps the larger run and must not be added as independent worlds. Neither run evaluated development, calibration, test or OOD lockboxes. No checkpoint promotion, hardware safety, release or production activation. No full repository suite run.

The next research phase should freeze a new development-only, group-disjoint protocol for legacy vs guard-aware targets and matched-guard constant, independently compare reward and unsafe outcomes, and refuse promotion on failed gates. Do not tune against exposed historical lockboxes.
