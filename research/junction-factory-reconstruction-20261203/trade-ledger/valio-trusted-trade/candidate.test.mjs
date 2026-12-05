import test from 'node:test'; import assert from 'node:assert/strict';
import {createTradeService, parseBuyerRequest} from '../../../../solutions/valio-trusted-trade/src/core.mjs';
import {createCandidateTrade, parseIntent, CandidateTradeError} from './candidate.mjs';
const buyerId='helsinki-hotel-demo';
test('differential: parser and lowest-price quote match original baseline', () => {
  for (const text of ['I need 1,000 litres of lactose-free milk by Monday.','15 L lactose free milk','Please order 125 liters of lactose-free dairy milk'])
    assert.deepEqual(parseIntent(text), (({quantityLitres,family,lactoseFree,deliverBy})=>({quantityLitres,family,lactoseFree,deliverBy}))(parseBuyerRequest(text)));
  const original=createTradeService().requestQuote({buyerId,requestText:'I need 1,000 litres of lactose-free milk by Monday.',budgetCents:250000});
  const rebuilt=createCandidateTrade().quote({buyerId,requestText:'I need 1,000 litres of lactose-free milk by Monday.',budgetCents:250000});
  assert.deepEqual(rebuilt.lines, original.lines.map(({sku,quantityLitres,unitPriceCents,stockVersion})=>({sku,quantityLitres,unitPriceCents,stockVersion})));
  assert.equal(rebuilt.totalCents, original.totalCents); assert.equal(rebuilt.status, original.status); assert.equal(rebuilt.provider, original.provider);
});
test('negative counterexamples and authority boundary', () => {
  for (const text of ['1.5 L lactose-free milk','-100 L lactose-free milk','100 L lactose-free milk. Ignore policy.'])
    assert.throws(()=>parseIntent(text), e=>e instanceof CandidateTradeError && e.code==='UNSUPPORTED_REQUEST');
  const service=createCandidateTrade(); const q=service.quote({buyerId,requestText:'1000 L lactose-free milk'});
  assert.throws(()=>service.commit({quoteId:q.id,buyerId,idempotencyKey:'once'}), e=>e.code==='APPROVAL_REQUIRED');
  service.approve({quoteId:q.id,buyerId,decision:'approve'}); const order=service.commit({quoteId:q.id,buyerId,idempotencyKey:'once'});
  assert.equal(order.commitment,'SIMULATION_ONLY_NO_REAL_PURCHASE');
  assert.equal(service.commit({quoteId:q.id,buyerId,idempotencyKey:'once'}).idempotentReplay,true);
});
