import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, realpathSync, chmodSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createResearchTasks } from "../relay/research-tasks.mjs";
import { createPublicResearch } from "../relay/public-research.mjs";
import { restoreDataset } from "../../../../services/evidence-kit/src/dataset.mjs";

const token="synthetic-tasks-test-token-000000000000";
const req={socket:{remoteAddress:"127.0.0.1",localPort:8787},headers:{authorization:"Bearer "+token}};
const input={dataScope:"public",question:"Find the public opening hours for a museum"};
const spec=(overrides={})=>({op:"create",requestKey:"synthetic-request-001",input,maxRuns:3,intervalMinutes:60,ttlMinutes:360,...overrides});
const op=(name,j,more={})=>({op:name,id:j.id,expectedRevision:j.rev,...more});
function fixture(){
 let value="The museum opens at 10 AM every weekday.", mode="ok",calls=0, release=null;
 const transport=async(path,init)=>{
  calls++;const b=JSON.parse(init.body);
  if(release){const hold=release;release=null;await hold;}
  if(mode==="unavailable")return new Response("",{status:503});
  if(path==="/api/exa/search")return Response.json({results:[{id:"museum",url:"https://museum.example.org/hours",title:"Museum hours",highlights:[value]}]});
  assert.equal(path,"/api/typesafe/judge");
  const answers={};
  for(const [k,q] of Object.entries(b.questions)){
   if(q.type==="noul")answers[k]={type:"noul",noul:k.endsWith("injection")?(mode==="hostile"?.99:.02):.95};
   else if(q.type==="choice"){
    const selected=k==="handler"?"general_errand":mode==="contradict"?"contradicts":"supports";
    const keys=Object.keys(q.criteria);
    answers[k]={type:"choice",choice:selected,confidence:.96,probabilities:Object.fromEntries(keys.map(x=>[x,x===selected?.96:.04/(keys.length-1)]))};
   }else answers[k]={type:"score",score:1,confidence:.9,probabilities:{}};
  }
  return Response.json({answers});
 };
 const research=createPublicResearch({token,health:{exa:true,typesafe:true,writer:false},fetchRelay:transport});
 return {research,transport,setText:t=>{value=t;},setMode:m=>{mode=m;},hold:p=>{release=p;},calls:()=>calls};
}
function env(t,opts={}){
 const dir=mkdtempSync(join(realpathSync(tmpdir()),"butler-task-"));
 const path=join(dir,"tasks.sqlite");let now=Date.parse("2026-12-03T08:00:00Z");
 const f=fixture(),instances=[];
 function open(research=f.research){
  const task=createResearchTasks({research,path,clock:()=>now,leaseMs:1000,...opts});instances.push(task);return task;
 }
 const task=open();
 t.after(()=>{for(const x of instances)try{x.close()}catch{}rmSync(dir,{recursive:true,force:true});});
 return {task,path,dir,f,open,tick:n=>{now+=n;},now:()=>now};
}
const create=async(task,overrides)=>{const r=await task.run(req,spec(overrides));assert.equal(r.status,201,JSON.stringify(r));return r.body;};
const advance=async(task,j)=>{const r=await task.run(req,op("advance",j));assert.equal(r.status,200,JSON.stringify(r));return r.body;};
test("disabled default and authentication/input rejection produce no job or provider call",async t=>{
 const {task,f}=env(t);
 assert.equal(createResearchTasks({research:f.research}).admit(req).status,503);
 assert.equal((await task.run({...req,headers:{authorization:"Bearer wrong"}},spec())).status,401);
 for(const b of [spec({input:{...input,document:"private"}}),spec({input:{dataScope:"private",question:input.question}}),spec({input:{...input,question:"Contact me at private@example.com"}}),spec({intervalMinutes:1}),spec({maxRuns:31}),spec({input:{...input,action:"send"}})])
  assert.equal((await task.run(req,b)).status,400);
 assert.equal(f.calls(),0);
});
test("idempotent creation and schedule; evidence-change observations survive close and reopen",async t=>{
 const {task,open,f,tick}=env(t);let j=await create(task);
 assert.equal((await task.run(req,spec())).body.id,j.id);
 assert.equal((await task.run(req,spec({ttlMinutes:500}))).status,409);
 assert.equal((await task.run(req,{op:"due",limit:10})).body.jobs.length,1);
 j=await advance(task,j);assert.equal(j.state,"waiting",JSON.stringify(j.lastAttempt));
 assert.equal(j.observation.change,"initial");assert.equal(j.observation.body.externalActionExecuted,false);
 assert.equal((await task.run(req,{op:"verify",id:j.id})).body.observationIntegrity,"verified");
 assert.equal((await task.run(req,op("advance",j))).status,409);
 let feedback=await task.run(req,op("feedback",j,{observationDigest:j.observation.evidenceDigest,label:"useful"}));
 assert.equal(feedback.status,200);j=feedback.body;assert.equal(j.feedbackHistory.length,1);
 task.close();const resumed=open();const saved=(await resumed.run(req,{op:"get",id:j.id})).body;assert.deepEqual(saved,j);
 tick(60*60000);j=await advance(resumed,saved);
 assert.equal(j.observation.change,"unchanged");assert.equal(j.feedbackHistory.length,1);
 tick(60*60000);f.setText("The museum opens at 11 AM every weekday.");
 j=await advance(resumed,j);assert.equal(j.state,"completed");assert.equal(j.observation.change,"evidence_changed");
 assert.equal(j.observation.added,1);assert.equal(j.observation.removed,1);
 assert.equal((await resumed.run(req,{op:"due",limit:10})).body.jobs.length,0);
 assert.equal((await resumed.run(req,op("advance",j))).status,409);
});
test("concurrent processes reserve the attempt before egress; stale revisions and replay are refused",async t=>{
 const {task,open,f}=env(t);let j=await create(task),other=open();
 let release;const hold=new Promise(r=>{release=r});f.hold(hold);
 const first=task.run(req,op("advance",j));
 while(f.calls()===0)await new Promise(r=>setImmediate(r));
 const running=(await other.run(req,{op:"get",id:j.id})).body;
 assert.equal(running.state,"running");assert.equal(running.attempts,1);
 assert.equal((await other.run(req,op("advance",j))).status,409);
 assert.equal((await other.run(req,op("cancel",running))).status,409);
 const second=await create(other,{requestKey:"synthetic-request-002"});
 assert.equal((await other.run(req,op("advance",second))).status,429);
 release();const done=(await first).body;assert.equal(done.state,"waiting");
});
test("crashed attempts require explicit bounded resume; late result cannot overwrite resumed state",async t=>{
 const {task,open,f,tick}=env(t);const j=await create(task);
 let release;const hold=new Promise(r=>{release=r});f.hold(hold);
 const first=task.run(req,op("advance",j));
 while(!f.calls())await new Promise(r=>setImmediate(r));
 tick(2000);const otherFixture=fixture(),other=open(otherFixture.research);
 const running=(await other.run(req,{op:"get",id:j.id})).body;assert.equal(running.recoverable,true);
 assert.equal((await other.run(req,op("advance",running))).status,409);
 const resumed=await other.run(req,op("resume",running));
 assert.equal(resumed.status,200);assert.equal(resumed.body.attempts,2);assert.equal(resumed.body.state,"waiting");
 release();assert.equal((await first).status,409);
 const final=(await other.run(req,{op:"get",id:j.id})).body;assert.equal(final.rev,resumed.body.rev);
});
test("partial/injected evidence cannot overwrite the previous verified observation",async t=>{
 const {task,f,tick}=env(t);let j=await advance(task,await create(task));
 const digest=j.observation.resultDigest;tick(60*60000);f.setMode("hostile");
 j=await advance(task,j);assert.equal(j.state,"review_required");assert.equal(j.observation.resultDigest,digest);
 const heldExport=await task.run(req,op("export",j,{observationDigest:j.observation.evidenceDigest}));assert.equal(heldExport.status,200);assert.equal(heldExport.body.observationalStatus,"historical_review_required");
 assert.equal((await task.run(req,op("advance",j))).status,409);
 f.setMode("ok");const next=await task.run(req,op("resume",j));assert.equal(next.body.state,"completed");assert.equal(next.body.observation.change,"unchanged");
});
test("failed upstream and expiration never auto-retry; explicit cancel is durable",async t=>{
 const {task,f,tick,open}=env(t);let j=await create(task);f.setMode("unavailable");
 j=await advance(task,j);assert.equal(j.state,"review_required");
 const calls=f.calls();assert.equal((await task.run(req,{op:"due",limit:10})).body.jobs.length,0);
 assert.equal((await task.run(req,op("advance",j))).status,409);assert.equal(f.calls(),calls);
 const cancelled=await task.run(req,op("cancel",j));assert.equal(cancelled.body.state,"cancelled");
 task.close();const other=open();assert.equal((await other.run(req,{op:"get",id:j.id})).body.state,"cancelled");
 let late=await create(other,{requestKey:"synthetic-request-003",maxRuns:1,intervalMinutes:0,ttlMinutes:1});
 tick(60001);late=await advance(other,late);assert.equal(late.state,"expired");assert.equal(f.calls(),calls);
});
test("uncertain completion and digest tampering fail closed",async t=>{
 const {task,path,f}=env(t);let j=await advance(task,await create(task));assert.equal(j.state,"waiting");
 const db=new DatabaseSync(path);const changed=structuredClone(j);delete changed.schema;delete changed.authority;delete changed.externalActionExecuted;delete changed.recoverable;delete changed.expired;
 changed.observation.body.claims[0].quote="changed quote";
 db.prepare("UPDATE research_jobs SET data=? WHERE id=?").run(JSON.stringify(changed),j.id);db.close();
 assert.equal((await task.run(req,{op:"verify",id:j.id})).status,409);
 assert.equal((await task.run(req,{op:"get",id:j.id})).status,409);
});
test("private database refuses permissive directories and symlink files",t=>{
 const {dir,f,path}=env(t);chmodSync(dir,0o755);
 assert.throws(()=>createResearchTasks({research:f.research,path:join(dir,"other.sqlite")}),/owner-only/);
 chmodSync(dir,0o700);const sym=join(dir,"alias.sqlite");symlinkSync(path,sym);
 assert.throws(()=>createResearchTasks({research:f.research,path:sym}));
});


