# Exa Decisions experiment (2026-12-02 UTC)

Experimental opt-in only. Existing DecisionProvider and Cassette are reused; no production provider registry, legal authority, warrant, permission, or deployment changes. Exa's December 2 API searches and judges its own highlights, not caller-supplied frozen state. The adapter rejects generic state, images and non-HTTPS targets, checks exact URL and request ID, validates probabilities, records request/response/evidence digests, and exposes advisory decisions only. Hashes are local integrity checks, not provider-signed citations or evidence of which highlight caused an answer. Missing or uncertain independent injection review quarantines. Even a low-risk review cannot authorize an action. Jev via Exa is not an independent model family from standalone Jev.

## Protocol
- Source: original bench/DECISIONS-EVAL.md; same 380 items, Haiku/GPT consensus and saved Luna/Jev result JSONs. Deterministic round-robin across consensus yes/partial/no labels, pilot 18 (actual 7 yes, 6 partial, 5 no; the eligible no stratum is exhausted). Query contains public target URL and benchmark question only; reference rule is trusted public test criterion, not retrieved text. Strict paired metric requires exact URL, title and full historical clipped highlights. URL-only metric is exploratory, not fixed-state accuracy. Report refusals and retrieval drift; no claim of calibration at zero exact matches.
- Existing Cassette format, new namespace exa.decisions.live/v1; synthetic fixtures use a distinct namespace. Historic provider recordings are not Exa responses. Replay is default and costs nothing. Baseline-only: node bench/eval_exa_decisions.mjs --mode=baseline --limit=18 --output=/tmp/exa-baseline-new.json replays the original adaptive cassette and recomputes both saved providers on the identical pilot and eligible cohort.
- Live: use already authorized existing Exa provider access; never move credentials, change region or retry a failed or uncertain request. No private data. EU and HIPAA routes unavailable per provider documentation. Explicit budget and new cassette required. Budget preflight uses documented auto search price $0.007/query; actual response cost is preferred; stop before next request if observed cost exceeds allowance. No automatic retries. Record failures separately. Do not treat estimate as invoice or absolute billing guarantee.
- Run: node --test test/exaDecisions.test.mjs. Public pilot: EXA_DECISIONS_PUBLIC_AUTHORIZED=1 scripts/with-exa-key.sh node bench/eval_exa_decisions.mjs --mode=record --limit=18 --budget-usd=0.15 --cassette=/tmp/exa-decisions-live.jsonl --output=/tmp/exa-decisions-report.json (existing authorized keychain host only; use a unique new path). Replay same arguments with --mode=replay and separate output; no key needed.
- Injection tests exercise malformed responses and hostile synthetic content, fail-closed routing, mutation detection and cassette separation. They are NOT measurements of Exa's live detection rate. A later authorized controlled public-page test and independently labeled returned highlights are required. No portfolio rollout until paired non-inferiority (accuracy and Brier), source provenance and adversarial checks hold, and measured end-to-end search+judge latency/cost improve against both existing providers. Existing legal allowlist remains authoritative.
- Source: https://exa.ai/docs/search/decisions (updated 2026-12-02). No independent provider model revision disclosed.

## Executed evidence (2026-12-02 UTC)

Source tested: 5eecd63e4e1ad4a178b3c151d80a3c761d76dc05. Authorized MacBook Pro isolated temporary workspace; Node v26.13.0; 41 Git blobs downloaded and independently checked against Git object IDs. Eight focused tests passed. No full monorepo suite or production activation. Live execution command blocked by tool safety checks before provider execution; credential was not exported, no retry or alternative route attempted. Exa live requests: zero; new Exa accuracy, Brier, p50/p95, cost and model-level injection detection: not measured. Missing new cassette failed closed, with zero requests. The old adaptive cassette SHA-256 b67edbb422c34e7c12f09cc983481f742074127959b07de08b9b2046b2b28724 had 3,936 records, all replayed exactly (1,968 each Luna and standalone Jev); 0 mismatches, 0 provider calls. No Exa Decisions records exist in that cassette.

Recomputed historical scores from the actual stored labels (agreement with consensus, not independent gold truth):

| Cohort | Provider | Rule | Source | Brier | Legal TP/FP/FN |
|---|---|---:|---:|---:|---:|
| Eligible 236 | Luna | 220/236 | 218/236 | 0.049189 | 107/0/15 |
| Eligible 236 | Jev | 204/236 | 234/236 | 0.054520 | 122/0/0 |
| Pilot 18 | Luna | 14/18 | 16/18 | 0.055100 | 9/0/1 |
| Pilot 18 | Jev | 13/18 | 18/18 | 0.038533 | 10/0/0 |

Pilot IDs: 1,0,90,3,11,123,5,12,126,6,17,130,7,23,191,9,35,10. These are selected before live scoring. Exa auto-search 18 requests at documented $0.007/request would be an estimated $0.126 before any additional cost. This is a forecast, not an invoice; baseline judge-only estimates cannot be compared to search+judgment cost as if identical scope. No portfolio promotion; resume with exact-source public-only live provider runner through an explicitly permitted execution surface, independently relabel drifted highlights, then run an actual paired search+judge end-to-end arm and controlled live adversarial pages. No credential workarounds.


## Follow-up live study

The initial execution blocker was resolved on 3 December 2026 Helsinki. See [the completed live pilot and paired comparison](EXA-DECISIONS-LIVE-20261203.md). This supersedes the earlier 'not measured' state for the fused and live Luna comparison metrics, not for standalone Jev, live Exa adversarial sensitivity or portfolio qualification.
