import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Lens — SAM 3.1 production caller (activation package 1/5, 2026-12-19).
 *
 * The named production caller of the SAM 3.1 multiplex route. Before
 * this, SAM 3.1 existed only as one-off hand runs: the ZeroGPU batch
 * qualification (2026-12-18, driver-side monkeypatch) and the MBP
 * cascade run (2026-12-19, fixed worker, MODEL_COMPLETED, IoU
 * 0.9886/0.9935). This module is the pipeline step that consumes the
 * route the same way `perception-caller` consumes the SAM3+DINOv3
 * route: a defined synthetic input, a real run, scoring against the
 * known ground truth, and a machine receipt
 * (`lens-sam31-caller-receipt/v1`) that fails closed.
 *
 * The route: the fixed SAM 3.1 multiplex worker (SalesSquad/agents
 * PR #2065, `cloud-services/verda/experiments/meta-sam31/worker.py`)
 * running the real gated model inside the private HF ZeroGPU Space
 * `aighz1991/portfolio-gpu-probe`. Invocation is owned by
 * `sam31-driver.py`, which runs on the MBP — the only host holding
 * the account's HF session — and performs the reversible ZeroGPU
 * hardware swap the cascade run documented. This module owns scoring
 * and the receipt; the driver owns invocation, exactly the
 * perception-caller split (route owns inference, caller owns the
 * thresholds). The driver is injectable for tests.
 *
 * Synthetic images only. Child data never enters this pipeline.
 * Identities are never relabelled: this is SAM 3.1, a different model
 * from the SAM 3 route `perception-caller` checks.
 */

export const SAM31_SPACE = 'aighz1991/portfolio-gpu-probe';

export const SAM31_WORKER = Object.freeze({
  source: 'SalesSquad/agents cloud-services/verda/experiments/meta-sam31/worker.py (PR #2065, merge d040c4d7)',
  sha256: '1ed094b1b06b9d542b33266e1cbc4b62715e9f8c19c9397b00edbb98288282d4',
});

export const SAM31_CHECKPOINT = Object.freeze({
  repo: 'facebook/sam3.1',
  revision: 'daa63191845a41281374e725f4c9e51c7a824460',
  file: 'sam3.1_multiplex.pt',
  sha256: '0567debeec80ba4ac6369540c6c248025283cb3ff2b92827509e57e2b3541cb6',
});

/**
 * Drawn ground truth of the Space app scene (640x480, near-white
 * background, red ellipse + blue rectangle), kept in sync with the
 * app by test. The app draws the same scene into 3 frames and prompts
 * both labels; IoU is mask union against these drawn shapes.
 */
export const SAM31_GROUND_TRUTH = Object.freeze({
  image: Object.freeze({ width: 640, height: 480 }),
  objects: Object.freeze([
    Object.freeze({ prompt: 'red circle', kind: 'ellipse', boxPx: Object.freeze([220, 140, 420, 340]) }),
    Object.freeze({ prompt: 'blue rectangle', kind: 'rectangle', boxPx: Object.freeze([60, 300, 240, 430]) }),
  ]),
});

export const SAM31_THRESHOLDS = Object.freeze({
  minIou: 0.8,
});

const round4 = n => (typeof n === 'number' ? Math.round(n * 10000) / 10000 : null);

/**
 * Score one SAM 3.1 Space run result against the qualification
 * criteria. Pure: the caller owns the thresholds, the route owns
 * inference. Every criterion that made the 2026-12-19 cascade run a
 * proof is required here — a run that skips the adapter, runs a
 * contract double (evidenceMode != MODEL) or resurrects the upstream
 * kwarg TypeError can never produce a passing receipt.
 */
export function evaluateSam31Result(result, groundTruth = SAM31_GROUND_TRUTH) {
  const dropped = result?.upstreamAdapter?.droppedInitStateKwargs;
  const checks = {
    workerExitOk: result?.workerExitCode === 0,
    executionCompleted: result?.execution?.status === 'COMPLETED',
    evidenceModel: result?.evidenceMode === 'MODEL',
    receiptModel: result?.receiptStatus === undefined || result?.receiptStatus === null
      ? result?.evidenceMode === 'MODEL'
      : result.receiptStatus === 'MODEL_COMPLETED',
    kwargErrorAbsent: result?.kwargErrorPresent === false,
    adapterEngaged: Array.isArray(dropped) && dropped.includes('offload_state_to_cpu'),
  };
  const objects = groundTruth.objects.map(gt => {
    const iou = result?.iou?.[gt.prompt];
    return {
      prompt: gt.prompt,
      iou: round4(iou),
      pass: typeof iou === 'number' && iou >= SAM31_THRESHOLDS.minIou,
    };
  });
  return {
    checks, objects,
    pass: Object.values(checks).every(Boolean) && objects.every(o => o.pass),
  };
}

/**
 * One end-to-end SAM 3.1 caller check: a completed driver result ->
 * scored receipt. `result` is the parsed JSON the driver prints (the
 * Space app's run_worker return value plus the driver's own metadata
 * under `driver`).
 */
export function runSam31CallerCheck({ result, now = () => new Date() } = {}) {
  const evaluation = evaluateSam31Result(result);
  return {
    schemaVersion: 1,
    kind: 'lens-sam31-caller-receipt',
    caller: 'junction-pets/services/meta-spatial/sam31-caller',
    route: `HF ZeroGPU Space ${SAM31_SPACE} — SAM 3.1 multiplex worker (agents PR #2065), driven from the MBP HF session by sam31-driver.py`,
    syntheticOnly: true,
    childData: false,
    observedAt: now().toISOString(),
    space: SAM31_SPACE,
    worker: { ...SAM31_WORKER },
    checkpoint: { ...SAM31_CHECKPOINT },
    gpu: result?.gpu ?? null,
    peakMemoryBytes: result?.peakMemoryBytes ?? null,
    wallSeconds: result?.wallSeconds ?? null,
    zerogpuSeconds: result?.wallSeconds ?? null,
    driver: result?.driver ?? null,
    thresholds: { ...SAM31_THRESHOLDS },
    checks: evaluation.checks,
    objects: evaluation.objects,
    pass: evaluation.pass,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i += 2) {
      if (!['--result', '--receipt'].includes(args[i]) || !args[i + 1]) throw Object.assign(new Error('invalid-arguments'), { code: 'invalid-arguments' });
      options[args[i].slice(2)] = args[i + 1];
    }
    if (!options.result) throw Object.assign(new Error('missing-arguments'), { code: 'missing-arguments' });
    const result = JSON.parse(await readFile(options.result, 'utf8'));
    const receipt = runSam31CallerCheck({ result });
    const receiptPath = options.receipt ?? resolve('sam31-receipt.json');
    await writeFile(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
    console.log(JSON.stringify(receipt, null, 2));
    if (!receipt.pass) process.exitCode = 2;
  } catch (error) {
    console.error(JSON.stringify({ status: 'rejected', code: error.code ?? 'sam31-caller-failed' }));
    process.exitCode = 2;
  }
}