test("task endpoint survives an HTTP relay restart; auth is checked before JSON parsing",async t=>{
 // Relay integration uses fixture providers; no API key or external effects.
 Object.assign(process.env,{EXA_API_KEY:"",EXA_MCP_FALLBACK:"0",TYPESAFE_API_KEY:"",TYPESAFE_ENV_FILE:"/nonexistent/typesafe.env",OPENAI_API_KEY:"",OPENAI_ENV_FILE:"/nonexistent/openai.env",VERDA_INFERENCE_KEY:""});
 const deps=await import("@typesafe-ai/sdk").then(()=>true,()=>false);
 if(!deps){t.skip("install standalone lane dependencies to run HTTP integration");return;}
 const {createRelay}=await import("../relay/server.mjs");
 const dir=mkdtempSync(join(realpathSync(tmpdir()),"butler-task-http-"));const path=join(dir,"jobs.sqlite");
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const f=fixture();
 async function serve(){
  const s=createRelay({publicResearch:{token,health:{exa:true,typesafe:true},writer:false,fetchRelay:f.transport},researchTasks:{path}});
  await new Promise(r=>s.listen(0,"127.0.0.1",r));
  const base="http://127.0.0.1:"+s.address().port;
  return {s,base,call:(b,t=token)=>fetch(base+"/api/agent/tasks",{method:"POST",headers:{authorization:"Bearer "+t,"content-type":"application/json"},body:typeof b==="string"?b:JSON.stringify(b)}),close:()=>new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()))};
 }
 let a=await serve();
 try{
  assert.equal((await a.call("not JSON","bad")).status,401);
  assert.equal((await (await fetch(a.base+"/api/agent/card")).json()).alsoOffers.find(x=>x.path==="/api/agent/tasks").enabled,true);
  const cr=await a.call(spec({maxRuns:1,intervalMinutes:0}));assert.equal(cr.status,201);const j=await cr.json();
  const rr=await a.call(op("advance",j));assert.equal(rr.status,200);const done=await rr.json();
  assert.equal(done.state,"completed");assert.equal(done.observation.body.externalActionExecuted,false);
  const snapshotRequest=op("export",done,{observationDigest:done.observation.evidenceDigest});
  const ex=await a.call(snapshotRequest);assert.equal(ex.status,200);const exported=await ex.json();assert.equal(exported.dataset.manifest.entityCount,1);
  const historyRequest=op("history",done);const historyResponse=await a.call(historyRequest);assert.equal(historyResponse.status,200);const history=await historyResponse.json();assert.equal(history.snapshots.length,1);
  const historicalRequest=op("snapshot",done,{snapshotDigest:history.snapshots[0].snapshotDigest});
  const otherCreated=await a.call(spec({requestKey:"synthetic-request-http-002",maxRuns:1,intervalMinutes:0}));assert.equal(otherCreated.status,201);
  f.setText("The museum opens at 11 AM every weekday.");
  const otherDone=await (await a.call(op("advance",await otherCreated.json()))).json();
  const otherHistory=await (await a.call(op("history",otherDone))).json();
  const collectRequest={op:"collect",items:[{id:done.id,expectedRevision:done.rev,snapshotDigest:history.snapshots[0].snapshotDigest},{id:otherDone.id,expectedRevision:otherDone.rev,snapshotDigest:otherHistory.snapshots[0].snapshotDigest}]};
  const count=f.calls(),collectionRes=await a.call(collectRequest);assert.equal(collectionRes.status,200);const collection=await collectionRes.json();assert.equal(collection.items.length,2);
  assert.equal(collection.trainingEligible,false);assert.equal(collection.publicationEligible,false);assert.equal(collection.externalActionExecuted,false);
  await a.close();a=null;
  const b=await serve();
  try{
   assert.deepEqual(await (await b.call({op:"get",id:j.id})).json(),done);
   assert.deepEqual(await (await b.call(snapshotRequest)).json(),exported);
   assert.deepEqual(await (await b.call(historyRequest)).json(),history);
   const historic=(await (await b.call(historicalRequest)).json()).dataset;
   assert.deepEqual(historic,exported.dataset);
   const recipient=await restoreDataset(historic);
   assert.deepEqual(recipient.resolve(recipient.ref(historic.entities[0].id)),historic.entities[0]);
   assert.deepEqual(await (await b.call(collectRequest)).json(),collection);
   assert.deepEqual(await (await b.call({...collectRequest,items:[...collectRequest.items].reverse()})).json(),collection);
   for(const item of collection.items){const restored=await restoreDataset(item.dataset);assert.deepEqual(restored.resolve(restored.ref(item.dataset.entities[0].id)),item.dataset.entities[0]);assert.equal(item.dataset.manifest.source.sha256,item.snapshot.resultDigest);}
   assert.equal((await b.call({...collectRequest,items:[collectRequest.items[0],collectRequest.items[0]]})).status,400);
   assert.equal((await b.call({...collectRequest,items:[{...collectRequest.items[0],expectedRevision:1},collectRequest.items[1]]})).status,409);
   assert.equal((await b.call(collectRequest,"bad")).status,401);assert.equal(f.calls(),count);
   assert.equal((await b.call(op("advance",done))).status,409);
  }finally{await b.close();}
 }finally{if(a)await a.close();}
});


