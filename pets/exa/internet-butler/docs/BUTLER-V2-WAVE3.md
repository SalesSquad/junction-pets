# Internet Butler V2 — Wave 3
Date: 2026-12-03. Owner lane: PR #407. Status: implemented and locally qualified; not released.

## Source and verification boundary
- Tested implementation: `10c498dfe7d75488c6cca577b1d92d9d2c0cffee`.
- Prior wave: `7868b69675abc8997c30337ed25603348598558b`.
- Integration base: `4f487d9a242838c0e751f418ee360b3b0d35b8da`.
- Wave 3 commits: `a00646f2b34752f1f42c9532f6d49967410d83aa` (temporal guard), `a2fad42e0b0275865244bb62ec1fcac70261ccb8` (evidence and task discovery), `10c498dfe7d75488c6cca577b1d92d9d2c0cffee` (receiver binding and exact premise indexes).

## Changes
1. Temporal guard: conservatively account for RDF application dates and entry dates, reject ambiguous/missing metadata rather than infer an applicable text, and require successful bounded official responses. Restrict redirects to permitted official HTTPS domains, with exact path/query checks on UK/US routes. Handle incomplete responses, including HTTP 202. Known EU negative boundaries are vetoes, not evidence that a law applied:
   - Regulation 261/2004, Article 19: 2005-02-17. [Official act](https://eur-lex.europa.eu/eli/reg/2004/261/oj/eng).
   - GDPR, Article 99: 2018-05-25 application date. [Official act](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng).
   - Regulation 2021/782, Articles 40–41: general application 2023-06-07; Article 6(4) applies from 2025-06-07. The conservative whole-act lower bound of 2025-06-07 deliberately abstains from potentially valid earlier article-specific claims. Old Regulation 1371/2007 boundary ends 2023-06-06. [Official act](https://eur-lex.europa.eu/eli/reg/2021/782/oj/eng).
   - These are not a complete article-level applicability, amendment, exemption or authenticated Official Journal engine. Positive live metadata qualification remains mandatory.
2. Research packet: bind normalized question, capture mode, all captured source highlights, source SHA-256, exact supporting highlight index and quote. Task verification recomputes these bindings; altered/unrelated packets and invalid prior checkpoints are rejected before mutation. Hashes prove packet consistency, not independent publisher/provider attestation, and captured highlights are not complete web pages. Injected transport is marked unattested. Legacy developmental packets lacking new fields fail closed; no migration or deployed data was changed.
3. Task discovery: authenticated bounded paginated listing of queued, interrupted, expired and review-needed records without question text or automatic execution. No new scheduler or automatic spend.
4. Warrant receiver: strict UTC validity and basic envelope checks; exact mandate digest against receiver-owned registrations, trusted compiler registry for strict enrolled verification. Duplicate display quantities cannot establish a second premise: checks are by exact verified/changed premise index, including private-fact bindings. Blank quotes and invalid quantities reject. Existing demo verification remains prototype behavior; strict path does not enroll its own identity, and requires independently provisioned trusted receiver state. No external transaction, WebAuthn enrollment or durable cross-process effect reconciliation was exercised.

## Executed standalone gate
Isolated authorized MacBook Pro, Node v26.13.0, existing locked dependency installation; verified 81 executable source inputs against the exact Git tree. Paid providers disabled.
- Focused: 28 passed, 0 failed.
- Full standalone: 146 passed, 0 failed, 0 skipped; 48.628 seconds test duration, 66.14 seconds execution wall time. Includes zero-knowledge tests.
- Typecheck: pass.
- Vite production build: pass, 66 modules, 1.67 seconds; existing nonfatal dynamic/static import warning.
- Earlier wave 3 intermediate head `a2fad42e0b0275865244bb62ec1fcac70261ccb8`: 29 focused and 143 standalone tests passed.

## Actual live probes
The existing keyless Exa relay path, with no paid API credentials, retrieved three results for a public GDPR Article 99 query. HTTP 200; server 1028 ms, client 1032 ms. Sources: official EUR-Lex act, summary, news page. Captured result digest: `8cfdbae515a468946b63d4d9f75139bcb69a8119242be96ac0fed6cc7c0e36f0`. Health confirmed keyless retrieval and unavailable reviewer. Authenticated research correctly returned HTTP 503 rather than executing without its required reviewer. This qualifies live retrieval only, not the complete research chain.

Direct official publisher probes:
- CELLAR notice: timeout (12884 ms).
- Exact CELEX SPARQL probe: HTTP 200, zero matching metadata rows; response SHA-256 `3003c38afbcce7e21ec27b39247a2fcd43d13d416743a666ebcda09fcde77b41`. This was a specific query probe, not proof no metadata exists.
- EUR-Lex GDPR text: HTTP 202 intermediary (2035 bytes); response SHA-256 `c65664144b855056174c9bae2817e30b4f3182016460868ff9196882ce9e4b57`. No expected Article 99 text.
- Ontology endpoint: HTTP 200, 4427 bytes, no application-property names in the returned material. Not a complete ontology qualification.
No live EU positive qualification; no new paid inference calls.

## Full repository gate — separately scoped
The previous wave 2 head `7868b69675abc8997c30337ed25603348598558b` had passed root validate. Repeated root npm test at that same head with concurrency 8 and 240-second limit: outer exit 124; runner summary 2,389 total, 2,375 pass, 2 fail, 2 cancelled, 10 skipped (237.670 seconds). Not a passing gate, not a run at the wave 3 head. Failures/cancellations involved Arduino CLI timeout, ESCO HTTP server timeout/cancellation and ops development-progress cancellation.
- Isolated Arduino rerun: 13/13 pass; log SHA-256 `bc08d3bd01648ac6dad7c30dd076146a1c952617968bcc547cbac0260ab3e6c2`.
- Isolated ESCO HTTP rerun: 1/1 pass; log SHA-256 `703b3db24a351a4e16f0c1b1b086e197f46d72e0c6b5c10a95904e98443b39c9`.
- Isolated ops progress: 45.24-second timeout, no verdict.
The three affected test files have identical Git blobs at base and current code head. This is evidence of unchanged test sources, not proof of failure causation. No unrelated code changed.

## Exact resume point
PR #407 remains draft. Complete the unresolved root gate on the exact new revision, independently review the strict authority and temporal guards, qualify live official metadata and authorized reviewer execution, validate durable receiver reconciliation and enrolled identity/mandate provisioning before any external effects. Do not retry unknown external outcomes or activate scheduler/paid calls by default. Keep #406 experimental. No merge, deployment, new credentials, permissions or production writes in this wave.
