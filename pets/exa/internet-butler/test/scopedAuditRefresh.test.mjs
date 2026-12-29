import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {auditScopedLocalSources,planScopedAuditRefresh} from "../src/research/scopedSourceAudit.mjs";

const hash=(v,alg="sha256")=>createHash(alg).update(v).digest("hex");
function source(id,object,revision="a".repeat(40)){
 const text=JSON.stringify(object),bytes=Buffer.from(text),sha256=hash(bytes);
 return {id,repository:"synthetic/fixture",revision,path:id+".json",blobSha:hash(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]),"sha1"),sha256,text,discoverySpan:{start:0,end:bytes.length,sha256}};
}
function field(i){
 return {id:"f"+i,question:"Which value?",query:"exact fixture",language:i%2?"fi":"en",type:"integer",
  selector:{kind:"json-object-field",entity:"Ääni",entityKey:"id",fieldPath:["value"]},
  scopes:[{sourceId:"s"+i,objectPath:[]}]};
}
const scope=hash("declared review scope");
const request=async(before,after,other=scope)=>({before,audit:await auditScopedLocalSources(before),after,
 beforeReviewScopeSha256:scope,afterReviewScopeSha256:other});
const fullProjection=r=>[r.answerState,r.choices.map(x=>x.value),r.scopeObservations.map(x=>[x.status,x.value])];
const fieldActions=p=>new Map(p.actions.map(x=>[x.fieldId,x.disposition]));
test("96 authored revision pairs vs independent action labels and complete extraction",async t=>{
 const counts={fullRefreshBaseline:0,fullReview:0,recheckProvenance:0,unchanged:0,withdraw:0};
 for(let i=0;i<96;i++){
  const before={sources:Array.from({length:8},(_,j)=>source("s"+j,{id:"Ääni",value:i+j})),
   fields:Array.from({length:8},(_,j)=>field(j))};
  const after=structuredClone(before),j=Math.floor(i/8)%8,id="f"+j,key="s"+j,kind=i%8;
  const labels=new Map(before.fields.map(f=>[f.id,"unchanged_dependencies"]));
  let reviewScope=scope;
  if(kind===1){after.sources[j]=source(key,{id:"Ääni",value:-1},"b".repeat(40));labels.set(id,"full_review");}
  if(kind===2){after.sources[j].revision="b".repeat(40);labels.set(id,"recheck_provenance");}
  if(kind===3){after.fields[j].selector.fieldPath=["missing"];labels.set(id,"full_review");}
  if(kind===4){after.fields.splice(j,1);labels.set(id,"withdraw");}
  if(kind===5){after.fields.push({...field(j),id:"new"});labels.set("new","full_review");}
  if(kind===6){reviewScope=hash("different declared scope");for(const f of after.fields)labels.set(f.id,"full_review");}
  if(kind===7){after.sources[j]={...after.sources[j],path:"moved/"+key+".json"};labels.set(id,"full_review");}
  const input=await request(before,after,reviewScope),p=await planScopedAuditRefresh(input),full=await auditScopedLocalSources(after);
  assert.deepEqual(fieldActions(p),labels);
  const old=new Map(input.audit.rows.map(x=>[x.id,x]));
  for(const row of full.rows){
   const label=labels.get(row.id);
   if(label!=="full_review")assert.deepEqual(fullProjection(row),fullProjection(old.get(row.id)));
  }
  assert.equal(p.approvalCarriedForward,false);assert.equal(p.currentAuthorizationVerified,false);
  assert.equal(p.nextAuditPerformed,false);assert.equal(p.providerCalls,0);
  counts.fullRefreshBaseline+=full.rows.length;
  for(const v of labels.values())counts[({full_review:"fullReview",recheck_provenance:"recheckProvenance",unchanged_dependencies:"unchanged",withdraw:"withdraw"})[v]]++;
 }
 assert.deepEqual(counts,{fullRefreshBaseline:768,fullReview:144,recheckProvenance:12,unchanged:612,withdraw:12});
 t.diagnostic(JSON.stringify(counts));
});

test("rejects forged prior audit, incomplete scope and altered next source bytes",async()=>{
 const q={sources:[source("s0",{id:"Ääni",value:1})],fields:[field(0)]};
 const r=await request(q,q);
 await assert.rejects(planScopedAuditRefresh({...r,audit:{...r.audit,sourceInputSha256:"0".repeat(64)}}),/replay mismatch/);
 await assert.rejects(planScopedAuditRefresh({...r,afterReviewScopeSha256:"unknown"}));
 await assert.rejects(planScopedAuditRefresh({...r,after:{...q,sources:[{...q.sources[0],text:q.sources[0].text.replace("1","2")}]}}),/source bytes/);
 await assert.rejects(planScopedAuditRefresh({...r,after:{...q,fields:[{...q.fields[0],scopes:[{sourceId:"absent",objectPath:[]}]}]}}));
});

test("dependent multi-source field is reopened, and a discovery-span change is not reusable",async()=>{
 const src=[source("s0",{id:"Ääni",value:1}),source("s1",{id:"Ääni",value:1,extra:"x"})];
 const before={sources:src,fields:[{...field(0),scopes:[...field(0).scopes,...field(1).scopes]}]};
 const after=structuredClone(before);
 after.sources[1]=source("s1",{id:"Ääni",value:2});
 assert.equal((await planScopedAuditRefresh(await request(before,after))).actions[0].disposition,"full_review");
 assert.equal((await auditScopedLocalSources(after)).rows[0].answerState,"conflict");
 const range=structuredClone(before),b=Buffer.from(range.sources[1].text).subarray(0,1);
 range.sources[1].discoverySpan={start:0,end:1,sha256:hash(b)};
 assert.equal((await planScopedAuditRefresh(await request(before,range))).actions[0].disposition,"full_review");
});

test("actual local CLI preserves old modes and emits no findings, permissions or source bodies in plan",async()=>{
 const q={sources:[source("s0",{id:"Ääni",value:1})],fields:[field(0)]};
 const input=await request(q,q),cli=new URL("../scripts/local-scoped-source-audit.mjs",import.meta.url);
 const run=(r,args=[])=>spawnSync(process.execPath,[cli.pathname,...args],{input:JSON.stringify(r),encoding:"utf8"});
 const r={mode:"plan-refresh",input};
 const a=run(r),b=run(r);
 assert.equal(a.status,0,a.stderr);assert.equal(a.stdout,b.stdout);
 const p=JSON.parse(a.stdout);assert.equal(p.actions[0].disposition,"unchanged_dependencies");
 assert.equal(JSON.stringify(p).includes("Ääni"),false);
 assert.equal(p.approvalCarriedForward,false);
 assert.equal(run(r,["--e5-model-dir","unused"]).status,2);
 assert.equal(run({mode:"replay",input:q,audit:input.audit}).status,0);
});
