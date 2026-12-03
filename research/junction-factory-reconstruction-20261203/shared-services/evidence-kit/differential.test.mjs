import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {preserveStoaV1} from '../../../../services/evidence-kit/src/packet.mjs';
import {preserveStoaV1Reconstructed} from './legacy-preserver-reconstruction.mjs';
const canon = v => v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(',')}]` : `{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
const sha = v => createHash('sha256').update(canon(v)).digest('hex');
const valid = {payload:{schema:'stoa.evidence-packet/v1',source:{sha256:'a'.repeat(64)},legacy:{z:1,a:'x'}},integrity:{algorithm:'sha256',signed:false}};
valid.integrity.sha256 = sha(valid.payload);
test('valid historical packet output agrees with original', async () => {
  const [a,b] = await Promise.all([preserveStoaV1(valid),preserveStoaV1Reconstructed(valid)]);
  assert.deepEqual(b,a);
  assert.equal(a.status,'historical_requires_revalidation');
  assert.equal(a.independentVerification,false);
});
test('tamper/schema/signed packets are rejected by both with same code', async () => {
  const tampered = structuredClone(valid); tampered.payload.legacy.a = 'tampered';
  const wrongSchema = structuredClone(valid); wrongSchema.payload.schema = 'other/v9';
  const signed = structuredClone(valid); signed.integrity.signed = true;
  for (const sample of [tampered,wrongSchema,signed]) {
    await assert.rejects(preserveStoaV1(sample), e => e.code === 'INVALID_LEGACY_PACKET');
    await assert.rejects(preserveStoaV1Reconstructed(sample), e => e.code === 'INVALID_LEGACY_PACKET');
  }
});
