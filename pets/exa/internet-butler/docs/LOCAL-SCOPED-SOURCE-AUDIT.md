# Opt-in scoped local technical-source audit

Reuse the existing owner-local literal audit and Evidence Kit replay. Do not
use vector ranking or semantic similarity as answer authority. This optional
workflow requires explicit caller-bound source-native entity and field scope.
It is not a provider, crawler, automatic agent, or default model change.

Input `{sources,fields}`. Each source has existing immutable Git source
fields `id, repository, revision, path, blobSha, sha256, text` plus
`discoverySpan:{start,end,sha256}` in full UTF-8 source bytes. Source bytes
and Git blob must match; discovery span exact and bounded (24 KB; source
128 KiB). Maximum 8 sources, 16 fields, 8 scopes per field.

Each field:
```json
{
  "id": "hour-format",
  "question": "Does the analog clock use 24-hour notation?",
  "query": "analog clock 24 hour",
  "language": "en",
  "type": "boolean",
  "selector": {
    "kind": "json-object-field",
    "entity": "analog-clock",
    "entityKey": "id",
    "fieldPath": ["sample", "hour24"]
  },
  "scopes": [
    {"sourceId": "analog", "objectPath": []},
    {"sourceId": "digital", "objectPath": []}
  ]
}
```
Scope selectors are explicit source-native object paths, not query-derived
guessing. JSON strict duplicate-key rejection and token offsets prove the
entity property belongs to the selected object and the field value is
under that object. Different entity is ignored even if the same field/value
exists. One exact distinct typed value is captured, multiple different
values of the same entity/field conflict, no value or unresolved/unsupported
scope is unknown. Source missing-field observations are retained. No
unsupported type, escaped string decoding, float/exponent/noncanonical
integer, array/object/null gets positive literal capture. Text uses exact
unescaped JSON string interior bytes, not quotes; boolean/integer exact
source literal. Explicit alternative `record-block` selector
`{kind:"record-block",entity,field}` with scopes
`{sourceId,recordSpan:{start,end,sha256}}` accepts a bounded complete
three-line `Entity: ...\nField: ...\nValue: ...` block only, not inferred
headings or truncated record text.

CLI reads bounded JSON stdin:
`node --experimental-strip-types scripts/local-scoped-source-audit.mjs`
with request `{"mode":"audit","input":...}` or
`{"mode":"replay","input":...,"audit":...}`.
Default local lexical ranking only; optional explicit
`--e5-model-dir PATH` uses the fixed local Python helper with an existing
verified task-local environment (ORT/tokenizers/NumPy from the original
E5 qualification [321f235f](https://github.com/SalesSquad/junction-pets/commit/321f235ff507bd2596cc6a8d5b87f4231f664984)).
No model download, install, provider API, remote model code, arbitrary
callback or hidden default. Exact publisher INT8 ONNX + tokenizer hashes
pinned before/after inference. 512-token truncation/nonfinite/zero vectors
count unavailable; helper failure explicitly returns unavailable discovery
with unchanged exact answer. Model rank lists bound to input digest and
declared scope, producer identity not authenticated by receipt. A replay
without E5 flag uses stored advisory receipt and reconstructs source audit;
with E5 flag it independently reruns local inference and requires equal
receipt. No answer selected by rank, score or threshold.

Output `rows[].answerState` captured/unknown/conflict and exact typed
choices/refs via original Evidence Kit. Scope observations include exact
entity/object/field/value byte-anchor digests, unresolved status and
discovery metadata. Existing underlying audit and replay keep advisory-only
scope, human review required, semantic support/current-state/publisher
identity unverified, no training/publication/action authority.

Prior independent heldout [typed scope result](https://github.com/SalesSquad/junction-pets/commit/2d663600956675574bfad30a61bdce8afbaeffc1):
caller-bound structured scope 70/70 vs neural all-present majority
42/70, 28 wrongful; prior E5 discovery had stronger shortlist but
unscoped literal gate failed. This implementation does not claim that
scope can be inferred from arbitrary natural-language questions or
that supplied source metadata establishes publisher identity.

## Explicit long-document chunked discovery

The separate opt-in `--e5-chunked-model-dir PATH` uses the same fixed
local model/helper/runtime, with no default activation and no replacement of
the original `--e5-model-dir` v1 receipt. V2 packet schema
`butler.scoped-discovery-input/v2` includes each exact admitted discovery
span's full-source byte coordinates and SHA-256. Deterministic source-token
windows: 384 content tokens, 64 overlap, at most 32 windows per source.
Every role-prefixed window must still fit ≤512 model tokens; every original
token and full source byte span must be covered, with exact UTF-8 byte
window digests and declared source token counts. Offset anomalies,
window/token limits, zero/nonfinite embeddings make that source explicitly
unavailable (no partial/truncated rank). Unavailable query yields no rank.

V2 receipt `butler.scoped-e5-discovery/v2` contains exact model and input
pins, window policy, per-document source token count, byte anchors and
unavailable reason, ranked source IDs, unavailable source IDs and each
ranked source's winning window index. Score aggregation is fixed max
cosine per document; no calibrated confidence, evidence, or claim that
longer documents are unbiased. JS validates source byte hashes, complete
declared token/byte coverage and rank/window references, not caller producer
identity. Candidate source ranking is always advisory. Exact answer scopes
and Evidence Kit replay remain unchanged. Existing v1 receipt and replay
stay compatible; v2 replay without flag uses stored receipt, with the
chunked flag reruns exact local inference.

Original sealed fresh32 v1 negative availability is preserved; chunking is
a separately frozen candidate. Synthetic development smoke observed actual
2401-token source in eight windows (largest prefixed388 tokens) and short
source in one window, both rankable; prior v1 long source unavailable.
Original real short-doc v1 output remained byte-identical. Independent
fresh long/short source panel required before adoption.
