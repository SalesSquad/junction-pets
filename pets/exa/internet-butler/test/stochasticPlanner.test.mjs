import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planResearch} from '../src/research/stochasticPlanner.mjs';
const tool=(id,mask,p,tokenCost=1,timeCost=1)=>({id,hypotheticalMask:mask,probability:p,tokenCost,timeCost});
const spec=(tools,over={})=>({schema:'butler.stochastic-plan/v1',requiredMask:3,observedMask:0,tokenBudget:8,timeBudget:8,remainingSteps:4,verification:{probability:1,tokenCost:1,timeCost:1},costWeight:.015,tools,...over});
test('verification must be possible; high promised coverage alone is not evidence',()=>{
 const p=planResearch(spec([tool('wide',3,1)],{tokenBudget:1,timeBudget:1}));assert.equal(p.recommendation.kind,'hold');assert.equal(p.executionAuthorized,false);assert.equal(p.evidenceVerified,false);
});
test('observed complete evidence recommends verification, not a write or an answer',()=>{
 const p=planResearch(spec([],{observedMask:3}));assert.equal(p.recommendation.kind,'verify');assert.equal(p.recommendation.expectedUtility,.97);assert.equal(p.evidenceVerified,false);
});
test('unreliable or too costly search can be refused, with explicit utility',()=>{
 const p=planResearch(spec([tool('low',3,.01,2,2)]));assert.equal(p.recommendation.kind,'hold');assert.ok(p.options.find(x=>x.toolId==='low').expectedUtility<0);
});
test('expected value accounts for both failure recovery and verification cost',()=>{
 const p=planResearch(spec([tool('a',3,.5),tool('b',3,.5)]));assert.equal(p.recommendation.kind,'read');assert.equal(p.recommendation.toolId,'a');assert.ok(Math.abs(p.recommendation.expectedSuccess-.75)<1e-12);assert.ok(Math.abs(p.recommendation.expectedUtility-(.75-.015*(3+1.5)))<1e-12);
});
test('permutation invariant action recommendation with deterministic ID ties',()=>{
 const t=[tool('z',3,.5),tool('a',1,.8),tool('b',2,.8)];assert.deepEqual(planResearch(spec(t)),planResearch(spec([...t].reverse())));
});
test('malformed, extra fields, duplicate IDs and invalid assumptions fail closed',()=>{
 for(const a of [spec([tool('a',3,NaN)]),spec([tool('a',3,.8),tool('a',3,.8)]),spec([tool('a',3,1,0)]),spec([],{observedMask:4}),spec([],{remainingSteps:10}),spec([],{allowExternalAction:true}),spec(Array.from({length:9},(_,i)=>tool('a'+i,3,.8)))])assert.throws(()=>planResearch(a));
});
// Independent exhaustive tree; no ternary encoding or memoization.
function oracle(req,seen,t,b,h,tools,v,w){
 if(h===0)return 0;let best=0;
 if(seen===req)return t>=v.tokenCost&&b>=v.timeCost?Math.max(0,v.probability-w*(v.tokenCost+v.timeCost)):0;
 for(const [i,a] of tools.entries()){
  const next=seen|(a.hypotheticalMask&req);if(next===seen||a.tokenCost>t||a.timeCost>b)continue;
  const rest=tools.filter((_,j)=>i!==j);const rt=t-a.tokenCost,rb=b-a.timeCost;
  best=Math.max(best,a.probability*oracle(req,next,rt,rb,h-1,rest,v,w)+(1-a.probability)*oracle(req,seen,rt,rb,h-1,rest,v,w)-w*(a.tokenCost+a.timeCost));
 }return best;
}
test('1000 seeded finite stochastic cases match exhaustive independent tree',()=>{
 let seed=910072;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let k=0;k<1000;k++){
  const a=spec(Array.from({length:4},(_,i)=>tool('t'+i,1+rand(15),rand(101)/100,1+rand(4),1+rand(4))),{requiredMask:15,observedMask:rand(16),tokenBudget:rand(12),timeBudget:rand(12),remainingSteps:rand(6),verification:{probability:rand(101)/100,tokenCost:1+rand(3),timeCost:1+rand(3)}});
  const p=planResearch(a);const r=oracle(a.requiredMask,a.observedMask,a.tokenBudget,a.timeBudget,a.remainingSteps,a.tools,a.verification,a.costWeight);assert.ok(Math.abs(p.recommendation.expectedUtility-r)<1e-10,JSON.stringify({a,p,r}));
 }
});
