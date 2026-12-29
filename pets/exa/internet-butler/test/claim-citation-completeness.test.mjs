import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {admitSource,createDataset} from "../../../../services/evidence-kit/src/dataset.mjs";
import {projectResearchReport} from "../src/memory/researchReport.mjs";

const raw=readFileSync(new URL("./fixtures/claim-citation-holdout-20261209.json",import.meta.url));
const fixtureSha="678cfe5e7198609ff822e3a495279137a636c77936e361e69f1974bd664d1db5";
const cases=JSON.parse(raw).cases;
const hash=x=>createHash("sha256").update(x,"utf8").digest("hex");
const taskId=i=>"source-"+i;

// These documents are fictional source excerpts, not evidence of external
// publisher retrieval. Build the normal dataset/collection contracts with
// independently computed byte hashes: no fabricated fixed digest placeholders.
async function member(c,i){
 const text=c.sources[i], bytes=Buffer.from(text,"utf8");
 const source=await admitSource(bytes,{filename:c.family+"-"+i+".txt",mediaType:"text/plain",
  adapter:{id:"butler.research-task",version:"1"},units:null,frame:null,
  rights:{kind:"unknown",attribution:"authored fictional evaluation excerpt"}},{expectedSha256:hash(bytes)});
 const locator={url:"https://example.org/"+c.family+"/"+i,sourceSha256:hash(bytes),
  quoteSha256:hash(bytes),highlightSha256:hash(bytes),highlightIndex:0};
 const dataset=await createDataset(source,[{id:"claim-1",kind:"advisory_claim",locator,data:{text,verdict:"supported"}}]);
 const binding=canonicalJson({url:locator.url,quoteSha256:locator.quoteSha256,highlightSha256:locator.highlightSha256});
 return {taskId:taskId(i),revision:1,taskState:"completed",retention:"retained_since_creation",
  snapshot:{snapshotDigest:hash(c.id+":"+i),resultDigest:source.sha256,observedAt:1796774400000,
   captureMode:"injected-transport-unattested",evidenceDigest:await sha256Hex(canonicalJson([binding]))},
  dataset:dataset.snapshot()};
}
async function capture(c){
 const items=await Promise.all(c.sources.map((_,i)=>member(c,i)));
 const body={schema:"butler.research-collection/v1",authority:"advisory-only",humanReviewRequired:true,
  trainingEligible:false,publicationEligible:false,externalActionExecuted:false,items};
 return {...body,collectionDigest:await sha256Hex(canonicalJson(body))};
}
const selection=(c,i)=>{const value=c.tokens[i];assert.ok(value!==null);const start=c.sources[i].indexOf(value);
 assert.ok(start>=0);return {taskId:taskId(i),claimId:"claim-1",start,end:start+value.length};};
const plan=(c,indices)=>({columns:[{key:"literal",type:"text"}],rows:[{key:c.id,cells:[
 {column:"literal",selections:indices.map(i=>selection(c,i))}]}]});

