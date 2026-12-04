# Internet Butler V2 — Wave 2: durable execution and compiled intelligence

**Implemented development candidate, not deployed.** Continues PR #407 from `23de902fce51e110b6c1848a70682e9c7b8f3d22`. Tested executable source: `dc52644141c2ff38124b3c3ede16b89b4bb5ed30`. Exa Decisions #406 remains a distinct experiment; no provider substitution. All new data inputs are public benchmark data or synthetic fixtures; no new paid calls, credentials, permissions, production routes, scheduler installation, customer data or external writes.

## Durable research task engine

`relay/research-tasks.mjs` extends the existing authenticated loopback public-research endpoint. No new permission authority. The existing per-request Council handles every provider call. Explicit operator configuration: existing public-research token, existing owner-only directory and absolute `BUTLER_RESEARCH_TASK_DB` path. Default disabled. Uses Node's built-in SQLite (single-owner local database, transactional reservations, FULL synchronous journal). Owner-only directory/file, rejects symlinks and permissive modes. Not encrypted at rest; do not store private inputs. The public-data declaration/redaction screen cannot detect all private names or addresses. Review retention before enabling (200 task records max; no automatic deletion). Not a multi-tenant, distributed, or cloud production store.

`POST /api/agent/tasks` uses the same bearer authentication and loopback restriction as `/api/agent/research`. Operations:
- `create`: exact public-question schema, idempotency key bound to canonical task terms, max 30 attempts, expiry max 30 days, recurring interval at least one hour. No provider egress at creation.
- `due`, `get`, `verify`: discover due jobs, inspect checkpoint, revalidate stored source/quote and result digests; no provider calls.
- `advance`: reserve one attempt transactionally before research, require expected revision and due time. Reuse existing strict source/judge/citation checks, verify Council receipts and exact returned quote/highlight digests. Save initial, unchanged or evidence_changed observations; partial/hostile/unavailable retrieval cannot overwrite last good evidence.
- `resume`: explicit retry of uncertain, review-required or expired-lease attempt, subject to remaining budget and expiry. No automatic retry of unknown outcomes. Late superseded response cannot overwrite a newer revision. Lease recovery can cause another bounded read request; does not provide external-write exactly-once semantics.
- `cancel`: durable cancellation before dispatch; refuses to claim cancellation of an already in-flight attempt. `feedback`: local operator usefulness signal bound to current observation and revision, bounded history. Not proof of truth or a training label.
- `scripts/advance-research-tasks.mjs`: explicit bounded poll of up to five due tasks. Default inspect only; `--execute` advances due work. No scheduler or credentials configured. Can be invoked by an authorized host scheduler/client later.

Example request, **synthetic public question**:
```json
{"op":"create","requestKey":"example-public-task-001","input":{"dataScope":"public","question":"Find publicly listed opening hours for a museum"},"maxRuns":3,"intervalMinutes":60,"ttlMinutes":360}
```
Then `{"op":"due","limit":5}` and `{"op":"advance","id":"<returned task id>","expectedRevision":1}`. Check result and `verify` before using it. Completion means a bounded **advisory research** task completed, not an external action. A changed excerpt is not proof of a real-world change. The full source digest is carried from the research receipt; the task independently verifies returned highlight and quote, not every original omitted highlight or provider authorship.

## Existing claim authority hardening

`src/authority/authority.ts`: close concurrent duplicate-send race, serialize receipts, bind signed approvals to exact grant/principal/proposal/executor, refuse foreign/unissued approvals, reject malformed validity/limits, reserve single-use approval and execution count before invoking the sender. Same-key retries return the exact recorded attempt only for same grant/approval/terms. Unknown or invalid receiver response stays unknown. Revocation prevents a queued subsequent dispatch; cannot undo already invoked sender. The proof is still a trusted **in-process prototype** with caller-provided userVerified flag and memory-only authority, not WebAuthn enrollment, durable cross-process effect reconciliation or real-world authorization. No new external action handler. Do not expose it to untrusted callers.

## Retrieval: executed replay, 380 captured passages / 19 errands

Reuse the existing evidence-memory BM25 and RRF in `src/memory/ranking.ts`; deduplicate lane votes, deterministic tie break. Run `node bench/eval_source_retrieval.mjs --output=<new JSON>`. Strict historical two-model consensus on exact captured excerpts and jurisdiction, conflicting labels unconfirmed; not human labels. The actual original question and the recorded Haiku question-only rewrite are allowed arms. Answer-bearing hand-written keywords and citation query are explicitly oracle arms, not deployable evidence. No parameter tuning, provider call or model training.

