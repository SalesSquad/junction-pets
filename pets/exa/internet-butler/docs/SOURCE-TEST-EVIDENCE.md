# Internet Butler V2 — Verified Autonomous Execution, wave 1

Status: development candidate, not deployed. Base `4f487d9a242838c0e751f418ee360b3b0d35b8da`; tested code `6220f958195f5bbf5b44f84ad01c21970281f5bc`. This branch is separate from the Exa Decisions research PR #406. No provider changes, production permissions, customer data, deployment or CI activation.

## Temporal authority

- `src/warrant/pointInTime.ts`: strict Gregorian calendar dates, validated CELEX identity and version date, current metadata evidence for entry/end-of-validity, conservative latest staged entry date, exact consolidation selection, no fallback on missing metadata or missing selected text. Base act is considered only when the successful queries show no known consolidation/change and a valid interval. Missing requested article refuses. Legacy CELLAR HTTP identifiers are fetched over HTTPS.
- `src/warrant/artifact.ts`: dated claims must cite official point-in-time endpoints. Exact UK/US dates must equal signed date; dated CELLAR evidence must match the independent receiver-resolved version. Missing resolver, stale/base substitutions, invalid/conflicting dates and lookalike domains fail before document fetch. `/api/official/resolve` uses fresh receiver-side metadata resolution and the demo receiver calls it. This is a conservative metadata guard, not a proof of article-level applicability, completeness of legal amendments, national implementation, case law, or legally authentic Official Journal text. EUR-Lex itself explains that consolidated texts are informational: https://eur-lex.europa.eu/collection/eu-law/consleg.html?locale=en . Metadata interface reference: https://op.europa.eu/en/web/cellar/cellar-data/metadata/knowledge-graph .
- Fail closed: EU cases without enough metadata can now return review-required/unavailable instead of a potentially wrong confident answer. Availability and historical coverage must be measured before activation.

## Agent public-research capability

`POST /api/agent/research`: reuses `runErrand`, existing Council, redaction, evidence filtering, draft and citation checks. Opt-in only. Existing dated-law endpoint and UI remain separate. Only on loopback relay; operator supplies existing authorized strong token through `BUTLER_PUBLIC_RESEARCH_TOKEN`. Default disabled. Hosted writer separately disabled unless explicitly enabled by operator through `BUTLER_PUBLIC_RESEARCH_WRITER=1`. No keys are generated or installed by this change. Local credentials never go to provider egress. This is a single-operator development interface, not multi-tenant production authentication.

Input schema: exactly `{"dataScope":"public","question":"Find publicly listed opening hours for a museum"}`, authenticated with bearer token. No raw documents, grants, private data scope, action requests or arbitrary tool paths. Reject detected identifiers; this is a public-data declaration plus deterministic screening, NOT a privacy classifier for arbitrary names, addresses or other sensitive material. Provider availability required. Single in-flight request. Existing request-local Council records permission and redaction payload digests; only search, source judgments and optionally writer egress allowed. User action permission denied. No durable multi-user grant or durable job store yet.

- Strict route validation, one evidence object per judgment (four bounded concurrent requests), one citation per judgment. Missing/malformed, uncertain injection or unusable source is discarded. Duplicate source IDs and invalid/non-HTTPS URLs rejected. No fallback to unverified evidence. Claims must quote an exact contiguous span in one captured highlight, rather than a normalized concatenation of highlights.
- Response: `butler.public-research/v1`, research_ready/review_required/blocked, checked advisory claims, source URL and exact captured highlight, quote/highlight/source SHA-256, provenance, omitted/dropped counts and local permission receipt chain. Full source digest covers all captured highlights; the returned single-highlight and quote digests can be recomputed by the caller. Hashes are integrity checks, not provider attestations. No claim that a supporting quote proves real-world truth or legal applicability.
- The draft proposal contains checked claim text only, no recipient and no executable action. Human review always required; no side effects other than bounded authorized research calls. No auto-send, payments, reservations, browser transactions or production activation.

