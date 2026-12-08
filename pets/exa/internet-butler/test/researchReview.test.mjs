import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectResearchTable } from "../relay/research-table.mjs";
import { projectResearchHistory } from "../src/memory/researchHistory.mjs";

Object.assign(process.env,{EXA_API_KEY:"",EXA_MCP_FALLBACK:"0",TYPESAFE_API_KEY:"",TYPESAFE_ENV_FILE:"/nonexistent/typesafe.env",OPENAI_API_KEY:"",OPENAI_ENV_FILE:"/nonexistent/openai.env",VERDA_INFERENCE_KEY:"",LOCAL_JUDGE_URL:"",CATALOG_URL:"",BUTLER_PUBLIC_RESEARCH_TOKEN:""});
const {createRelay}=await import("../relay/server.mjs");
const token="synthetic-review-test-token-000000000000";
const run=(port,input,auth=token)=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,["scripts/research-review.mjs"],{
  env:{PATH:process.env.PATH??"",RELAY_PORT:String(port),BUTLER_PUBLIC_RESEARCH_TOKEN:auth},
  stdio:["pipe","pipe","pipe"]});
 let out="",err="";child.stdout.on("data",x=>out+=x);child.stderr.on("data",x=>err+=x);
 child.on("error",reject);child.on("close",code=>resolve({code,out,err}));
 child.stdin.end(JSON.stringify(input));
});
test("authenticated owner-local research review composes collection, typed table and history from actual relay without provider requests",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"butler-review-"));
 let now=Date.parse("2026-12-08T08:00:00Z"), hour=10, transportCalls=0;
 const transport=async(path,init)=>{
  transportCalls++;
  const b=JSON.parse(init.body);
  if(path==="/api/exa/search"){
   const library=b.query.toLowerCase().includes("library"),name=library?"library":"museum",value=library?9:hour;
   return Response.json({results:[{id:name,url:"https://"+name+".example.org/hours",title:name+" hours",highlights:["The fictional "+name+" opens at "+value+" AM."]}]});
  }
  assert.equal(path,"/api/typesafe/judge");
  const answers={};
  for(const [k,q] of Object.entries(b.questions)){
   if(q.type==="noul")answers[k]={type:"noul",noul:k.endsWith("injection")?.02:.95};
   else if(q.type==="choice"){
    const selected=k==="handler"?"general_errand":"supports",keys=Object.keys(q.criteria);
    answers[k]={type:"choice",choice:selected,confidence:.96,probabilities:Object.fromEntries(keys.map(x=>[x,x===selected?.96:.04/(keys.length-1)]))};
   }else answers[k]={type:"score",score:1,confidence:.9,probabilities:{}};
  }
  return Response.json({answers});
 };
 const s=createRelay({publicResearch:{token,health:{exa:true,typesafe:true},writer:false,fetchRelay:transport},researchTasks:{path:join(dir,"tasks.sqlite"),clock:()=>now}});
 await new Promise((resolve,reject)=>{s.once("error",reject);s.listen(0,"127.0.0.1",resolve)});
 t.after(async()=>{await new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()));await rm(dir,{recursive:true,force:true});});
 const port=s.address().port;
 const post=async(b,status=200,extra={})=>{
  const r=await fetch("http://127.0.0.1:"+port+"/api/agent/tasks",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",...extra},body:JSON.stringify(b)});
  assert.equal(r.status,status);return r.json();
 };
 async function create(name,maxRuns){
  const j=await post({op:"create",requestKey:"synthetic-review-"+name,input:{dataScope:"public",question:"Find public opening hours for the "+name},maxRuns,intervalMinutes:maxRuns===1?0:60,ttlMinutes:360},201);
  return await post({op:"advance",id:j.id,expectedRevision:j.rev});
 }
 const one=await create("museum",2),two=await create("library",1);
 const firstRef={id:one.id,expectedRevision:one.rev};
 const firstHistory=await post({op:"history",...firstRef});
 now+=60*60000;hour=11;
 const newer=await post({op:"advance",...firstRef});
 const historyRef={id:newer.id,expectedRevision:newer.rev},history=await post({op:"history",...historyRef});
 const snapshots=[];
 for(const m of history.snapshots)snapshots.push(await post({op:"snapshot",...historyRef,snapshotDigest:m.snapshotDigest}));
 assert.equal(history.snapshots.length,2);
 const twoHistory=await post({op:"history",id:two.id,expectedRevision:two.rev});
 const items=[{...historyRef,snapshotDigest:history.snapshots[0].snapshotDigest},{id:two.id,expectedRevision:two.rev,snapshotDigest:twoHistory.snapshots[0].snapshotDigest}];
 const collection=await post({op:"collect",items});
 const before=transportCalls;
 const col=await run(port,{mode:"collection",items});
 assert.equal(col.code,0,col.err);assert.deepEqual(JSON.parse(col.out),collection);
 const plan={columns:[{key:"hour",type:"integer"}],rows:collection.items.map(it=>{
  const claim=it.dataset.entities[0],value=it.taskId===one.id?"10":"9",start=claim.data.text.indexOf(value);
  assert.ok(start>=0);return {key:it.taskId,cells:[{column:"hour",selections:[{taskId:it.taskId,claimId:claim.id,start,end:start+value.length}]}]};
 })};
 const table=await run(port,{mode:"table",items,plan});
 assert.equal(table.code,0,table.err);assert.deepEqual(JSON.parse(table.out),await projectResearchTable(collection,plan));
 const h=await run(port,{mode:"history",...historyRef});
 assert.equal(h.code,0,h.err);assert.deepEqual(JSON.parse(h.out),await projectResearchHistory(history,snapshots));
 assert.equal(JSON.parse(h.out).points[1].status,"captured_citation_change");
 for(const input of [{mode:"history",...firstRef},{mode:"advance",...historyRef},{mode:"collection",items:[items[0],items[0]]},{mode:"collection",items,endpoint:"example.org"}]){
  const bad=await run(port,input);assert.equal(bad.code,2);assert.equal(bad.out,"");assert.ok(!bad.err.includes(token));
 }
 const unauthorized=await run(port,{mode:"history",...historyRef},"synthetic-wrong-token-000000000000000");
 assert.equal(unauthorized.code,2);assert.equal(unauthorized.out,"");
 assert.equal((await post({op:"history",...historyRef},403,{origin:"http://localhost"})).error,"local non-browser agent required");
 assert.equal(transportCalls,before);
 assert.equal(firstHistory.snapshots[0].snapshotDigest,history.snapshots[0].snapshotDigest);
});
