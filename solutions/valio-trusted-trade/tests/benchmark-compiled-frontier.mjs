// Compare compiled all-demand frontier against the exact prior monotone-queue DP.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {compilePurchasableBasket} from '../src/purchase-units.mjs';
const [originalPath,sourceSha]=process.argv.slice(2);
assert.match(sourceSha??'',/^[a-f0-9]{40}$/);
const raw=readFileSync(originalPath);
const blob=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
assert.equal(blob,'a3834e2d3e3597139bae554bab1a57b3cabe2d3b');
const original=await import('data:text/javascript;base64,'+raw.toString('base64'));
const seeds=[101,102,107,108,113,114,127,128,131,132,137,138];
const groups=seeds.map(seed=>{
 let state=seed;
 const next=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n};
 const family=seed%2?'dairy-milk':'oat-drink';
 const catalog=Array.from({length:32},(_,i)=>{
  const packLitres=1+next(16),minOrderPacks=1+next(3);
  return {sku:'fictional-'+String(i).padStart(3,'0'),name:'Fictional product '+i,
    family:i%7===0?(family==='dairy-milk'?'oat-drink':'dairy-milk'):family,
    lactoseFree:i%5!==0,deliverBy:i%9===0?'2026-11-17':'2026-11-16',
    unitsAvailable:packLitres*(3+next(80)),priceCents:50+next(300),
    version:1+next(5),packLitres,minOrderPacks};
 });
 const max=1200+next(700);
 const need={family,quantityLitres:max,lactoseFree:true,deliverBy:'2026-11-16'};
 const quantities=new Set();while(quantities.size<96)quantities.add(1+next(max));
 const queries=[...quantities].map(quantityLitres=>({quantityLitres,deliveryFeeCents:next(200),taxBps:next(5000)}));
 return {seed,catalog,need,queries};
});
const outcome=fn=>{try{return {value:fn()}}catch(e){if(!e.code)throw e;return {error:e.code,message:e.message,details:e.details}}};
function run(arm,check){
 const start=performance.now(),hash=createHash('sha256');let feasible=0,refused=0;
 for(const {seed,catalog,need,queries} of groups){
  const compiled=arm==='compiled'?compilePurchasableBasket({catalog,need}):null;
  for(const q of queries){
   const value=arm==='compiled'?outcome(()=>compiled.plan(q)):outcome(()=>original.planPurchasableBasket({catalog,need:{...need,quantityLitres:q.quantityLitres},deliveryFeeCents:q.deliveryFeeCents,taxBps:q.taxBps}));
   if(value.value)feasible++;else refused++;
   if(check){const ref=outcome(()=>original.planPurchasableBasket({catalog,need:{...need,quantityLitres:q.quantityLitres},deliveryFeeCents:q.deliveryFeeCents,taxBps:q.taxBps}));assert.deepEqual(value,ref);}
   hash.update(JSON.stringify([seed,q,value])+'\n');
  }
 }
 return {arm,elapsedMs:performance.now()-start,feasible,refused,digest:hash.digest('hex')};
}
// First full correctness pass is excluded from timed comparisons.
const checked=run('compiled',true);
const pairs=[];
for(let i=0;i<5;i++){
 const arms=i%2?['compiled','incumbent']:['incumbent','compiled'];
 const pair=Object.fromEntries(arms.map(a=>[a,run(a,false)]));
 assert.equal(pair.compiled.digest,pair.incumbent.digest);assert.equal(pair.compiled.digest,checked.digest);
 pairs.push({...pair,speedup:pair.incumbent.elapsedMs/pair.compiled.elapsedMs});
}
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
console.log(JSON.stringify({schema:'valio.compiled-demand-frontier/v1',sourceSha,originalBlob:blob,
 groups:groups.length,queriesPerGroup:96,distinctQueryResults:groups.length*96,
 checked:{feasible:checked.feasible,refused:checked.refused,digest:checked.digest},
 medianSpeedup:median(pairs.map(x=>x.speedup)),pairs,
 scope:'same immutable synthetic product facts and constraint scope, all plans and refusals matched exact original allocator; timings include compilation and output hashing, no supplier action or stale-stock authority'}));
