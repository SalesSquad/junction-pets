import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateArm,characterRank,characterScores,grade} from "./evidence-twins-differential.mjs";
import {thresholds,relativeMargin,observation,thresholded,evaluateCoverage,runUncertainty} from "./evidence-twins-uncertainty.mjs";
const bytes=readFileSync(new URL("./evidence-twins-v1.json",import.meta.url));
test("fixed threshold sweep reproducible, zero-threshold is exact incumbent and coverage nonincreasing",()=>{
 const a=runUncertainty(bytes);assert.deepEqual(a,runUncertainty(bytes));
 assert.deepEqual(a.thresholds,[0,.25,.5,.75,1,"always_abstain"]);
 assert.equal(a.productionEligible,false);assert.equal(a.calibrationAdmitted,false);assert.equal(a.independentBlindHoldout,false);
 assert.deepEqual(Object.values(a.arms).map(r=>r.cells[0].metrics[0].falseAcceptance),[25,42,18]);
 for(const result of Object.values(a.arms)){
  assert.equal(result.perCase.length,96);
  for(let j=1;j<result.cells.length;j++)for(let i=0;i<result.cells[j].metrics.length;i++){
   const a=result.cells[j-1].metrics[i],b=result.cells[j].metrics[i];
   assert.ok(b.accepted<=a.accepted);assert.ok(b.falseAcceptance<=a.falseAcceptance);assert.ok(b.unknownRecall>=a.unknownRecall);
   assert.ok(b.wrongSupport<=a.wrongSupport);assert.ok(b.correctAcceptance<=a.correctAcceptance);
  }
  const abstain=result.cells.at(-1).metrics[0];assert.equal(abstain.accepted,0);assert.equal(abstain.unknownRecall,1);
  assert.equal(abstain.positiveRecall,0);assert.equal(abstain.wrongSupportRate,null);
 }
});
test("zero threshold exact source rankers; score extraction preserves IDs and ties",()=>{
 const data=JSON.parse(bytes);
 for(const row of data.rows){
  const docs=row.candidates.map(c=>({id:c.id,text:c.text}));
  assert.deepEqual(characterRank(row.question,docs),characterScores(row.question,docs).map(([id])=>id));
  for(const arm of ["lexical","character","fusionConsensus"])assert.deepEqual(thresholded(observation(arm,row.question,docs),0),evaluateArm(arm,row.question,docs));
 }
});
test("relative margin controls: ties, one candidate, no match, malformed input and base abstention",()=>{
 assert.equal(relativeMargin([]),0);assert.equal(relativeMargin([["a",2],["b",2]]),0);
 assert.equal(relativeMargin([["a",4],["b",2]]),.5);
 assert.equal(relativeMargin([["a",.00001]]),1); // why this is not confidence
 assert.throws(()=>relativeMargin([["a",1],["b",2]]));assert.throws(()=>relativeMargin([["a",Infinity]]));
 for(const arm of ["lexical","character","fusionConsensus"])for(const threshold of thresholds){
  assert.equal(thresholded(observation(arm,"needle",[]),threshold).accepted,null);
 }
 assert.equal(thresholded({ranked:["a"],baseAccepted:null,margin:1},1).accepted,null);
 assert.throws(()=>thresholded({ranked:["a"],baseAccepted:"a",margin:1},.3));
});
test("independent coverage/unknown/wrong support arithmetic and altered fixture refusal",()=>{
 const g=(a,p)=>grade(a,p);
 const result=evaluateCoverage([g({candidateId:"a"},{ranked:["a"],accepted:"a"}),g({candidateId:"b"},{ranked:["a","b"],accepted:"a"}),
 g(null,{ranked:["x"],accepted:"x"}),g(null,{ranked:[],accepted:null})]);
 assert.equal(result.coverage,.75);assert.equal(result.unknownRecall,.5);assert.equal(result.wrongSupport,2);assert.equal(result.wrongSupportRate,.666667);
 assert.throws(()=>runUncertainty(Buffer.concat([bytes,Buffer.from(" ")])));
});
