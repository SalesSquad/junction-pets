import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { compileCases,summarize,diagnosticPrediction } from "./evidence_shift_shadow_core.mjs";
import { replay } from "./eval_evidence_shift_shadow.mjs";
const bytes=readFileSync(new URL("./datasets/evidence-shift-v1.json",import.meta.url));
const data=JSON.parse(bytes.toString("utf8"));
const pin="a".repeat(64);
const hash=createHash("sha256").update(bytes).digest("hex");
const fixture=(label="supported")=>{
 const p={supported:.05,refuted:.05,conflict:.05,unknown:.05};p[label]=.85;
 return {productionEligible:false,advisoryOnly:true,answers:[{name:"verdict",kind:"choice",refused:true}],reports:[{modelSha256:pin,diagnostics:[{name:"verdict",kind:"choice",probabilities:{supported:p.supported,refuted:p.refuted,conflict:p.conflict},unknownProbability:p.unknown,confidence:.85,choice:label==="unknown"?null:label,wouldAbstain:label==="unknown"}]}]};
};
test("real corpus split counts and independent exact-scalar oracle",()=>{
 for(const [split,n,pairs] of [["train",125,25],["dev",30,6],["test",70,14]]){
  const cases=compileCases(data,split);assert.equal(cases.length,n);
  const predictions=cases.map(c=>{
   const target=data.pairs.find(p=>p.id===c.pair).assertedValue;
   const source=JSON.parse(c.source),v=source.observedValues;
   assert.deepEqual(Object.keys(source),["selector","observedValues"]);
   const same=v.filter(x=>typeof x===typeof target&&x===target).length;
   const label=!v.length?"unknown":same===v.length?"supported":same===0?"refuted":"conflict";
   assert.equal(label,c.gold);return {id:c.id,label,abstain:label==="unknown"};
  });
  const result=summarize(cases,predictions);
  assert.equal(result.correct,n);assert.equal(result.pairAllCorrect,pairs);assert.equal(result.productionEligible,false);
 }
});
test("reject malformed diagnostic and preserve unknown",()=>{
 const c=compileCases(data,"test")[0];
 assert.equal(diagnosticPrediction(c,fixture(),pin).label,"supported");
 assert.equal(diagnosticPrediction(c,fixture("unknown"),pin).label,"unknown");
 for(const mutation of [
  r=>r.productionEligible=true,r=>r.answers[0].refused=false,r=>r.reports[0].modelSha256="b".repeat(64),
  r=>r.reports[0].diagnostics[0].choice="refuted",r=>r.reports[0].diagnostics[0].confidence=.99,
  r=>r.reports[0].diagnostics[0].unknownProbability=.2,r=>delete r.reports[0].diagnostics[0].confidence,r=>r.reports[0]=null,r=>r.answers[0]=null
 ]){const r=fixture();mutation(r);assert.equal(diagnosticPrediction(c,r,pin).label,"error");}
});
test("existing validator and injected shadow client, aggregate only",async()=>{
 let calls=0;
 const client={async shadow(source,questions){calls++;assert.deepEqual(Object.keys(JSON.parse(source)),["selector","observedValues"]);assert.equal(questions.length,1);assert.equal(questions[0].name,"verdict");return fixture();}};
 const result=await replay({bytes,datasetSha256:hash,modelSha256:pin,split:"dev",client});
 assert.equal(calls,30);assert.equal(result.cases,30);assert.equal(result.productionEligible,false);assert.equal(result.activation,false);
 const expected=compileCases(data,"dev").filter(c=>["unknown","conflict"].includes(c.gold)).length;
 assert.equal(result.knownFalseAccepts,expected);assert.equal(result.rawKnownErrorsOnUnknownConflict,expected);
 await assert.rejects(replay({bytes,datasetSha256:"b".repeat(64),modelSha256:pin,split:"dev",client}));
 await assert.rejects(replay({bytes,datasetSha256:hash,modelSha256:pin,split:"train",client}));
 assert.equal(calls,30);
});
