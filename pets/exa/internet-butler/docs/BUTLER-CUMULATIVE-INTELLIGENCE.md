# Butler cumulative intelligence: ownership and first offline integration

Butler owns evidence-producing research, experiment conclusions and verification
receipts. It does not own general memory, reconstruct work from private messages,
accept another agent's authorization, or activate deployments.

## First implemented lane: scoped negative knowledge

Use the existing local scoped-audit CLI. Produce `audit` as before; then submit
`{ "mode": "negative-replay", "input": ORIGINAL_INPUT, "audit": ORIGINAL_AUDIT }`
on stdin to the same executable without model flags. The existing byte-bound
audit is rebuilt and its Evidence Kit extraction is replayed first. Ordinary
`audit` and `replay` formats are unchanged.

A receipt says that one named direct JSON key was missing from **every exact
matching object in the supplied scopes at the supplied revisions**. No eligible
receipt is produced for wrong entities, unresolvable paths, nested key checks,
record blocks, false, null, unsupported values, or conflicting findings. None of
this says a product lacks a capability, that a source is current, or that a
provider search found everything. A previous receipt never suppresses fresh
discovery. Changes to scope, selector, source bytes or pinned revision require
a new audit. The projection contains hashes, not source text; keep the receipt
within the original audience and do not infer publication or training rights.
This operation does not persist to Knowledge OS, create a human review, or
assert independent replication; the digest is tamper evidence on replay, not an
issuer signature on its own.

Qualification on Junction main `a33afe868ff689ddca190a80d12cd8adc0784d5e`,
Node 24.24: 12/12 focused checks, including 64 two-object fixture comparisons
against a separate own-property predicate. In three fresh CLI processes, the
real pinned `pets/exa/pet.json` blob
`ac0d9ead4796656d78fdb3fc22b2327c710006f5` produced a negative observation for
`releaseChannel` and a positive value for `version`. Two replays returned
identical bytes; projection digest
`c6d022531be95a101ab66b58cd44073f23a8e23dfc62056a219f8737ac279f46`.
This demonstrates one pinned source shape, not live portfolio adoption.

## Selective refresh after a source change

Use the same local scoped audit CLI, with no model flags. Write the following
request as JSON to stdin (placeholders denote the original parsed objects):

```text
{
  "mode": "plan-refresh",
  "input": {
    "before": ORIGINAL_AUDIT_INPUT,
    "audit": ORIGINAL_AUDIT_OUTPUT,
    "after": NEXT_AUDIT_INPUT,
    "beforeReviewScopeSha256": OLD_CALLER_SCOPE_DIGEST,
    "afterReviewScopeSha256": NEW_CALLER_SCOPE_DIGEST
  }
}
```

The previous audit must replay exactly using Evidence Kit. The next input is
checked for exact byte and Git-blob pins, schemas and explicit dependency
references. Per field, changed question, selector, scope, source identity,
bytes, or discovery span requires full review. New fields require full review.
A different revision with otherwise identical dependencies still needs
provenance recheck. Removed fields are withdrawn from the proposed view. A
changed declared review scope reopens all retained fields. Malformed or
tampered inputs fail rather than yielding a partial plan.

A plan is **not** a new audit, renewed permission, authoritative freshness
check, or a transferred decision. Revalidate access independently before any
reuse, including access to the prior input and source bytes. The two caller
scope digests are planning inputs, not authority. The affected-field count is
bounded to explicitly declared dependencies; it cannot detect missing
external sources, undeclared discovery, changed law, or a new interpretation.
An unchanged recommendation is not permission to hide or suppress discovery.
The output contains field identifiers and hashes, not source text or claims;
keep it within the original authorized audience.

Qualification on Junction main
`2e568e1ad66600b00c49969f029c2220be0e2472`, Node 24.24: 96 generated
fixture pairs cover no change, changed bytes, revision-only drift, selector
change, withdrawal, addition, review scope change, and source path change.
Independent expected actions matched across the corpus. Complete extraction
on the after inputs agreed for every unchanged/provenance-only field. Out of
768 fields in the full-refresh reference, 144 required full review, 12
required provenance recheck, and 612 had unchanged declared dependencies.
Another 12 fields removed from the previous view were marked withdrawn.
No training or model evaluation was done; these are synthetic routing counts,
not time, model quality, or commercial performance.

