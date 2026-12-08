# Butler product-design research evidence — 8 December 2026
Scope: owner-original product UI, design, creative media and source-reference evidence only. This is a directly reusable source-backed research dossier, not encoder training labels, generic tool routing, legal/financial decisions, new authority, or model promotion. No raw images, customer data or third-party copying.

## Current owned model evidence
- [Original own-decisions V2](OWN-DECISIONS-V2-20261204.md): 13,500 training rows; TimeLaw held-out accuracy49.59% versus lexical50.86%, selective acceptance0; separate ContractNLI transfer75.17%, no admission. Historical source only.
- [Portfolio research admission](PORTFOLIO-RESEARCH-ADMISSION.md): independent adjudication and rights still missing; recorded 480 synthetic transfer41.46%, calibration disables all. Do not convert merged PR or test result into a general decision gold label.
- [Current product quality handoff](https://github.com/SalesSquad/agents/blob/a0ba6972b263c19a212cdbf24119e33ccb865a3c/docs/handoffs/PORTFOLIO_AAA_HARNESS_RESEARCH_20261208.md): actual current product tests and negative controls.

## Research question
Which existing original design-quality capabilities are demonstrably useful and where are the remaining gaps? Evaluate by concrete output and actual observed test, not claimed feature richness.

| Topic | Primary owner and observed facts | Limitation / conclusion |
|---|---|---|
| Design extraction | [Factory #288](https://github.com/SalesSquad/factory/pull/288), [Agents #1412](https://github.com/SalesSquad/agents/pull/1412): 64 actual original synthetic component previews, 836 selected token matches, 14→0 overflow after compact synthetic labels; measured CSS unchanged. | 1,212 unsupported property checks, native WebMCP unavailable. Structural evidence is not a complete design system or source-equivalent export. |
| Native reference apps | [NDL #99](https://github.com/SalesSquad/NativeDesignLab/pull/99): five apps' 128-entry journal capacity recovery corrected, 27 exact tests. | Native visual/assistive technology and product release separate. |
| Actual web usability | [Newcomp #49](https://github.com/SalesSquad/newcomp/pull/49): cold FAQ keyboard use 0/4→4/4, 93 tests, current Firefox dev/prod. | Scope is specific interaction; full accessibility certification not implied. |
| Motion craft | [Taika Motion #4](https://github.com/SalesSquad/taika-motion-cloud/pull/4): detached paw accents1419/1950→0/1950 on actual original animation. | Original visual art-direction issues and native/hosted acceptance held. |
| Typography, tokens, materials | [Aurora UI contract](https://github.com/SalesSquad/AuroraHome/blob/5ac4d12665cdf7c2945dd2427d88fb645696d7c3/modules/ui/contract.md): 42/42 Kide roles, independent CPU material/LOOM evidence in handoff, 341 software GL shader checks. | Software GL not Qt/native Metal or independent visual approval. |
| Icon recognition | [IconLab #12](https://github.com/SalesSquad/IconLab/pull/12): direct blinded form, 16 actual synthetic browser task interactions, labels hidden. | No actual independent recognition score or artistic judgement. |
| Editable document recovery | [App Builder #137](https://github.com/SalesSquad/app-builder-workspace/pull/137): valid multilingual project larger after edit now reopens, 31 portable +4 actual browser. | Local output not hosted deployment. |
| Native-rendered media | [Tempo #148](https://github.com/SalesSquad/taimivideogen/pull/148): actual edit/export/reopen at three widths, independent muted VP9 export decode113 frames 30fps, max grid error0.333ms. | Current Site build unresolved, audible/perceptual/creative acceptance held. |
| Motion interruption | [Rive Meniscus candidate](https://github.com/SalesSquad/RiveMotionKit/tree/dot/meniscus-gesture-correction-20261208): original Rive CLI gesture10/10, comparison7/8→8/8,444 state samples. | Research candidate kept separate, physical input/review held. |
| Bilingual source search | [actual source panel](https://github.com/SalesSquad/agents/blob/a0ba6972b263c19a212cdbf24119e33ccb865a3c/docs/handoffs/PORTFOLIO_AAA_HARNESS_RESEARCH_20261208.md#second-product-correction-and-evidence-adoption-wave): 12 independently authored original design metadata queries, FI1/6→2/6, total7/12→8/12; HQ scoped24 reads all empty. | Small exposed diagnostic, not production search, independent human gold or training input. |

## Decision for product design
Reuse original design/synthetic product tests, improve the demonstrated unsupported states and source freshness. Do not claim visual equivalence from tokens, product quality from source merge or universal multilingual retrieval from small panels. Primary research methodology: [Impeccable critique](https://github.com/pbakaus/impeccable/blob/main/skill/reference/critique.md), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [W3C provenance](https://www.w3.org/TR/prov-dm/). These are reference methods, not copied training content. The ten owner references above are source evidence, not independent labels or a new deployable model. Exposed cases belong in regression/reference; do not use as final independent assessment.

## Working offline report reader
The scoped reader `scripts/design-research-report.mjs` renders the original ten owner topics as a readable Markdown dossier or structured JSON, with snapshot digest, exact references and evidence limitations. It reads only this dated repository-owned evidence file; it has no fetch, browser, model, credentials or action interface. It does not provide live search or a TinyFish parity claim. From the existing internet-butler directory:
```sh
node scripts/design-research-report.mjs all markdown
node scripts/design-research-report.mjs design json
node scripts/design-research-report.mjs motion markdown
node --test bench/design-research-report.test.mjs
```
Actual UpCloud CI01 job 46da054380950eda exact c1857d3de589615937c8f08f711fac0d7d5ad9f5, Node18.19.1, terminal exit0: 4/4 focused tests, actual JSON output10 topics/11 citations, source digest7f9caf48104ca5ea1de1dd9343cc3c1ea174a296c5648a082d73c696d7b24a1b before this usage note; missing/duplicate rows and missing citations rejected. No full monorepo gate, native plugin publication, new encoder weights or live provider parity. Keep the implementation branch until the repository's applicable owner gates.

The same reader now exports a detached human-readable HTML research view: `node scripts/design-research-report.mjs all html > report.html`. It presents all ten distinct evidence cards, section navigation, source links, observed evidence and held findings. Static HTML contains no scripts, network fetching, images, forms or remote dependencies; no native tool registration. Actual CI01 job ef657d9bc47a82a1 at faca712fb86b8b070eacf2f304ab06f0de0cfdc0 exit0, 6/6 tests (including escaped text and exact source references); generated 6,430-byte HTML, SHA-256 32e27b5051da624ba22843bae6f7ea4b9491a59e849063d6d9f5126cf1e2a1b7 at that exact source. Real browser visual/keyboard acceptance not done, whole monorepo gate and live web retrieval absent. This is a working local source reader, not 95% TinyFish parity.

## Dated public research reference catalog
The [eight approved public bibliographic references](product-design-public-reference-catalog.json) cover WCAG 2.2, Apple native accessibility and reduced motion, DTCG format/color/resolver and Playwright accessibility. Actual public search metadata observed 8 Dec; original author summaries, no full-text or current live retrieval claim. Local exact fixed-topic bilingual metadata matching: `node scripts/design-research-references.mjs "vähennetty liike"`; unmatched topics return no_catalog_match. Actual UpCloud CI01 job ddef9527f1faee72 at 5c2b88f40fa0fafc3525b1f4c793cd8d673c4d8d exit0: 9/9 combined report/reference tests, eight authored matching cases, two no-hit controls and malformed/duplicate reference refusals. Actual command returned two relevant Apple metadata hits and unrelated query empty. Neither these exposed fixtures nor the dated eight-record catalog represents search parity, language model training or live source coverage.

## Working public metadata acquisition and combined research view
Use selected fixed user-initiated design subjects accessibility, design-tokens, motion only; [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and [Finna API](https://www.kiwi.fi/spaces/Finna/pages/53839221/Finna%2BAPI%2Bin%2BEnglish) public bibliographic metadata, [Finna terms](https://www.kiwi.fi/spaces/Finna/pages/53839699/Finna%2BAPI%2BTerms%2Bof%2BUse). No API key, paid call, personal data, external action, article text, assets or recurring crawler. Two reads only, maximum eight records each; unknown dates and unavailable source statuses retained. Metadata rights do not confer full-text/image rights.

```sh
node scripts/design-scholarly-bibliography.mjs accessibility
node scripts/design-research-workstation.mjs motion html > report.html
node scripts/design-research-workstation.mjs design-tokens json
node --test bench/design-research-{report,references,workstation}.test.mjs bench/design-scholarly-bibliography.test.mjs
```

Actual UpCloud CI01 efa813bd51af40a3 at d617fd5e57d44e3e148bb2995f1fb80cf89770cf, exit0, 12/12 tests, real accessibility topic Crossref 8 and Finna 8 metadata records returned from official providers. Crossref returned several similarly titled standards with distinct DOI and unknown dates; retain as separate records, no relevance or semantic claim. Combined source 4cd9ecca1fcc2d991c89db792f42495f59970c44, CI01 a3744a18769eb1f8 exit0, 13/13 tests, actual live motion topic both providers returned metadata, generated 19 cards (three original research +16 public metadata), 6,697 bytes, SHA-256 e12a20c5e9f9ebed3b8c73d56534723951115f30000c81be28b2a6c9cac506e0. HTML output is a detached reading view, not an actual browser-automation service or browser-render acceptance. No live article full text, source support, 95% parity, ML training, full monorepo or Plugin Creator publication proven.
