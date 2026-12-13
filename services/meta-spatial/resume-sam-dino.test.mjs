import test from 'node:test';
import assert from 'node:assert/strict';
import { SAM31 } from './observation-contract.mjs';
import { DINOV3, createSyntheticDinoCompare, runResumeSamDino } from './resume-sam-dino.mjs';

const NOW = Date.parse('2026-12-13T08:00:00.000Z');
const hash = c => c.repeat(64);
function input() {
  return {
    schemaVersion: 1,
    task: { taskId: '11111111-1111-4111-8111-111111111111', revision: 3, status: 'interrupted',
      nextStep: { stepId: '22222222-2222-4222-8222-222222222222', label: 'Plug in the charger' } },
    observation: {
      schemaVersion: 1, kind: 'meta.sam31.observation', evidenceMode: 'SYNTHETIC',
      episodeId: 'episode-1', sessionId: 'session-1', captureGeneration: 2, runId: 'run-1',
      trackGeneration: 1, sourceThroughFrameIndex: 7,
      frame: { frameIndex: 7, sha256: hash('a'), capturedAt: new Date(NOW - 1000).toISOString(), width: 640, height: 480 },
      model: { ...SAM31 },
      tracks: [{ trackId: 'track-1', label: 'charger', bbox: [0.1, 0.1, 0.4, 0.5], maskSha256: hash('b'),
        crop: { sha256: hash('c'), width: 192, height: 192, mimeType: 'image/png' }, visibility: 'visible' }],
    },
    candidateTrackId: 'track-1',
    reference: { trackId: 'track-0', label: 'charger', cropSha256: hash('d') },
  };
}
const context = () => ({ captureEnabled: true, taskId: '11111111-1111-4111-8111-111111111111',
  revision: 3, sessionId: 'session-1', captureGeneration: 2, nowMs: NOW });

test('high similarity proposes a question, never auto-confirms', async () => {
  const r = await runResumeSamDino(input(), { compare: createSyntheticDinoCompare(0.956), context });
  assert.equal(r.status, 'proposed');
  assert.equal(r.evidenceMode, 'SYNTHETIC');
  assert.equal(r.inference, 'mock-fixture');
  assert.deepEqual(r.model, { ...DINOV3 });
  assert.equal(r.proposal.requiresUserConfirmation, true);
  assert.equal(r.physicalIdentityVerified, false);
  assert.equal(r.taskCompletionAuthorized, false);
  assert.equal(r.binding.taskId, '11111111-1111-4111-8111-111111111111');
  assert.equal('subjectId' in r, false);
});

test('lookalike low similarity abstains without proposal', async () => {
  const r = await runResumeSamDino(input(), { compare: createSyntheticDinoCompare(0.617), context });
  assert.equal(r.status, 'abstained');
  assert.equal(r.proposal, null);
});

test('revoke during compare discards result', async () => {
  let calls = 0;
  const ctx = () => (++calls === 1 ? context() : { ...context(), captureEnabled: false });
  await assert.rejects(runResumeSamDino(input(), { compare: createSyntheticDinoCompare(0.99), context: ctx }),
    e => e.code === 'stale-or-unadmitted-context');
});

test('stale frame rejected before compare', async () => {
  const req = input();
  req.observation.frame.capturedAt = new Date(NOW - 31000).toISOString();
  let called = false;
  await assert.rejects(runResumeSamDino(req, { compare: async () => { called = true; }, context }),
    e => e.code === 'stale-frame');
  assert.equal(called, false);
});

test('wrong binding and unknown track rejected', async () => {
  await assert.rejects(runResumeSamDino(input(), { compare: createSyntheticDinoCompare(0.9),
    context: () => ({ ...context(), revision: 4 }) }), e => e.code === 'stale-or-unadmitted-context');
  const req = input(); req.candidateTrackId = 'nope';
  await assert.rejects(runResumeSamDino(req, { compare: createSyntheticDinoCompare(0.9), context }),
    e => e.code === 'unknown-candidate-track');
});

test('synthetic evidence cannot claim server inference; wrong model rejected', async () => {
  await assert.rejects(runResumeSamDino(input(), { context,
    compare: async () => ({ similarity: 0.99, inference: 'server-inference', model: { ...DINOV3 } }) }),
    e => e.code === 'synthetic-requires-mock');
  await assert.rejects(runResumeSamDino(input(), { context,
    compare: async () => ({ similarity: 0.99, inference: 'mock-fixture', model: { ...DINOV3, id: 'other' } }) }),
    e => e.code === 'invalid-dino-result');
});
