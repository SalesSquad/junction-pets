import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {importReceipt, gates} from '../../../../solutions/tieto-earned-trust/desk/review.mjs';
import {reconstructReceipt, reconstructGates, reconstructDecision} from './candidate.mjs';

const bytes = new Uint8Array(await readFile(new URL('../../../../tools/earned-trust/verification/evidence/run-003/differential.json', import.meta.url)));
test('differential: reconstructed observable gate statuses match original', async () => {
  const original = await importReceipt(bytes);
  const rebuilt = reconstructReceipt(bytes);
  assert.equal(rebuilt.digest, original.digest);
  assert.deepEqual(reconstructGates(rebuilt).slice(0, 8).map(x => x.slice(0, 2)), gates(original).slice(0, 8).map(x => x.slice(0, 2)));
  assert.equal(reconstructGates(rebuilt).filter(x => x[1] === 'UNKNOWN').length, gates(original).filter(x => x[1] === 'UNKNOWN').length);
});
test('negative counterexamples remain refused and cannot upgrade authority', () => {
  const changed = bytes.slice(); changed[changed.length - 2] ^= 1;
  assert.throws(() => reconstructReceipt(changed), /altered/);
  const model = reconstructReceipt(bytes);
  assert.throws(() => reconstructDecision(model, {name:'x', rationale:'x', decision:'approve', acknowledged:true}));
  const decision = reconstructDecision(model, {name:'Reviewer', rationale:'Need original environment.', decision:'refuse', acknowledged:true});
  assert.deepEqual(decision.authentication, {reviewerAuthenticated:false, signed:false, sourceIdentityVerified:false});
  assert.match(decision.evidenceStatus, /NOT VERIFIED/);
});
