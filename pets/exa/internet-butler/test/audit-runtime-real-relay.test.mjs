import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createResearchTasks} from '../relay/research-tasks.mjs';
import {createPublicResearch} from '../relay/public-research.mjs';
import {restoreDataset} from '../../../../services/evidence-kit/src/dataset.mjs';
const token='synthetic-tasks-test-token-000000000000';
const target='https://example.com/',a=target+'a',b=target+'b';
const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));
function fixture({delayMs=0}={}){
 let searches=0,judges=0,unavailable=false,active=0,peak=0;
 const research=createPublicResearch({token,health:{exa:true,typesafe:true,writer:false},fetchRelay:async(path,init)=>{
  const body=JSON.parse(init.body);
  if(path==='/api/exa/search'){
   searches++;active++;peak=Math.max(peak,active);
   try{if(delayMs)await new Promise(r=>setTimeout(r,delayMs));if(unavailable)return new Response('',{status:503});
   const q=body.query,url=q.includes('about this URL: '+a+'.')?b:q.includes('about this URL: '+b+'.')?target:a;
   return Response.json({results:[{id:'fixture',url,title:'Museum hours',highlights:['The museum opens at 10 AM every weekday.']}]});}finally{active--;}
  }
  assert.equal(path,'/api/typesafe/judge');judges++;
  const answers={};
  for(const [k,q] of Object.entries(body.questions)){
   if(q.type==='noul')answers[k]={type:'noul',noul:k.endsWith('injection')?.02:.95};
   else if(q.type==='choice'){
    const selected=k==='handler'?'general_errand':'supports',keys=Object.keys(q.criteria);
    answers[k]={type:'choice',choice:selected,confidence:.96,probabilities:Object.fromEntries(keys.map(x=>[x,x===selected?.96:.04/(keys.length-1)]))};
   }else answers[k]={type:'score',score:1,confidence:.9,probabilities:{}};
  }
  return Response.json({answers});
 }});
 return {research,counts:()=>({searches,judges}),peak:()=>peak,fail:()=>{unavailable=true;}};
}
async function open(path,f,{delayReads=false}={}){
 let activeReads=0,readPeak=0;
 const task=createResearchTasks({research:f.research,path,clock:()=>Date.parse('2026-12-03T08:00:00Z'),leaseMs:1000});
 // Test-only HTTP adapter; all task transitions and evidence use product code.
 const server=createServer(async(req,res)=>{
  const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  if(req.method!=='POST'||req.url!=='/api/agent/tasks')return send(404,{});
  const denied=task.admit(req);if(denied)return send(denied.status,denied.body);
  try{let raw='';for await(const chunk of req)raw+=chunk;const input=JSON.parse(raw),reading=input.op==='get'||input.op==='verify';if(reading){activeReads++;readPeak=Math.max(readPeak,activeReads);}try{if(reading&&delayReads)await new Promise(r=>setTimeout(r,15));const r=await task.run(req,input);send(r.status,r.body);}finally{if(reading)activeReads--;}}catch(e){send(500,{error:String(e)});}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port;
 const call=async input=>{const r=await fetch('http://127.0.0.1:'+port+'/api/agent/tasks',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(input)});const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body;};
 return {port,call,readPeak:()=>readPeak,close:async()=>{await new Promise(resolve=>server.close(resolve));task.close();}};
}
function run(port,config,budget,parallel=1){return new Promise((resolve,reject)=>{
 const p=spawn(process.execPath,[cli,'--audit-runtime='+config,'--data-scope=public',...(budget===0?['--prepare']:['--execute='+budget]),'--readback-parallel='+parallel],{env:{...process.env,BUTLER_PUBLIC_RESEARCH_TOKEN:token,RELAY_PORT:String(port)},stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',code=>{try{assert.equal(code,2,err);resolve(JSON.parse(out));}catch(e){reject(e);}});
});}
const config={schema:'butler.audit-runtime/v1',dataScope:'public',target,cycle:'real-fixture-v1',allowedHosts:['example.com'],maxRounds:3,maxFollowups:2,ttlMinutes:60};
test('actual durable tasks, Council and Evidence Kit across CLI restarts; injected provider only',async()=>{
 const dir=mkdtempSync(join(realpathSync(tmpdir()),'butler-real-runtime-')),db=join(dir,'tasks.sqlite'),file=join(dir,'config.json'),f=fixture();let service;
 try{
  writeFileSync(file,JSON.stringify(config));
  service=await open(db,f);const first=await run(service.port,file,3);assert.equal(first.advanceAttempts,3);assert.equal(first.stopReason,'budget_exhausted');assert.equal(f.counts().searches,3);await service.close();service=null;
  service=await open(db,f);const second=await run(service.port,file,7);assert.equal(second.advanceAttempts,5,JSON.stringify(second));assert.equal(second.stopReason,'observed_frontier_exhausted');assert.deepEqual(second.observedFollowups,[a,b]);assert.equal(f.counts().searches,8);assert.equal(second.runtimeId,first.runtimeId);
  const exports=second.rounds.flatMap(r=>r.exports);assert.equal(exports.length,8);assert.equal(new Set(exports.map(x=>x.taskId)).size,8);
  const jobs=await service.call({op:'list',after:null,limit:50});assert.equal(jobs.jobs.length,8);
  for(const x of exports){
   const job=await service.call({op:'get',id:x.taskId});assert.equal(job.state,'completed');assert.equal(job.attempts,1);
   const exported=await service.call({op:'export',id:x.taskId,expectedRevision:x.revision,observationDigest:x.evidenceDigest});
   assert.equal(exported.captureMode,'injected-transport-unattested');assert.equal(exported.dataset.manifest.source.sha256,x.resultDigest);assert.equal(exported.trainingEligible,false);
   const restored=await restoreDataset(exported.dataset);const entity=exported.dataset.entities[0];assert.deepEqual(restored.resolve(restored.ref(entity.id)),entity);
  }
  const counts=f.counts();await service.close();service=null;
  service=await open(db,f);const third=await run(service.port,file,0);assert.equal(third.advanceAttempts,0);assert.deepEqual(f.counts(),counts);assert.equal(third.stopReason,second.stopReason);assert.deepEqual(third.observedFollowups,second.observedFollowups);assert.deepEqual(third.auditCapture,second.auditCapture);assert.deepEqual(third.rounds.map(r=>r.exports),second.rounds.map(r=>r.exports));assert.equal(third.sourceTruthVerified,false);assert.equal(third.externalActionExecuted,false);
 }finally{if(service)await service.close();rmSync(dir,{recursive:true,force:true});}
});
test('actual task service stops failed provider attempt and does not auto-resume on restart',async()=>{
 const dir=mkdtempSync(join(realpathSync(tmpdir()),'butler-real-failure-')),db=join(dir,'tasks.sqlite'),file=join(dir,'config.json'),f=fixture();let service;
 try{
  writeFileSync(file,JSON.stringify(config));f.fail();service=await open(db,f);
  const first=await run(service.port,file,6);assert.equal(first.advanceAttempts,1);assert.equal(first.stopReason,'uncertain_or_review_required');const counts=f.counts();assert.equal(counts.searches,1);await service.close();service=null;
  service=await open(db,f);const second=await run(service.port,file,6);assert.equal(second.advanceAttempts,0);assert.equal(second.stopReason,first.stopReason);assert.deepEqual(f.counts(),counts);assert.equal(second.rounds.flatMap(r=>r.exports).length,0);
 }finally{if(service)await service.close();rmSync(dir,{recursive:true,force:true});}
});

test('actual durable tasks parallelize readback and preserve the single-provider guard across restart',async()=>{
 const dir=mkdtempSync(join(realpathSync(tmpdir()),'butler-real-parallel-')),db=join(dir,'tasks.sqlite'),file=join(dir,'config.json'),f=fixture({delayMs:35});let service;
 try{
  writeFileSync(file,JSON.stringify(config));service=await open(db,f,{delayReads:true});const first=await run(service.port,file,3,3);assert.equal(first.advanceAttempts,3);assert.equal(first.readbackParallelism,3);assert.equal(service.readPeak(),3);assert.equal(f.peak(),1);assert.equal(f.counts().searches,3);await service.close();service=null;
  service=await open(db,f,{delayReads:true});const second=await run(service.port,file,7,3);assert.equal(second.advanceAttempts,5);assert.equal(second.stopReason,'observed_frontier_exhausted');assert.equal(f.counts().searches,8);assert.equal(f.peak(),1);assert.equal(service.readPeak(),3);const jobs=await service.call({op:'list',after:null,limit:50});assert.equal(jobs.jobs.length,8);for(const j of jobs.jobs){const v=await service.call({op:'get',id:j.id});assert.equal(v.attempts,1);assert.equal(v.state,'completed');}
  const counts=f.counts();await service.close();service=null;
  service=await open(db,f);const third=await run(service.port,file,0,2);assert.equal(third.advanceAttempts,0);assert.deepEqual(f.counts(),counts);assert.deepEqual(third.auditCapture,second.auditCapture);assert.deepEqual(third.rounds.map(r=>r.exports),second.rounds.map(r=>r.exports));
 }finally{if(service)await service.close();rmSync(dir,{recursive:true,force:true});}
});
