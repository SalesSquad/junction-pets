import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {admitSource,createDataset} from "../../../../services/evidence-kit/src/dataset.mjs";
import {projectResearchTable} from "../relay/research-table.mjs";
import {projectResearchReport} from "../src/memory/researchReport.mjs";
const raw=readFileSync(new URL("./fixtures/typed-evidence-boundary-holdout-20261209.json",import.meta.url));
const cases=JSON.parse(raw).cases;
const fixtureSha="1d035d72d856790d17642b429906a295995fa6b9d044d5c7b129ba11431e4167";
async function item(taskId,text){
 const source=await admitSource(new TextEncoder().encode(text),{filename:"public-research-observation.json",mediaType:"application/json",
  adapter:{id:"butler.research-task",version:"1"},units:null,frame:null,rights:{kind:"unknown",attribution:"fixture only"}});
 const locator={url:"https://example.org/document/"+taskId,sourceSha256:"1".repeat(64),
  quoteSha256:"2".repeat(64),highlightSha256:"3".repeat(64),highlightIndex:0};
 const dataset=await createDataset(source,[{id:"claim-1",kind:"advisory_claim",locator,data:{text,verdict:"supported"}}]);
 const binding=canonicalJson({url:locator.url,quoteSha256:locator.quoteSha256,highlightSha256:locator.highlightSha256});
 return {taskId,revision:2,taskState:"completed",retention:"retained_since_creation",
  snapshot:{snapshotDigest:"4".repeat(64),resultDigest:source.sha256,observedAt:1796774400000,
   captureMode:"injected-transport-unattested",evidenceDigest:await sha256Hex(canonicalJson([binding]))},dataset:dataset.snapshot()};
}
async function collection(a,b="No selection"){
 const body={schema:"butler.research-collection/v1",authority:"advisory-only",humanReviewRequired:true,trainingEligible:false,
  publicationEligible:false,externalActionExecuted:false,items:[await item("a",a),await item("b",b)]};
 return {...body,collectionDigest:await sha256Hex(canonicalJson(body))};
}
const sel=(taskId,text,selection)=>{const start=text.indexOf(selection);assert.ok(start>=0);return {taskId,claimId:"claim-1",start,end:start+selection.length};};
const plan=(type,selections)=>({columns:[{key:"value",type}],rows:[{key:"source",cells:[{column:"value",selections}]}]});
test("pre-change fixture with source-family disjoint held labels",()=>{
 assert.equal(createHash("sha256").update(raw).digest("hex"),fixtureSha);
 const dev=new Set(cases.filter(c=>c.split==="development").map(c=>c.family));
 assert.equal(cases.filter(c=>c.split==="holdout").length,12);
 for(const c of cases.filter(c=>c.split==="holdout"))assert.equal(dev.has(c.family),false);
});
for(const split of ["development","holdout"])test(split+" typed evidence boundary oracle",async()=>{
 for(const c of cases.filter(c=>c.split===split)){
  const coll=await collection(c.text),p=plan(c.type,[sel("a",c.text,c.selection)]);
  const before=canonicalJson(coll);
  if(c.expected==="refused"){
   await assert.rejects(projectResearchTable(coll,p),/entire typed token/,c.id);
  }else{
   const result=await projectResearchTable(coll,p),cell=result.rows[0].cells[0],choice=cell.choices[0];
   assert.equal(cell.status,"captured",c.id);
   assert.deepEqual(choice.value,c.type==="integer"?Number(c.selection):c.type==="boolean"?c.selection==="true":c.selection,c.id);
   assert.equal(choice.evidence[0].excerptSha256,await sha256Hex(c.selection),c.id);
   assert.equal(result.publicationEligible,false,c.id);
  }
  assert.equal(canonicalJson(coll),before,c.id);
 }
});
test("refuse invalid fragment rather than manufacture a conflict; real conflicts and absent remain explicit",async()=>{
 const a="Count: −12 units",b="Count: 15 units",c=await collection(a,b);
 await assert.rejects(projectResearchTable(c,plan("integer",[sel("a",a,"12"),sel("b",b,"15")])),/entire typed token/);
 const x="Count: -12 units",d=await collection(x,b);
 const conflict=await projectResearchTable(d,plan("integer",[sel("a",x,"-12"),sel("b",b,"15")]));
 assert.equal(conflict.rows[0].cells[0].status,"conflict");
 assert.deepEqual(conflict.rows[0].cells[0].choices.map(c=>c.value),[-12,15]);
 const unknown=await projectResearchTable(d,plan("integer",[]));
 assert.equal(unknown.rows[0].cells[0].status,"unknown");
 assert.equal(unknown.publicationEligible,false);
});

 test("read-only report refuses fragment, preserves real conflict and unknown with citation identities",async()=>{
 const a="Count: −12 units",b="Count: 15 units",c=await collection(a,b);
 await assert.rejects(projectResearchReport(c,plan("integer",[sel("a",a,"12"),sel("b",b,"15")])),/entire typed token/);
 const x="Count: -12 units",d=await collection(x,b);
 const p=plan("integer",[sel("a",x,"-12"),sel("b",b,"15")]);
 p.rows.push({key:"missing",cells:[]});
 const report=await projectResearchReport(d,p);
 assert.equal(report.rows[0].cells[0].status,"conflict");
 assert.equal(report.rows[1].cells[0].status,"unknown");
 assert.equal(report.coverage.conflict,1);
 assert.equal(report.coverage.unknown,1);
 assert.equal(report.citations.length,2);
 assert.equal(report.publicationEligible,false);
 assert.equal(report.realWorldCompletenessEstablished,false);
});
