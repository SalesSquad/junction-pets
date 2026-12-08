# NoMIRACL Finnish external reader qualification — 2026-12-08

Research-only, no portfolio action authority, model fitting, calibration, deployment or production route changes. The provider's human relevance judgments are independent of the Butler evaluation code, not private portfolio task labels. Preserve existing Butler/E5/Axiom incumbent and the V4 admission gate.

Source: [NoMIRACL data card](https://huggingface.co/datasets/miracl/nomiracl/tree/ecd08778d0426a5ca28ac99763b0c9ddc2c78e68), [EMNLP Findings publication](https://aclanthology.org/2024.findings-emnlp.730/). Public dataset card declares Apache-2.0; underlying Wikipedia-derived passages retain their respective source attribution and licensing obligations. This is a read-only external research diagnostic; no corpus, topics, qrels or trained weights included in Git. E5's [model card](https://huggingface.co/intfloat/multilingual-e5-small) declares MIRACL supervised training and Wikipedia pretraining; no independently clean E5 qualification is asserted. The exact E5 cache/transformers runtime was not available across the seven checked UpCloud hosts. No protected device work or provider inference.

Actual CI03 source checkout `fb43bc3287f5b7a7cf7973c866d9fabead62a141`:
- Initial strict reader failed on duplicated document IDs, job `2944e36b796a0505`.
- Corrected reader explicitly allows only byte-identical duplicates; conflicting duplicate IDs fail closed. Fresh job `99a8a12e0b8080db`, exit 0, pinned compressed corpus SHA256 `d827b897b79a4ec9dd1a90a041d4814da1134bee6a1caf229aafa8c8cfcd2f8c`; all eight topic/qrel file bytes verified against independently published Git blob IDs.
- 21,338 document rows: 19,669 distinct IDs, 1,669 byte-identical duplicates, no conflicting duplicates; 12,259 Wikipedia article families. 2,205 human-authored queries and 21,338 human relevance judgments, 4,018 positives, 223 all-negative sets, 1,248 multi-positive queries.
- Original dev/test query IDs disjoint, but 794 article families overlap. Do not treat the original split as family-disjoint. Excluding every test query with *any* candidate article family in dev retains 257 positive sets and 26 all-negative sets.

Actual fixed no-fit diagnostic on the strict 283-query test subset, source checkout `799b29a4060a2a9b2f1cc9747ca2322be8da0b21`, CI03 job `b80409f5d19de1a8`, exit 0. Same labeled shortlist and candidate text for each arm. Sparse BM25 k1=1.2, b=.75, existing V3 character word-boundary 2–4-grams concept with pure-stdlib shortlist-local IDF, fixed half-and-half reciprocal rank fusion, conservative tie rank of best positive. No graph arm: no matching portfolio graph in this source. No E5 inference. No model weights fit or tuned on labels. Metrics conditional on human-labeled shortlist, **not** full-corpus search or independently qualified portfolio semantics.

| Method | Hit@1 / 257 | Hit@3 / 257 | MRR | False-accepted all-negative / 26 | Abstained on positive / 257 |
|---|---:|---:|---:|---:|---:|
| BM25 | 89 | 174 | 0.54327 | 24 | 4 |
| Char | 125 | 201 | 0.65901 | 26 | 0 |
| Fixed RRF | 105 | 197 | 0.61176 | 24 | 4 |

Fixed diagnostic-only abstention tests were max BM25 > 0, max character cosine >= .15, or both for RRF. These are not calibrated confidence. All arms fail selective safety: character improves rank but falsely accepts every all-negative set. No threshold tuning after observing this test; retain the negative evidence and do not promote or train here.

Replay from this directory on an authorized cloud CPU with Python stdlib: `python3 nomiracl_finnish_diagnostic.py`. Fetches only nine pinned public source files into memory, performs exact byte checks and prints aggregate diagnostics, never writes the raw data. Existing owner source, not a new registry or model. Future independent portfolio acceptance still needs rights-cleared fresh owner document families and independent review, including genuine unknown and multi-positive examples, plus matched candidate access and original signed-off model/runtime.
