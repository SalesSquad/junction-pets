# Evidence Kit — reusable source evidence

Dependency-free Node 22+/browser package extracted from the completed Stoa work. It admits
exact source bytes, resolves canonical references, separates method results from human review,
and exports replayable packets. Executable consumers: DXF room area, CSV exact-decimal total, and corpus review.
There is no Stoa server, model call, cloud account, telemetry or database dependency.

**Status:** bounded reuse pilot, not real-document/industrial/authenticated-review qualification.
`@salessquad/evidence-kit@0.1.0` is an internal package; it is not published to an npm registry.

## Run

```sh
cd services/evidence-kit
npm test
npm run demo
npm run benchmark
npm run serve
# http://127.0.0.1:4326
npm pack --ignore-scripts --pack-destination /your/output
```

This package itself requires no dependency installation. Install its local archive in the next
project. Root repository qualification uses the root's own locked dependencies independently.

```js
import {createReview, exportPacket, replayPacket} from '@salessquad/evidence-kit';
import {csvAdapter} from '@salessquad/evidence-kit/csv';
import {sumCells} from '@salessquad/evidence-kit/table';
const dataset = await csvAdapter.ingest(sourceBytes, {
  filename: 'costs.csv', expectedSha256: independentlySuppliedSourceHash,
  rights: {kind: 'user_supplied', attribution: 'Original source rights apply'}
});
const query = {valueIds:['r2c2','r3c2'], unitIds:['r2c3','r3c3'], expectedUnit:'EUR',
  statedTotalId:'r4c2', statedUnitId:'r4c3'};
const claim = await sumCells(dataset, query);
const review = await createReview(dataset, claim);
const packet = await exportPacket(dataset, claim, review);
const replay = await replayPacket(packet, {
  bytes: sourceBytes, adapter: csvAdapter, run: d => sumCells(d, query)
});
```

## Reusable layers

| Layer | Entry | Contract |
| --- | --- | --- |
| Source/extraction identity | `src/dataset.mjs` | Byte hash, adapter version, explicit units/frame/rights, immutable generation. |
| Canonical references | `ref(id)` / `resolve(ref)` | Source + generation + original record hash; missing/stale IDs fail. |
| Method claims | `src/claim.mjs`, `methods/` | Result, method/version/parameters, evidence basis and exact citations. |
| Human review | `src/review.mjs` | Hash-chained corrections, compare-and-swap, idempotency, Undo/Redo. |
| Packets/replay | `src/packet.mjs`, `cli.mjs` | Separate consistency, source-byte verification and actual method replay. |
| Revision comparison | `src/compare.mjs` | Caller-selected stable keys, duplicate ambiguity and explicit frame guard. |
| Assignment | `src/assignment.mjs` | Bounded minimum-cost matching, explicit unmatched endpoints. |
| Browser UI | `components/review-element.mjs` | Framework-neutral `<evidence-review>` with inspection, review and export. |
| Workspace Studio | `components/workspace-studio.mjs` | Host-side source/result/head checking for a captured Studio form. |

## Corpus evidence-matrix review

