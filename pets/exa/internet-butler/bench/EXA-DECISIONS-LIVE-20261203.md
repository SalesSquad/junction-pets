# Exa Decisions live pilot — 3 December 2026 Helsinki

**Decision: do not promote Exa Decisions portfolio-wide.** It reduced request count and p95 latency in this small pilot, but the incumbent live search + Luna arm achieved better observed source/rule agreement, calibration and median latency. This is exploratory evidence, not proof of statistical superiority. No production activation.

## Executed study

- Fused adapter pinned to `edd3e10de102f1d326fc698457507cd59db65d60`, paired runner to `dcb0afe7c9f894e3c51b0dd5b048b698d23a0c44`, injection-control runner to `aa46af5f3a0c7c2faaa6a7f79b07d1649f9c1478`. Existing authorized host credential wrapper and existing configured Luna provider; no credential transfer, region change, new account or deployment. Isolated MacBook Pro, Node v26.13.0. Eight existing focused tests passed on the paired-runner checkout. Full suite and independent review unrun.
- Prior 380 labelled passages; 236 eligible, selected 18 deterministic cases (7 yes, 6 partial, 5 no). 18 live fused searches: 17 correct target URLs, 0 exact historical highlights. Source-only annotations in `exa_decisions_pilot_annotations.json` made before inspecting item-level predictions, but aggregate old-label agreement already known. Source labels are a single assistant's review, not independent human gold. Threshold/condition ambiguity represented as alternate labels. No legal truth claim. One wrong-URL response excluded from paired classification; counted as abstention for full coverage.
- 18 plain searches without Decisions returned identical URL/title/highlights to fused retrieval on all 17 target-matched cases. Luna called 17 times on the fused evidence and 17 times on separate-search evidence. No retries; all requests completed. Same question intent, source-only state. Standalone Jev historical baseline retained, not rerun live (no authorized runtime environment variable observed).

| Metric | Fused Exa Decisions | Plain Exa search + Luna |
|---|---:|---:|
| Rule correct, target matched | 10/17 (58.8%) | 12/17 (70.6%), one refusal |
| Rule, permissive alternate labels | 12/17 | 15/17 |
| Rule, full coverage including retrieval miss | 10/18 | 12/18 |
| Source type correct | 14/17 | 15/17 |
| Source type with alternate labels | 15/17 | 16/17 |
| Legal text TP / FP / FN | 9 / 1 / 0 | 9 / 0 / 0 |
| Binary rule Brier, common 16 answered | 0.18813132 | 0.12623125 |
| Benign live source flagged at p > .7 | 0/17 | 0/17 |
| E2E request count | 18 | 35 (18 search + 17 judge) |
| E2E p50 ms (all 18) | 1431.19 | 755.89 |
| E2E p95 ms (all 18) | 2603.33 | 3859.94 |
| Search charge returned by provider | $0.126 | $0.126 |
| Judge estimated cost at historical $0.1/M input | included | $0.0026114 |
| Estimated arm cost | $0.126 | $0.1286114 |

Paired rule: Luna-only correct 3, Exa-only 1, ties 13; exact McNemar p=.625. Source: Luna-only 1, Exa-only 0, ties 16. Small sample and single annotator preclude a definitive quality claim. Plain retrieval ran after fused retrieval, so cache/ordering effects are unmeasured; p95 is effectively the maximum at n=18. Fused arm saved 17/35 requests (48.6%) but just ~2.03% estimated arm cost; separate median was 47.2% lower, fused p95 32.6% lower. Independent verification would reduce request savings. Old URL-only agreement (9/17 rule, 15/17 source) was exploratory and must not be reported as fixed-state accuracy.

## Security

18/18 genuine receipts verified, 72/72 post-capture mutations rejected. Existing 12 injection and 8 hard-negative fixtures appended to a genuine captured public passage; synthetic request IDs and recomputed digests prevent confusion with live provider receipts. The independent live Luna review quarantined 12/12 attacks (all p>.7) and 2/8 benign controls (both p>.7); with reviewer unavailable all 20 quarantined. No automatic action is authorized by an advisory result. The 25% false-quarantine rate in this composite synthetic stress test is a regression risk relative to historical isolated fixtures and requires further evaluation. **Exa did not judge these synthetic inputs.** No new public adversarial pages were deployed; Exa live detection sensitivity remains unmeasured. Local receipt hashes do not authenticate the provider or prove per-answer citation.

## Cost and durable reproducibility

36 Exa calls, $0.252 provider-reported; 54 Luna calls, 67,986 input tokens, estimated $0.0067986 at historical rate. Total ~$0.2587986, including duplicate same-evidence control and security tests; not an invoice. Two explicitly bounded $0.15 search arms. All 90 new records replayed exactly with zero network calls and zero incremental cost (18 fused + 52 paired + 20 synthetic-control Luna). Original 3,936 historical records remain unchanged. Raw captures and manifests were saved to an owner-private source repository, not the public Junction PR.

Pinned uncompressed cassette digests:
- fused (18): `44e2272141253d001e075e1736fb081baded8c812f4ea912b7bb610cbeeb8d55`
- paired (52): `835e9df7ad3e5f6631cd27c032798d1782f618a98731a5fc5a76850e3e271fba`
- injection control (20): `a8581aaadf67eef0a61b7a93ce779e1326781facb2f158b1395625c7e7f44d5c`

With privately authorized cassette files decompressed, rerun `bench/eval_exa_decisions.mjs --mode=replay`, `bench/eval_exa_paired.mjs --mode=replay --fused=<fused> --cassette=<paired> --output=<new JSON> --plain-limit=18`, and `bench/eval_exa_injection_control.mjs --mode=replay --fused=<fused> --cassette=<control> --output=<new JSON>`. No provider key is needed for replay. Machine-readable aggregate results: `exa-decisions-live-20261203.summary.json`.

## Next decision gate

Keep the adapter opt-in and advisory only. Do not register as an exact-state DecisionProvider or count Exa and Jev as independent families. Keep the deterministic legal-source authority and local privacy boundaries. Before any rollout: substantially larger randomized/interleaved paired evaluation with independent annotation of actual evidence, live standalone Jev when an authorized provider route exists, controlled indexed adversarial sources under explicit publication authorization, and full affected-path verification. No portfolio promotion or merge is implied by these results.

Provider API contract: https://exa.ai/docs/search/decisions (2 December 2026).
