import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluateArm,grade,summarize,run} from "./evidence-twins-differential.mjs";
const bytes=readFileSync(new URL("./evidence-twins-v1.json",import.meta.url));
test("exact fixture, repeat stable metrics, legacy lexical counts and no-fit",()=>{
 const a=run(bytes,{rounds:2}),b=run(bytes,{rounds:2});
 const {latency:la,...rest}=a,{latency:lb,...other}=b;
 assert.deepEqual(rest,other);assert.equal(a.perCase.length,96);assert.equal(new Set(a.perCase.map(x=>x.id)).size,96);assert.equal(a.trainingEligible,false);assert.equal(a.productionEligible,false);
 assert.deepEqual(a.results.lexical.slice(1).map(x=>[x.hit1,x.falseAcceptance]),[[10,11],[3,3],[11,10],[2,1]]);
 for(const arm of Object.keys(a.results)){
  assert.equal(a.results[arm][0].rows,96);assert.equal(la[arm].observations,192);
  assert.ok(la[arm].p95Ms>=la[arm].p50Ms&&la[arm].p50Ms>=0);
  for(const c of a.results[arm])assert.equal(c.accepted,c.correctAcceptance+c.wrongAcceptance+c.falseAcceptance);
 }
 for(const rs of Object.values(a.pairwise))assert.equal(rs[0].wins+rs[0].ties+rs[0].losses,96);
});
test("reference answer not visible to arms; stable identity tie, no empty acceptance",()=>{
 const docs=[{id:"b",text:"abc def"},{id:"a",text:"abc def"}];
 for(const arm of ["lexical","character","fusionConsensus"]){
  assert.deepEqual(evaluateArm(arm,"abc",docs),evaluateArm(arm,"abc",docs.slice().reverse()));
  assert.equal(evaluateArm(arm,"",docs).accepted,null);
  assert.equal(evaluateArm(arm,"zzz",docs).accepted,null);
 }
 assert.throws(()=>evaluateArm("unknown","abc",docs));
});
test("independent hand oracle distinguishes false acceptance and wrong candidate",()=>{
 const observed=[grade({candidateId:"a"},{ranked:["a","b"],accepted:"a"}),grade({candidateId:"a"},{ranked:["b","a"],accepted:"b"}),
 grade(null,{ranked:["a"],accepted:"a"}),grade(null,{ranked:[],accepted:null})];
 const s=summarize(observed);
 assert.equal(s.hit1,1);assert.equal(s.hit2,2);assert.equal(s.correctAcceptance,1);assert.equal(s.wrongAcceptance,1);assert.equal(s.falseAcceptance,1);
 assert.equal(s.coverage,.75);assert.equal(s.overallAccuracy,.5);assert.equal(s.positiveRecall,.5);assert.equal(s.falseAcceptanceRate,.5);
 assert.equal(s.acceptedPrecision,.333333);
});
test("digest rejects mutated fixture and invalid timing runs",()=>{
 const mutated=Buffer.concat([bytes,Buffer.from(" ")]);
 assert.throws(()=>run(mutated));assert.throws(()=>run(bytes,{rounds:0}));
});
