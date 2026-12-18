# Lens L0 — real server inference for meta-spatial

Wires the SAM3 + DINOv3 weights already held on CI03 into meta-spatial
through the transformers route proven on 2026-12-13
(`Sam3Model`/`Sam3Processor`, `DINOv3ViTModel`, CPU, offline,
`local_files_only=True`). No new pipeline: the Python worker is the
bounded model process, the Node adapter owns the contract, and the
propose-only semantics of the rest of meta-spatial are unchanged
(`physicalIdentityVerified:false`, `actionAuthorized:false` always).

## Pinned weights (verified by SHA-256 inside infer.py before loading)

| Model | Revision | Checkpoint SHA-256 |
|---|---|---|
| `facebook/sam3` | `3c879f39826c281e95690f02c7821c4de09afae7` | `6d06f0a5f84e435071fe6603e61d0b4cc7b40e0d39d487cfd4d67d8cc11cc14a` |
| `facebook/dinov3-vitl16-pretrain-sat493m` | `f692fa42da72c6797b67cd73494a168d1120d3ee` | `4e6356d992c1301b5e7c275f465e47296c5c4ad17052e262b29fc21e82ccc698` |

Weights stay server-side (CI03, mode 0600, licenses on disk beside the
checkpoints). Nothing is downloaded at inference time and no checkpoint
is copied into this repository.

## Call

```sh
node services/meta-spatial/server-inference/server-inference.mjs \
  --image /path/to/image.png --prompts "red circle,blue rectangle" \
  --reference /path/to/reference.png \
  --out /path/to/workdir --python /path/to/venv/bin/python \
  --sam-dir /path/to/sam3-dir --dino-dir /path/to/dinov3-dir
```

Returns the validated result JSON: SAM3 tracks (label, score, normalized
bbox, mask area, mask/crop SHA-256), the DINOv3 embedding dimension and
— when `--reference` is given — the image-level cosine similarity, plus
per-stage timings. Mask and crop PNGs are written into `--out` next to
`result.json`.

Programmatic use: `runServerInference({imagePath, prompts,
referencePath, workDir, pythonPath, samDir, dinoDir})` from
`server-inference.mjs`. The adapter rejects any result whose model pins,
scores, boxes or propose-only flags drift from the contract.

## Honest boundaries

- This is **SAM 3**, not the SAM 3.1 multiplex checkpoint pinned by
  `observation-contract.mjs` / the agents SAM worker — that checkpoint
  is not held, so L0 results carry their true SAM3 identity and are
  never fed into the SAM 3.1 bundle contract as if they were 3.1 output.
- CPU latency is seconds per prompt (measured in the L0 receipt), not
  interactive. The DINOv3 variant is satellite-pretrained (sat493m);
  indoor-image qualification is a separate, still-open step.
- Synthetic images only in qualification. Child data never enters this
  pipeline.

## Checks

```sh
node --test services/meta-spatial/server-inference/server-inference.test.mjs
python3 services/meta-spatial/server-inference/make-oracle.py /tmp/lens-oracle
```

## First caller

`../perception-caller/` is the first production caller of this route
(package J8, 2026-12-18): the Perception synthetic check feeds the
oracle scene through `runServerInference`, scores tracks against the
known ground truth and emits a caller receipt. See
`../perception-caller/README.md`.