// This fixture-only oracle knows the human-authored support and contradiction
// labels. No semantic model or automatic entailment is implied. If retained
// contradictory evidence is omitted, the full-collection status is unknown.
function assess(c,indices){
 const selected=new Set(indices);
 const entails=set=>c.support.some(group=>group.every(i=>set.has(i)));
 const supports=entails(selected), contradiction=c.contradict.some(i=>selected.has(i));
 let state="unknown";
 if(supports&&contradiction)state="conflict";
 else if(supports&&c.contradict.every(i=>selected.has(i)))state="supported";
 else if(contradiction&&c.support.length===0)state="refuted";
 const useful=[...selected].filter(i=>{
  if(c.contradict.includes(i))return true;
  if(!supports)return false;
  if(entails(new Set([i])))return true;
  const minus=new Set(selected);minus.delete(i);return !entails(minus);
 });
 return {state,useful:useful.length,total:selected.size};
}
async function observed(c,indices){
 const collection=await capture(c),before=canonicalJson(collection);
 const report=await projectResearchReport(collection,plan(c,indices));
 const cell=report.rows[0].cells[0];
 const byDigest=new Map(report.citations.map(x=>[x.citationDigest,x]));
 const resolved=[];
 for(const choice of cell.choices)for(const pointer of choice.evidence){
  const cite=byDigest.get(pointer.citationDigest);assert.ok(cite,c.id);
  const i=Number(cite.taskId.slice("source-".length));
  const text=c.sources[i], exact=text.slice(pointer.start,pointer.end);
  assert.equal(cite.url,"https://example.org/"+c.family+"/"+i,c.id);
  assert.equal(cite.sourceSha256,hash(text),c.id);
  assert.equal(cite.quoteSha256,hash(text),c.id);
  assert.equal(cite.highlightSha256,hash(text),c.id);
  assert.equal(pointer.excerptSha256,hash(exact),c.id);
  assert.equal(String(choice.value),exact,c.id);
  resolved.push(i);
 }
 assert.deepEqual([...new Set(resolved)].sort(),[...new Set(indices)].sort(),c.id);
 assert.equal(report.coverage.selectedDistinctClaims,new Set(indices).size,c.id);
 assert.equal(report.coverage.unselectedClaims,c.sources.length-new Set(indices).size,c.id);
 assert.equal(report.authority,"advisory-only");assert.equal(report.realWorldCompletenessEstablished,false);
 assert.equal(report.publicationEligible,false);assert.equal(report.externalActionExecuted,false);
 assert.equal(canonicalJson(collection),before,c.id);
 return {literal:cell.status,indices:resolved};
}
test("frozen labels and source families are separate",()=>{
 assert.equal(hash(raw),fixtureSha);
 const dev=new Set(cases.filter(c=>c.split==="development").map(c=>c.family));
 assert.equal(cases.filter(c=>c.split==="holdout").length,12);
 for(const c of cases.filter(c=>c.split==="holdout"))assert.equal(dev.has(c.family),false);
});
for(const split of ["development","holdout"])test(split+" exact report evidence versus authored claim oracle",async()=>{
 const results=[];
 for(const c of cases.filter(c=>c.split===split)){
  const captured=await observed(c,c.selected);
  assert.equal(captured.literal,c.literal,c.id);
  const gold=assess(c,captured.indices);
  assert.equal(gold.state,c.expected,c.id);
  const naive={captured:"supported",conflict:"conflict",unknown:"unknown"}[captured.literal];
  results.push({id:c.id,literal:captured.literal,claim:gold.state,naive,useful:gold.useful,citations:gold.total});
 }
 console.log(split+" "+JSON.stringify({results,naiveMatches:results.filter(r=>r.naive===r.claim).length,
  naiveFalseSupport:results.filter(r=>r.naive==="supported"&&r.claim!=="supported").length,
  useful:results.reduce((s,r)=>s+r.useful,0),citations:results.reduce((s,r)=>s+r.citations,0)}));
 if(split==="holdout"){
  assert.equal(results.filter(r=>r.naive===r.claim).length,7);
  assert.equal(results.filter(r=>r.naive==="supported"&&r.claim!=="supported").length,5);
 }
});
test("joint support withdrawal, contradictory omission and redundant citation controls",async()=>{
 for(const id of ["h3","h5","h10"]){
  const c=cases.find(c=>c.id===id);
  const both=assess(c,(await observed(c,[0,1])).indices);
  const left=assess(c,(await observed(c,[0])).indices);
  const right=assess(c,(await observed(c,[1])).indices);
  if(id==="h3"){assert.equal(both.state,"supported");assert.equal(both.useful,2);assert.equal(left.state,"unknown");assert.equal(right.state,"unknown");}
  if(id==="h5"){assert.equal(both.state,"conflict");assert.equal(left.state,"unknown");assert.equal(right.state,"unknown");}
  if(id==="h10"){assert.equal(both.state,"supported");assert.equal(left.state,"supported");assert.equal(right.state,"supported");}
 }
});
