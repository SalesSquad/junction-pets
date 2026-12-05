'use strict';
// Read-only capability-conditioned context diagnostic over existing frozen,
// exposed retrieval receipts. No access, ranking, model or route changes.
const CAPABILITIES = Object.freeze([
  Object.freeze({id:'single-citation',budget:1,metric:'hit1'}),
  Object.freeze({id:'compact-shortlist',budget:5,metric:'recall5'}),
  Object.freeze({id:'expanded-shortlist',budget:10,metric:'recall10'}),
  Object.freeze({id:'recall-first-shortlist',budget:20,metric:'recall20'}),
]);
const SHA = /^[0-9a-f]{64}$/;
const int = (v, max) => Number.isInteger(v) && v>=0 && v<=max;
function check(ok, message) { if (!ok) throw new Error(message); }
function metrics(row,n) {
  check(row && typeof row==='object','missing metrics');
  const hits=CAPABILITIES.map(c=>row[c.metric]);
  check(hits.every((h,i)=>int(h,n)&&(i===0||h>=hits[i-1])),'invalid nested hits');
  check(row.n===undefined||row.n===n,'query count mismatch');
  check(Number.isFinite(row.mrr)&&row.mrr>=0&&row.mrr<=1,'invalid MRR');
  check(int(row.languageHit1?.en,n)&&int(row.languageHit1?.fi,n)&&
        row.languageHit1.en+row.languageHit1.fi===hits[0],'invalid language counts');
  return Object.freeze({hits,mrr:row.mrr});
}
// Bounds on effects when aggregate counts, but not paired query outcomes,
// are available. The range is exact for any two binary subsets of n.
function pairedBounds(n, baseline, candidate) {
  check(int(n,100000)&&n>0&&int(baseline,n)&&int(candidate,n),'invalid counts');
  const minOverlap=Math.max(0,baseline+candidate-n),maxOverlap=Math.min(baseline,candidate);
  return {corrected:[candidate-maxOverlap,candidate-minOverlap],
          regressed:[baseline-maxOverlap,baseline-minOverlap]};
}
function evaluate(v3,prior) {
  check(v3?.schema==='butler.retrieval-v3-exposed/v1'&&
        prior?.schema==='butler.prior-model-replay/v1','unsupported receipt');
  check(v3.productionEligible===false&&v3.trainingAdmitted===false&&v3.unknownQualified===false&&
        prior.productionEligible===false&&prior.trainingAdmitted===false,'not research-only');
  const n=prior.queries;
  check(int(n,100000)&&n>0&&int(v3.families,n)&&v3.families>0&&
        prior.sourceFamilies===v3.families&&int(v3.passages,1000000)&&v3.passages>=20,'cohort mismatch');
  for(const [a,b] of [['manifestSha256','manifest'],['bodiesSha256','bodies'],['vectorsSha256','vectors']])
    check(SHA.test(v3[a])&&v3[a]===prior.sourcePins?.[b],'source pin mismatch: '+b);
  const rows={
    E5:metrics(v3.metrics?.dense,n),
    V3Hybrid:metrics(v3.metrics?.hybridRRF,n),
    DenseCharControl:metrics(prior.denseCharControl,n),
    PriorAdditive:metrics(prior.matchedAdditive,n),
    PriorCombined:metrics(prior.combined,n),
    PriorOnly:metrics(prior.priorEnsemble,n),
    CorpusChar:metrics(v3.metrics?.corpusChar,n),
    BM25:metrics(v3.metrics?.bm25,n),
    LexicalRRF:metrics(v3.metrics?.lexicalRRF,n)
  };
  for(const name of ['E5','V3Hybrid']) {
    const b=metrics(prior.baseline?.[name],n);
    check(JSON.stringify(b)===JSON.stringify(rows[name]),'baseline disagreement');
  }
  const pair=prior.matchedPaired;
  check(int(pair?.corrected,n)&&int(pair?.regressed,n)&&
        pair.corrected-pair.regressed===rows.PriorAdditive.hits[0]-rows.V3Hybrid.hits[0],
        'paired top-one mismatch');
  const valid=pairedBounds(n,rows.V3Hybrid.hits[0],rows.PriorAdditive.hits[0]);
  check(pair.corrected>=valid.corrected[0]&&pair.corrected<=valid.corrected[1]&&
        pair.regressed>=valid.regressed[0]&&pair.regressed<=valid.regressed[1],'impossible pair');
  const byCapability=CAPABILITIES.map((c,i)=>{
    const baseline=rows.DenseCharControl.hits[i], candidate=rows.PriorAdditive.hits[i];
    const best=Math.max(...Object.values(rows).map(r=>r.hits[i]));
    const compared=Object.fromEntries(Object.entries(rows).map(([name,r])=>[name,{
      hits:r.hits[i],netVsDenseChar:r.hits[i]-baseline,regretToObservedBest:best-r.hits[i],
      addedHitsFromPreviousBudget:i?r.hits[i]-r.hits[i-1]:null,
      additionalSlotsFromPreviousBudget:i?n*(c.budget-CAPABILITIES[i-1].budget):null
    }]));
    return {capability:c.id,contextSlotsPerQuery:c.budget,queries:n,observedBestHits:best,
            arms:compared,priorAdditiveVsDenseCharBounds:pairedBounds(n,baseline,candidate)};
  });
  return {schema:'butler.context-value-retrospective/v1',sourcePins:{
      manifest:v3.manifestSha256,bodies:v3.bodiesSha256,vectors:v3.vectorsSha256},
    queries:n,sourceFamilies:v3.families,passages:v3.passages,
    pairedTopOnePriorAdditiveVsV3Hybrid:{corrected:pair.corrected,regressed:pair.regressed},
    mrr:Object.fromEntries(Object.entries(rows).map(([name,row])=>[name,row.mrr])),
    byCapability,
    evidence:'Exposed weak-label aggregate replay; capability denotes context budget, not an independently adjudicated task stratum.',
    limitations:['No paired query results for DenseCharControl; use bounds only.',
      'Context slots are not measured tokens, latency or cost.',
      'Shortlist recall is not answer correctness, exact citation or abstention qualification.',
      'No model selection from exposed observations.'],
    productionEligible:false,trainingAdmitted:false,decisionPolicyChanged:false};
}
module.exports={evaluate,pairedBounds};
if(typeof require!=='undefined'&&require.main===module){
  const fs=require('node:fs');
  const crypto=require('node:crypto');
  const [v3Path,v3Sha,priorPath,priorSha]=process.argv.slice(2);
  check(process.argv.length===6,'usage: node context-value.cjs V3_JSON V3_SHA256 PRIOR_JSON PRIOR_SHA256');
  function load(path,sha){
    check(SHA.test(sha),'invalid receipt pin');
    const file=fs.readFileSync(path);
    check(file.length<=1048576,'receipt too large');
    check(crypto.createHash('sha256').update(file).digest('hex')===sha,'receipt SHA256 mismatch');
    return JSON.parse(file);
  }
  process.stdout.write(JSON.stringify(evaluate(load(v3Path,v3Sha),load(priorPath,priorSha)),null,2)+'\n');
}
