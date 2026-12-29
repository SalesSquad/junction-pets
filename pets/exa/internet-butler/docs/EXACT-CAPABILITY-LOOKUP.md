# Exact capability lookup

Use the existing pinned Knowledge OS portfolio generation and the exact declared
capability ID. Example (replace the revision with the independently resolved owner
repository commit, not the Knowledge OS generation commit):

```sh
node scripts/portfolio-knowledge.mjs --notes-root "$NOTES_ROOT" \
  --repo SalesSquad/Example \
  --capability-id example.evidence-reader \
  --expected-revision "$OWNER_REVISION"
```

Stdio callers send `repo`, `capabilityId`, and `expectedRevision`. An exact
request is not a lexical search: it emits only matching declaration pointers
(path, Git blob, owner revision) from an active owner repository. It does not
include nearby or unassociated manifest text. Text is included only when the
producer prefixes it with the requested ID followed by `: ` (up to four
entries per pointer); otherwise verify the source blob directly. `revision_mismatch` and
`not_found` return no pointers and must not be reinterpreted as a successful
lookup. For exploratory questions, use the existing search separately.
`declared_at_revision` means a declaration in that pinned catalog snapshot,
not a tested runtime, retrieved issue receipt, or permission to act.

The same shape now works with `tools/call` via `butler_knowledge_lookup` in
`scripts/butler-mcp.mjs --notes-root "$NOTES_ROOT"`. The lexical shape
(`query`, `repo`, `project`, `limit`) is separate: mixed arguments, even
an empty `query`, are refused. No Notes tool is added to the default process.

See the [Butler operating map](BUTLER-OPERATING-MAP.md) for connected owners and adjacent verified work.
