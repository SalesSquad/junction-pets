# Independent Finnish document lexical adoption diagnostic (2026-12-08)

This is the next source-distinct diagnostic of the **unchanged** explicit Finnish nominal fallback from main 48b8b1bfb5559f56931f48789da6378b63109443. It does not tune prior Evidence Twins (96) or FTB (512 rows / 256 lemmas), train, activate or claim general retrieval quality.

## Source and contamination controls

[Universal Dependencies Finnish-PUD r2.18 exact revision](https://github.com/UniversalDependencies/UD_Finnish-PUD/tree/cdfb74a6201e6347d2fdb0cc2a04ca9c3ec645cd); [upstream dataset description](https://universaldependencies.org/treebanks/fi_pud/index.html); [pinned license](https://github.com/UniversalDependencies/UD_Finnish-PUD/blob/cdfb74a6201e6347d2fdb0cc2a04ca9c3ec645cd/LICENSE.txt), CC BY-SA4.0. Finnish translation and native UD annotation by University of Turku; the Parallel Universal Dependencies project was created for the CoNLL 2017 shared task from news and Wikipedia sources. Attribution to original Parallel Universal Dependencies/CoNLL 2017 contributors and Finnish University of Turku team; derived reconstructed token sequences are kept local and not distributed. Preserve CC BY-SA terms if separately sharing adapted material.

Prior FTB was FIN-CLARIN grammar examples (2014 origin); new PUD independent source project, 2017 corpus origin and distinct news/Wikipedia document families. The shared UD release mechanism is not an independent human judge. Source revision and SHA256 303c3d03795ca8ddb3340d4d7c2ac28d2aaececa8f9ba962f0440f5c2c2412a0; license SHA256 899b1804a12ebc090b96339614eede1b64b686721b650a71430b55b5235f7f79. Original PUD has 397 document groups, 1,000 sentences. All 256 previous FTB selected lemmas explicitly excluded, and exact normalized sentence/document text compared with all previous pinned FTB dev/test sentences plus pinned Evidence Twins candidate text: zero PUD documents with exact overlap observed. Public prior exposure, paraphrase overlap and every raw publication timestamp cannot be excluded. This is a prospectively frozen local diagnostic from disjoint source/project origin, not a blind independent model holdout.

Before scoring, freeze hash-selected 128 unique known lemma groups per source genre, max two positive targets per original document; 101 news and 105 Wikipedia positive document families. Each uses an actual annotated nominal/adjective inflection, full reconstructed tokenized source document, a same-genre prefix-near negative and hash-selected distractors without the publisher target lemma. A matched withdrawal replaces the target with a third non-target document. 512 cases, 256 unique new lemmas. The publisher morphological annotation is the oracle for lexical identity, not an independent relevance/support judgment. Frozen fixture SHA256 3e56dbac20cff8692181d7bb9c5f0d86c9fd8b17a918577203e6da9899c248a0. No copied corpus, generated fixture or raw queries committed.

MuPLeR was reviewed as a research lead ([upstream dataset card](https://huggingface.co/datasets/mteb/MuPLeR-retrieval)): legal parallel passages and generated queries, not independent human relevance labels. The existing Butler legal corpus makes underlying legal-passage contamination a separate unresolved check; no MuPLeR input or qualification claim here.

## Reproduce and inspect

```sh
# PUD_SOURCE and FTB_SOURCE are separately provided exact pinned source directories.
python3 bench/freeze_finnish_ftb.py "$FTB_SOURCE" /path/to/new-prior-ftb.json
python3 bench/freeze_finnish_pud.py "$PUD_SOURCE" "$FTB_SOURCE" /path/to/new-prior-ftb.json bench/datasets/evidence-twins-v1.json /path/to/new-pud.json
node --experimental-strip-types bench/eval_finnish_pud.mjs /path/to/new-pud.json
PUD_FROZEN_FIXTURE=/path/to/new-pud.json node --experimental-strip-types --test bench/test_eval_finnish_pud.mjs test/ranking.test.ts test/finnishNominalRank.test.ts bench/datasets/evidence-twins-test.mjs bench/test_validate_evidence_datasets.mjs bench/datasets/evidence-twins-differential.test.mjs bench/datasets/evidence-twins-metamorphic.test.mjs bench/datasets/evidence-twins-uncertainty.test.mjs
```

Actual UpCloud CI04 Node22.16: 31/31 focused checks. Both rankers are unchanged. Precision here is exact correct top-1 among all nonempty ranks, not claim acceptance; known recall correct top1/known targets, unknown recall empty/withdrawn, coverage nonempty/total. Fixed prior FTB diagnostic bounds unchanged: both strata improve known Hit@1, at most four new wrong known top1 and four additional nonempty withdrawals.

| Cohort | Arm | Correct top1 / known | Wrong known | Withdrawn nonempty | Precision | Known recall | Unknown recall | Coverage |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| All | BM25 | 3/256 | 1 | 1 | 3/5 60.0% | 1.17% | 99.61% | 5/512 0.98% |
| All | Finnish fallback | 26/256 | 2 | 2 | 26/30 86.67% | 10.16% | 99.22% | 30/512 5.86% |
| News | BM25 | 0/128 | 1 | 1 | 0/2 | 0% | 99.22% | 2/256 |
| News | Finnish fallback | 11/128 | 2 | 2 | 11/15 | 8.59% | 98.44% | 15/256 |
| Wikipedia | BM25 | 3/128 | 0 | 0 | 3/3 | 2.34% | 100% | 3/256 |
| Wikipedia | Finnish fallback | 15/128 | 0 | 0 | 15/15 | 11.72% | 100% | 15/256 |

This independently replicates the bounded lexical lift, but exposes additional false ranking and low coverage: 230/256 known targets still missed. Never treat nonempty rank as proof of supported claim, or 86.67% on 30 ranked rows as product quality. No runtime/source ranking modification, threshold selection, production/model activation, training, paid provider or external inference. Existing V4 admission remains unchanged.
