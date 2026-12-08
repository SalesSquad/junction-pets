import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {admitSource,createDataset} from "../../../../services/evidence-kit/src/dataset.mjs";
import {canonicalJson} from "../src/lib/council.ts";
import {withdrawResearchEvidence} from "../src/research/evidenceWithdrawal.mjs";

const digest=x=>createHash("sha256").update(x).digest("hex");
const hash=x=>digest(canonicalJson(x));
const values={a:["Count 12 true","Cafe"],b:["Count 12 true","Rain"],c:["Count 15 false","Cafe"],d:["Count 99 false","Unselected"]};
async function fixture(){
 const items=[],refs={};
 for(const [taskId,texts] of Object.entries(values)){
  const source=await admitSource(new TextEncoder().encode(JSON.stringify(texts)),{filename:"captured.json",mediaType:"application/json",adapter:{id:"butler.research-task",version:"1"},units:null,frame:null,rights:{kind:"unknown",attribution:"synthetic fixture"}});
  const entities=texts.map((text,i)=>({id:"claim-"+i,kind:"advisory_claim",locator:{url:"https://fixture.example.org/"+taskId+"/"+i,sourceSha256:digest(taskId+"source"),quoteSha256:digest(text),highlightSha256:digest(text+"highlight"),highlightIndex:i},data:{text,verdict:"supported"}}));
  const dataset=await createDataset(source,entities);
  const bindings=entities.map(({locator:c})=>canonicalJson({url:c.url,quoteSha256:c.quoteSha256,highlightSha256:c.highlightSha256})).sort();
  const snapshot={snapshotDigest:digest(taskId+"snapshot"),resultDigest:source.sha256,evidenceDigest:hash(bindings),observedAt:100,captureMode:"injected-transport-unattested"};
  items.push({taskId,revision:2,taskState:"completed",retention:"retained_since_creation",snapshot,dataset:dataset.snapshot()});
  // Independent source-binding identity calculation from original fixture records.
  for(const {id,locator} of entities){
   refs[taskId+id]=hash({taskId,snapshotDigest:snapshot.snapshotDigest,reference:dataset.ref(id),...locator});
  }
 }
 return {collection:seal(items),refs};
}
function seal(items){
 const body={schema:"butler.research-collection/v1",authority:"advisory-only",humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,items};
 return {...body,collectionDigest:hash(body)};
}
const pick=(taskId,claimId,start,end)=>({taskId,claimId,start,end});
const count=t=>pick(t,"claim-0",6,8);
const flag=t=>pick(t,"claim-0",9,values[t][0].length);
const label=t=>pick(t,"claim-1",0,values[t][1].length);
const cell=(column,selections)=>({column,selections});
const plan={columns:[{key:"count",type:"integer"},{key:"flag",type:"boolean"},{key:"name",type:"text"},{key:"missing",type:"integer"}],
 rows:[{key:"combined",cells:[cell("count",[count("a"),count("b"),count("c"),count("a")]),cell("flag",[flag("a"),flag("b"),flag("c")]),cell("name",[label("a"),label("c")])]},
  {key:"single",cells:[cell("count",[count("a")]),cell("flag",[flag("c")]),cell("name",[label("b")])]}]};
