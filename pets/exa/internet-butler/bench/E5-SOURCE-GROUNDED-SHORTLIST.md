# Optional E5 shortlist to exact local-source evidence

Research candidate only; no default wiring. Exact ranker is not semantic
support. This candidate consumes a caller-supplied explicit literal selector,
a bounded source pool, and already computed ranked document IDs. It never
invents selector/gold answers from questions or accepts cosine alone.

Input: row `{id,query,locale,candidateIds,selector}`, documents
`[{id,text,excerptStart,source:{repository,revision,path,blobSha,sha256,text}}]`,
rankedIds (subset of candidate IDs). Document text is an exact bounded UTF-8
excerpt, source.text full exact Git blob bytes, excerptStart absolute byte
offset. Maximum eight candidate docs and eight selected distinct spans,
no extra source work. Source identity/digest and excerpt relationship verified
before selection, and original Evidence Kit audit + replay always used.

Selector: `{anchor,relation,valueType}`, with exact caller-supplied line
marker anchor (case-sensitive, word-boundary guarded), relation one of
`after_colon`, `after_equals`, `inline_code`, `quoted`,
`integer_after_anchor`; string/text, integer or boolean. No arbitrary
regex, automatic semantic interpretation or unseen answer literal as a
feature. Values strictly typed and UTF-8 offsets validated against source.
Unsupported/free-form queries without selector abstain. Selector relation
must be explicitly chosen by caller, not inferred from gold label.

Fixed policy before heldout labels: E5 or lexical top-three only gates
positive exact-literal retrieval. Scan entire bounded candidate pool for
matching markers, conflicting distinct values and malformed occurrences.
Conflicts refuse positive capture even outside top-three. A single exact
value with no malformed occurrences, valid ranking and at least one
matching source in shortlist yields a source-observed literal; unmatched,
unparseable or unranked literals remain unknown. Do not treat an unknown
result as global absence. Full-selector comparator removes top-three
eligibility but otherwise applies identical guard; evidence-blind control
never extracts literal evidence. Existing audit and replay maintain
`semanticSupportEstablished:false`, no human review, no production claim.

The synthetic test suite verifies byte offsets, conflict beyond shortlist,
unranked/malformed refusal, equal values, all relations, evidence-blind
control and source/rank tamper refusal. Actual existing audit and replay,
not mocked. This source must be frozen before separate heldout labels are
opened. No data training, provider calls, or release.
