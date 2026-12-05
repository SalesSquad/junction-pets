'use strict';
function run({evaluate,pairedBounds},v,p) {
  let assertions=0;
  function ok(condition){if(!condition)throw Error('assertion failed');assertions++;}
  function eq(a,b){ok(JSON.stringify(a)===JSON.stringify(b));}
  let enumeratedPairs=0;
  for(let n=1;n<=8;n++){
    const counts=Array.from({length:1<<n},(_,i)=>i.toString(2).replaceAll('0','').length);
    const expected=new Map();
    for(let a=0;a<(1<<n);a++)for(let b=0;b<(1<<n);b++){
      enumeratedPairs++;
      const k=counts[a]+','+counts[b],c=counts[b&~a],r=counts[a&~b];
      const o=expected.get(k)??{corrected:[Infinity,-Infinity],regressed:[Infinity,-Infinity]};
      o.corrected=[Math.min(o.corrected[0],c),Math.max(o.corrected[1],c)];
      o.regressed=[Math.min(o.regressed[0],r),Math.max(o.regressed[1],r)];
      expected.set(k,o);
    }
    for(const [k,val] of expected)eq(pairedBounds(n,...k.split(',').map(Number)),val);
  }
  const report=evaluate(v,p);
  eq(report.byCapability.map(x=>x.arms.PriorAdditive.netVsDenseChar),[-2,0,-1,3]);
  eq(report.pairedTopOnePriorAdditiveVsV3Hybrid,{corrected:0,regressed:2});
  eq(report.byCapability[3].priorAdditiveVsDenseCharBounds,{corrected:[3,8],regressed:[0,5]});
  ok(!report.trainingAdmitted&&!report.productionEligible&&!report.decisionPolicyChanged);
  const mutations=[
    (v,p)=>p.sourcePins.manifest='a'.repeat(64),
    (v,p)=>v.productionEligible=true,
    (v,p)=>v.unknownQualified=true,
    (v,p)=>p.queries=33,
    (v,p)=>p.matchedPaired={corrected:0,regressed:1},
    (v,p)=>p.matchedAdditive.recall5=1,
    (v,p)=>p.matchedAdditive.languageHit1.en=8,
    (v,p)=>p.baseline.E5.mrr=.1,
    (v,p)=>p.denseCharControl.hit1=true,
    (v,p)=>p.sourceFamilies=9
  ];
  for(const mutate of mutations){
    const a=JSON.parse(JSON.stringify(v)),b=JSON.parse(JSON.stringify(p));
    mutate(a,b);let threw=false;try{evaluate(a,b)}catch{threw=true;}ok(threw);
  }
  return {assertions,enumeratedPairs};
}
module.exports={run};
if(typeof require!=='undefined'&&require.main===module){
  const fs=require('node:fs'),path=require('node:path');
  const load=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'receipts',n),'utf8'));
  const result=run(require('./context-value.cjs'),load('semantic-retrieval-v3-e5-20261205.json'),
                   load('prior-retriever-replay-20261205.json'));
  console.log(JSON.stringify(result));
}
