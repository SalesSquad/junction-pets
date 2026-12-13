import { exact, reject, validateObservation, observationBinding } from './observation-contract.mjs';

/** DINOv3 weights receipted on CI03 2026-12-13; weights stay server-side. */
export const DINOV3 = Object.freeze({
  id: 'facebook/dinov3-vitl16-pretrain-sat493m',
  weightsRevision: 'f692fa42da72c6797b67cd73494a168d1120d3ee',
  checkpointSha256: '4e6356d992c1301b5e7c275f465e47296c5c4ad17052e262b29fc21e82ccc698',
});
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function validateRequest(input) {
  let r;
  try { r = JSON.parse(JSON.stringify(input)); } catch { reject('invalid-resume-dino-request'); }
  if (!exact(r, ['schemaVersion','task','observation','candidateTrackId','reference']) || r.schemaVersion !== 1 ||
    !exact(r.task, ['taskId','revision','status','nextStep']) || !UUID.test(r.task.taskId) ||
    !Number.isSafeInteger(r.task.revision) || r.task.revision < 0 || !['active','interrupted'].includes(r.task.status) ||
    !exact(r.task.nextStep, ['stepId','label']) || !UUID.test(r.task.nextStep.stepId) ||
    typeof r.task.nextStep.label !== 'string' || !r.task.nextStep.label.trim() || r.task.nextStep.label.length > 160 ||
    typeof r.candidateTrackId !== 'string' || !ID.test(r.candidateTrackId) ||
    !exact(r.reference, ['trackId','label','cropSha256']) || !ID.test(r.reference.trackId) ||
    typeof r.reference.label !== 'string' || !r.reference.label.trim() || r.reference.label.length > 80 ||
    !HASH.test(r.reference.cropSha256)) reject('invalid-resume-dino-request');
  validateObservation(r.observation);
  const candidate = r.observation.tracks.find(t => t.trackId === r.candidateTrackId);
  if (!candidate) reject('unknown-candidate-track');
  return { request: r, candidate };
}

function validateContext(request, context) {
  if (!context || context.captureEnabled !== true || context.taskId !== request.task.taskId ||
    context.revision !== request.task.revision || context.sessionId !== request.observation.sessionId ||
    context.captureGeneration !== request.observation.captureGeneration) reject('stale-or-unadmitted-context');
  const now = typeof context.nowMs === 'number' ? context.nowMs : Date.now();
  const age = now - Date.parse(request.observation.frame.capturedAt);
  if (!Number.isFinite(now) || !Number.isFinite(age) || age < 0 || age > 30000) reject('stale-frame');
}

/** Clearly-labelled synthetic comparator for fixtures; never real inference. */
export function createSyntheticDinoCompare(similarity) {
  return async () => ({ similarity, inference: 'mock-fixture', model: { ...DINOV3 } });
}

/**
 * SAM track crop -> DINO similarity -> advisory question only.
 * Never auto-confirms identity, never mutates the task, never mints subjectId.
 * The injected compare function owns any real inference (server-side weights);
 * synthetic evidence must use the mock fixture.
 */
export async function runResumeSamDino(input, { compare, context, threshold = 0.85 } = {}) {
  const { request, candidate } = validateRequest(input);
  if (typeof compare !== 'function') reject('missing-dino-compare');
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) reject('invalid-threshold');
  validateContext(request, typeof context === 'function' ? await context() : context);
  const binding = observationBinding(request);
  const compared = await compare(Object.freeze({
    candidate: Object.freeze({ trackId: candidate.trackId, label: candidate.label, cropSha256: candidate.crop.sha256 }),
    reference: Object.freeze({ ...request.reference }),
    binding: Object.freeze({ ...binding }),
  }));
  // A host may revoke/change admission while comparison is in flight.
  validateContext(request, typeof context === 'function' ? await context() : context);
  if (!exact(compared, ['similarity','inference','model']) ||
    !Number.isFinite(compared.similarity) || compared.similarity < -1 || compared.similarity > 1 ||
    !['mock-fixture','server-inference'].includes(compared.inference) ||
    !exact(compared.model, Object.keys(DINOV3)) ||
    !Object.entries(DINOV3).every(([k, v]) => compared.model[k] === v)) reject('invalid-dino-result');
  if (request.observation.evidenceMode === 'SYNTHETIC' && compared.inference !== 'mock-fixture') reject('synthetic-requires-mock');
  const proposed = compared.similarity >= threshold;
  return {
    schemaVersion: 1,
    status: proposed ? 'proposed' : 'abstained',
    binding,
    evidenceMode: request.observation.evidenceMode,
    inference: compared.inference,
    model: { ...DINOV3 },
    similarity: compared.similarity,
    threshold,
    proposal: proposed ? {
      question: `Is this the same ${request.reference.label} as earlier?`,
      candidateTrackId: candidate.trackId,
      referenceTrackId: request.reference.trackId,
      requiresUserConfirmation: true,
      physicalIdentityVerified: false,
      taskCompletionAuthorized: false,
    } : null,
    physicalIdentityVerified: false,
    taskCompletionAuthorized: false,
  };
}
