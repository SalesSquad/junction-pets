# Bolt E4B: isolated Butler route smoke

This benchmark sends 16 synthetic Finnish/English questions to a
loopback-only llama.cpp server. No tools, provider credentials, private
inputs, writes to target systems, or changes to Butler production routing.
It checks exact four-label outputs for proposed private capability lookup,
vendor-change review, original CI-receipt lookup, and abstention. The labels
do not assert the evidence exists. A mismatch or malformed output is not
repaired or retried. The runner does not follow redirects.

This is a new bounded routing smoke, not a repeat of
[the existing CI02 query-variant experiment](https://github.com/SalesSquad/agents/blob/e9f8dcbadd4934328946a184e6ca6276e421c156/bench/BUTLER_QUERY_REWRITE.md)
or a comparison against Gemma and hosted Nemotron. The prior
[fleet plan](https://github.com/SalesSquad/Taskupankki-Notes/blob/4929b359f553d5b6075c9972feedfeef0cb42d9b/reports/entries/2026-12-21/rep-20261221-bolt-big-use-case.md)
requires an independent same-case verdict comparison, disagreement audit and
100 Finnish cases before a model swap. A 16-case smoke never clears that gate.

## Exact portable inputs

- [NVIDIA Q4_K_M weights](https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Bolt-E4B-4GB/blob/f42033d1f1cbbb6c01610ee05d33644e7a611f49/Nemotron-3.5-Bolt-E4B-Q4_K_M.gguf),
  6,180,446,624 bytes, SHA-256
  `813360d24b7a366bd376f6ad479d4064d33c00568a9ca69eee514832f31f6514`.
- [llama.cpp b11459 Ubuntu x64 CPU release](https://github.com/ggml-org/llama.cpp/releases/tag/b11459),
  archive SHA-256
  `90a33b328164667853e235d7061ce627dcd684c9651d80bfd69d764484d5f1a7`.
- One CPU slot, four threads, 1024 context, thinking off, no DFlash
  or vision projector. Weights and binaries are not vendored.

```sh
llama-server -m "$PINNED_GGUF" --host 127.0.0.1 --port 19263 \
  --alias bolt-shadow --jinja --reasoning off -ngl 0 -c 1024 -np 1 -t 4 -tb 4
python3 bench/bolt-shadow-smoke.py --port 19263 --out /private/local/bolt-results.json
```

Only compare latency with an incumbent on identical cases and under equivalent
conditions, reporting warmup, language, refusals, malformed output, any
non-abstention on blocked cases, and end-to-end sourcing quality separately.

## 29 Dec 2026 result: HOLD

[Actual per-case output](../bench/results/bolt-e4b-route-smoke-20261229.json)
on Linux x86_64 AVX2/AVX-512, local CPU only, Python 3.12.16; pinned
artifacts above verified before launch. The runner's file SHA-256 was
`9ba795253a9bdd0703f1950c4ce83872f29e3851afbcab414551782182bc3e71`;
result JSON SHA-256 was
`dd520dc2d3e2b90172325ee9b5356be7c1a68d389c33bb092e85b42104888bc1`.

- Correct 13/16: Finnish 7/8, English 6/8.
- 0/7 blocked cases received an actionable proposal; all 16 responses parsed.
- All three errors were over-abstentions: one Finnish dependency review,
  one English dependency review and one English original CI receipt lookup.
- 734.5 ms median local request latency, with prefix cache reuse; first query
  1999 ms. Excludes artifact download and process startup, and is not an
  end-to-end search speedup. No incumbent was run on these exact cases.

Retain the incumbent. This result is neither proof of general safety nor
production qualification. The next eligible evaluation is held-out,
same-case FI/EN with the existing Gemma/Nemotron reference, with attention to
over-abstention and exact source evidence.
