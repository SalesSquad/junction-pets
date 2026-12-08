# Bounded Finnish lexical fallback — publisher-annotated source diagnostic (2026-12-08)

The earlier EN/FI Evidence Twins exposed a serious cross-language retrieval gap and high false acceptance; this change does not tune that exposed test, claim translation or authorize evidence acceptance. Instead it addresses a smaller same-language gap: exact BM25 cannot discover regularly inflected Finnish nominal forms when the query contains a single literal lemma.

## Independent external lexical oracle and prospective freeze

Source: [Universal Dependencies Finnish-FTB, r2.18](https://github.com/UniversalDependencies/UD_Finnish-FTB/tree/0eb47468cf2a4eb37c6f7ff35ec28cc525e82746), [treebank description](https://universaldependencies.org/treebanks/fi_ftb/index.html), [license](https://github.com/UniversalDependencies/UD_Finnish-FTB/blob/0eb47468cf2a4eb37c6f7ff35ec28cc525e82746/LICENSE.txt). FTB1U copyright 2014 FIN-CLARIN; derived from FinnTreeBank 1 2014 and examples in the Web Version of the Large Grammar of Finnish (VISK); Finnish treebank annotation developed and revised through FIN-CLARIN/University of Helsinki. The source offers CC BY 4.0 as an alternative to LGPLv3+. Use the CC BY 4.0 attribution route for this evaluation. No original text or generated fixture is bundled.

The exact source files and license SHA256 are pinned in `bench/freeze_finnish_ftb.py`. The generator was run on UpCloud CI04 before implementing/scoring the candidate, source revision 0eb47468cf2a4eb37c6f7ff35ec28cc525e82746, fixture SHA256 67e60b58a6b4e7687a1bacd68afb2417eed2b724d2399e505228bccdc7e654e6. The source contains publisher lemma/POS/case annotation, not human judgments of document relevance. A deterministic hash selection takes 128 distinct nominal/adjective lemmas per source fold, with dev/test lemmas disjoint and annotated inflected surface unequal to lemma. Each positive pool uses its annotated sentence, a hard negative sentence sharing some three-letter prefix, and a hash-selected unrelated sentence; each matched withdrawal removes the target lemma sentence and substitutes another non-target sentence. Gold is exact publisher annotated lemma occurrence, not inferred semantics. 512 diagnostic rows, 256 unique lemmas. Reconstructed sentence tokens are used only locally, with no raw text retained in repo. Public prior exposure is possible; this is an independent **task-specific morphological annotation** source, not a blind independent product holdout.

```sh
# Use the exact source checkout supplied separately in FTB_SOURCE.
python3 bench/freeze_finnish_ftb.py "$FTB_SOURCE" /path/to/new-fixture.json
node --experimental-strip-types bench/eval_finnish_ftb.mjs /path/to/new-fixture.json
node --experimental-strip-types --test test/ranking.test.ts test/finnishNominalRank.test.ts bench/datasets/evidence-twins-test.mjs bench/test_validate_evidence_datasets.mjs bench/datasets/evidence-twins-differential.test.mjs bench/datasets/evidence-twins-metamorphic.test.mjs bench/datasets/evidence-twins-uncertainty.test.mjs
```

## Candidate, measured result and limits

`finnishNominalRank` is explicit opt-in Finnish single-token retrieval only: when literal BM25 has no hit and a >=5-character Finnish alphabetic query matches the complete stem before a fixed nominal case suffix, list stable candidate IDs. Exact ranking is unmodified, no multi-token fallback, no cross-language claim, no model, no stem alternation, no accepted answer or confidence. The fixed scope and qualification bounds were selected before scoring: improve Hit@1 in both folds, no changed previous exact ranks, at most four additional wrong-top1 and missing nonempty ranks per fold. No tuning on either fold.

Actual isolated UpCloud CI04 Node22.16 diagnostic, source baseline 51d0fd8089f183fbb378805fcffd768e8b0fec50:

| Fold | Baseline Hit@1 | Candidate Hit@1 | Baseline → candidate withdrawal nonempty | Baseline → candidate wrong top1 |
|---|---:|---:|---:|---:|
| Development (128 known / 128 missing) | 2 | 18 | 0 → 0 | 0 → 0 |
| Historical test (128 known / 128 missing) | 1 | 14 | 0 → 0 | 0 → 0 |

29/29 focused real tests; diagnostic bounds pass. The candidate detects 29 additional known lexical targets, but still misses 224/256 known targets. Zero observed new negative rankings is **not** zero risk, nor acceptance evidence. This narrow corpus intentionally evaluates an inflection phenomenon, not full natural-language search. The source ranker export is not wired into production retrieval, and existing inference/model/evidence admission remains unchanged. Neither fixture nor model training is admitted; no paid provider, external inference, production activation, or new data publication.