| Arm | At least one rule-supporting excerpt | At least one legal-text supporting excerpt |
|---|---:|---:|
| Original question top 5 | 18/19 | 7/19 |
| Question-only rewrite top 5 | 16/19 | 13/19 |
| Two-query union (up to 10) | 19/19 | 14/19 |
| Two-query RRF top 5 | 18/19 | 12/19 |
| RRF + BM25 top 5 | 18/19 | 8/19 |
| RRF + BM25 + legal URL hint top 5 | 17/19 | 13/19 |
| Oracle citation query top 5 (answer-bearing) | 17/19 | 17/19 |

Negative finding: lexical fusion alone largely loses the legal-text lift. The legal URL hint only ranks; it cannot authorize legal evidence. Two-query union improves coverage at twice the search-query count and up to twice the candidate count, not free improvement. Do not promote without independent, larger multilingual held-out provision-discovery trial; these 19 English errands are **not** the prior 1,200-situation top-5 discovery benchmark. Local ranking measured 73.98 ms total across all candidate arms and errands on the isolated Mac; no network. Aggregate and per-errand input SHA-256 bindings: `bench/results/butler-v2-source-retrieval-replay.json`.

## Compiled reasoning: actual 1,927-row ContractNLI replay

`src/decide/program.ts`: immutable bounded grammar, complete token consumption, positive element questions, explicit AND/OR/NOT precedence, strict typed probability/answer validation, refusal for missing or malformed elements. No eval, dynamic tools, provider calls or model dispatch. Fuzzy min/max score is not a calibrated probability. Reuses all 14 original hypothesis-only programs; no training on proprietary provider outputs. `node bench/eval_compiled_runtime.mjs --output=<new JSON>` reproduced all **3,854** original provider program scores exactly within 1e-12; no network.

| Policy | Balanced accuracy | Coverage | Assumed judge requests |
|---|---:|---:|---:|
| Luna single question | 86.91% | 100% | 1927 |
| Jev single question | 83.35% | 100% | 1927 |
| Luna compiled | 93.04% | 100% | 1927 |
| Jev compiled | 89.79% | 100% | 1927 |
| Two-judge mean compiled | 92.81% | 100% | 3854 |
| Luna compiled selective 0.7 | 94.08% | 97.51% | 1927 |
| Group-held-out adaptive cascade | 94.62% | 88.17% | 2266 |

Cascade chooses thresholds only using the other 13 clause types, tests each held-out type. It missed the exploratory 95% balanced-accuracy target by 0.38 points; fewer requests (41.2%) than full panel, but lower coverage and different operating point. 26 false accepts/55 false rejects among 1699 answered. Full panel did not beat compiled Luna in this corpus. No production policy promotion; no new independent labels, model training, provider latency or live cost measured. Same historical corpus, retrospective evaluation; request counts assume one batched program per judge. Report: `bench/results/butler-v2-compiled-runtime-replay.json`.

## Executed verification

Isolated authorized MacBook Pro, Node v26.13.0; Linux chat container cannot resolve GitHub or package registry (portable catalog verified, no unpinned Linux Node used). Reused dependency installation with identical package lock; Git object IDs verified for 81 executable source/test inputs, then exact corrected parser blob. New code was tested with no provider keys, no new spending; HTTP fixtures and real SQLite operations. Initial program replay correctly rejected the old hyphenated task ID; allowlisted hyphen for task ID only, preserved grammar; reran.
- `npm run typecheck`: PASS.
- `npm run build`: PASS, 66 modules; same nonfatal static/dynamic import warning.
- `node --test test/*.test.ts test/*.test.mjs`: **138 PASS / 0 FAIL / 0 SKIPPED** (6194 ms); includes the three zero-knowledge tests that had been skipped in wave 1.
- Focused authority, task, memory and rank checks 28/28 PASS at preceding source; strict compiled program checks 3/3 PASS. Actual local HTTP restart exercised creation/advance/get and auth before JSON parse. No live new-task provider or public EU metadata qualification.
- Full monorepo and independent review separate; no claim of production deployment. Historical live Exa pilot in #406 unchanged.

## Resume / release boundary

Remaining: real authenticated live task smoke with approved existing provider budget and data scope, authoritative EU applicability/availability qualification (wave 1's bounded CELLAR probes timed out), multilingual retrieval and local neural training on verified permitted data, production tenant/identity and durable action effect reconciliation, native Taimi and Chibi host bridges. Real-world sends, purchases, claims, payments and browser writes stay disabled until actual user authorization and receiver reconciliation. No approval or deployment simulated as real. The bounded research API and task engine are now available for portable integration, not a released product.
