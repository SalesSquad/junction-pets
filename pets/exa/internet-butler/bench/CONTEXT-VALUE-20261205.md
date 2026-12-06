# Capability-conditioned context value — research-only retrospective

This reuses the Butler V3 and prior retriever receipts; not a new retriever,
trained model, route, confidence, decision policy or portfolio registry.

The 32 bilingual queries are exposed weak-label retrieval observations
(8 source families, 78 passages), not independent task outcomes. A capability
here means the requested context budget: a single citation candidate, compact
5-slot shortlist, expanded 10-slot shortlist, or recall-first 20-slot
shortlist. The distinction is essential: finding a correct passage among
20 candidates is not correctly answering, citing or abstaining.

| Slots | Dense-char control | Matched prior additive | Net add | Possible corrected / regressed |
| --- | ---: | ---: | ---: | --- |
| 1 | 17/32 | 15/32 | -2 | 0–15 / 2–17 |
| 5 | 22/32 | 22/32 | 0 | 0–10 / 0–10 |
| 10 | 23/32 | 22/32 | -1 | 0–9 / 1–10 |
| 20 | 24/32 | 27/32 | +3 | 3–8 / 0–5 |

Bounds are exact possible subset overlaps, not measured paired outcomes.
The actual recorded paired comparison against **V3Hybrid**, a different
control, reports 0 corrected and 2 regressed at strict top-one. Do not
apply those pair counts to the dense-char control. At 10→20 slots, the
candidate gets five additional hits versus one for dense-char, with 320
additional slots across the 32 queries. Slots are not actual tokens,
compute, cost or latency. No timing or model inference run in this wave.
Keep strongest direct-ranking incumbent. The prior's long-list recall is a
hypothesis for a future separately adjudicated evidence candidate lane,
not a routing recommendation or model selection.

A complementary, **different** task is portfolio capability discovery:
[Axiom source](https://github.com/SalesSquad/axiom-neural/blob/eb7f57d20a60634bf0eb952e5991bb1b2755995d/research/capability-retriever-20261129/README.md)
reports 4,059 held-out-node teacher task-style queries, E5+BM25 R@1/5/10
= .300/.549/.631, against BM25 .269/.509/.570 and weaker trained adapters.
This is not the Butler citation corpus. Transfer must be tested on fresh,
task/owner/time-disjoint paired evidence with genuine no-answer and
multi-positive labels. Freeze scope, context sizes, exact spans, token and
latency/compute budget, then compare answer-level selective risk to
incumbent. Existing V4 decision qualification, access and promotion
requirements remain unchanged. No new paid calls or training.

## Reproduce

Source baseline junction-pets commit `420780f1c07dd3b6f592fdec0927ded5a85b87ca`.
Exact receipts:
- V3 `2de2003d49a003627e1a78ff084ed7fad8afdb99`, SHA256
  `04f6d9211bc9d43dff599f7ec5a07887c5ff9eb0141c16bbb6950ae2b113fb1c`.
- Prior `4482ae10ea18c2a4a95b107a6eaaffe41abdc632`, SHA256
  `aed347dab030c5ba9f63fcf05de0013cecfc2d3961978dd8d093056626d4544d`.

Run from Butler bench:
```sh
node test_context_value.cjs
node context-value.cjs receipts/semantic-retrieval-v3-e5-20261205.json 04f6d9211bc9d43dff599f7ec5a07887c5ff9eb0141c16bbb6950ae2b113fb1c receipts/prior-retriever-replay-20261205.json aed347dab030c5ba9f63fcf05de0013cecfc2d3961978dd8d093056626d4544d
```

Actual isolated hosted V8 execution loaded the unchanged diagnostic and
test source with an injected module object, and exact connector-read
receipt JSON. 298 assertions pass: exhaustive 87,380 subset pairs for
n=1..8, actual fixture result, 10 invalid receipt mutations. No native
Node filesystem/CLI SHA-verification or root suite ran: no selected portable
executor, and the admitted Conductor testlab excludes Butler. The committed
diagnostic report is the actual V8 result, not a model evaluation run,
new gate, native Node receipt or release decision. Keep source draft
pending the actual native CLI verification.
