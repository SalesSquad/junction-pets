import test from 'node:test';
import assert from 'node:assert/strict';
import * as originalCompass from '../../../../solutions/aalto-recovery-compass/src/compass.mjs';
import {create,transition} from '../reconstructed/recovery-compass.mjs';
import {assess} from '../../../../solutions/astrazeneca-care-equity/src/engine.mjs';
import {compare} from '../reconstructed/care-equity.mjs';
import * as originalMoney from '../../../../solutions/s-pankki-economic-trainer/src/coach.mjs';
import * as rebuiltMoney from '../reconstructed/economic-trainer.mjs';
import {route} from '../reconstructed/rahasaa-router.mjs';

test('recovery transition reasons are frozen against original', () => {
  const original=originalCompass.newSession(), rebuilt=create();
  for (const input of [{energy:'steady',wish:'pause'},{energy:'unknown',wish:'pause'}]) {
    const a=originalCompass.checkIn(original,input), b=transition(rebuilt,'checkIn',input);
    assert.equal(b.ok,a.ok); assert.equal(b.reason,a.reason);
  }
  assert.equal(transition(rebuilt,'choose',{confirmed:true}).reason, originalCompass.chooseAction(original,{confirmed:true}).reason);
});

const fixture=()=>({schemaVersion:'equity-fixture-v1',dataClass:'SYNTHETIC_DEMONSTRATION',datasetId:'d',period:'2026',source:{id:'s',title:'t',license:'x',retrievedAt:'2026-01-01'},indicators:[{id:'i',unit:'percent',standardization:'AGE_STANDARDIZED',better:'higher',action:{id:'review'}}],regions:[{id:'a',name:'A',period:'2026',measures:{i:{sourceRef:'s',standardization:'AGE_STANDARDIZED',value:10,low:9,high:11,n:40}}},{id:'b',name:'B',period:'2026',measures:{i:{sourceRef:'s',standardization:'AGE_STANDARDIZED',value:20,low:19,high:21,n:40}}}]});
test('care-equity decisive statuses match original', async()=>{
  for (const mutate of [()=>{},d=>d.regions[0].measures.i.n=2,d=>d.regions[0].measures.i.low=19.5]) {
    const d=fixture();mutate(d);const args={indicatorId:'i',focusId:'a',peerId:'b'};
    assert.equal(compare(d,args).status,(await assess(d,args)).status);
  }
});

const rows=[{sourceLine:2,customer_id:'c',bank_account_id:'a',tx_date:'2026-11-01',tx_timestamp:'2026-11-01 10:00:00',category:'COFFEE',tx_amount_eur:'-2.50',balance_after_eur:'100.00',transaction_type:'CARD'}];
test('economic cents, normalized spending and citations match original',()=>{
  for(const x of ['0','12.3','-2.50','0.01'])assert.equal(rebuiltMoney.cents(x),originalMoney.eurosToCents(x));
  const a=originalMoney.readTransactions(rows),b=rebuiltMoney.ingest(rows);
  assert.deepEqual(rebuiltMoney.summarize(b,'2026-11'),{month:'2026-11',spentCents:originalMoney.spendingSummary(a,'2026-11').spentCents,sources:[2]});
  assert.deepEqual(rebuiltMoney.answer('please pay rent',b),{type:'refusal',sources:[]});
});

test('provisional Rahasaa intermediate contract is fail closed',()=>{
  assert.equal(route('transfer money').route,'REFUSE');
  assert.equal(route('How much did I spend?').route,'SPENDING_ORACLE');
  assert.equal(route('').reason,'EMPTY');
});
