# Finnish TyDiQA geography source-identity reranker (2026-12-08)

Private experimental task branch only. No production change, no provider calls,
no GPU/ANE/typed-encoder training, no publication. Exact source parent at
`277eee79ed38a8f3b25555327677fb0c79e20994`.

## Source, rights, independence

The publisher's [TyDi QA repository](https://github.com/google-research-datasets/tydiqa)
describes independently authored native-language questions and extractive
GoldP annotations; see [Clark et al. 2020](https://aclanthology.org/2020.tacl-1.30/).
Official original archive returned HTTP 403. The publisher's independently
available [Hugging Face dataset](https://huggingface.co/datasets/google-research-datasets/tydiqa)
was confirmed public, ungated and Apache-2.0 metadata at revision
`da78f23f9119363459acbaf46bf89426ff26c259`. Underlying Wikipedia (2019
snapshot) text retains its own CC-BY-SA terms; source references, attribution
and license scope are preserved. Only metadata/digests and small private
research report are committed. No raw text, question body, answers, or
production weight package is distributed. Legal/publishing review remains a
separate gate. Article attribution leads and [Wikimedia terms](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use) are retained in the source manifest; exact historical article revisions are not present in GoldP. Do not treat dataset metadata as blanket rights over all content.

Prospective geography-only title allowlist and sensitive-topic exclusions;
186 matching viewer records, 103 selected exact untruncated rows. Exact span
verification rejected 32, and two publisher-train records were excluded for
publisher-validation group/text/question overlap. The remaining partition
is 43 train/31 families, 16 dev/10 families, 10 publisher-validation/9
families. Title normalization removes parenthetical qualifiers, then NFKC +
casefold; exact normalized text and question hashes must also be disjoint.
All partition digests and source row references are in receipt and manifest.
No earlier Notes56, Python glossary, PUD/FTB, QASPER or prior rejected corpora
used. A literal TyDi QA metadata search across exact current Butler benchmark
source/catalog/receipts returned no matching identifier; this does not prove
unseen world data or absence from every historical/inaccessible corpus.
Public publisher validation is not blind proprietary holdout. Small, single
domain retrospective research only.

Use the supplied pinned source materialization, not guessed text. Reconstruct
from official viewer row indices as documented in the manifest; `pilot.py`
refuses any changed byte. Source identity retrieval over each split's exact
unique passages, not open search, QA answer accuracy, or human negative
entailment. Target-removal control removes entire annotated source family;
does not claim the remaining texts cannot answer the question.

## Actual experiment and disposition

Worker-01 CPU Python 3.12.3 / NumPy 1.26.4, direct owner-admitted isolated
compute. Existing typed v2 encoder is experimental and requires SciPy and
scikit-learn; neither available on checked worker01, CI01-04 or search host.
Its earlier typed-v2 receipt records 13,500 synthetic-construction training
rows, digest `2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f`,
not deployed. No checkpoint reuse or claim of executing it here. The NumPy
pilot fits a separate seven-feature listwise linear reranker for 300 fixed
epochs with L2 penalty, training loss 3.52636 → 1.83585. Fixed lexical controls
and no-candidate/question-only tie control use same pools; no-candidate
control reports pessimistic ties, not learned answer guessing. All confidence
thresholds selected on development only, requiring zero development wrong
acceptance and maximizing correct known acceptance.

Publisher-validation, actual 10 known + 10 target-removal controls:

| Arm | Raw hit@1 | Raw hit@3 | Correct known accepted | Wrong known accepted | Target removed accepted |
| --- | ---: | ---: | ---: | ---: | ---: |
| Word overlap | 4 | 7 | 2 | 0 | 0 |
| Character cosine | 8 | 9 | 6 | 1 | 0 |
| Fixed lexical blend | 8 | 9 | 4 | 0 | 1 |
| Learned pair ranker | 8 | 9 | 3 | 0 | 0 |
| Question-only, no candidate features | 0 | 0 | 0 | 0 | 0 |

No improvement in raw hit@1/hit@3 over strongest lexical baselines. Learned
confidence trades coverage for zero observed wrong acceptance on ten test
rows; no statistical or general performance superiority claimed. Preserve
strong lexical route, no automatic confidence or runtime promotion.
Score-only timings exclude tokenization/feature construction and cannot be
claimed as end-to-end latency.

Ordinary and Python optimized replay exactly matched all outputs except
timings; one-byte tampered source was refused without output. Pilot source
SHA256 `41ed8500deb497e73d1ae74929caa810bd4ae8d8c073dfaea4169eba9f02dac4`.
Actual original run job `2278391d232b29d0` terminal 0; source packet SHA256
`71c95d4376925c4f34a92e7b10428cc206b112d0c8e76445e6749e8739e4c915`.
