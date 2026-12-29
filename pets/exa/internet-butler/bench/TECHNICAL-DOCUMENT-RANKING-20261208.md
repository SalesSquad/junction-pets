# Technical-document lexical navigation challenger (2026-12-08)

Source initial main `098eed8312184b1e7f838fcf0218d781504dde82`. This additive ranking helper is an explicit research candidate, not a production retrieval switch, semantic encoder, evidence validator, provider integration or crawler.

`technicalDocumentRank(query, docs, locale="en")` accepts bounded `{id,text}` documents and en/fi. It preserves the **entire exact BM25 ranking as a prefix**. Deterministic additional discovery matches complete technical identifier aliases in camelCase, snake_case, dot/hyphen forms and spaced queries; no approximate arbitrary edit-distance matches, translation, model or corpus indexing. The existing opt-in Finnish nominal fallback is used only for a Finnish query with no incumbent or alias rank. Input and candidate text budgets and duplicate IDs are checked.

A separate advisory discovery field reports a unique complete literal/identifier source as a candidate, multiple witnesses as ambiguous, and no complete witness as unknown. An explicit technical-identifier query prefers an exact identifier witness over its aliases. A candidate can be below the unchanged BM25 prefix, so rank and discovery are not interchangeable. The advisory result identifies a possible source, not entailment; even a document saying "no live support" can be the literal source for "live support". The result always declares semanticSupportEstablished=false. Never use this result alone for evidence admission or production action.

## Prospectively frozen exact local source diagnostic

Run on an exact full Git checkout:

```sh
python3 bench/freeze_technical_document_ranking.py /path/to/new-fixture.json
node --experimental-strip-types bench/eval_technical_document_ranking.mjs /path/to/new-fixture.json
node --experimental-strip-types --test test/ranking.test.ts test/finnishNominalRank.test.ts test/technicalDocumentRanking.test.ts
```

The generator reads eight pinned benign owner technical Markdown docs (Evidence Kit adoption, contract, qualification and Stoa reuse; Exa search ranking; media, motion and recipe scaling contracts). None is the prior Evidence Twins source document list. All exact Git blob/SHA256 pins are verified independently. Author inline code tokens are selected deterministically before candidate implementation; unique identifier occurrences yield 51 exact source location groups, each literal and mechanically spaced query, plus matched source withdrawal. 204 rows (102 known, 102 missing). Fixture SHA256 `814e4bcd91d39eb4efeb16cafc126474d6185b613f66b29028ff48f17720f1f7`, froze before scoring; no raw fixture or source corpus duplicated in Git. This is a constructed lexical source-anchor task from eight documents, not independent human relevance, semantic natural-language search, project-disjoint blind release benchmark or validation of the exposed EN/FI corpus.

Actual isolated CI04 Node22.16 results:

| Query | Known | Baseline rank Hit@1 | Candidate rank Hit@1 | Baseline → candidate Hit@3 | Baseline missing nonempty rank | Candidate missing nonempty rank |
|---|---:|---:|---:|---:|---:|---:|
| Literal | 51 | 49 | 49 | 51 → 51 | 24 | 24 |
| Spaced | 51 | 38 | 40 | 45 → 47 | 46 | 46 |
| Total | 102 | 87 | 89 | 96 → 98 | 70 | 70 |

Candidate unique advisory source discovery matched 102/102 known anchors, zero wrong-known and zero missing-source advisory suggestions in this intentionally exact-anchor cohort, 50% decision coverage. That perfect constructed-source result does **not** generalize: 70/102 missing cases still have nonempty ranks, BM25 ranking is not evidence admission, and the fixture specifically constructs aliases from source identifiers. No independent release threshold or model fit, no guarantee on paraphrases or translations. The separate independent technical-document dataset and product consumer evaluations remain required.

No runtime caller or activation changed. No API calls, paid models, external web collection, source writes outside the owned Git task, or new scheduler.
