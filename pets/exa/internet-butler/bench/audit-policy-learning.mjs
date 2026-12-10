/** Synthetic policy-learning experiment; the exact incumbent remains authoritative. */
import {planResearch} from '../src/research/stochasticPlanner.mjs';
const pc=x=>{let n=0;for(;x;x&=x-1)n++;return n;};
function generator(seed){return n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n;};}
function scenarios(seed,count,shift){
 const rnd=generator(seed),rows=[];
 for(let i=0;i<count;i++){
  const requiredMask=shift?63:15,observedMask=rnd(requiredMask+1),n=3+rnd(3),tokenBudget=5+rnd(9),timeBudget=5+rnd(9);
  const input={schema:'butler.stochastic-plan/v1',requiredMask,observedMask,tokenBudget,timeBudget,remainingSteps:2+rnd(4),costWeight:0.005+rnd(6)*0.005,verification:{probability:0.7+rnd(4)*0.1,tokenCost:1,timeCost:1},tools:Array.from({length:n},(_,k)=>({id:'t'+k,hypotheticalMask:1+rnd(requiredMask),probability:(1+rnd(9))/10,tokenCost:1+rnd(5),timeCost:1+rnd(5)}))};
  const p=planResearch(input),opts=p.options.map(o=>{
   const t=input.tools.find(t=>t.id===o.toolId),gain=t?pc(t.hypotheticalMask&requiredMask&~observedMask)/pc(requiredMask):0;
   const features=t?[1,0,0,gain,t.probability,(t.tokenCost+t.timeCost)/10,gain*t.probability,(t.tokenCost/tokenBudget+t.timeCost/timeBudget)/2,Number((observedMask|t.hypotheticalMask)===requiredMask),input.remainingSteps/5,input.costWeight*10]:[1,Number(o.kind==='hold'),Number(o.kind==='verify'),0,0,0,0,0,0,input.remainingSteps/5,input.costWeight*10];
   return {id:o.kind+':'+o.toolId,u:o.expectedUtility,features,greedy:t?t.probability*gain/(t.tokenCost+t.timeCost):o.kind==='verify'?1:0};
  });
  rows.push({opts,best:p.recommendation.kind+':'+p.recommendation.toolId,bestU:p.recommendation.expectedUtility});
 }return rows;
}
const train=scenarios(17371,2000,false),test=scenarios(83169,1000,true),w=Array(11).fill(0);let pairs=0;
const dot=x=>x.reduce((s,v,i)=>s+v*w[i],0);
for(let epoch=0;epoch<12;epoch++)for(const row of train){const best=row.opts.find(o=>o.id===row.best);for(const other of row.opts){if(best.u-other.u<1e-8)continue;const d=best.features.map((v,i)=>v-other.features[i]),g=0.03/(1+Math.exp(Math.max(-30,Math.min(30,dot(d)))));for(let i=0;i<w.length;i++)w[i]+=g*d[i];pairs++;}}
function evaluate(rows,score){let correct=0,regret=0;for(const row of rows){const chosen=[...row.opts].sort((a,b)=>score(b)-score(a))[0];if(Math.abs(row.bestU-chosen.u)<1e-8)correct++;regret+=Math.max(0,row.bestU-chosen.u);}return {cases:rows.length,utilityOptimal:correct,meanRegret:regret/rows.length};}
console.log(JSON.stringify({schema:'butler.synthetic-policy-learning/v1',trainingCases:train.length,holdoutCases:test.length,trainingPairUpdates:pairs,holdoutShift:'four-facet training to six-facet test; disjoint generator seeds; synthetic assumptions',learned:evaluate(test,o=>dot(o.features)),greedy:evaluate(test,o=>o.greedy),exact:evaluate(test,o=>o.u),weights:w,promoted:false,productionModelTrained:false,providerCalls:0},null,2));