## Executed verification

Test executor: isolated temporary MacBook Pro workspace, Node v26.13.0; exact Git object SHA-1 verification of 60 initial source/test files and every changed file, plus manifest/lock/config/build input files. Chat sandbox direct GitHub DNS was unavailable; existing authorized host provided source retrieval and execution. Repository-locked dependencies installed with npm ci --ignore-scripts --no-audit --no-fund; initial offline cache lacked Vite; online install succeeded. Initial strict typecheck identified an implicit any[] in new test fixture; fixed in tested revision.

At tested revision `6220f958195f5bbf5b44f84ad01c21970281f5bc`:
- npm run typecheck: PASS
- npm run build: PASS, Vite 8.3.8, 66 modules, 174 ms; nonfatal static/dynamic import warning for pointInTime.ts.
- node --test test/*.test.ts test/*.test.mjs (explicit no-key environment): 120 tests, 117 pass, 0 fail, 3 skipped (Kättely/libsodium unavailable), 2352.58 ms. Actual local HTTP endpoint exercised with injected fixture providers, including disabled default, bad authentication before JSON parsing, disallowed private fields/browser origin, provider absence, strict quote binding, one active request, synthetic hostile source, uncertain/missing injection verdict, and no external action.
- Live CELLAR smoke at candidate `a0148677c2786d4215d0ac2dc64e3f3135cb707a`, using public endpoints, 12-second per-request timeout: EU261 2025-01-01, GDPR 2019-01-01, rail regulation 2021-08-01. All three timed out before an HTTP response. No positive live validation. No real Exa/Jev calls made by the new research endpoint; tests used controlled fixtures.
- Full Junction monorepo suite, independent reviewer, deployed cross-agent execution, live EU authority, browser/device journey, and external outcome verification not run. Do not equate development tests with production readiness.

## Next implementation waves (not completed)

1. Recover official CELLAR coverage using recorded, source-pinned metadata and actual article applicability/entry/repeal cases, with independent legal source adjudication. Benchmark held-out historical boundaries (including pre-application and repealed acts), target zero false accepts in the defined suite, report refusal coverage separately. No relaxation to get a green availability metric.
2. Retrieval: extend the existing catalog + Exa arm, reuse evidenceMemory's BM25/dense RRF; stratified multilingual held-out benchmark (current 69.2% top-five closed-catalog union). Compare RRF, official graph/part expansion, learned ranker; target ≥90% only after independent verification. Use pinned official corpora and cluster-separated labels; do not train on Jev output.
3. Reuse Authority's propose/approve/execute/idempotency and evidenceMemory/journal for persistent task state, deadlines, observations, and verified effects; add no second grant or ledger. First real task lanes: public research and verified claim packet, then authorized read-only connector integration and explicit approval for external writes. Use Chibi host permission contracts and Taimi client integration only after source and runtime verification.
4. Reuse compiled clause programs from ContractNLI (Luna 87→93%, Jev 83→90%, historical 1927 cases); evaluate domain task programs, calibrated cascade, local Gemma student versus strong retrieval+hosted baselines. Factory/Genome can generate portable task candidates; never use proprietary provider outputs for model training without rights. 
5. Release only after actual tenant/auth, provider data region and action-effect tests. Keep Exa Decisions experimental based on PR #406, not a production replacement.


### Check the current destination separately

Pass optional `target: {repository, expectedRevision, commit: {sha, tree}}`
to `butler_review_original_test` after reading that exact destination from
the authorized GitHub connector. Pin the expected revision separately; never
derive it from pasted evidence. Keep the original result separate from the
target's `targetApplicability` and `originalState`: a later tree holds at the response's top level with
`held_target_tree_changed` even though the original named case still passed.
Matching whole Git trees preserve only the historical evidence for that case,
not validity of current providers, data, environment, or deployment. Changed
trees require separately qualified dependency proof or a fresh owner test.
