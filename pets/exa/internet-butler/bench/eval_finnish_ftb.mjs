/** Prospectively frozen publisher lemma diagnostic. Retrieval only, no support decision. */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {lexicalRank,finnishNominalRank} from "../src/memory/ranking.ts";
const fixtureSha256="67e60b58a6b4e7687a1bacd68afb2417eed2b724d2399e505228bccdc7e654e6";
const bytes=readFileSync(process.argv[2]);
if(createHash("sha256").update(bytes).digest("hex")!==fixtureSha256)throw Error("unrecognized frozen fixture");
const fixture=JSON.parse(bytes), arms={lexical:(q,d)=>lexicalRank(q,d),finnish:(q,d)=>finnishNominalRank(q,d,"fi")};
if(fixture.rows.length!==512||fixture.trainingEligible!==false)throw Error("unexpected fixture cohort");
const results={};
for(const split of ["dev","test"]){
 const rows=fixture.rows.filter(r=>r.split===split),observed=rows.map(row=>{
  const a=arms.lexical(row.query,row.docs),b=arms.finnish(row.query,row.docs);
  if(a.length&&JSON.stringify(a)!==JSON.stringify(b))throw Error("exact rank changed");
  return {row,a,b};
 });
 const metrics=arm=>{
  const positives=observed.filter(x=>x.row.gold!==null),negatives=observed.filter(x=>x.row.gold===null);
  const rank=x=>x[arm].indexOf(x.row.gold)+1;
  return {positive:positives.length,negative:negatives.length,hit1:positives.filter(x=>rank(x)===1).length,
   hit3:positives.filter(x=>rank(x)>0&&rank(x)<=3).length,missingNonempty:negatives.filter(x=>x[arm].length>0).length,
   wrongTop1:positives.filter(x=>x[arm].length&&rank(x)!==1).length};
 };
 const baseline=metrics("a"),candidate=metrics("b");
 const changedRows=observed.filter(x=>JSON.stringify(x.a)!==JSON.stringify(x.b)).map(x=>({id:x.row.id,positive:x.row.gold!==null,baselineHit:x.row.gold!==null&&x.a[0]===x.row.gold,candidateHit:x.row.gold!==null&&x.b[0]===x.row.gold,baselineNonempty:x.a.length>0,candidateNonempty:x.b.length>0}));
 results[split]={baseline,candidate,changedRows};
}
const bounded=Object.values(results).every(r=>r.candidate.hit1>r.baseline.hit1&&r.candidate.missingNonempty-r.baseline.missingNonempty<=4&&r.candidate.wrongTop1-r.baseline.wrongTop1<=4);
console.log(JSON.stringify({schema:"butler.finnish-ftb-lexical-results/v1",fixtureSha256,sourceRevision:fixture.sourceRevision,sourceSha256:fixture.sourceSha256,licenseSha256:fixture.licenseSha256,
 labelKind:fixture.labelKind,scope:"single nominal lemma lexical lookup, closed synthetic sentence pools, no semantic relevance or claim support",
 thresholds:"predeclared per fold strict hit1 improvement, <=4/128 additional missing nonempty and <=4/128 additional wrong top1, no changed exact ranks",
 noFit:true,trainingEligible:false,productionEligible:false,blindReleaseHoldout:false,networkCalls:0,boundedDiagnosticPassed:bounded,results},null,2));