test("observations bind normalized question, full cited source and exact highlight index",async t=>{
 const {task,f}=env(t);
 let j=await advance(task,await create(task,{maxRuns:1,intervalMinutes:0}));
 assert.equal(j.state,"completed");
 const body=j.observation.body;
 assert.equal(body.captureMode,"injected-transport-unattested");
 assert.match(body.requestSha256,/^[a-f0-9]{64}$/);
 assert.equal(body.sources[0].highlights[0],body.claims[0].evidence.highlight);
 assert.equal(body.sources[0].sourceSha256,body.claims[0].evidence.sourceSha256);
 const foreign={...f.research,run:async()=>({status:200,body})};
 const other=env(t).open(foreign);
 let x=await create(other,{input:{dataScope:"public",question:"Find the public opening hours for a different museum"},maxRuns:1,intervalMinutes:0});
 x=await advance(other,x);
 assert.equal(x.state,"review_required");
 assert.equal(x.observation,null);
 for(const mutate of [
  b=>b.sources[0].highlights.push("An uncited altered highlight."),
  b=>b.claims[0].evidence.highlightIndex=1,
  b=>b.sources[0].sourceSha256="0".repeat(64),
  b=>b.requestSha256="0".repeat(64)
 ]){
  const modified=structuredClone(body);mutate(modified);
  const e=env(t),r=e.open({...f.research,run:async()=>({status:200,body:modified})});
  const bad=await advance(r,await create(r,{maxRuns:1,intervalMinutes:0}));
  assert.equal(bad.state,"review_required");
  assert.equal(bad.observation,null);
 }
});
test("bounded authenticated listing exposes interrupted, expired and review states without re-execution",async t=>{
 const {task,f,tick}=env(t);
 const one=await create(task,{requestKey:"synthetic-list-0001"});
 const two=await create(task,{requestKey:"synthetic-list-0002",maxRuns:1,intervalMinutes:0,ttlMinutes:1});
 tick(61000);
 const first=await task.run(req,{op:"list",after:null,limit:1});
 assert.equal(first.status,200);assert.equal(first.body.jobs.length,1);assert.ok(first.body.nextCursor);
 const second=await task.run(req,{op:"list",after:first.body.nextCursor,limit:1});
 const all=[...first.body.jobs,...second.body.jobs];
 assert.equal(second.body.nextCursor,null);
 assert.deepEqual(new Set(all.map(j=>j.id)),new Set([one.id,two.id]));
 assert.equal(all.find(j=>j.id===two.id).expired,true);
 assert.ok(all.every(j=>!Object.hasOwn(j,"spec")&&!Object.hasOwn(j,"body")));
 assert.equal((await task.run({...req,headers:{}},{op:"list",after:null,limit:10})).status,401);
 assert.equal(f.calls(),0);
});

