import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SAM3, DINOV3, runServerInference, validateServerResult } from './server-inference.mjs';

const H = 'a'.repeat(64);
function canned() {
  return {
    schemaVersion: 1, inference: 'server-inference',
    models: { sam: { ...SAM3 }, dino: { ...DINOV3 } },
    image: { width: 512, height: 512, sha256: H },
    tracks: [{
      trackId: 'sam3-red-circle-0', label: 'red circle', score: 0.97,
      bbox: [0.176, 0.177, 0.587, 0.586], maskAreaPx: 34626, maskSha256: H,
      crop: { sha256: H, width: 210, height: 210, mimeType: 'image/png' },
    }],
    dino: { similarity: 0.956, embeddingDim: 1024 },
    timingsMs: { samLoadMs: 888, samPerPromptMs: [11839], dinoMs: 2540, totalMs: 15267 },
    physicalIdentityVerified: false, actionAuthorized: false,
  };
}
const base = { imagePath: '/x/a.png', prompts: ['red circle'], pythonPath: '/x/python', samDir: '/x/sam', dinoDir: '/x/dino' };

async function fakeRunner(result) {
  return async (_cmd, args) => {
    const out = args[args.indexOf('--out') + 1];
    await writeFile(join(out, 'result.json'), JSON.stringify(result));
    return '{"status":"ok"}';
  };
}

test('end-to-end adapter call returns validated real-inference result', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'lens-l0-'));
  const result = await runServerInference({ ...base, workDir, runner: fakeRunner(canned()) });
  assert.equal(result.inference, 'server-inference');
  assert.equal(result.tracks[0].score, 0.97);
  assert.equal(result.dino.similarity, 0.956);
  assert.equal(result.physicalIdentityVerified, false);
  assert.equal(result.actionAuthorized, false);
});

test('checkpoint pin drift is rejected, never relabelled', async () => {
  const workDir = await mkdtemp(join(tmpdir(), 'lens-l0-'));
  const bad = canned();
  bad.models.sam = { ...SAM3, checkpointSha256: 'b'.repeat(64) };
  await assert.rejects(
    runServerInference({ ...base, workDir, runner: fakeRunner(bad) }),
    error => error.code === 'unexpected-model-pin');
});

test('out-of-range score and missing propose-only flags are rejected', async () => {
  const badScore = canned();
  badScore.tracks[0].score = 1.5;
  assert.throws(() => validateServerResult(badScore), error => error.code === 'invalid-result-track');
  const badFlags = canned();
  badFlags.actionAuthorized = true;
  assert.throws(() => validateServerResult(badFlags), error => error.code === 'invalid-server-result');
});

test('request bounds are enforced before any process starts', async () => {
  let called = false;
  await assert.rejects(runServerInference({
    ...base, workDir: '/tmp/x', prompts: ['a', 'b', 'c', 'd', 'e'],
    runner: async () => { called = true; },
  }), error => error.code === 'invalid-inference-request');
  assert.equal(called, false);
});
