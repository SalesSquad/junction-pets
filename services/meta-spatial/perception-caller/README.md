# Lens L0 — Perception caller (first production caller)

Competence package **J8** (2026-12-18): the first portfolio caller of
the Lens L0 route. Before this, `server-inference` was only ever
invoked by hand (wave-1 work B, receipt in SalesSquad/agents
`docs/LENS_L0_CI03_20261218.md`); the capability record said
"no production caller yet". This caller closes that gap for the
synthetic Perception check.

## What it does

`perception-caller.mjs` is a pipeline step, not a demo:

1. Takes the synthetic oracle scene from
   `../server-inference/make-oracle.py` (scene A: red circle, blue
   rectangle, yellow rectangle on black — no people, no real images).
2. Calls the production route `runServerInference`
   (SAM3 + DINOv3, SHA-pinned CI03 weights, offline).
3. Scores the result against the known ground truth: per-object
   score floor, bbox IoU ≥ 0.80, mask-area ratio within [0.80, 1.25],
   DINOv3 embedding dim 1024 and same-scene cosine ≥ 0.90, and the
   propose-only flags (`physicalIdentityVerified:false`,
   `actionAuthorized:false`) intact.
4. Emits a machine receipt (`lens-perception-caller-receipt/v1`,
   `syntheticOnly:true`, `childData:false`) and exits non-zero when
   any check fails — fail closed, like the route itself.

## Run it

Unit/contract checks (no weights needed, fake inference injected):

```sh
node --test services/meta-spatial/perception-caller/perception-caller.test.mjs
```

Real run on CI03 (weights live only there; ~30 s CPU):

```sh
# from the conductor, feeding the script to dot-shell on stdin
sudo -n -u dot /usr/local/libexec/dot-shell run conductor-rust-ci-03 900 "" \
  < services/meta-spatial/perception-caller/run-on-ci03.sh
```

Programmatic use: `runPerceptionCallerCheck({imagePath, referencePath,
workDir, pythonPath, samDir, dinoDir})` from `perception-caller.mjs`;
`inference` is injectable for tests.

## Honest boundaries

- Synthetic qualification only. Child data never enters this pipeline;
  L2/indoor qualification and any wearable path are separate, still
  open steps (package J8 names the owner decision for L2 feeds).
- This is SAM 3, not SAM 3.1 — identities are never relabelled.
- CPU latency is qualification-grade (~9–11 s per prompt), not
  interactive.