test("bound dataset export uses existing Evidence Kit and no provider calls; stale and tampered observations refuse",async t=>{
 const {task,path,f,open}=env(t);
 const j0=await create(task);
 assert.equal((await task.run(req,op("export",j0,{observationDigest:"0".repeat(64)}))).status,409);
 const j=await advance(task,j0), calls=f.calls();
 const request=op("export",j,{observationDigest:j.observation.evidenceDigest});
 assert.equal((await task.run({...req,headers:{}},request)).status,401);
 const e=await task.run(req,request);
 assert.equal(e.status,200);assert.equal(e.body.schema,"butler.research-dataset/v1");
 assert.equal(e.body.trainingEligible,false);assert.equal(e.body.publicationEligible,false);
 assert.equal(e.body.captureMode,"injected-transport-unattested");assert.equal(e.body.observationalStatus,"last_verified");assert.equal(e.body.observedAt,j.observation.observedAt);
 assert.equal(e.body.dataset.manifest.source.sha256,j.observation.resultDigest);
 assert.equal(e.body.dataset.manifest.source.rights.kind,"unknown");
 assert.equal(e.body.dataset.entities.length,j.observation.body.claims.length);
 assert.equal(e.body.dataset.entities[0].locator.quoteSha256,j.observation.body.claims[0].evidence.quoteSha256);
 assert.ok(!Object.hasOwn(e.body.dataset.entities[0].data,"quote"));
 assert.deepEqual((await task.run(req,request)).body,e.body);
 assert.equal((await task.run(req,{...request,expectedRevision:j.rev-1})).status,409);
 assert.equal((await task.run(req,{...request,observationDigest:"0".repeat(64)})).status,409);
 const other=open();assert.deepEqual((await other.run(req,request)).body,e.body);
 const db=new DatabaseSync(path);
 const changed=structuredClone(j);for(const k of ["schema","authority","externalActionExecuted","recoverable","expired"])delete changed[k];
 changed.observation.body.claims[0].quote="changed quote";
 db.prepare("UPDATE research_jobs SET data=? WHERE id=?").run(JSON.stringify(changed),j.id);db.close();
 assert.equal((await other.run(req,request)).status,409);assert.equal(f.calls(),calls);
});

