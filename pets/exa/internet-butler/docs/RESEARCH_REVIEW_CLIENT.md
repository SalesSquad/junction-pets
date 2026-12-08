# Owner-local research review recipient

This command composes the existing authenticated, loopback-only Butler task reads with the existing Evidence Kit table/history projectors. It does not create, advance or schedule tasks, contact research providers, or perform external actions. It does not expose a browser bearer token, alter the relay's Origin refusal, or introduce another authority. Use the existing admitted local service configuration; do not place bearer tokens in request JSON, files, command arguments or a browser. No automatic retries.

Run from the canonical Butler directory:

```sh
node scripts/research-review.mjs < review-request.json
```

Provide exactly one mode, with explicit task revisions and retained snapshot identities:

- Collection: `{"mode":"collection","items":[{"id":"<task UUID>","expectedRevision":7,"snapshotDigest":"<retained SHA256>"},{"id":"<different task UUID>","expectedRevision":4,"snapshotDigest":"<retained SHA256>"}]}`
- Table: same 2–6 distinct pinned items plus a `"plan"` containing the existing typed table `columns` and `rows` with explicit literal excerpt selections. Output is the existing advisory table projection, including unknown and conflicting values.
- History: `{"mode":"history","id":"<task UUID>","expectedRevision":7}`. Fetches each retained snapshot under that same revision, rechecks the history response and returns the existing citation-binding history projection, not a claim of factual change.

The client checks the exact returned task/revision/snapshot bindings, collection digest and original Evidence Kit dataset restoration before output. Input is limited to 1 MiB, individual responses to 8 MiB, cumulative responses to 16 MiB; 15s per request, 120s overall. Invalid, stale, unauthorized or unavailable captures fail without partial output. All output stays on stdout; no persistence or publication is implied. The source's rights remain unknown, with no model-training admission.

This is an owner-local terminal recipient, not an authenticated browser UI or a production deployment. It does not prove source factual truth, independent provider liveness, or rights to redistribute the resulting data.

## Evidence report mode

`"mode":"report"` uses the same input as table mode. The existing typed projection remains the authority for captured/unknown/conflict cell states. The report adds counts by column, unresolved-cell references, available vs selected distinct claim counts, capture metadata, and a deduplicated source index. Each cited field refers to the original Evidence Kit source record, public HTTPS URL, source/quote/highlight digests and literal excerpt offsets. The report independently reconstructs every selected collection member, checks its captured citation-binding digest and rechecks each excerpt before returning a report digest. A changed outer collection digest does not excuse an inconsistent evidence digest.

Coverage describes the explicit plan and captured claims only; it does not estimate completeness of public source discovery, declare cross-source factual conflicts, or infer real-world claims. A caller-supplied row key is not verified entity identity. The report is owner-local/advisory; rights remain unknown. No SAMPO or Knowledge OS ingestion/publication, live provider qualification or browser authentication is inferred.
