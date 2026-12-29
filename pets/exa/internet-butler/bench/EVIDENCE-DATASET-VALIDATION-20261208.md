# Evidence dataset candidate validation — 8 December 2026

The owner-local validator accepts explicitly named, separately pinned producer artifacts. It is a structural/provenance-consistency gate, not a source authenticator, dataset rights adjudicator, training authorization, or production/model qualification. The incumbent `gpu/portfolio_eval_admission.py` V4 gate remains mandatory. All outputs set training, production and activation false; no source content is fetched, provider called or work dispatched.

## Contract

Run from the canonical Butler subtree:

```sh
node --test bench/test_validate_evidence_datasets.mjs
node bench/validate_evidence_datasets.mjs \
  --schema=butler.portfolio-evidence-business/v1 \
  --file=bench/datasets/portfolio-evidence-business-v1.jsonl \
  --sha256=EXPECTED_OWNER_ARTIFACT_SHA256
```

Repeat the three flags for each explicit artifact. For Atlas, append the three-artifact binding:

```sh
--schema=knowledge-os.portfolio-evidence-atlas/v1 \
--file=OWNER_ATLAS_ROWS_JSONL --sha256=EXPECTED_ROWS_SHA256 \
--manifest=OWNER_ATLAS_MANIFEST_JSON --manifest-sha256=EXPECTED_MANIFEST_SHA256 \
--source-observations=OWNER_ATLAS_SOURCE_METADATA_JSON \
--source-observations-sha256=EXPECTED_OBSERVATIONS_SHA256
```

Descriptors accept exact bounded UTF-8 JSON or JSONL only. Duplicate JSON keys, unknown schemas, inconsistent source/family/group bindings, missing rights declarations, invalid labels, false training/gold flags, malformed spans and per-dataset exact source-pin overlap fail closed. Explicit adapter mappings preserve the producer's task-specific labels, split names and label provenance. No arbitrary mappings or labels are invented. A literal UTF-8 span validates its local candidate bytes/offsets, not independently fetched source truth.

The adapters cover business synthetic-receipt/contract triplets, creative typed synthetic mutations, EN/FI generated question pairs and literal source spans, nested EvidenceShift typed scalar current/prior/synthetic cases, historical QASPER human-annotation agreement pointers and exact Atlas metadata. Atlas additionally binds the manifest, source-observation artifact, all declared readback tuples and counterfactual donor pins. Historical human annotations are not fresh independent gold. Reference-only Atlas rows are counted but excluded from partition-leakage claims.

Normalize owner/repository identifiers conservatively across packages. The declared document/paper-family folds can be internally disjoint while project/repository folds are not. Cross-package repository or exact immutable lineage keys in different participating partitions produce a held aggregate with exit 2 and a structured report; no relabeling, silent exclusion or split rewrite. Exit 0 means structural reference-only validation, never training admission. Malformed inputs exit 2 without partial report. All reported rights are declarations, not license authentication. No raw claims or passages leave the report.

## Actual integrated input replay

The following owner-private, exact source artifacts were independently fetched from the existing source branches/commits for this validator replay. SHA256 is byte consistency, not source origin or rights adjudication.

| Artifact | Exact source | Cases | SHA256 |
|---|---|---:|---|
| Business | Junction `685d4442653018f2a7bd012804a2a709c98379ea` | 36 | `38d31880ad43d0f7919ff35962ec731edccfd3189a44b0c4ef78a9244c040568` |
| Creative | Junction `87febf67fd01d9b9c7683b0b56ae08b9f64fae5f` | 168 | `17d0b7bf825778971e4b7edc4f70a4cd17206b49bba30b8d81ab523240537253` |
| Multilingual twins | Junction `f0859ab044e35c2bb3e925a85f97003d624dd8e4` | 96 | `6e947c29e00ad207a1ad4229bc8b83eb324d7134a91ee96a49db00b79eb556b3` |
| EvidenceShift | Junction `bb91bfd12ce210079b2937d92a9b9dc6f2289768` | 225 | `6917d075dcc38bc67a489a9e5b31f3d80d3115342251a19de0e510d8b4aca373` |
| QASPER exposed reference | Junction `040380971995174e960c45b3712015267a0a4ab0` | 192 | `a59eff84c68e5f569b1f2a6efef46b292ca11c39a881ebf324a3b334abea77f1` |
| Atlas | Notes `99d3044848a8a7c6d6c9c37b53c0c9fe84999ea5`, same artifact at `0cd366cd26c61172aacc0aeb32dbde692537e513` | 151 | `8c2b5bfb0af735b3634ae96c2b180d85b7efa68dde5580052dfdb0a0e2b2151f` |

Atlas manifest SHA256 `0166b96950642e611bd73aac3278f588262fdc89ca12c5d6dee0ec019db62262`; source-observation metadata SHA256 `063e594ae5855adef1cbbfdaa81bb224553cf0cc2b1efd4ff502b1ba7e73eea7`. Actual fleet-index UpCloud Node26.14, 9/9 independent synthetic adapter/CLI tests and all 868 actual rows structurally validated. Combined CLI deliberately exits 2; report SHA256 `a044c8b4f95c894199095c7de118f4f7e90df537b23a77e88fc152e8bf06b0f6`. Six conservative cross-package repository fold conflicts: BankMatch, Cadence, LOOM, NativeDesignLab, RiveMotionKit, SAVI. No cross-split exact immutable lineage conflict observed. The multilingual twins and QASPER folds are not project-disjoint; Atlas 84 reference-only rows are not participating folds. Zero fresh independent gold, zero training-eligible rows. Preserve all original splits and negative evidence rather than attempting to optimize repartitioning after seeing these datasets. Independent adjudication, rights verification and V4 qualification remain held.
