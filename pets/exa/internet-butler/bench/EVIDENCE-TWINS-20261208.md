# Multilingual Evidence Twins v1 — owner-private evaluation pilot

Source: exact SalesSquad/junction-pets revision `f6d265df6f047197dfe46474d1f5c703dd312493`.
Twelve first-party documentation families, two deliberately selected literal questions per family. All source excerpts are bounded to benign descriptive documentation (no private operational data, customer inputs, model responses, external datasets, or provider calls). This internal owner evaluation uses the existing source only. Neither redistribution nor training use is cleared. Original source rights remain in force.

**24 bilingual question pairs, 96 total rows:** each pair has English and Finnish agent-authored questions over exactly the same two original English-language passage candidates, and a matched missing-evidence counterpart for each language. The missing variant replaces the exact target passage with a benign foil from the same source while retaining the other passage and matching candidate count. Gold answers are exact UTF-8 byte spans, with original source file/blob/SHA256 and candidate span/digest. Missing labels mean target evidence is absent in the constructed shortlist, not that the full document or world has no answer. Each counterpart contains no case-folded target literal; synonym-level semantic absence is not independently adjudicated. The generated questions and translations are not independent human labels; no language-model/vendor outputs are treated as gold.

Six documentation families and 12 pairs in development, six distinct families and 12 pairs in test. The family split keeps each question, language and missing companion together; related catalogue/browser catalogue and Stoa/Evidence Kit families both remain in development. Exact source and candidate digests are checked for cross-split overlap. All families still belong to the same repository and may share concepts, so this is not project-independent, novel-domain, real-user, or pretrained-model contamination-free evaluation. The test set is now exposed and cannot serve as an untouched promotion gate. A future independently authored/reviewed multilingual holdout and rights clearance are required for model fitting or promotion.

## Reproducibility

Run from Butler subtree, with the pinned revision accessible in the repository:

- `node bench/datasets/evidence-twins-build.mjs` replays the exact pinned source, rejecting missing or ambiguous literal spans and changed serialized data; `--write` explicitly regenerates.
- `node --test bench/datasets/evidence-twins-test.mjs` verifies the independent source byte/answer oracle and cross-language/family pairing, and rejects six mutation controls.
- `node bench/datasets/evidence-twins-eval.mjs` executes the incumbent `src/memory/ranking.ts` BM25 lexical ranker, no fitting. Captured aggregate is `bench/datasets/evidence-twins-lexical-v1.json`. No raw external corpus and no paid calls.

Observed Node 26.14.0 / existing isolated UpCloud claude-fleet-index route: 3/3 tests; 12 source files, 192 candidate bindings, 48 exact literal positive answers, 48 missing rows. Dataset SHA256 `6e947c29e00ad207a1ad4229bc8b83eb324d7134a91ee96a49db00b79eb556b3`.

| Split | Language | Hit@1 / 12 | Hit@2 / 12 | MRR | Positive unranked / 12 | Missing ranked / 12 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Development | EN | 10 | 11 | .875000 | 1 | 11 |
| Development | FI | 3 | 3 | .250000 | 8 | 3 |
| Test | EN | 11 | 12 | .958333 | 0 | 10 |
| Test | FI | 2 | 2 | .166667 | 9 | 1 |

Test top-result agreement across languages: 2/12 present pairs and 2/12 missing pairs (agreement can include both unranked). The low Finnish hit rate and high English missing-evidence rank rate are negative findings. A lexical score above zero is only a retrieval signal, not calibrated confidence or enough evidence to answer. Report false acceptance only under the explicitly naive rank/nonrank decision rule; no thresholds tuned on test and no answer-generation, model training, deployment, external actions or production qualification.

The pilot is a concrete regression dataset, not a replacement for the existing NoMIRACL human-relevance diagnostics or independently reviewed evidence corpus.
