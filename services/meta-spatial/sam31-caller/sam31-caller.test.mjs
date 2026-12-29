import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAM31_GROUND_TRUTH, SAM31_THRESHOLDS,
  evaluateSam31Result, runSam31CallerCheck,
} from './sam31-caller.mjs';

/** Fixture shaped on the real 2026-12-19 cascade run (MODEL_COMPLETED). */
function cannedResult() {
  return {
    workerExitCode: 0,
    wallSeconds: 102.0,
    kwargErrorPresent: false,
    execution: { status: 'COMPLETED' },
    receiptStatus: 'MODEL_COMPLETED',
    evidenceMode: 'MODEL',
    upstreamAdapter: { droppedInitStateKwargs: ['offload_state_to_cpu', 'video_loader_type'] },
    gpu: { name: 'NVIDIA RTX PRO 6000 Blackwell Server Edition' },
    peakMemoryBytes: 7960000000,
    iou: { 'red circle': 0.9886, 'blue rectangle': 0.9935 },
    driver: { host: 'mbp', swapped: true, hardwareBefore: 'cpu-basic' },
  };
}

test('caller check passes on a cascade-grade result and emits a synthetic-only receipt', () => {
  const receipt = runSam31CallerCheck({
    result: cannedResult(),
    now: () => new Date('2026-12-19T15:30:00Z'),
  });
  assert.equal(receipt.kind, 'lens-sam31-caller-receipt');
  assert.equal(receipt.syntheticOnly, true);
  assert.equal(receipt.childData, false);
  assert.equal(receipt.pass, true);
  assert.equal(receipt.objects.length, 2);
  assert.ok(receipt.objects.every(o => o.pass && o.iou >= SAM31_THRESHOLDS.minIou));
  assert.equal(receipt.checks.adapterEngaged, true);
  assert.equal(receipt.zerogpuSeconds, 102.0);
});

test('caller fails closed: kwarg error, contract double, weak IoU, dead worker all fail', () => {
  const kwarg = cannedResult();
  kwarg.kwargErrorPresent = true;
  assert.equal(evaluateSam31Result(kwarg).pass, false);

  const double = cannedResult();
  double.evidenceMode = 'CONTRACT_DOUBLE';
  double.receiptStatus = 'CONTRACT_COMPLETED';
  const evDouble = evaluateSam31Result(double);
  assert.equal(evDouble.checks.evidenceModel, false);
  assert.equal(evDouble.pass, false);

  const weak = cannedResult();
  weak.iou['red circle'] = 0.42;
  assert.equal(evaluateSam31Result(weak).pass, false);

  const dead = cannedResult();
  dead.workerExitCode = 1;
  assert.equal(evaluateSam31Result(dead).pass, false);

  const noAdapter = cannedResult();
  noAdapter.upstreamAdapter = { droppedInitStateKwargs: [] };
  const evAdapter = evaluateSam31Result(noAdapter);
  assert.equal(evAdapter.checks.adapterEngaged, false);
  assert.equal(evAdapter.pass, false);
});

test('ground truth stays in sync with the Space app scene', () => {
  assert.deepEqual(SAM31_GROUND_TRUTH.image, { width: 640, height: 480 });
  assert.equal(SAM31_GROUND_TRUTH.objects[0].boxPx.join(','), '220,140,420,340');
  assert.equal(SAM31_GROUND_TRUTH.objects[1].boxPx.join(','), '60,300,240,430');
  assert.deepEqual(SAM31_GROUND_TRUTH.objects.map(o => o.prompt), ['red circle', 'blue rectangle']);
});
