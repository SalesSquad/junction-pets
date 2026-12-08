# Bounded chunked E5 discovery — exposed regression

Separate source freeze `383223f9b8f05b409a4d630efc70e1d8a5a99d94` before
independent fresh long-document input. Prior v1 sealed result and its
all-90 unavailable occurrences remain unchanged in [a7e1fc](https://github.com/SalesSquad/junction-pets/commit/a7e1fc480f171d4848fdc69f78adf2a7bae384d7).

Actual development smoke: synthetic 2401-token exact UTF8 long source
eight windows (largest prefixed388 tokens), short source one window, both
rankable. V1 long source unavailable. Original actual owner short-doc
v1 output remained byte-identical SHA
`2c1fdcdbfc8407d972a34895cff2813f17c81d693f1ac2ffab593a0fe8848061`.
V2 synthetic actual source audit and independent model rerun replay
byte-identical; exact answer unchanged. Job `0a27e46e235af87c` exit0.
13/13 actual core+chunked+original source audit tests passed.

Retrospective exposed32 regression (NOT a newly independent score):
exact same original full source inputs and sealed labels, no tuning,
candidate already frozen. Actual CLI E5 v2 both languages:
8 sources with 969–4561 raw tokens, 3–15 windows per source, 74 windows
per EN and FI batch (148 actual window anchors independently rehashed);
largest prefixed model window389 tokens. All32 queries rankable,
90/90 source occurrences available versus v1 zero; no partial/truncated
rank. Exact source scope answers/choices/packets identical to original
default; both independent model rerun replays passed. Raw captured target
top1 12/16 and top3 16/16 equal exact previous lexical (not a rank gain).
Job `e9f2ddb902754c85` terminal0. Metadata-only receipt
SHA `e381ee517a3b057e380dd5408545a0138296949096deb3432bb40a132662c261`
retains exact window provenance and per-row rank, no raw passages.

This proves repair of the observed E5 availability defect on the exposed
cohort, not a blind semantic or model superiority claim. Independent
new source panel still required for transfer, and model remains opt-in
discovery only; no answer state or source scope change, no default
activation.
