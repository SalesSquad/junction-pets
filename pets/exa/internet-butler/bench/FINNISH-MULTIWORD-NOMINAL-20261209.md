# Finnish multiword nominal discovery — bounded local diagnostic, 9 December 2026

This evaluates a narrow local retrieval failure, not a semantic answer engine,
cross-language translation, current Graphify search, evidence acceptance or
production change. Current original ranking `c306aa66bb91cf6a497859466075b29a3ffc00d8`,
blob `eb953797563514f5b34250e1fe3033c3d113dd99`, supports existing
single-term Finnish fallback but rejects a multiword nominal fallback.

Eight fictional query families and paired target withdrawals were authored
and frozen at `41006e049af0b3f1e21c516565abdfeb36f28e3c` (fixture blob
`946eab60b00a5e44fe3433e8df3491fefc6cd7a1`) before evaluation or candidate
implementation. These are authored in-domain cases, not independent human
judgment or blind publisher data. Two known cases deliberately involve stem
alternation/gradation not covered by the fixed suffix rules.

Actual baseline CI01 `86321505201bda91` exit 0, candidate code
`a02d7333004d0d047cd1ec9a074509a78036ced6` CI01 `600e89d98a40dba0`, exit 0,
Node 22.22.0, 15/15 focused original+candidate tests with zero skips:

| Method | Target retrieved (8 known) | Target top 1 | Nonempty on 8 withdrawals |
|---|---:|---:|---:|
| Existing technical rank | 0 | 0 | 0 |
| Relaxed OR of existing single-term hints | 8 | 1 | 8 |
| New strict all-term distinct-witness append | 6 | 6 | 0 |

The explicit opt-in function keeps the incumbent rank as its exact prefix
and preserves the incumbent discovery decision, including unknown. Two to
four distinct Finnish alphabetic terms of at least five characters are
required; every term must have a distinct literal or existing regular
nominal-suffix document-token witness. Compound segmentation, grade/stem
alternation and arbitrary natural questions remain unsupported. Only
nonduplicate supplemental IDs are appended, in stable order; no evidence
acceptance, semantic support or automatic default activation.

Run from the existing Butler subtree with the admitted locked Node runtime:

```sh
node --experimental-strip-types --test test/ranking.test.ts test/finnishNominalRank.test.ts test/technicalDocumentRanking.test.ts test/finnishTechnicalRecast.test.ts
```

The existing test includes the frozen comparison and exact negative cases.
No model, provider, private data or action route was used. Full root validation
and release/consumer integration are separate and were not run.
