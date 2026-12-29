import test from "node:test";
import assert from "node:assert/strict";
import { canonicalJson,sha256Hex } from "../src/lib/council.ts";
import { admitSource,createDataset } from "../../../../services/evidence-kit/src/dataset.mjs";
import { projectResearchTable } from "../relay/research-table.mjs";
async function item(taskId,text){
 const source=await admitSource(new TextEncoder().encode(text),{filename:"public-research-observation.json",mediaType:"application/json",adapter:{id:"butler.research-task",version:"1"},units:null,frame:null,rights:{kind:"unknown",attribution:"fixture only"}});
 const dataset=await createDataset(source,[{id:"claim-1",kind:"advisory_claim",locator:{sourceSha256:"1".repeat(64),quoteSha256:"2".repeat(64),highlightSha256:"3".repeat(64)},data:{text,verdict:"supported"}}]);
 return {taskId,revision:2,taskState:"completed",retention:"retained_since_creation",snapshot:{snapshotDigest:"4".repeat(64),resultDigest:source.sha256},dataset:dataset.snapshot()};
}
async function seal(items){
 const body={schema:"butler.research-collection/v1",authority:"advisory-only",humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,items};
 return {...body,collectionDigest:await sha256Hex(canonicalJson(body))};
}
const s=(taskId,start,end)=>({taskId,claimId:"claim-1",start,end});
const plan={columns:[{key:"count",type:"integer"},{key:"available",type:"boolean"},{key:"missing",type:"text"}],rows:[{key:"sample",cells:[{column:"count",selections:[s("a",6,8),s("b",6,8)]},{column:"available",selections:[s("a",9,13)]}]}]};
test("typed literal evidence table retains conflicts, unknown and evidence refs",async()=>{
 const c=await seal([await item("a","Count 12 true"),await item("b","Count 15 false")]);
 const p=await projectResearchTable(c,plan);
 assert.equal(p.rows[0].cells[0].status,"conflict");
 assert.deepEqual(p.rows[0].cells[0].choices.map(x=>x.value),[12,15]);
 assert.equal(p.rows[0].cells[1].choices[0].value,true);
 assert.equal(p.rows[0].cells[2].status,"unknown");
 assert.equal(p.trainingEligible,false);
 assert.equal(p.publicationEligible,false);
 assert.equal(p.rows[0].cells[0].choices[0].evidence[0].reference.id,"claim-1");
 const {projectionDigest,...body}=p;assert.equal(projectionDigest,await sha256Hex(canonicalJson(body)));
 const rev=structuredClone(plan);rev.rows[0].cells[0].selections.reverse();
 assert.deepEqual(await projectResearchTable(c,rev),p);
});
test("refuses tampered content, invalid type, duplicate rows and missing member",async()=>{
 const c=await seal([await item("a","Count 12 true"),await item("b","Count 15 false")]);
 for(const transform of [
  p=>p.rows[0].cells[0].selections[0].start=0,
  p=>p.rows[0].cells[0].selections[0].end=7,
  p=>p.rows[0].cells[0].selections[0].taskId="missing",
  p=>p.rows.push(structuredClone(p.rows[0])),
  p=>p.rows[0].cells[0].selections[0].end=100
 ]){const p=structuredClone(plan);transform(p);await assert.rejects(projectResearchTable(c,p));}
 const bad=structuredClone(c);bad.items[0].dataset.entities[0].data.text="changed";
 await assert.rejects(projectResearchTable(bad,plan),/collection digest mismatch/);
 const resealed=await seal(bad.items);await assert.rejects(projectResearchTable(resealed,plan));
 const wrong=structuredClone(c.items);wrong[0].snapshot.resultDigest="0".repeat(64);
 await assert.rejects(projectResearchTable(await seal(wrong),plan),/binding/);
});

test("owner-local CLI replays the same evidence projection and refuses invalid input",async()=>{
 const {spawnSync}=await import("node:child_process");
 const {fileURLToPath}=await import("node:url");
 const cli=fileURLToPath(new URL("../scripts/research-table.mjs",import.meta.url));
 const collection=await seal([await item("a","Count 12 true"),await item("b","Count 15 false")]);
 const expected=await projectResearchTable(collection,plan);
 const ok=spawnSync(process.execPath,[cli],{input:JSON.stringify({collection,plan}),encoding:"utf8"});
 assert.equal(ok.status,0,ok.stderr);assert.deepEqual(JSON.parse(ok.stdout),expected);
 const bad=spawnSync(process.execPath,[cli],{input:"{}",encoding:"utf8"});
 assert.equal(bad.status,2);assert.equal(bad.stdout,"");
});

test("multilingual excerpt offsets preserve exact Unicode scalar text and byte digests",async()=>{
 const texts=["Mö 🐟 café", "夜🌙光", "A𝄞B é"];
 let inspected=0,expectedRefused=0;const discrepancies=[];
 for(const text of texts){
  const c=await seal([await item("a",text),await item("b","Other source")]);
  for(let start=0;start<text.length;start++)for(let end=start+1;end<=text.length;end++){
   const raw=text.slice(start,end), exact=Buffer.from(raw,"utf8").toString("utf8")===raw && raw.trim().length>0;
   inspected++;if(!exact)expectedRefused++;
   const p={columns:[{key:"excerpt",type:"text"}],rows:[{key:"example",cells:[{column:"excerpt",selections:[s("a",start,end)]}]}]};
   let result;try{result=await projectResearchTable(c,p);}catch{}
   if(Boolean(result)!==exact){discrepancies.push([text,start,end,exact]);continue;}
   if(result){const choice=result.rows[0].cells[0].choices[0];assert.equal(choice.value,raw);assert.equal(choice.evidence[0].excerptSha256,await sha256Hex(raw));}
  }
 }
 console.log(JSON.stringify({inspected,expectedRefused,discrepancies:discrepancies.length}));
 assert.deepEqual(discrepancies,[]);
});
