import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { canonicalJson } from "../src/lib/council.ts";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectResearchTable } from "../relay/research-table.mjs";
import { projectResearchReport } from "../src/memory/researchReport.mjs";
import { projectResearchHistory } from "../src/memory/researchHistory.mjs";

Object.assign(process.env,{EXA_API_KEY:"",EXA_MCP_FALLBACK:"0",TYPESAFE_API_KEY:"",TYPESAFE_ENV_FILE:"/nonexistent/typesafe.env",OPENAI_API_KEY:"",OPENAI_ENV_FILE:"/nonexistent/openai.env",VERDA_INFERENCE_KEY:"",LOCAL_JUDGE_URL:"",CATALOG_URL:"",BUTLER_PUBLIC_RESEARCH_TOKEN:""});
const {createRelay}=await import("../relay/server.mjs");
const token="synthetic-review-test-token-000000000000";
const run=(port,input,auth=token)=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,[fileURLToPath(new URL("../scripts/research-review.mjs",import.meta.url))],{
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
 const selections=plan.rows.flatMap(r=>r.cells[0].selections);
 const reportPlan={columns:[{key:"hour",type:"integer"},{key:"ticket",type:"integer"}],rows:[
  {key:"compared",cells:[{column:"hour",selections}]},
  {key:"single",cells:[{column:"hour",selections:[selections[0]]}]}
 ]};
 const reportResult=await run(port,{mode:"report",items,plan:reportPlan});
 assert.equal(reportResult.code,0,reportResult.err);
 const report=JSON.parse(reportResult.out);
 // Independent fixture oracle from original producer rows, not from the report projector.
 assert.deepEqual(report.coverage,{totalCells:4,captured:1,unknown:2,conflict:1,availableClaims:2,selectedDistinctClaims:2,unselectedClaims:0,
  columns:[{key:"hour",captured:1,unknown:0,conflict:1},{key:"ticket",captured:0,unknown:2,conflict:0}]});
 assert.deepEqual(report.rows[0].cells[0].choices.map(x=>x.value).sort((a,b)=>a-b),[9,10]);
 assert.deepEqual(report.unresolved,[
  {rowKey:"compared",column:"hour",status:"conflict"},{rowKey:"compared",column:"ticket",status:"unknown"},{rowKey:"single",column:"ticket",status:"unknown"}]);
 assert.equal(report.realWorldCompletenessEstablished,false);assert.equal(report.publicationEligible,false);
 const digest=x=>createHash("sha256").update(x).digest("hex");
 const {reportDigest,...body}=report;assert.equal(reportDigest,digest(canonicalJson(body)));
 assert.equal(report.citations.length,2);
 for(const c of report.citations){
  const source=collection.items.find(x=>x.taskId===c.taskId),claim=source.dataset.entities.find(x=>x.id===c.reference.id);
  assert.equal(c.url,claim.locator.url);assert.equal(c.sourceSha256,claim.locator.sourceSha256);assert.equal(c.quoteSha256,claim.locator.quoteSha256);
  assert.equal(c.snapshotDigest,source.snapshot.snapshotDigest);assert.equal(c.reference.sourceSha256,source.dataset.manifest.source.sha256);
  const {citationDigest,...rest}=c;assert.equal(citationDigest,digest(canonicalJson(rest)));
 }
 for(const row of report.rows)for(const cell of row.cells)for(const choice of cell.choices)for(const e of choice.evidence){
  const c=report.citations.find(x=>x.citationDigest===e.citationDigest);assert.ok(c);
  const original=collection.items.find(x=>x.taskId===c.taskId).dataset.entities.find(x=>x.id===c.reference.id);
  const excerpt=original.data.text.slice(e.start,e.end);assert.equal(Number(excerpt),choice.value);assert.equal(e.excerptSha256,digest(excerpt));
 }
 const bundleResult=await run(port,{mode:"bundle",items,plan:reportPlan});
 assert.equal(bundleResult.code,0,bundleResult.err);
 const bundle=JSON.parse(bundleResult.out),{bundleDigest,...bundleBody}=bundle;
 assert.equal(bundleDigest,digest(canonicalJson(bundleBody)));
 assert.equal(bundle.reportDigest,report.reportDigest);
 assert.equal(bundle.publicationEligible,false);
 assert.deepEqual(bundle.files.map(f=>f.name),["report.json","evidence.csv"]);
 for(const f of bundle.files){assert.equal(f.sha256,digest(f.content));assert.equal(f.byteLength,Buffer.byteLength(f.content));}
 assert.deepEqual(JSON.parse(bundle.files[0].content),report);
 const csv=bundle.files[1].content;
 assert.equal(csv.split("\r\n").length,7); // header, two conflicting choices, three other cells, final empty
 assert.ok(csv.includes('"compared","hour","conflict","9"'));
 assert.ok(csv.includes('"compared","hour","conflict","10"'));
 assert.ok(csv.includes('"compared","ticket","unknown",""'));
 const hostilePlan={...reportPlan,rows:[{...reportPlan.rows[0],key:"=1+1"}]};
 const hostile=JSON.parse((await run(port,{mode:"bundle",items,plan:hostilePlan})).out);
 assert.ok(hostile.files[1].content.includes('"\'=1+1"'));
 const repeat=JSON.parse((await run(port,{mode:"bundle",items:[...items].reverse(),plan:reportPlan})).out);
 assert.deepEqual(repeat,bundle);
 const omitted=await projectResearchReport(collection,{columns:[{key:"hour",type:"integer"}],rows:[{key:"one",cells:[{column:"hour",selections:[selections[0]]}]}]});
 assert.equal(omitted.coverage.unselectedClaims,1);assert.equal(omitted.coverage.selectedDistinctClaims,1);
 const tampered=structuredClone(collection);tampered.items[0].snapshot.evidenceDigest="0".repeat(64);
 const {collectionDigest:discard,...tamperedBody}=tampered;tampered.collectionDigest=digest(canonicalJson(tamperedBody));
 await assert.rejects(projectResearchReport(tampered,reportPlan));

 const moreItems=items.map(it=>it.id===one.id?{...it,snapshotDigest:history.snapshots[1].snapshotDigest}:it);
 const later=await post({op:"collect",items:moreItems});
 function comparisonPlan(col){
  const selected=col.items.map(it=>{const claim=it.dataset.entities[0],match=/\b(?:9|10|11)\b/.exec(claim.data.text);assert.ok(match);return {taskId:it.taskId,claimId:claim.id,start:match.index,end:match.index+match[0].length};});
  return {columns:[{key:"hour",type:"integer"},{key:"ticket",type:"integer"}],rows:[
   ...selected.map(sel=>({key:sel.taskId,cells:[{column:"hour",selections:[sel]}]})),
   {key:"compared",cells:[{column:"hour",selections:selected}]}
  ]};
 }
 const from={collection,plan:comparisonPlan(collection)},to={collection:later,plan:comparisonPlan(later)};
 const req=(id,method,params)=>({jsonrpc:"2.0",id,method,params});
 const call=(id,name,args)=>req(id,"tools/call",{name,arguments:args});
 const mcpRequests=[req(1,"initialize",{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"test",version:"1"}}),
  {jsonrpc:"2.0",method:"notifications/initialized"},req(2,"tools/list",{}),
  call(3,"butler_report",{collection,plan:reportPlan}),
  call(4,"butler_bundle",{collection,plan:reportPlan}),
  call(5,"butler_compare",{before:from,after:to}),
  call(6,"butler_compare",{before:to,after:from}),
  call(7,"butler_history",{history,snapshots}),
  call(8,"butler_search",{scope:"public",query:"fixture",limit:1}),
  call(9,"butler_compare",{before:from,after:{...to,plan:{...to.plan,rows:to.plan.rows.slice(1)}}}),
  call(10,"butler_compare",{before:from,after:{...from,plan:{...from.plan,rows:from.plan.rows.map((r,i,rows)=>i===0?{...r,cells:rows[1].cells}:r)}}}),
  call(11,"butler_withdraw_evidence",{collection,plan:reportPlan,withdrawal:{citationDigests:[report.citations[0].citationDigest],taskIds:[]}})];
 const {spawnSync}=await import("node:child_process");
 const child=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url))],{
  input:mcpRequests.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",env:{PATH:process.env.PATH??""},maxBuffer:8*1024*1024
 });
 assert.equal(child.status,0,child.stderr);
 const replies=new Map(child.stdout.trim().split("\n").map(s=>{const j=JSON.parse(s);return [j.id,j];}));
 assert.equal(replies.get(1).result.protocolVersion,"2025-03-26");
 assert.deepEqual(replies.get(2).result.tools.map(t=>t.name),["butler_portfolio_frontier","butler_report","butler_bundle","butler_compare","butler_history","butler_public_brief","butler_public_delta","butler_withdraw_evidence","butler_public_fields"]);
 const value=id=>JSON.parse(replies.get(id).result.content[0].text);
 assert.deepEqual(value(3),report);assert.deepEqual(value(4),bundle);
 const delta=value(5);assert.deepEqual(delta.counts,{unchanged:1,changed:1,selection_changed:0,unknown:3,conflict:1});
 assert.equal(delta.realWorldChangeEstablished,false);
 const {comparisonDigest,...deltaBody}=delta;assert.equal(comparisonDigest,digest(canonicalJson(deltaBody)));
 const revised=delta.rows.find(r=>r.rowKey===one.id).fields.find(f=>f.key==="hour");
 assert.equal(revised.before.choices[0].value,10);assert.equal(revised.after.choices[0].value,11);
 assert.equal(revised.evidenceChange,"changed");
 assert.equal(delta.rows.find(r=>r.rowKey===two.id).fields.find(f=>f.key==="hour").evidenceChange,"same");
 assert.equal(delta.rows.find(r=>r.rowKey===two.id).fields.find(f=>f.key==="ticket").evidenceChange,"not_observed");
 assert.ok(replies.get(6).result.isError);assert.ok(replies.get(9).result.isError);
 assert.deepEqual(value(7),await projectResearchHistory(history,snapshots));
 assert.equal(replies.get(8).error.code,-32602);
 const selectionOnly=value(10);assert.equal(selectionOnly.counts.changed,0);assert.equal(selectionOnly.counts.selection_changed,1);
 const withdrawn=value(11);assert.equal(withdrawn.schema,"butler.evidence-withdrawal/v1");assert.ok(withdrawn.removedEvidenceCount>0);assert.equal(withdrawn.causalityEstablished,false);
 const again=await run(port,{mode:"report",items:[...items].reverse(),plan:reportPlan});
 assert.equal(again.code,0);assert.deepEqual(JSON.parse(again.out),report);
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