const fields=result=>Object.fromEntries(result.rows.flatMap(r=>r.fields.map(f=>[r.rowKey+"."+f.column,f])));
const summary=f=>[f.effect,f.before.status,f.after.status,f.evidenceRemoved,f.valuesRemoved,f.after.choices.map(x=>x.value)];
test("exact cited claim withdrawal reduces support without changing sibling claim, preserves conflict and unknown",async()=>{
 const {collection,refs}=await fixture(),original=structuredClone({collection,plan});
 const w=await withdrawResearchEvidence(collection,plan,{citationDigests:[refs["aclaim-0"]],taskIds:[]});
 const f=fields(w);
 assert.deepEqual(w.counts,{unchanged:5,evidence_reduced:2,conflict_narrowed:0,became_unknown:1});
 assert.deepEqual(summary(f["combined.count"]),["evidence_reduced","conflict","conflict",1,0,[12,15]]);
 assert.deepEqual(summary(f["combined.flag"]),["evidence_reduced","conflict","conflict",1,0,[false,true]]);
 assert.deepEqual(summary(f["single.count"]),["became_unknown","captured","unknown",1,1,[]]);
 assert.deepEqual(summary(f["combined.name"]),["unchanged","captured","captured",0,0,["Cafe"]]);
 assert.equal(w.removedEvidenceCount,3);assert.equal(w.removedValueCount,1);
 assert.deepEqual(w.removedCitationDigests,[refs["aclaim-0"]]);
 assert.equal(w.afterCitations.some(c=>c.citationDigest===refs["aclaim-1"]),true);
 assert.equal(w.afterCitations.some(c=>c.citationDigest===refs["aclaim-0"]),false);
 assert.equal(w.afterCoverage.availableClaims,8);assert.equal(w.afterCoverage.selectedDistinctClaims,5);
 assert.equal(w.collectionDigest,collection.collectionDigest);
 assert.deepEqual({collection,plan},original);
 for(const name of ["realWorldChangeEstablished","causalityEstablished","actualSourceRetractionEstablished","trainingEligible","publicationEligible","externalActionExecuted"])assert.equal(w[name],false);
 assert.equal(w.rights,"unknown");assert.equal(w.humanReviewRequired,true);
 const {withdrawalDigest,...body}=w;assert.equal(withdrawalDigest,hash(body));
});
test("task family withdrawal narrows conflict only in captured projection; overlap and order are deterministic",async()=>{
 const {collection,refs}=await fixture();
 const w=await withdrawResearchEvidence(collection,plan,{taskIds:["c"],citationDigests:[refs["cclaim-0"]]});
 const f=fields(w);
 assert.deepEqual(w.counts,{unchanged:4,evidence_reduced:1,conflict_narrowed:2,became_unknown:1});
 assert.deepEqual(summary(f["combined.count"]),["conflict_narrowed","conflict","captured",1,1,[12]]);
 assert.deepEqual(summary(f["combined.flag"]),["conflict_narrowed","conflict","captured",1,1,[true]]);
 assert.deepEqual(summary(f["combined.name"]),["evidence_reduced","captured","captured",1,0,["Cafe"]]);
 assert.deepEqual(summary(f["single.flag"]),["became_unknown","captured","unknown",1,1,[]]);
 assert.equal(w.removedEvidenceCount,4);assert.equal(w.removedValueCount,3);
 assert.deepEqual(w.removedCitationDigests,[refs["cclaim-0"],refs["cclaim-1"]].sort());
 const a=await withdrawResearchEvidence(collection,plan,{taskIds:["c","a"],citationDigests:[refs["cclaim-0"],refs["bclaim-1"]]});
 const b=await withdrawResearchEvidence(collection,plan,{taskIds:["a","c"],citationDigests:[refs["bclaim-1"],refs["cclaim-0"]]});
 assert.deepEqual(a,b);
});
test("all selected evidence can become unknown; known unselected family is explicit no-effect",async()=>{
 const {collection}=await fixture();
 const all=await withdrawResearchEvidence(collection,plan,{citationDigests:[],taskIds:["a","b","c"]});
 assert.deepEqual(all.counts,{unchanged:2,evidence_reduced:0,conflict_narrowed:0,became_unknown:6});
 assert.equal(all.afterCoverage.unknown,8);assert.equal(all.afterCoverage.availableClaims,8);
 assert.equal(all.afterCoverage.selectedDistinctClaims,0);assert.equal(all.afterCitations.length,0);
 assert.equal(all.removedEvidenceCount,11);assert.equal(all.removedValueCount,8);
 const none=await withdrawResearchEvidence(collection,plan,{citationDigests:[],taskIds:["d"]});
 assert.deepEqual(none.counts,{unchanged:8,evidence_reduced:0,conflict_narrowed:0,became_unknown:0});
 assert.equal(none.beforeReportDigest,none.afterReportDigest);assert.equal(none.removedCitationDigests.length,0);
 assert.deepEqual(none.requested.taskIds,["d"]);
});
test("unknown/unselected/stale citations, malformed selectors and corrupted inputs fail before filtering",async()=>{
 const {collection,refs}=await fixture();
 for(const selector of [
  {},{citationDigests:[],taskIds:[]},{citationDigests:[],taskIds:["missing"]},
  {citationDigests:[refs["dclaim-0"]],taskIds:[]},{citationDigests:["x"],taskIds:[]},
  {citationDigests:[refs["aclaim-0"],refs["aclaim-0"]],taskIds:[]},{citationDigests:[],taskIds:["a","a"]},
  {citationDigests:[],taskIds:["a"],publish:true},{citationDigests:[],taskIds:"a"}
 ])await assert.rejects(withdrawResearchEvidence(collection,plan,selector));
 const changed=structuredClone(collection.items);changed[0].snapshot.snapshotDigest=digest("new captured snapshot");
 await assert.rejects(withdrawResearchEvidence(seal(changed),plan,{citationDigests:[refs["aclaim-0"]],taskIds:[]}),/unknown captured/);
 const damaged=structuredClone(collection.items);damaged[0].snapshot.evidenceDigest="0".repeat(64);
 await assert.rejects(withdrawResearchEvidence(seal(damaged),plan,{citationDigests:[],taskIds:["a"]}));
 const invalid=structuredClone(plan);invalid.rows[0].cells[0].selections[0].end=7;
 await assert.rejects(withdrawResearchEvidence(collection,invalid,{citationDigests:[],taskIds:["a"]}));
});

