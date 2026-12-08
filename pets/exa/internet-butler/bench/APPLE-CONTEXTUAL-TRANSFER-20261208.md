# Apple contextual embedding transfer — frozen Notes56 (8 December 2026)

Private diagnostic, not a model release. Reuses Taimi-native source
`0fae6880ea40446dea995b3607b8da1cbcd18597`:
[historical catalog](https://github.com/SalesSquad/Taimi-native/blob/0fae6880ea40446dea995b3607b8da1cbcd18597/docs/engineering/EVIDENCE-CLOUD-CATALOG-20261107.md)
and [NL helper](https://github.com/SalesSquad/Taimi-native/blob/0fae6880ea40446dea995b3607b8da1cbcd18597/scripts/nl_embed.swift).
Catalog's November wallet/tutor examples were historical comparisons, not
current portfolio-wide retrieval benchmarks.

## Exact current route

Existing MacBook Pro M5 Pro, macOS 27.3, AC, enrolled RDC bounded transient
stdin route. Existing `nl_embed` binary actual SHA-256
`40c87951280b72703ab0eeaba9a0f6fbe0e436d047893d112adc7c6c43f47c7a`;
Apple proprietary system framework, no model bytes exported. Source blob
`f2e334986a162aeabc77eb62f73ec33f21166e51` documents mean pooling
and L2 normalization. Git source and existing binary were independently
identified; exact compilation lineage of the binary was not reestablished.
Two actual synthetic probes returned finite unit-norm 512-d vectors for EN
and FI. Native process accepted a bounded source packet through stdin; no
explicit file writes on the Mac, no installs, account changes, private
archive access, external provider inference or paid routes.
No hardware-specific ANE placement claim.

The selected [BGE-M3 base](https://huggingface.co/BAAI/bge-m3) revision
`5617a9f61b028005a4858fdac845db406aefb181`
and [MLX 4-bit conversion](https://huggingface.co/mlx-community/bge-m3-mlx-4bit)
revision `0a93c12b0684953bdaed14865dc270bb1894a749`
both declare MIT and are public/ungated. MBP's existing MLX environment
reported mlx0.32.4, mlx-embeddings0.1.0, huggingface-hub2.4.0. Its actual
resolved Hugging Face cache lacks both model directories/exact snapshots.
Mini lacks prior NL executable and MLX environment, Air offline.
Three checked authorized UpCloud hosts lacked equivalent BGE weights/runtime;
other model families are not equivalent. No download/provision/install, no
BGE inference or quality claim.

## Frozen input and comparison

Notes #770 main `398ef6d6757a27e13e783513d81ba7ced11ef013`, specifically
[technical-docs panels and original receipt](https://github.com/SalesSquad/Taskupankki-Notes/tree/398ef6d6757a27e13e783513d81ba7ced11ef013/research/portfolio-evidence-atlas-20261208/technical-docs).
Both panel digests, seven exact owner Git source blobs/bytes, all 11 owner
excerpt digests and annotated literal UTF8 answer spans checked on isolated
UpCloud. Plus four/two synthetic conflict control docs (17 total documents).
Payload includes only IDs, explicit partitions, full bounded excerpts and
exact query strings/locales; neither expected labels nor answers were
supplied to native scorer. Existing frozen source documents are all English,
so FI→FI and EN→FI not tested; no fabricated translation. Cross-language
Apple embedding alignment not guaranteed: FI→EN is an empirical diagnostic.

Actual 56 native query results paired with exact prior lexical rank source
`eb953797563514f5b34250e1fe3033c3d113dd99` and original same-input Notes
receipt `d4ab0ec035c7f84a15740fb86f9d72742d871af4b47db054f220ec5d67187400`.
No tuning, training or new semantic support/unknown decision policy. All
17 doc and 56 query vectors finite, nonzero, 512 dimensions; failures would
remain counted. Two actual native runs matched all rank lists, score and
six batch vector digest outputs exactly (except timing). Whole process
8.29s/8.13s; individual batches 121–452ms, includes existing binary startup.
Normal and Python optimized independent UpCloud verifier matches.

| Panel + direction | Present | Lexical top1/top3 | NL top1/top3 |
|---|---:|---:|---:|
| Exposed36 EN→EN | 8 | 8/8 | 4/7 |
| Exposed36 FI→EN | 8 | 2/2 | 1/6 |
| Prospective20 EN→EN | 6 | 5/5 | 3/6 |
| Prospective20 FI→EN | 6 | 2/3 | 3/6 |
| Combined FI→EN | 14 | 4/5 | 4/12 |
| Combined EN→EN | 14 | 13/13 | 7/13 |

Raw Finnish shortlist recall increases materially, but first-rank quality
does not improve and English top1 regresses. Missing controls now all have
a nonempty dense ranked list (22/22 versus lexical 13/22); conflict both
top3 falls 4/6 versus lexical 5/6. Raw candidate identity is not an accepted
answer, evidence sufficiency, conflict detection or calibrated uncertainty.
Do not activate the native ranker, use it as a drop-in lexical replacement,
or count this exposed diagnostic as blind independent human gold. Retain
lexical default; a future bounded lexical-prefix-preserving supplemental
shortlist requires a fresh Finnish source panel and separately validated
abstention. No direct runtime update by this receipt.

Reproduction: use the existing source-owned Notes panel materialization;
the included materializer expects exact `panel0.json`, `panel1.json`,
`sources.json` connector-resolved source content and blob records. Feed
the SHA-pinned `model-input.json` to existing binary through authenticated
bounded stdin only on an admitted native host, using the accompanying
native wrapper (which refuses changed binary/input); compare two resulting
records with original Notes `prior.json` via the included independent
validator. Never send raw private data in shell arguments or retain it in
the repo. This branch records source, metadata-only receipt and reproducible
method, not a new agent execution route.