test("history retains every verified observation, compares captured citation bindings, reopens without provider calls",async t=>{
 const {task,open,f,tick}=env(t);let j=await create(task);
 assert.deepEqual((await task.run(req,op("history",j))).body.snapshots,[]);
 j=await advance(task,j);
 tick(60*60000);j=await advance(task,j);
 tick(60*60000);f.setText("The museum opens at 11 AM every weekday.");j=await advance(task,j);
 const calls=f.calls(),request=op("history",j);
 const h=(await task.run(req,request)).body;
 assert.equal(h.retention,"retained_since_creation");assert.equal(h.snapshots.length,3);
 const [a,b,c]=h.snapshots;
 assert.equal(a.evidenceDigest,b.evidenceDigest);assert.notEqual(a.snapshotDigest,b.snapshotDigest);
 assert.equal(b.prevDigest,a.snapshotDigest);assert.equal(c.prevDigest,b.snapshotDigest);
 assert.equal(c.resultDigest,j.observation.resultDigest);
 assert.equal((await task.run({...req,headers:{}},request)).status,401);
 const d=(from,to)=>task.run(req,op("diff",j,{fromDigest:from.snapshotDigest,toDigest:to.snapshotDigest}));
 let x=await d(a,b);assert.equal(x.status,200);assert.equal(x.body.capturedEvidenceChanged,false);assert.equal(x.body.unchanged,1);
 x=await d(a,c);assert.equal(x.body.capturedEvidenceChanged,true);assert.equal(x.body.added.length,1);assert.equal(x.body.removed.length,1);assert.equal(x.body.unchanged,0);
 assert.ok(x.body.interpretation.includes("not a finding"));
 const rev=await d(c,a);assert.deepEqual(rev.body.added,x.body.removed);assert.deepEqual(rev.body.removed,x.body.added);
 const old=await task.run(req,op("snapshot",j,{snapshotDigest:a.snapshotDigest}));
 assert.equal(old.status,200);assert.equal(old.body.dataset.manifest.source.sha256,a.resultDigest);
 assert.equal(old.body.dataset.manifest.source.rights.kind,"unknown");assert.equal(old.body.trainingEligible,false);
 const restoredOld=await restoreDataset(old.body.dataset);
 const newResult=await task.run(req,op("snapshot",j,{snapshotDigest:c.snapshotDigest}));
 const restoredNew=await restoreDataset(newResult.body.dataset);
 const historicalRef=restoredOld.ref(old.body.dataset.entities[0].id);
 assert.deepEqual(restoredOld.resolve(historicalRef),old.body.dataset.entities[0]);
 assert.throws(()=>restoredNew.resolve(historicalRef));
 const altered=structuredClone(old.body.dataset);altered.entities[0].data.text="altered";
 await assert.rejects(restoreDataset(altered));
 assert.equal((await task.run(req,{...request,expectedRevision:j.rev-1})).status,409);
 assert.equal((await task.run(req,op("snapshot",j,{snapshotDigest:"0".repeat(64)}))).status,404);
 task.close();const reopened=open();assert.deepEqual((await reopened.run(req,request)).body,h);
 assert.deepEqual((await reopened.run(req,op("snapshot",j,{snapshotDigest:a.snapshotDigest}))).body,old.body);
 assert.equal(f.calls(),calls);
});
test("failed attempts do not append history; retained earlier snapshots remain advisory",async t=>{
 const {task,f,tick}=env(t);let j=await advance(task,await create(task));
 tick(60*60000);f.setMode("hostile");j=await advance(task,j);
 assert.equal(j.state,"review_required");
 const h=await task.run(req,op("history",j));assert.equal(h.status,200);assert.equal(h.body.snapshots.length,1);
 assert.equal(h.body.taskState,"review_required");assert.equal(h.body.humanReviewRequired,true);
});
test("legacy task does not invent history and preserves last retained capture on next verified observation",async t=>{
 const {task,path,f,tick,open}=env(t);let j=await advance(task,await create(task));
 const old=j.observation.resultDigest;task.close();
 const db=new DatabaseSync(path);
 const row=db.prepare("SELECT data FROM research_jobs WHERE id=?").get(j.id);
 const original=JSON.parse(row.data);delete original.history;
 db.prepare("UPDATE research_jobs SET data=? WHERE id=?").run(JSON.stringify(original),j.id);
 db.prepare("DELETE FROM research_observations WHERE task_id=?").run(j.id);db.close();
 const reopened=open();
 const legacy=await reopened.run(req,op("history",j));assert.equal(legacy.status,200);assert.equal(legacy.body.retention,"legacy_not_retained");assert.deepEqual(legacy.body.snapshots,[]);
 tick(60*60000);f.setText("The museum opens at 11 AM every weekday.");j=await advance(reopened,j);
 const h=await reopened.run(req,op("history",j));assert.equal(h.status,200);assert.equal(h.body.retention,"legacy_prefix_unavailable");
 assert.equal(h.body.snapshots[0].committedRevision,null);assert.equal(h.body.snapshots[0].resultDigest,old);assert.equal(h.body.snapshots.length,2);
});
test("history reader rejects corruption and deleted snapshots instead of claiming completeness",async t=>{
 for(const mutation of ["body","delete"]){
  const {task,path}=env(t);const j=await advance(task,await create(task));
  const db=new DatabaseSync(path);
  if(mutation==="delete")db.prepare("DELETE FROM research_observations WHERE task_id=?").run(j.id);
  else{const row=db.prepare("SELECT data FROM research_observations WHERE task_id=?").get(j.id);const data=JSON.parse(row.data);data.observation.body.claims[0].quote="altered";db.prepare("UPDATE research_observations SET data=? WHERE task_id=?").run(JSON.stringify(data),j.id);}
  db.close();assert.equal((await task.run(req,op("history",j))).status,409);
 }
});


