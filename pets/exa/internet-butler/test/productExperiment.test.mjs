import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {freezeProductExperiment,reviewProductExperiment,updateProductExperimentHandoff} from "../src/research/productExperiment.mjs";
const pin=(s,n)=>createHash("sha256").update(s).digest("hex").slice(0,n);
const ids=["commit-replay","second-client","revoke"];
export async function examples(){
  const spec={schema:"butler.product-experiment/v1",
    work:{repository:"SalesSquad/Taimi-native",pr:1059,journey:"family-shopping",scope:"shared-recovery"},
    source:{researchDigest:pin("research"),planDigest:pin("fixture factory plan"),factoryRequestDigest:pin("fixture factory request"),ownerReviewDigest:pin("fixture review"),
      baselineRevision:pin("base",40),candidateRevision:pin("candidate",40)},
    control:{mode:"synthetic",environmentDigest:pin("platform"),runnerDigest:pin("runner"),maxLatencyRegressionMs:50,minImprovedScenarios:1},
    safety:{noDuplicateWrite:true,privacyPreserved:true,revocationEnforced:true},
    scenarios:ids.map(id=>({id,fixtureDigest:pin(id),critical:true}))};
  const frozen=await freezeProductExperiment(spec);
  const trial=(revision, good)=>({revision,specDigest:frozen.specDigest,environmentDigest:spec.control.environmentDigest,
    runnerDigest:spec.control.runnerDigest,executionDigest:pin(revision),
    results:spec.scenarios.map((x,i)=>({id:x.id,fixtureDigest:x.fixtureDigest,completed:good||i!==1,durationMs:600,
      interactions:good?2:3,guards:{...spec.safety},evidenceDigest:pin(revision+x.id),media:[]}))});
  return {spec,baseline:trial(spec.source.baselineRevision,false),candidate:trial(spec.source.candidateRevision,true),
    prior:{workKey:frozen.workKey,state:"absent",verifiedRevision:spec.source.baselineRevision,receiptDigest:pin("prior")}};
}
test("same frozen task, measurements and guards yield deterministic advisory, not authority",async()=>{
 const x=await examples(),r=await reviewProductExperiment(x);
 assert.equal(r.decision,"synthetic-benefit-only");assert.equal(r.improvedScenes,3);
 assert.deepEqual([r.canStart,r.canMerge,r.canRelease,r.authenticated],[false,false,false,false]);
 x.spec.scenarios.reverse(); x.candidate.results.reverse(); x.baseline.results.reverse();
 assert.deepEqual(await reviewProductExperiment(x),r);
});
test("duplicate Work is reused or joined, uncertainty never becomes novel work",async()=>{
 const x=await examples(); x.prior.state="already-implemented"; assert.equal((await reviewProductExperiment(x)).decision,"reuse-existing");
 x.prior.state="active";assert.equal((await reviewProductExperiment(x)).decision,"continue-original-work");
 x.prior={...x.prior,state:"unverified",verifiedRevision:null,receiptDigest:null};
 assert.equal((await reviewProductExperiment(x)).decision,"hold-unknown-work");
});
test("lost outcome, over-budget regressing latency, friction and guard breach override benefits",async()=>{
 const variants=[r=>r.completed=false,r=>r.durationMs=651,r=>r.interactions=4,r=>r.guards.noDuplicateWrite=false,
  r=>r.guards.privacyPreserved=false,r=>r.guards.revocationEnforced=false];
 for(const v of variants){const x=await examples();v(x.candidate.results[0]);assert.equal((await reviewProductExperiment(x)).decision,"reject-regression");}
});
test("unmatched provenance, scenario swaps, replay and private media fail closed",async()=>{
 const variants=[
 x=>x.candidate.runnerDigest=pin("runner other"),x=>x.candidate.environmentDigest=pin("env other"),
 x=>x.candidate.results[0].fixtureDigest=x.candidate.results[1].fixtureDigest,
 x=>x.candidate.results[0].id=x.candidate.results[1].id,x=>x.candidate.results.pop(),
 x=>x.prior.verifiedRevision=pin("stale",40),x=>x.candidate.executionDigest=x.baseline.executionDigest,
 x=>x.candidate.results[0].media=[{kind:"video",sha256:pin("v"),url:"https://example.com/data"}],
 x=>x.spec.source.planDigest=pin("different factory plan")];
 for(const v of variants){const x=await examples();v(x);await assert.rejects(reviewProductExperiment(x));}
 const x=await examples();x.candidate.results[0].evidenceDigest=x.baseline.results[0].evidenceDigest;
 assert.equal((await reviewProductExperiment(x)).decision,"reject-regression");
});
test("receipt digest binds media references, but never claims media was inspected",async()=>{
 const x=await examples(); const a=await reviewProductExperiment(x);
 x.candidate.results[0].media=[{kind:"video",sha256:pin("video")}];
 const b=await reviewProductExperiment(x);assert.notEqual(a.reviewDigest,b.reviewDigest);
 assert.equal(b.authenticated,false);
});
test("opt-in read-only MCP reproduces direct frozen comparison; no keys or server",async()=>{
 const x=await examples(),expect=await reviewProductExperiment(x);
 const req=(id,method,params)=>({jsonrpc:"2.0",id,method,params});
 const messages=[req(1,"initialize",{protocolVersion:"2025-03-26"}),
 {jsonrpc:"2.0",method:"notifications/initialized"},req(2,"tools/list",{}),
 req(3,"tools/call",{name:"butler_review_product_experiment",arguments:x})];
 const s=spawnSync(process.execPath,["scripts/butler-mcp.mjs","--product-experiments"],{cwd:new URL("../",import.meta.url),encoding:"utf8",
  input:messages.map(x=>JSON.stringify(x)).join("\n")+"\n",env:{PATH:process.env.PATH??""},timeout:5000});
 assert.equal(s.status,0,s.stderr);
 const [_,list,result]=s.stdout.trim().split("\n").map(x=>JSON.parse(x));
 const tool=list.result.tools.find(t=>t.name==="butler_review_product_experiment");
 assert.ok(tool.annotations.readOnlyHint&&!tool.annotations.openWorldHint);
 assert.equal(result.result.isError,false);
 assert.deepEqual(JSON.parse(result.result.content[0].text),expect);
});
test("existing Factory handoff preserves provenance and can never promote",async()=>{
 const x=await examples();
 const handoff={schema:"genome.opportunity-factory-handoff/v1",opportunity_id:"OPP-0123456789AB",
  factory_base_commit:pin("factory",40),consumer_base_commit:x.spec.source.baselineRevision,
  factory_request:{path:"fixtures/request.json",sha256:x.spec.source.factoryRequestDigest},
  product_ir:{path:null,sha256:null,state:"not_applicable"},capabilities:[],patterns:[],recipe_ids:[],gap_ids:[],
  generation:{command:"not-run",factory_commit:pin("factory",40),output_hashes:{}},
  reproduction:{command:"not-run",clean_checkout_commit:pin("factory",40),environment:"not-run",result:"not_run",output_hashes:{}},
  consumer_tests:[],independent_reviews:[],decision:{status:"candidate",recommendation:"DEFER",next_action:"original"}};
 const original=structuredClone(handoff), a=await updateProductExperimentHandoff({experiment:x,handoff});
 assert.equal(a.handoff.decision.recommendation,"DEFER");
 assert.equal(a.handoff.decision.status,"review");
 assert.deepEqual(handoff,original);
 assert.deepEqual({...a.handoff,decision:original.decision},original);
 x.candidate.results[0].guards.privacyPreserved=false;
 assert.equal((await updateProductExperimentHandoff({experiment:x,handoff})).handoff.decision.recommendation,"NO_GO");
 await assert.rejects(updateProductExperimentHandoff({experiment:x,handoff:{...handoff,factory_request:{...handoff.factory_request,sha256:pin("unrelated")}}}));
 await assert.rejects(updateProductExperimentHandoff({experiment:x,handoff:{...handoff,decision:{...handoff.decision,status:"adopted"}}}));
});
