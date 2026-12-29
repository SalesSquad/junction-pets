import {test} from "node:test";
import assert from "node:assert/strict";
import {createPublicResearch} from "../relay/public-research.mjs";
import {createResearchTasks} from "../relay/research-tasks.mjs";
import {mkdtempSync,realpathSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {compileInvestigation,runInvestigation} from "../src/research/investigation.mjs";
const token="synthetic-wave4-research-token-0000000000";
const req={socket:{remoteAddress:"127.0.0.1",localPort:8787},headers:{authorization:"Bearer "+token}};
const input={dataScope:"public",question:"Find public museum opening hours",retrieval:"dual"};
function fixture({dualSearch=true,failSecond=false,barrier=false}={}){
 let search=0,active=0,peak=0,calls=0;let laneWaiters=[];
 // Barrier, not a sleep: both dual lanes must reach the transport before
 // either completes, so peak===2 proves concurrent launch deterministically.
 // Council checkEgress serializes its receipt checks, so a fixed delay races
 // the scheduler under parallel-suite load (peak stayed 1). A sequential
 // regression instead times out here and still fails the peak assertion.
 // Only the peak-asserting fixture enables it; other fixtures also drive
 // single-lane searches, which would wait out the barrier timeout.
 const awaitLanePair=()=>new Promise(resolve=>{laneWaiters.push(resolve);
  if(laneWaiters.length===2){const waiters=laneWaiters;laneWaiters=[];waiters.forEach(r=>r());}
  else setTimeout(()=>{laneWaiters=laneWaiters.filter(r=>r!==resolve);resolve();},2000).unref?.();});
 const research=createPublicResearch({token,dualSearch,health:{exa:true,typesafe:true,writer:false},fetchRelay:async(path,init)=>{
  calls++;const b=JSON.parse(init.body);
  if(path==="/api/exa/search"){
   const n=++search;active++;peak=Math.max(peak,active);await (barrier?awaitLanePair():new Promise(r=>setTimeout(r,5)));active--;
   if(failSecond&&n===2)return new Response("",{status:503});
   return Response.json({results:[{id:"collision",url:"https://museum.example.org/hours",title:"Hours",highlights:["The museum opens at 10 AM every weekday."]},...(b.query.includes("original authoritative")?[{id:"new",url:"https://museum.example.org/visit",title:"Visit",highlights:["The museum entrance is open every weekday."]}]:[])]});
  }
  assert.equal(path,"/api/typesafe/judge");
  const answers=Object.fromEntries(Object.entries(b.questions).map(([k,q])=>{
   if(q.type==="noul")return [k,{type:"noul",noul:k.endsWith("injection")?.01:.99}];
   if(q.type==="choice"){const choice=k==="handler"?"general_errand":"supports";return [k,{type:"choice",choice,confidence:.95,probabilities:Object.fromEntries(Object.keys(q.criteria).map(x=>[x,x===choice?1:0]))}]}
   return [k,{type:"score",score:1,confidence:.99,probabilities:{}}]
  }));
  return Response.json({answers});
 }});
 return {research,search:()=>search,peak:()=>peak,calls:()=>calls};
}
test("dual search is separately opt-in, two parallel lanes deduplicate exact captures, failure holds",async()=>{
 const off=fixture({dualSearch:false});assert.equal((await off.research.run(req,input)).status,403);assert.equal(off.calls(),0);
 const f=fixture({barrier:true}),r=await f.research.run(req,input);assert.equal(r.status,200);assert.equal(r.body.status,"research_ready");assert.equal(f.search(),2);assert.equal(f.peak(),2);
 assert.equal(r.body.retrieval.uniqueCaptures,2);assert.equal(r.body.retrieval.repeatedCaptures,1);assert.equal(r.body.retrieval.selectedCaptures,2);
 assert.equal(r.body.receipts.filter(x=>x.capability==="exa.search").length,2);
 const failed=fixture({failSecond:true}),bad=await failed.research.run(req,input);assert.equal(bad.body.status,"blocked");assert.equal(bad.body.claims.length,0);assert.equal(failed.search(),2);
});
test("real SQLite task service binds explicit dual strategy to durable request and receipt counts",async t=>{
 const dir=mkdtempSync(join(realpathSync(tmpdir()),"butler-wave4-"));const f=fixture(),db=join(dir,"tasks.sqlite");
 const task=createResearchTasks({research:f.research,path:db});t.after(()=>{try{task.close()}catch{}rmSync(dir,{recursive:true,force:true})});
 const cr=await task.run(req,{op:"create",requestKey:"synthetic-dual-0001",input,maxRuns:1,intervalMinutes:0,ttlMinutes:60});assert.equal(cr.status,201);
 const j=cr.body;assert.equal(j.spec.input.retrieval,"dual");const a=await task.run(req,{op:"advance",id:j.id,expectedRevision:j.rev});assert.equal(a.body.state,"completed",JSON.stringify(a.body.lastAttempt));assert.equal(f.search(),2);
 assert.equal((await task.run(req,{op:"verify",id:j.id})).body.observationIntegrity,"verified");
 assert.equal((await task.run(req,{op:"create",requestKey:"synthetic-dual-0001",input:{dataScope:"public",question:input.question},maxRuns:1,intervalMinutes:0,ttlMinutes:60})).status,409);
});
test("research mission through actual durable task service survives restart and does not repeat completed work",async t=>{
 const dir=mkdtempSync(join(realpathSync(tmpdir()),"butler-mission-"));const f=fixture(),path=join(dir,"tasks.sqlite");let tasks=createResearchTasks({research:f.research,path});
 t.after(()=>{try{tasks.close()}catch{}rmSync(dir,{recursive:true,force:true})});
 const call=async b=>{const r=await tasks.run(req,b);if(r.status>=400)throw Error("task denied");return r.body;};
 const manifest=compileInvestigation("Find public museum opening hours");
 let r=await runInvestigation(manifest,call);assert.equal(r.advanceAttempts,0);assert.equal(f.calls(),0);
 r=await runInvestigation(manifest,call,{advanceBudget:2});assert.equal(r.advanceAttempts,2);assert.equal(r.coverage.complete,false);const ids=r.facets.map(x=>x.taskId);
 tasks.close();tasks=createResearchTasks({research:f.research,path});
 r=await runInvestigation(manifest,call,{advanceBudget:2});assert.equal(r.reviewStatus,"facet_evidence_ready",JSON.stringify(r.facets));assert.deepEqual(r.facets.map(x=>x.taskId),ids);assert.equal(r.selectedSources.length,1);assert.equal(f.search(),4);
 const before=f.calls();r=await runInvestigation(manifest,call,{advanceBudget:4});assert.equal(r.advanceAttempts,0);assert.equal(f.calls(),before);
});
