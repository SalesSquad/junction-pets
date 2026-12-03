import {createHash} from 'node:crypto';

export const CONTRACT = Object.freeze({
  sha256: 'cb9164598c280eafdbc677c8ad68030a1579b6a0d489add6faab5d06f1052e8e',
  maxBytes: 262144,
  decisions: new Set(['request-evidence', 'refuse', 'conditional-demonstration-approval']),
});

const reject = (message) => { throw new Error(message); };
const cleanText = (value, label, limit) => {
  if (typeof value !== 'string') reject(`${label} is required.`);
  const result = value.trim();
  if (!result || result.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/u.test(result))
    reject(`${label} must be plain text.`);
  return result;
};

export function reconstructReceipt(input) {
  if (!(input instanceof Uint8Array) || input.length === 0 || input.length > CONTRACT.maxBytes) reject('Invalid receipt bytes.');
  const owned = input.slice();
  const digest = createHash('sha256').update(owned).digest('hex');
  if (digest !== CONTRACT.sha256) reject('Unsupported or altered input.');
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(owned)); }
  catch { reject('Malformed UTF-8 or JSON.'); }
  return Object.freeze({digest, value: structuredClone(value), status: 'REVIEW REQUIRED / NOT VERIFIED'});
}

export function reconstructGates(model) {
  if (!model || model.digest !== CONTRACT.sha256) reject('Import the supported receipt first.');
  const rows = model.value.revisions.flatMap((revision) => [
    [`${revision.role}: build exitCode`, revision.build.exitCode === 0 ? 'PASS' : 'FAIL', String(revision.build.exitCode)],
    [`${revision.role}: frozen probe`, revision.status.toUpperCase(), `exit ${revision.exitCode}; ${JSON.stringify(revision.tests)}`],
    [`${revision.role}: consumer resolver`, revision.generatedResolver.present ? 'PASS' : 'FAIL', JSON.stringify(revision.generatedResolver)],
    [`${revision.role}: diagnostics`, revision.diagnostics.length ? 'FAIL' : 'PASS', revision.diagnostics.map(({id, severity}) => `${id}: ${severity}`).join(', ') || 'No diagnostics reported'],
  ]);
  for (let i = 0; i < 9; i++) rows.push([`Unverified evidence boundary ${i + 1}`, 'UNKNOWN', 'Not embedded or authenticated by this offline receipt.']);
  return rows;
}

export function reconstructDecision(model, input) {
  if (!CONTRACT.decisions.has(input?.decision)) reject('Choose an explicit decision.');
  if (input.acknowledged !== true) reject('Acknowledge limitations.');
  return Object.freeze({
    schemaVersion: 1,
    evidenceStatus: model.status,
    import: {sha256: model.digest},
    reviewerDeclaration: {name: cleanText(input.name, 'Reviewer name', 120), decision: input.decision,
      rationale: cleanText(input.rationale, 'Rationale', 2000), acknowledgedLimitations: true,
      scope: 'DEMO ONLY / UNAUTHENTICATED. Not merge or release authority.'},
    gates: reconstructGates(model),
    authentication: {reviewerAuthenticated: false, signed: false, sourceIdentityVerified: false},
  });
}
