import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runServerInference } from '../server-inference/server-inference.mjs';

/**
 * Lens L0 — first production caller (competence package J8, 2026-12-18).
 *
 * The Perception synthetic check: this module is the first portfolio
 * caller that consumes the meta-spatial server-inference route
 * (SAM3 + DINOv3, CI03 weights) as a pipeline step instead of a one-off
 * hand invocation. It feeds the route the synthetic oracle scene from
 * `make-oracle.py` (scene A), scores every returned track against the
 * known ground truth (bbox IoU, mask-area ratio, score floor), checks
 * the DINOv3 same-scene similarity, and emits a machine receipt
 * (`lens-perception-caller-receipt/v1`).
 *
 * Synthetic images only. Child data never enters this pipeline.
 * Propose-only semantics are inherited from the route and re-checked
 * here: a result with physicalIdentityVerified or actionAuthorized set
 * can never produce a passing receipt.
 */

/** Ground truth of make-oracle.py scene A (512x512), kept in sync by test. */
export const ORACLE_GROUND_TRUTH = Object.freeze({
  image: Object.freeze({ width: 512, height: 512 }),
  objects: Object.freeze([
    Object.freeze({ label: 'red circle', prompt: 'red circle', bboxPx: Object.freeze([90, 90, 300, 300]), maskAreaPxApprox: 34636 }),
    Object.freeze({ label: 'blue rectangle', prompt: 'blue rectangle', bboxPx: Object.freeze([320, 300, 470, 450]), maskAreaPxApprox: 22500 }),
  ]),
});

export const PERCEPTION_THRESHOLDS = Object.freeze({
  minScore: 0.5,
  minBboxIou: 0.8,
  maskAreaRatioMin: 0.8,
  maskAreaRatioMax: 1.25,
  minDinoSimilarity: 0.9,
  dinoEmbeddingDim: 1024,
});

export function bboxIou(a, b) {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[2], b[2]), y1 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

const round4 = n => Math.round(n * 10000) / 10000;

/**
 * Score one validated server-inference result against the oracle ground
 * truth. Pure: the caller owns the thresholds, the route owns inference.
 */
export function evaluatePerceptionResult(result, groundTruth = ORACLE_GROUND_TRUTH) {
  const { width: W, height: H } = groundTruth.image;
  const objects = groundTruth.objects.map(gt => {
    const track = result.tracks.find(t => t.label === gt.prompt) ?? null;
    if (!track) return { label: gt.label, found: false, pass: false };
    const gtNorm = [gt.bboxPx[0] / W, gt.bboxPx[1] / H, gt.bboxPx[2] / W, gt.bboxPx[3] / H];
    const iou = bboxIou(track.bbox, gtNorm);
    const ratio = track.maskAreaPx / gt.maskAreaPxApprox;
    const pass = track.score >= PERCEPTION_THRESHOLDS.minScore &&
      iou >= PERCEPTION_THRESHOLDS.minBboxIou &&
      ratio >= PERCEPTION_THRESHOLDS.maskAreaRatioMin &&
      ratio <= PERCEPTION_THRESHOLDS.maskAreaRatioMax;
    return {
      label: gt.label, found: true, trackId: track.trackId,
      score: track.score, bboxIou: round4(iou),
      maskAreaPx: track.maskAreaPx, maskAreaRatio: round4(ratio),
      maskSha256: track.maskSha256, pass,
    };
  });
  const dino = {
    embeddingDim: result.dino.embeddingDim,
    similarity: result.dino.similarity,
    pass: result.dino.embeddingDim === PERCEPTION_THRESHOLDS.dinoEmbeddingDim &&
      (result.dino.similarity === null || result.dino.similarity >= PERCEPTION_THRESHOLDS.minDinoSimilarity),
  };
  const proposeOnly = result.physicalIdentityVerified === false && result.actionAuthorized === false;
  return {
    objects, dino, proposeOnly,
    pass: proposeOnly && dino.pass && objects.every(o => o.pass),
  };
}

/**
 * One end-to-end Perception check: synthetic oracle image -> real
 * server inference (injected; defaults to the production adapter) ->
 * scored receipt. `inference` is injectable for tests, exactly like the
 * adapter's `runner`.
 */
export async function runPerceptionCallerCheck({
  imagePath, referencePath = null, workDir, pythonPath, samDir, dinoDir,
  groundTruth = ORACLE_GROUND_TRUTH,
  inference = runServerInference,
  now = () => new Date(),
} = {}) {
  const started = now();
  const result = await inference({
    imagePath, prompts: groundTruth.objects.map(o => o.prompt),
    referencePath, workDir, pythonPath, samDir, dinoDir,
  });
  const evaluation = evaluatePerceptionResult(result, groundTruth);
  return {
    schemaVersion: 1,
    kind: 'lens-perception-caller-receipt',
    caller: 'junction-pets/services/meta-spatial/perception-caller',
    route: 'meta-spatial/server-inference (SAM3 + DINOv3, CI03 weights)',
    syntheticOnly: true,
    childData: false,
    observedAt: started.toISOString(),
    image: result.image,
    models: result.models,
    thresholds: { ...PERCEPTION_THRESHOLDS },
    objects: evaluation.objects,
    dino: evaluation.dino,
    proposeOnly: evaluation.proposeOnly,
    timingsMs: result.timingsMs,
    pass: evaluation.pass,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i += 2) {
      if (!['--image', '--reference', '--out', '--python', '--sam-dir', '--dino-dir', '--receipt'].includes(args[i]) || !args[i + 1]) throw Object.assign(new Error('invalid-arguments'), { code: 'invalid-arguments' });
      options[args[i].slice(2)] = args[i + 1];
    }
    if (!options.image || !options.out || !options.python || !options['sam-dir'] || !options['dino-dir']) throw Object.assign(new Error('missing-arguments'), { code: 'missing-arguments' });
    const receipt = await runPerceptionCallerCheck({
      imagePath: options.image, referencePath: options.reference ?? null,
      workDir: options.out, pythonPath: options.python,
      samDir: options['sam-dir'], dinoDir: options['dino-dir'],
    });
    const receiptPath = options.receipt ?? resolve(options.out, 'perception-receipt.json');
    await writeFile(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
    console.log(JSON.stringify(receipt, null, 2));
    if (!receipt.pass) process.exitCode = 2;
  } catch (error) {
    console.error(JSON.stringify({ status: 'rejected', code: error.code ?? 'perception-caller-failed' }));
    process.exitCode = 2;
  }
}
