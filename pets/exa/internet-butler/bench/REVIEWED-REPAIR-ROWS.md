# Reviewed repair passages: existing Butler research intake

Reuse [Repo Control's read-only repair handoff](https://github.com/SalesSquad/repo-control/blob/3675977756f976cf5379c81c867b4c252f670f54/scripts/pr-coordinator/repair-quality-pair.mjs) and [Nexus matched comparison](https://github.com/SalesSquad/agents/pull/1111) for exact repair observations. A red/green classification is not a semantic gold label. Both positive and negative outcomes can supply source passages after separate owner admission and adjudication. This adapter does not invoke those tools, authenticate receipts or reviewers, or accept training on its own.

Call prepare(splits, documents) with all four nonempty train/dev/cal/test review lists and an already-authorized in-memory mapping of source SHA-256 to exact bytes. Each review has id, family, review_id, source_sha256, claim, options (2–32 objects containing start, end, sha256 for exact UTF-8 byte spans), gold (explicit unique option indices). Keep the original PR/Work, source revision, reviewer and document receipt in existing Data Hub/private evidence custody. The review_id is only a caller-provided pointer; do not infer actual independent review. Returns existing typed encoder row shape, with claim as source, annotated passages as options, family as cluster, and separate source/claim/span provenance. No new corpus registry, training job, automatic label or production activation. Pass research rows to the existing encoder only after independent admission and freeze test labels; don't call the trainer on test/cal rows. Exact source, family and whitespace/case-normalized passage overlap is rejected across splits; this does not detect paraphrase, near-duplicate semantics or incorrectly assigned families. Use existing UDF full-corpus audit and Butler V4 qualification independently. Never copy private receipts into a shared repository.

Actual Chat Linux: Python 3.13.5, 6/6 focused unittest methods; 12 processes x 1,000 randomized synthetic admission checks, 1,978 valid, 10,022 invalid, zero disagreements with the injected corruption status. No actual approved review corpus, full encoder pack/fit, independent test set, live repair execution or model change in this wave. Source/test/stress blobs verified against local git hashes: 1a46684a9b55a519c260152df46badb8e45aa64d, 6d2f6fb3dd1db7ba2e9b9b1040313701adc4ab2b, ac869e86cc563d193ac9f9103e6284fef37fc612.

Reproduce from bench:
```sh
python -m unittest -v test_reviewed_repair_rows.py
seq 1 12 | xargs -P12 -I{} python stress_reviewed_repair_rows.py {}
```
