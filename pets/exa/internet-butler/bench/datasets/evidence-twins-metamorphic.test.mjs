import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateArm} from "./evidence-twins-differential.mjs";
import {runMetamorphic,transformations} from "./evidence-twins-metamorphic.mjs";
const bytes=readFileSync(new URL("./evidence-twins-v1.json",import.meta.url));
test("fixed source-backed cohort, repeatable report and exact invariant comparisons",()=>{
 const a=runMetamorphic(bytes);assert.deepEqual(a,runMetamorphic(bytes));assert.equal(a.rows,96);
 assert.equal(a.translationInvariantRequired,false);assert.equal(a.productionEligible,false);
 for(const result of Object.values(a.arms)){
  for(const [name,t] of Object.entries(result.metamorphic)){
   assert.equal(t.observations,96,name);assert.ok(t.transformedInputs>=0&&t.transformedInputs<=96);if(name==="candidateOrder"||name==="querySpacing")assert.equal(t.transformedInputs,96);
   assert.equal(t.rankingChanges,0,name);assert.equal(t.acceptanceChanges,0,name);
   assert.deepEqual(t.changedRows,[],name);
  }
  assert.equal(result.withdrawal.length,48);
  assert.equal(result.withdrawalSummary[0].emptyRanked,0);assert.equal(result.withdrawalSummary[0].emptyAccepted,0);
 }
});
test("withdrawn evidence errors stay visible and cannot imply sufficiency",()=>{
 const a=runMetamorphic(bytes);
 assert.deepEqual(Object.values(a.arms).map(r=>r.withdrawalSummary[0].missingFalseAccepted),[25,42,18]);
 for(const r of Object.values(a.arms)){
  const s=r.withdrawalSummary[0];
  assert.equal(s.correctThenAbstained+s.correctThenFalseAccepted,s.presentCorrectAccepted);
  assert.equal(r.translations.length,4);assert.ok(r.translations.some(t=>t.top1Agreement<t.pairs));
 }
});
test("transformations preserve source identifiers and input objects",()=>{
 const input={question:"É Å  Test",docs:[{id:"A",text:"é"},{id:"B",text:"Å"}]};
 const snap=structuredClone(input);
 for(const t of Object.values(transformations)){
  assert.deepEqual(t(input).docs.map(d=>d.id).sort(),["A","B"]);
  assert.deepEqual(input,snap);
 }
 assert.throws(()=>runMetamorphic(Buffer.concat([bytes,Buffer.from(" ")])));
});

test("nonvacuous canonical Unicode/case controls with known matching candidate",()=>{
 const input={question:"CAFÉ ÅNGSTRÖM",docs:[{id:"right",text:"Café Ångström"},{id:"wrong",text:"unrelated"}]};
 const nfd=transformations.unicodeNFD(input),lower=transformations.lowerCase(input);
 assert.notEqual(nfd.question,input.question);assert.notEqual(lower.question,input.question);
 for(const arm of ["lexical","character","fusionConsensus"]){
  const expected=evaluateArm(arm,input.question,input.docs);
  assert.equal(expected.ranked[0],"right");
  for(const t of Object.values(transformations)){const x=t(input);assert.deepEqual(evaluateArm(arm,x.question,x.docs),expected);}
 }
});