test("frozen independent field oracle matches every nonempty subset of six selected source references",async()=>{
 const {collection,refs}=await fixture();
 const ids=["aclaim-0","bclaim-0","cclaim-0","aclaim-1","cclaim-1","bclaim-1"];
 // Independent fixture table: one row per distinct evidence binding, no report-projector calls.
 const oracle={
  "combined.count":[["aclaim-0",12],["bclaim-0",12],["cclaim-0",15]],
  "combined.flag":[["aclaim-0",true],["bclaim-0",true],["cclaim-0",false]],
  "combined.name":[["aclaim-1","Cafe"],["cclaim-1","Cafe"]],
  "combined.missing":[],
  "single.count":[["aclaim-0",12]],"single.flag":[["cclaim-0",false]],"single.name":[["bclaim-1","Rain"]],
  "single.missing":[]
 };
 const distinct=es=>[...new Set(es.map(([,v])=>v))].sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1);
 let inspected=0;
 for(let bits=1;bits<2**ids.length;bits++){
  const removed=new Set(ids.filter((_,i)=>bits&(1<<i)));
  const w=await withdrawResearchEvidence(collection,plan,{citationDigests:[...removed].map(id=>refs[id]),taskIds:[]});
  const actual=fields(w);
  for(const [key,original] of Object.entries(oracle)){
   const surviving=original.filter(([id])=>!removed.has(id)),a=distinct(original),b=distinct(surviving);
   const evidenceRemoved=original.length-surviving.length,valuesRemoved=a.length-b.length;
   const status=vs=>vs.length===0?"unknown":vs.length===1?"captured":"conflict";
   const effect=evidenceRemoved===0?"unchanged":b.length===0?"became_unknown":valuesRemoved>0?"conflict_narrowed":"evidence_reduced";
   assert.deepEqual(summary(actual[key]),[effect,status(a),status(b),evidenceRemoved,valuesRemoved,b]);
   inspected++;
  }
 }
 assert.equal(inspected,504);
});