In fresh CLI processes, actual historical Git revisions `a566364d…` and
`cd3f6849…` gave all three outcomes: Exa's version declaration (0.1.3 →
0.1.2) reopened; Aalto's same bytes at a different revision required provenance
recheck; a separately unchanged Atech pin did not reopen. Two plan calls
produced identical bytes, digest
`526f51b9677b83ab6d64d97c51f74a95fd7f6cf2c71fa7dffc4f37de06540392`.
No provider, training, live Work handoff or portfolio activation.

## Existing owners: no second memory, execution plane or registry

- [Context OS integration](https://github.com/SalesSquad/screenshot-context/blob/78e2d58f4145a673390fdaa17441b830d54f0db0/docs/CONTEXT-OS-INTEGRATION.md):
  original Work SC-WORK-TWIN-20261114 has scoped, reference-only projections.
- [Goldfish release ledger](https://github.com/SalesSquad/agents/blob/050d905117a5c15c370731ec99857e314627f3db/knowledge/items/20261212-goldfish-shared-release-publication.json):
  shared-runtime qualification covered six CI workers; it is not a new Butler
  deployment or fresh host readback. Preserve the historical artifact pin.
- [Kajo catalog entry](https://github.com/SalesSquad/Chatgpt/blob/2e7444a5e1a104037db68c04f41a935538ebb2cf/sites/catalog/kajo-your-project-companion/README.md)
  pins project companion `7d43c348aa69097da6ba5a0054f9edce27855ae1`;
  a partial local page load does not verify signed-in persistence. Treat
  [Kajo Work](https://github.com/SalesSquad/agents/blob/050d905117a5c15c370731ec99857e314627f3db/plugins/chatgpt-export/dev-5f1ced378af08191a49c48577b0bb070/skills/kajo-work/SKILL.md)
  as a documented resumable-work contract, not an available execution tool.

| Owner | Boundary |
|---|---|
| Butler / Evidence Kit | Evidence receipts, checked negative results, provenance and offline replay. |
| Agents OS / Work Composer | Original work binding, current source pins and advisory Butler context. Agents #1753 already has an opt-in source-hint path. Do not repin its qualified executable without a fresh consumer test. |
| Context OS | Task-local context assembly and scoped reference projections; reuse the existing Work Twin and Context OS paths rather than collecting private context into Butler. |
| Goldfish | Agent continuity and episodic memory within its existing identity/scope. Keep raw episodes outside shared research; forward only authorized references. |
| Kajo | Existing project-companion/work-resume line; verify its exact implementation and execution route before assigning any production responsibility. Not another name for Butler. |
| Knowledge OS / Axiom / OMEGA | Canonical organization knowledge, authorized source search, and strategic memory respectively; a local receipt alone is not indexed organization knowledge. |
| Genome / SAMPO / World Engine | Existing compute, proof and simulation owners; invoke only admitted bounded experiments. |
| Nexus / Conductor / Factory | Artifact custody, admitted execution and product integration, respectively. No new registry, service or release authority. |

W01–W12 remain separate acceptance lines. This change addresses a bounded
portion of W03–W05/W11 only. Model routing, distillation, causal research,
autonomous discovery and production adoption are not enabled. W13–W20 add
original Kajo, Context OS and Goldfish recovery, references-only handoff,
cross-environment continuation, conflict handling and independent acceptance.
The first consumer experiment should compare the existing Work-start path
against its same-source baseline, before any portfolio-wide activation.

For the 100-task benchmark, pin a manifest of approved existing Work IDs, source
revisions, artifact digests, prior checkpoints and allowed audience. Run in
fresh isolated contexts, keep private episode bodies and credentials with
their owners, and count inaccessible inputs as withheld rather than successes.
Independently verify expected outcomes and include stale revisions, moved
artifacts, revoked access, conflicting checkpoints and ambiguous ownership.
Record wrong resumes and unsafe releases separately (target zero), measure
input tokens using the same tokenizer and complete task set on both arms,
and report coverage, actual continuation, and withheld counts separately.
No user data access, product release, or paid provider is authorized by the
benchmark itself.