The additive `@salessquad/evidence-kit/matrix` export implements a bounded, model-independent
Tabular Review baseline inspired by the [OpenAI Legora case study](https://openai.com/fi-FI/index/legora/).
Each row is a caller-admitted document revision (or an explicit unavailable row); columns are
versioned questions. Exact claim citations reuse the canonical source and generation contract.
The built-in method extracts explicit case-sensitive `Label: value` lines only; it is **not**
a general legal, PDF, OCR or semantic extraction engine.

```js
import {ingestReviewText, reviewMatrix} from '@salessquad/evidence-kit/matrix';
const dataset = await ingestReviewText(bytes, {
  filename: 'example.txt', expectedSha256: trustedDigest,
  rights: {kind: 'user_supplied', attribution: 'Original source rights apply'}
});
const request = {
  documents: [{id:'contract-1', revision:'r1', dataset}],
  questions: [{id:'payment', question:'What is the stated period?', label:'Payment', ruleRevision:'v1'}],
  engineRevision:'labelled-field@1.0.0'
};
const page = await reviewMatrix(request);
if (page.nextOffset !== null) {
  const next = await reviewMatrix({...request, offset:page.nextOffset, expectedMatrixId:page.matrixId});
  // Persist and combine consecutive pages in the authorized host.
}
```

A cell distinguishes supported claims, conflicting values and unknowns (missing or unavailable
source, no supported claim, or method/validation failure). Supported means the trusted method
supplied a structurally valid cited claim, **not** semantic truth or approval. Conflicts retain all
distinct validated claims. Review an individual claim with existing `createReview`; do not
automatically confirm contradictory results. A host-supplied method may use the same contract,
but must be separately qualified for question/rule semantics, resource bounds, privacy and model
use. No provider, authentication, deployment or authorization is added.

Page limits: 5,000 document IDs × 100 question IDs, up to 200 cells per call, concurrency 1–16
and existing canonical JSON limits. Every declared cell in a returned page is accounted for.
The matrix digest binds document revisions, extraction generations, questions and the declared
engine revision. It is not a trusted signature or proof that a nondeterministic model was replayed.
A later page requires the same matrix identity; a complete corpus needs every consecutive page.
Never equate a page count with complete-corpus or semantic accuracy. Unknown inputs remain
explicit; source permissions and durable checkpoint persistence belong to the host.

Focused check: `node --test tests/matrix.test.mjs` on Node 24.22.3, five tests covering source pins,
missing and conflicting fields, inaccessible source, canonical citation resolution, wrong source/
question/forged reference, duplicate IDs, bounds, deterministic concurrency and stale resume.
Only the exact changed-scope source subset was tested; full root/package benchmark, representative
documents, hosted Studio and MCP invocation are not qualified by this check.

### Interactive review and playbook candidates

Open `http://127.0.0.1:4326/examples/matrix-review.html` after `npm run serve`.
The local browser workbench supports document selection, versioned exact-field questions,
paged results, source inspection, per-claim review, evidence export, and exception screening.
It derives proposed values only from distinct, replayed, locally declared human reviews;
proposals are not approved policy. Explicit allowed values remain separate from learned
candidates. Conflicting claims never imply whole-cell approval. Review state is in memory;
export packets before replacing the corpus. No remote upload or model calls occur.

The workbench also opens portable `evidence-kit.evidence-matrix-file/v2` `.json` files through
`@salessquad/evidence-kit/matrix-file-adapter`. Opening requires the exact SHA-256 retained
outside the file, verifies the embedded matrix page, and may additionally require the expected
corpus, matrix, replay-capsule, engine and file revision identities. Files are canonical JSON
capped at 1 MiB; unknown versions, extra fields, invalid UTF-8, tampering and stale bindings fail
closed. The preview exposes only those bindings, page coverage/counts and proposal count.

`proposeMatrixFileEdit` appends at most 100 inert cell-value proposals to replacement bytes. Each
proposal binds the page digest and exact cell index, document/revision/generation and question.
It does not change the evidence page, overwrite a selected file, approve a value, replay original
source bytes, request filesystem permission, or perform network/credential operations. The host
must retain and recheck the corpus/replay contract and reconcile a proposal against authorized
original bytes before adoption. The browser downloads replacement bytes only after local input;
the package never writes them itself.

For consumers, use `@salessquad/evidence-kit/playbook` for `derivePlaybookCandidates` and
`screenMatrixPage`; use `studioMatrixData` from the existing Studio bridge for a bounded
host-side table projection. `verifyMatrixPage` checks identity and coverage, not signatures
or authorization. The host must enforce source permissions and replay before adopting results.

Qualification: 24 package tests, unchanged 18-case frozen benchmark, and
`node benchmark/matrix-scale.mjs`: 1,000 synthetic documents × 3 questions, 15 pages,
3,000/3,000 expected statuses and values (1,800 supported, 600 conflicts, 600 unknown).
Mac mini Node 24.22.1 measured 541 ms ingest and 2,144 ms review in one run.
`CHROME_BIN=/path/to/chrome node tests/matrix-browser-smoke.mjs` exercises the real
local browser: review confirmations, playbook candidates, exception screening and conflicts.
These are synthetic mechanics results, not legal-accuracy, authenticated collaboration,
hosted Studio or live MCP qualification.

### Corpus occurrence preservation

Use `@salessquad/evidence-kit/corpus` and `prepareTextCorpus({scopeId, occurrences})` to
validate each available occurrence's independently supplied SHA-256, extract identical text once
within a single matter and rights class, and preserve distinct original source references,
filenames and revisions. Each occurrence supplies `id, revision, filename, sourceRef, bytes,
expectedSha256, rights`; missing bytes are explicitly null. Unreadable sources remain unavailable.
The returned `documents` feed `reviewMatrix`; `resolveOccurrence(id, ref)` resolves the canonical
line through that occurrence. Keep the corpus ID alongside the matrix in the owning host: a
matrix identity alone is not a tenant binding, and identical canonical records can occur across
corpora. The scope ID is not a credential; admission, permission rechecks and retention remain
the host's responsibility. The invocation has no shared cache or provider effects. Copies never
constitute independent corroboration, and no event identity or semantic fact inference follows
from identical bytes. Max 1,000 occurrences, 16 MiB per file, 32 MiB total occurrence bytes.

Prior art: [Legora Fact Intelligence engineering account, November 27, 2026](https://legora.com/blog/reasoning-across-millions-of-documents).
This is a deterministic text-only deduplication baseline, not Legora's semantic extraction,
reconciliation or million-document scale. Reuse SAMPO's existing temporal claim projection
rather than creating a parallel facts authority. The three added unit tests cover duplicate
source pins, occurrence resolution, rights separation, scope identity, and unreadable inputs.

### Source-linked draft checklists

Use `@salessquad/evidence-kit/checklist` with `projectChecklist({corpus,questions,rules})`.
It re-runs the trusted local text extraction and declared policy screening on the host's
current prepared corpus. Each rule supplies the matching question ID and revision,
explicit permitted values, suggested owner (or null), and due date (or null).
Every conflict, unavailable answer or out-of-policy value yields a proposed task with
original source occurrence, revision, exact citations when available, and a reason.
A stable matter/document/question task ID supports idempotent downstream reconciliation;
a separate basis digest changes when that task's source or rule changes. New work must
not silently inherit an old approval. Results within declared values are screening
outcomes, never approvals. Null owner/deadline stays unknown.

Continue with the returned continuation object; changing the corpus or policy invalidates
the old continuation. The existing host owns the durable task, authorization, assignment,
completion, and history. No new task registry, provider action or notification is created.
See [Legora Lists](https://legora.com/product/lists) for the product comparator.
The three synthetic tests cover source links, conflicts, missing evidence, policy and
scope changes, stable identities, invalid dates and missing ownership. Exact package
verification: 30/30 tests; existing 18-case frozen benchmark outcomes unchanged.
No hosted task consumer, live legal analysis or authenticated assignment is qualified.

### Professional Services Studio persistence

Use `@salessquad/evidence-kit/studio-checklist` in the authorized owning host.
`prepareStudioChecklist` runs the existing checklist method and emits a content-addressed
evidence file (maximum 64 KiB), exact draft task records and stable operation IDs.
The caller supplies the authorized product, independently verified engine commit and admitted
corpus. The file is a source-linked checklist projection, not an archive of original documents.

1. Read the file by ID; upload only on confirmed absence using the original operation ID and
   expected revision 0. Download and pass the actual bytes and provider metadata through
   `verifyStudioEvidenceFile`.
2. Read each exact task by its stable ID. Pass explicit null only on confirmed absence,
   never on uncertain reads. `planStudioChecklistTask` returns the existing Studio
   `task.save` command with expected revision 0 for a new task; submit only that command.
3. Independently read the resulting record and use `verifyStudioTaskReadback`. An ambiguous
   effect requires reconciliation through the original operation ID before any retry.
4. Existing same-basis tasks are left intact, including human status and titles. Changed
   evidence, legacy/manual tasks and conflicting records return held; the owner reviews
   the change separately. Do not silently overwrite, assign, close or reopen a task.
   A missing task in a later page is not evidence that it should be deleted or closed.

The host owns the authenticated connection and authorizations; this module has no provider
credentials or network calls. Recheck permissions before access; hashes are not authentication.
`node examples/studio-checklist-pilot.mjs EXACT_ENGINE_COMMIT` produces a synthetic proposal,
not an assertion that anything was saved. The host can submit it through the existing
Workspace Studio runtime file/task APIs. Use the existing owner pilot, not another registry.

Verification on candidate `b9d42826869789380bc8901b8aa632d8bc9cc329`: 33/33 package tests
and 18/18 frozen benchmark outcomes. The actual private Studio owner-pilot test uploaded
and downloaded 1,634 exact bytes, created one source-linked task, independently read it back,
then replayed its original operation ID. The replay retained revision 1 and one matching task
in a complete five-task list. Existing tasks were unchanged. This tests live cloud persistence
and idempotency for one synthetic proposal, not automated product UI/agent execution,
multi-tenant authorization, real-document analysis, complete source-file storage or release.

### Recover a professional review from original source bytes

For small, authorized matters, `@salessquad/evidence-kit/studio-replay` provides
`prepareStudioReplay` and `replayStudioChecklist`. The replay capsule keeps exact original
bytes in canonical base64, each occurrence's source pin and metadata, the explicit questions,
rules and continuation, the verified executing engine commit and expected workflow digests.
It uses the existing Studio Files route: maximum 100 occurrences, 48 KiB total source bytes
and 64 KiB capsule (including metadata). Larger inputs must use separately authorized host
storage; no silent truncation. Missing sources stay missing. Do not copy private source bytes
into public repositories or across customer scopes. The existing host must enforce permission,
purpose, retention and deletion; this local code does not establish access rights.

A resume requires the original independently retained capsule SHA-256, current authorized
product scope, actual downloaded bytes and matching provider metadata, and the original
source-pinned engine. It re-ingests exact bytes, reruns the existing matrix and checklist,
and compares the entire reconstructed canonical capsule. Wrong pins, engine, scope, result,
and resource violations fail closed. It never writes or approves a task. Reconcile recovered
task proposals with current persistent state through the existing host bridge; changed
bases are held for review.

Synthetic private pilot at candidate `5f216cca17fba0320aac2f3cffbfd32aac44e763`:
`node examples/studio-replay-pilot.mjs prepare EXACT_ENGINE_COMMIT` produced a 1,025-byte
replay capsule. The actual Studio file was uploaded and downloaded. Running the exact
candidate's `replay` command on that downloaded response reproduced the prior live task's
basis and checklist page digest. An independent Studio task read retained revision 1,
one matching task and five total tasks. No new task was created during recovery.
36/36 package tests and 18/18 frozen regression outcomes passed on the candidate.
The frozen DXF/CSV benchmark covers core adapters/methods, not Studio components; the
new integration-specific tests and live replay provide the changed-risk evidence.
This is small deterministic text-only recovery, not a document vault, authenticated
multi-tenant proof, live semantic AI or production service.

### Explicit professional deliverable drafts

Use `@salessquad/evidence-kit/studio-delivery` and `prepareClientDeliveryDraft` to
turn selected persisted findings into editable Markdown and CSV draft files plus a
separate owner-only provenance manifest. The existing owner host supplies the exact
replay download and independent pin, original evidence download and engine pin,
current task readbacks, explicitly selected task IDs/revisions, presentation labels,
source aliases and owner-drafted summaries. Original evidence must contain the same
page reproduced from original source bytes. Current task notes must bind the exact
original evidence and finding. Unknown/stale/foreign or manually changed task notes
are held. No task is updated. Marked-done is not professional approval.

Only selected presentation fields enter the two drafts: labels, owner-drafted
summaries, explicit source aliases, optionally included text line locations, review
finding categories and task status. Raw source bytes, internal task IDs, private source
paths, original notes and manifest are not automatically included. The separate
manifest binds task revisions, source/replay digests, selected record/selection hashes
and output file hashes. It is not a client-facing file. Explicit owner text is not
automatically sanitized for confidential information or independently fact-checked.
Markdown markup and CSV formula prefixes are escaped; both formats contain draft
notices. Use the existing authenticated Studio Files route for private persistence
and actual download verification; the text-tool suffixes can be removed locally
for editing as Markdown or CSV. No invitation, share link, ACL change or release
operation is implemented. An external host must independently authorize and review
the exact outputs and enforce retention and access revocation.

Synthetic private owner-pilot at candidate `038dc1fca9d5f2a40199994365bcb7818fe335f1`:
`node examples/studio-delivery-pilot.mjs INPUT.json` used actual Studio replay/evidence
downloads and current task readback. Generated one selected finding with source alias
and line 1; persisted Markdown (449 bytes), CSV (375 bytes), and owner manifest
(1,582 bytes). All three downloaded files exactly matched generated bytes. 39/39
package tests and 18/18 frozen core benchmark passed. This is a draft-only, owner-private,
synthetic text workflow, not hosted external delivery or real-document qualification.

### Revision impact and cross-document review

Use `@salessquad/evidence-kit/revision-review` and `reviewCorpusRevision` on a
current host-admitted prepared text corpus. It reviews every declared cell,
keeps all complete matrix pages in a bounded checkpoint, and reports which
findings are added, removed from the declared scope, changed in value/status,
changed only in source/method evidence, or unchanged. A removal never means
that a prior task is completed or the underlying document was deleted.

For continuation pass `prior: {snapshot, expectedDigest}` from the exact prior
authorized result, with the independently retained digest and current original
source pins. Same declared matter, engine Git commit, extraction generation
and exact question/rule are required for reuse. Every reused positive claim
is revalidated against the current dataset. Previously failed methods are
retried. Within one invocation identical content/question work is coalesced;
all original occurrences and their separate citations remain in the matrix.
The host owns the trusted checkpoint and current authorization, including
revocation, retention and scope. No global cache or hidden authorization grant.
A prior hash alone is not proof of correct extraction, particularly for an
unknown answer; pin only actual trusted deterministic results. Setting
`reusePrior: false` supplies the matched reanalysis comparator while keeping
checkpoint verification and change reporting.

Optionally provide `subjectGroups: [{documentId, subjectId}]` for explicitly
declared correspondences. The grouped record lists different reported values,
every occurrence, distinct content hashes, and missing evidence separately.
It never infers real-world event identity, independent corroboration, truth or
automatic sign-off. The change report identifies transitions into or out of
conflicts and incomplete group coverage. SAMPO's existing temporal knowledge
projection remains the candidate owner for semantic entities and event lineage;
this bounded preparation/impact component is not a new factual authority.
Maximum 2,000 declared cells, 200 cells per page, existing canonical JSON limits.
No model inference, scheduler, task closure or live monitoring authority.

Source comparator: [Legora Fact Intelligence](https://legora.com/blog/reasoning-across-millions-of-documents)
and [Monitors](https://legora.com/product/monitors). Development-only verification:
candidate `c0be0e0f6e679053c0a54e5cfd0d791ee727a772`, 43/43 package tests and
18/18 frozen core benchmark. `node benchmark/revision-impact.mjs`: 300 distinct
synthetic documents × 3 questions, ten changed document revisions. All 900
current cells exactly matched the existing full matrix; matched full-reanalysis
checkpoint digest and impact matched. 30 extractor invocations versus 900
(870 prior hits), 10 changed findings, 20 evidence-only changes, 870 unchanged.
One ordered run on MacBook Air: incremental 2,314 ms, matched full 3,041 ms,
bare matrix 1,970 ms. An earlier run was slower than bare matrix as well; no
general wall-time or model-cost claim. Initial test expectation was corrected
to account for valid identical-content reuse when a formerly unavailable
occurrence became available; no original assertions were removed.

Live private synthetic Studio pilot: `examples/revision-impact-pilot.mjs`
verified the previously stored source replay and introduced one explicitly
grouped late account with a different value. Both declared cells were covered;
one method call and one prior hit. The group changed from one reported value
to conflicting values. The 8,246-byte result containing prior/current snapshots
and change report was persisted to existing Studio Files and downloaded byte
exactly (SHA-256 `f729e11c3128908e391a18c11c7bc7ea8d1e30089a440566799915dcf7951a7f`).
Original tasks and prior deliverables were not modified. No hosted monitoring,
semantic extraction, PDF/Word parsing, multi-tenant qualification or external
client release is established by this synthetic proof.


### One-pass revision-to-task preparation

Use `projectRevisionChecklist` from the existing checklist module or
`prepareStudioRevisionChecklist` from the existing Studio checklist bridge.
The combined path internally executes the complete bounded revision review,
then projects each current trusted page through the same existing policy,
citation, checklist and content-addressed delivery code. The ordinary paged
entry points remain unchanged. No caller-supplied matrix page can enter this
path; the current corpus and prior checkpoint must meet the existing
revision-review scope, engine and independent-pin requirements. Rule-only
changes may reuse extraction but change the affected task basis.

The returned `review` retains the complete revision checkpoint, declared
coverage, group conflicts and impact. The `deliveries` retain the original
per-page evidence and proposals. Persist them only through the existing
verified-file, create-only task and independent-readback APIs. A removed or
newly within-policy finding is not authority to close an existing task.
A changed basis remains held for human review; the same basis preserves
existing human title/status. No new task registry, authorization boundary,
automatic assignment, external client delivery or legal decision.

Run `node benchmark/studio-revision-checklist.mjs` to compare against the
matched incumbent (revision review followed by separate full checklist
preparation). Exact candidate runtime at `e6e8c6b631ec34fe54e67c851920ae62fbdce9c3`:
300 distinct synthetic documents × 3 questions, ten changed document revisions;
all 900 current cells, 45 evidence deliveries and ten task proposals matched
the incumbent exactly, in two alternating paired runs. The combined path
executed 30 extraction methods and reused 870 prior results, versus 930
method invocations in the two-pass incumbent (30 revision methods plus one
default checklist method per available cell). The latter count follows
directly from the existing default matrix call contract. The two measured
elapsed times on MacBook Air Node 26.8.2 were 52,232/5,272 ms separate versus
6,858/3,910 ms combined; the first pair overlapped the package regression.
These are host-specific observations, not a general speed, token or model-cost
claim. Complete snapshot digest:
`07f7a2d88ceb4b1d1c42585b2b65048aa852a503962d58a3068ab3a34ea9b4c7`.

Native package tests: 46/46 passed (including 12 changed-source fixture
cohorts covering 144 cells). Frozen DXF/CSV benchmark: 18/18, every outcome,
claim and citation hash matched the previous baseline; only the runtime pin
and fresh timing observations changed. Exact historical fixture outcomes
remain available in Git history.

The existing private synthetic Studio matter was continued using actual
downloaded prior source, evidence and revision artifacts. The first attempted
readback correctly refused to confuse the newer replay capsule with the
older task's engine/evidence pin. The corrected example
`examples/studio-revision-checklist-pilot.mjs` reconstructs and byte-verifies
the original persisted evidence against its own pin, then replays the prior
revision snapshot. A corrected late source produced a new group conflict
account and one additional proposed follow-up; one extraction call and one
prior hit. A new 2,491-byte evidence file was persisted and independently
downloaded; the existing task stayed at revision 1, one new task was created
and independently read back, and the same operation replay returned
`replayed=true` without creating another task or changing its revision.
Tested against `a5539ed760fd3521c35723d8a73286ad0ab5ec09` (same runtime).
No browser UI, real documents, multi-tenant authority, production release or
complete monorepo qualification is claimed.

## CLI and history migration

```sh
node cli.mjs verify packet.json original.csv
node cli.mjs replay packet.json original.csv --output replayed.json
node cli.mjs migrate-stoa legacy.json original.dxf --room 2.01 --output migrated.json
```

Outputs are create-only, mode 0600. Stoa v1 migration preserves the original packet and review
as historical data, reruns the explicitly selected room method, and starts a fresh active review.
Same-result reviews can survive package upgrades through actual replay. Changed source,
extraction, method version/parameters, result, checks or citations require new review. Unknown
packet versions fail; historical approval is never silently attached to a new result.

## Interpretation

- `cross_checked` means geometry agrees with a separately cited annotation, or an exact sum
  agrees with a separately cited total and unit. This is not independent ground truth or evidence
  of statistically independent measurements.
- `openPacket` checks consistency and optionally raw bytes. **Replay extraction and the method
  before adopting imported results/reviews as current.** Unsigned hashes can be recomputed by a
  forger. Typed reviewer names are declarations, not authenticated independent review.
- `createDataset` and `createClaim` are trusted adapter/method authoring boundaries. Structural
  validity cannot establish extraction or semantic correctness. Source pins must come separately
  from the host; copying a packet's own digest is not an independent trust root.
- CSV has no formulas, XLSX, automatic locale or currency conversion. Totals cover explicitly
  selected cells, not workbook completeness. DXF supports only the bounded subset in its adapter;
  no DWG, INSERT/block transforms, PDF, IFC, PLY, physical calibration or scene registration.
- Packets include normalized records but not raw source bytes. The host owns permissions,
  retention and licences. There is no automatic remote upload, persistence or provider execution.
- Caps: core source 16 MiB (DXF 6 MiB, CSV 2 MiB), 5,000 entities/cells, 8 MiB canonical JSON,
  1,000 claim references, 100 events/review, 10 historical packets and 1,000 polygon vertices.
  Over-budget matching fails; it never quietly switches to greedy/partial output.

Start with [adoption](docs/ADOPTION.md), [contract](docs/CONTRACT.md),
[capabilities](capabilities.json), [agent workflow](skills/evidence-workflow/SKILL.md) and
[qualification](docs/QUALIFICATION.md). Extraction/design pins are in [PROVENANCE.json](PROVENANCE.json).
The Stoa app and private Valmet systems are not modified or executed by this runtime package.

See [the Stoa reuse map](docs/STOA-REUSE.md) for other capabilities and their adoption checks.