test("collection fails closed on missing, corrupted and stale snapshot bindings",async t=>{
 const {task,path,f}=env(t);
 const one=await advance(task,await create(task));f.setText("The museum opens at 11 AM every weekday.");
 const two=await advance(task,await create(task,{requestKey:"synthetic-request-collection-002"}));
 const items=[];
 for(const j of [one,two]){const h=(await task.run(req,op("history",j))).body;items.push({id:j.id,expectedRevision:j.rev,snapshotDigest:h.snapshots[0].snapshotDigest});}
 const calls=f.calls(),q={op:"collect",items};
 const response=await task.run(req,q);assert.equal(response.status,200);
 const {collectionDigest,...manifest}=response.body;
 const {canonicalJson,sha256Hex}=await import("../src/lib/council.ts");
 assert.equal(collectionDigest,await sha256Hex(canonicalJson(manifest)));
 assert.equal((await task.run(req,{...q,items:[items[0],{...items[1],snapshotDigest:"0".repeat(64)}]})).status,404);
 assert.equal((await task.run(req,{...q,items:[]})).status,400);
 assert.equal((await task.run(req,{...q,items:[items[0],{...items[1],unexpected:true}]})).status,400);
 const db=new DatabaseSync(path);db.prepare("DELETE FROM research_observations WHERE task_id=?").run(two.id);db.close();
 const corrupt=await task.run(req,q);assert.equal(corrupt.status,409);assert.equal(corrupt.body,undefined);assert.equal(f.calls(),calls);
});
