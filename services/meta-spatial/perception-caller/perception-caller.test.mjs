import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAM3, DINOV3 } from '../server-inference/server-inference.mjs';
import {
  ORACLE_GROUND_TRUTH, bboxIou, evaluatePerceptionResult, runPerceptionCallerCheck,
} from './perception-caller.mjs';

const H = 'a'.repeat(64);
function cannedResult() {
  return {
    schemaVersion: 1, inference: 'server-inference',
    models: { sam: { ...SAM3 }, dino: { ...DINOV3 } },
    image: { width: 512, height: 512, sha256: H },
    tracks: [
      { trackId: 'sam3-red-circle-0', label: 'red circle', score: 0.9227, bbox: [0.1758, 0.1758, 0.5859, 0.5859], maskAreaPx: 34630, maskSha256: H, crop: { sha256: H, width: 210, height: 210, mimeType: 'image/png' } },
      { trackId: 'sam3-blue-rectangle-0', label: 'blue rectangle', score: 0.8086, bbox: [0.625, 0.5859, 0.918, 0.8789], maskAreaPx: 22768, maskSha256: H, crop: { sha256: H, width: 150, height: 150, mimeType: 'image/png' } },
    ],
    dino: { similarity: 0.9653, embeddingDim: 1024 },
    timingsMs: { samLoadMs: 4705, samPerPromptMs: [10920, 9308], dinoMs: 1616, totalMs: 26558 },
    physicalIdentityVerified: false, actionAuthorized: false,
  };
}

test('bboxIou: identical boxes are 1, disjoint boxes are 0', () => {
  assert.equal(bboxIou([0, 0, 0.5, 0.5], [0, 0, 0.5, 0.5]), 1);
  assert.equal(bboxIou([0, 0, 0.4, 0.4], [0.6, 0.6, 1, 1]), 0);
});

test('caller check passes on an L0-grade result and emits a synthetic-only receipt', async () => {
  let seen = null;
  const receipt = await runPerceptionCallerCheck({
    imagePath: '/x/oracle-a.png', referencePath: '/x/oracle-b.png', workDir: '/x/out',
    pythonPath: '/x/python', samDir: '/x/sam', dinoDir: '/x/dino',
    inference: async req => { seen = req; return cannedResult(); },
    now: () => new Date('2026-12-18T18:00:00Z'),
  });
  assert.deepEqual(seen.prompts, ['red circle', 'blue rectangle']);
  assert.equal(receipt.kind, 'lens-perception-caller-receipt');
  assert.equal(receipt.syntheticOnly, true);
  assert.equal(receipt.childData, false);
  assert.equal(receipt.pass, true);
  assert.equal(receipt.objects.length, 2);
  assert.ok(receipt.objects.every(o => o.pass && o.bboxIou >= 0.8));
  assert.equal(receipt.dino.pass, true);
  assert.equal(receipt.proposeOnly, true);
});

test('caller fails closed: missing track, weak score and broken propose-only all fail', () => {
  const missing = cannedResult();
  missing.tracks = missing.tracks.slice(0, 1);
  assert.equal(evaluatePerceptionResult(missing).pass, false);
  const weak = cannedResult();
  weak.tracks[0].score = 0.2;
  assert.equal(evaluatePerceptionResult(weak).pass, false);
  const authorized = cannedResult();
  authorized.actionAuthorized = true;
  const ev = evaluatePerceptionResult(authorized);
  assert.equal(ev.proposeOnly, false);
  assert.equal(ev.pass, false);
});

test('ground truth stays in sync with make-oracle.py scene A', () => {
  assert.equal(ORACLE_GROUND_TRUTH.objects[0].bboxPx.join(','), '90,90,300,300');
  assert.equal(ORACLE_GROUND_TRUTH.objects[1].bboxPx.join(','), '320,300,470,450');
});
