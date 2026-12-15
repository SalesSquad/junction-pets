import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRequest } from './butlerLiveDonorHealthFixture.mjs';
test('existing loopback health route refuses caller-provided receipts and reflects only explicit operator config', async () => {
  assert.equal((await makeRequest()).butlerLiveDonorReceipt, undefined);
  const held = { scope: 'donor_test_evidence', status: 'held', recipient_verified: false, replay_authorized: false };
  assert.deepEqual((await makeRequest('/nonexistent/original-receipt')).butlerLiveDonorReceipt, held);
  assert.equal((await makeRequest('/nonexistent/original-receipt', { 'x-forwarded-for': '127.0.0.1' })).butlerLiveDonorReceipt, undefined);
  assert.equal((await makeRequest('/nonexistent/original-receipt', { host: 'outside.example' })).butlerLiveDonorReceipt, undefined);
});
