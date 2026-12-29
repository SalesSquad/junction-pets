import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {compileAuditRuntime,runAuditRuntime} from '../src/research/auditRuntime.mjs';
import {auditDelta} from '../src/research/auditCoverage.mjs';
import {compileInvestigation,runInvestigation} from '../src/research/investigation.mjs';
const config={schema:'butler.audit-runtime/v1',dataScope:'public',target:'https://example.com/',allowedHosts:['example.com','docs.example.com'],cycle:'v1',ttlMinutes:60,maxRounds:3,maxFollowups:2};
const h='a'.repeat(64),j='b'.repeat(64),sha=x=>createHash('sha256').update(x).digest('hex');
// Independent, deterministic protocol fixture, not the production task service.
function fixture({answer,fail,db=new Map()}={}){
 const calls=[];let advances=0;
 const call=async x=>{
  calls.push(structuredClone(x));
  if(x.op==='create'){
   if(!db.has(x.requestKey))db.set(x.requestKey,{schema:'butler.research-task/v1',id:x.requestKey,requestKey:x.requestKey,spec:{input:x.input,maxRuns:x.maxRuns,intervalMinutes:x.intervalMinutes,ttlMinutes:x.ttlMinutes},rev:1,state:'queued',expired:false,externalActionExecuted:false,observation:null});
   return structuredClone(db.get(x.requestKey));
  }
  const t=db.get(x.id);assert.ok(t);
  if(x.op==='get')return structuredClone(t);
  if(x.op==='verify')return {id:t.id,revision:t.rev,observationPresent:!!t.observation,observationIntegrity:'verified'};
  if(x.op==='export'){assert.equal(x.expectedRevision,t.rev);assert.equal(x.observationDigest,t.observation.evidenceDigest);return {schema:'butler.research-dataset/v1',taskId:t.id,revision:t.rev,evidenceDigest:t.observation.evidenceDigest,resultDigest:t.observation.resultDigest,taskState:t.state,observationalStatus:'last_verified',lastAttemptOutcome:'verified_advisory',authority:'advisory-only',humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,dataset:{fixture:'synthetic',id:t.id}};}
  assert.equal(x.op,'advance');assert.equal(x.expectedRevision,t.rev);assert.equal(t.state,'queued');advances++;t.rev+=2;
  if(fail&&advances===1){t.state=fail==='lost'?'unknown':fail;if(fail==='lost')throw Error('response lost');return structuredClone(t);}
  t.state='completed';const values=answer?answer(t.spec.input.question):[['https://example.com/',h]];
  const sources=values.map(([url,digest],i)=>({id:'s'+i,url,title:'Synthetic',highlights:['Synthetic claim, not external fact.'],sourceSha256:digest}));
  t.observation={resultDigest:sha(t.id),evidenceDigest:h,body:{schema:'butler.public-research/v1',status:'research_ready',authority:'advisory-only',externalActionExecuted:false,sources,claims:sources.map(s=>({sourceId:s.id,verdict:'supported',needsReview:false,evidence:{sourceSha256:s.sourceSha256}}))}};
  return structuredClone(t);
 };return {call,calls,db,advances:()=>advances};
}
function urlIn(q){return /about this URL: (https:\/\/[^ ]+)\. Identify/.exec(q)?.[1]??null;}
test('public scope, immutable cycle and stable task keys; reject nonliteral or unapproved origins',()=>{
 const a=compileAuditRuntime(config),b=compileAuditRuntime({...config,allowedHosts:[...config.allowedHosts].reverse()});assert.deepEqual(a,b);assert.equal(a.initial.tasks.length,6);assert.ok(a.initial.tasks.every(t=>t.create.input.dataScope==='public'&&!/owned components/.test(t.create.input.question)));assert.notEqual(a.runtimeId,compileAuditRuntime({...config,cycle:'v2'}).runtimeId);
 for(const target of ['http://example.com/','https://example.com.evil.com/','https://evil.com/','https://example.com/?token=x','https://example.com/#fragment','https://example.com/%20inject','https://127.0.0.1/','https://user@example.com/','https://example.com:444/'])assert.throws(()=>compileAuditRuntime({...config,target}));
 for(const allowedHosts of [['example.com','example.com'],['*.example.com'],['example.com/path'],['EXAMPLE.com'],['127.0.0.1'],['a.internal']])assert.throws(()=>compileAuditRuntime({...config,allowedHosts}));
});
test('prepare, partial budget, restart and recursive expansion use same durable keys',async()=>{
 const answer=q=>urlIn(q)==='https://docs.example.com/a'?[['https://docs.example.com/b',h]]:urlIn(q)==='https://docs.example.com/b'?[['https://example.com/',h]]:[['https://docs.example.com/a',h]];
 const f=fixture({answer});const prepared=await runAuditRuntime(config,f.call);assert.equal(prepared.stopReason,'budget_exhausted');assert.equal(f.db.size,6);assert.equal(f.advances(),0);
 const partial=await runAuditRuntime(config,f.call,{advanceBudget:3});assert.equal(partial.advanceAttempts,3);assert.equal(partial.stopReason,'budget_exhausted');assert.equal(f.db.size,6);
 const reopened=fixture({answer,db:new Map(JSON.parse(JSON.stringify([...f.db])))});const result=await runAuditRuntime(config,reopened.call,{advanceBudget:7});assert.equal(result.advanceAttempts,5);assert.equal(result.rounds.length,3);assert.equal(reopened.db.size,8);assert.deepEqual(result.observedFollowups,['https://docs.example.com/a','https://docs.example.com/b']);assert.equal(result.stopReason,'observed_frontier_exhausted');assert.equal(result.exhaustiveCoverageVerified,false);
 const again=await runAuditRuntime(config,reopened.call,{advanceBudget:10});assert.equal(again.advanceAttempts,0);assert.equal(again.runtimeId,result.runtimeId);assert.deepEqual(again.rounds.map(r=>r.missionId),result.rounds.map(r=>r.missionId));assert.ok(reopened.calls.every(c=>c.op!=='resume'));
});
test('all admitted references, not minimal evidence cover, feed bounded frontier; out-of-scope URLs never become followups',async()=>{
 const a='https://docs.example.com/a',b='https://docs.example.com/b';const f=fixture({answer:q=>urlIn(q)?[[urlIn(q),h]]:[[b,h],[a,h],['https://evil.com/x',h],['https://docs.example.com/?private=x',h]]});
 const r=await runAuditRuntime(config,f.call,{advanceBudget:10});assert.deepEqual(r.rounds[1].followupUrls,[a,b]);assert.equal(r.rounds[0].observedSourceRefs.length,2);assert.equal(r.rounds[0].exports.length,6);assert.equal(r.rounds[0].excludedSources,2);assert.ok(f.calls.filter(c=>c.op==='create').every(c=>!c.input.question.includes('evil.com')&&!c.input.question.includes('private=x')));
});
test('cross-round digest drift halts expansion, no claim of external change',async()=>{
 const a='https://docs.example.com/a',b='https://docs.example.com/b';const f=fixture({answer:q=>urlIn(q)?[[a,j],[b,h]]:[[a,h]]});const r=await runAuditRuntime(config,f.call,{advanceBudget:10});assert.equal(r.stopReason,'source_drift_review');assert.equal(r.rounds.length,2);assert.equal(r.advanceAttempts,7);assert.deepEqual(r.frontier,[b]);assert.equal(r.sourceTruthVerified,false);
});
test('unknown and review-required outcomes stop same invocation and future reentry without resume',async()=>{
 for(const fail of ['lost','review_required','running','unknown']){
  const f=fixture({fail});const first=await runAuditRuntime(config,f.call,{advanceBudget:10});assert.equal(first.stopReason,'uncertain_or_review_required');assert.equal(first.advanceAttempts,1);assert.equal(f.db.size,1);
  const again=await runAuditRuntime(config,f.call,{advanceBudget:10});assert.equal(again.advanceAttempts,0);assert.equal(again.rounds.length,1);assert.equal(f.db.size,1);assert.ok(f.calls.every(c=>c.op!=='resume'));
 }
});
test('pending scheduled followup is not reported as observed; round limits retain backlog',async()=>{
 const a='https://docs.example.com/a',b='https://docs.example.com/b',c='https://docs.example.com/c';const f=fixture({answer:q=>urlIn(q)?[[urlIn(q),h]]:[[a,h],[b,h],[c,h]]});
 const r=await runAuditRuntime(config,f.call,{advanceBudget:7});assert.equal(r.stopReason,'budget_exhausted');assert.deepEqual(r.pendingFollowups,[a,b]);assert.deepEqual(r.observedFollowups,[]);assert.deepEqual(r.frontier,[c]);
 const next=await runAuditRuntime(config,f.call,{advanceBudget:3});assert.deepEqual(next.observedFollowups,[a,b,c]);assert.equal(next.advanceAttempts,2);
 const limited=await runAuditRuntime({...config,maxRounds:1},fixture({answer:()=>[[a,h]]}).call,{advanceBudget:6});assert.equal(limited.stopReason,'round_limit');assert.deepEqual(limited.frontier,[a]);
});
test('budget validation occurs before any task call',async()=>{
 const f=fixture();for(const advanceBudget of [-1,11,1.5,NaN])await assert.rejects(runAuditRuntime(config,f.call,{advanceBudget}));assert.equal(f.calls.length,0);
});
test('existing investigator rejects stale revision, duplicate source identity and missing observation',async()=>{
 for(const fault of ['stale','duplicate','missing']){
  const f=fixture();const call=async x=>{const result=await f.call(x);if(x.op==='advance'){if(fault==='stale')result.rev=x.expectedRevision;else if(fault==='missing')result.observation=null;else result.observation.body.sources.push({...result.observation.body.sources[0]});}return result;};
  const r=await runInvestigation(compileInvestigation('public research question'),call,{advanceBudget:4});assert.equal(r.advanceAttempts,1);assert.equal(r.facets[0].status,'unknown_or_denied');assert.equal(r.reviewStatus,'review_required');assert.ok(r.facets.slice(1).every(x=>x.status==='held_after_uncertain_call'));
 }
});
test('withdrawal of review receipt invalidates the node and every dependent',()=>{
 const pin='a'.repeat(40),receipt={digest:pin,receipt:h,status:'reviewed'},a={schema:'butler.audit-capture/v2',target:'x',roots:['root'],scopes:[{id:'files',facet:'source',kind:'file',expected:2}],nodes:[{id:'root',scope:'files',digest:pin,links:['leaf'],review:receipt},{id:'leaf',scope:'files',digest:pin,links:[],review:receipt}]};const b=structuredClone(a);b.nodes[1].review=null;
 const d=auditDelta(a,b);assert.deepEqual(d.reviewChanged,['leaf']);assert.deepEqual(d.impacted,['leaf','root']);assert.deepEqual(d.reuseCandidates,[]);
});
test('CLI plans without credentials and rejects mixed or malformed modes before tasks',async()=>{
 const {spawnSync}=await import('node:child_process');const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {fileURLToPath}=await import('node:url');const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const dir=mkdtempSync(join(tmpdir(),'butler-runtime-'));
 try{const p=join(dir,'config.json');writeFileSync(p,JSON.stringify(config));const run=(...a)=>spawnSync(process.execPath,[cli,'--audit-runtime='+p,...a],{encoding:'utf8',env:{...process.env,BUTLER_PUBLIC_RESEARCH_TOKEN:''}});const x=run('--data-scope=public');assert.equal(x.status,0,x.stderr);assert.equal(JSON.parse(x.stdout).providerCalls,0);for(const flags of [[],['--data-scope=private'],['--data-scope=public','--prepare','--execute=1'],['--data-scope=public','--execute=11'],['--data-scope=public','--execute=1'],['--data-scope=public','--manifest=unused']]){const r=run(...flags);assert.notEqual(r.status,0);assert.equal(r.stdout,'');}}finally{rmSync(dir,{recursive:true,force:true});}
});

test('export mismatch prevents recursive expansion',async()=>{
 const f=fixture({answer:()=>[['https://docs.example.com/a',h]]});const call=async x=>{const out=await f.call(x);if(x.op==='export')out.revision++;return out;};const r=await runAuditRuntime(config,call,{advanceBudget:10});assert.equal(r.stopReason,'evidence_export_review');assert.equal(r.rounds.length,1);assert.equal(r.advanceAttempts,6);assert.deepEqual(r.rounds[0].exports,[]);assert.equal(f.db.size,6);
});
test('real loopback HTTP CLI, persisted fixture reload, stable task keys and no extra advances',async()=>{
 const {createServer}=await import('node:http'),{spawn}=await import('node:child_process'),{mkdtempSync,writeFileSync,readFileSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{fileURLToPath}=await import('node:url');
 const dir=mkdtempSync(join(tmpdir(),'butler-runtime-http-')),path=join(dir,'config.json'),state=join(dir,'tasks.json'),token='synthetic-runtime-test-token-1234567890',cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));writeFileSync(path,JSON.stringify(config));
 let server=null;const answer=q=>urlIn(q)?[[urlIn(q),h]]:[['https://docs.example.com/a',h]];
 async function start(db){const f=fixture({answer,db});server=createServer(async(req,res)=>{try{assert.equal(req.url,'/api/agent/tasks');assert.equal(req.headers.authorization,'Bearer '+token);const chunks=[];for await(const chunk of req)chunks.push(chunk);const result=await f.call(JSON.parse(Buffer.concat(chunks).toString()));writeFileSync(state,JSON.stringify([...f.db]));res.setHeader('content-type','application/json');res.end(JSON.stringify(result));}catch{res.statusCode=409;res.end('{}');}});await new Promise(r=>server.listen(0,'127.0.0.1',r));return f;}
 const stop=async()=>{if(server){await new Promise(r=>server.close(r));server=null;}};
 const run=budget=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,[cli,'--audit-runtime='+path,'--data-scope=public','--execute='+budget],{env:{...process.env,BUTLER_PUBLIC_RESEARCH_TOKEN:token,RELAY_PORT:String(server.address().port)}});let out='',err='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>err+=b);p.on('error',reject);p.on('close',code=>resolve({code,out,err}));});
 try{const first=await start(new Map());let r=await run(3);assert.equal(r.code,2,r.err);assert.equal(JSON.parse(r.out).advanceAttempts,3);assert.equal(first.db.size,6);await stop();const next=await start(new Map(JSON.parse(readFileSync(state,'utf8'))));r=await run(7);assert.equal(r.code,2,r.err);const result=JSON.parse(r.out);assert.equal(result.advanceAttempts,4);assert.equal(result.stopReason,'observed_frontier_exhausted');assert.equal(next.db.size,7);assert.equal(result.rounds.reduce((n,x)=>n+x.exports.length,0),7);r=await run(10);assert.equal(JSON.parse(r.out).advanceAttempts,0);assert.equal(next.advances(),4);}finally{await stop();rmSync(dir,{recursive:true,force:true});}
});
test('exhaustive receipt-state delta oracle: 81920 comparisons over all four-node directed graphs',()=>{
 const ids=['a','b','c','d'],edges=ids.flatMap(a=>ids.filter(b=>a!==b).map(b=>[a,b])),pin='a'.repeat(40),nextPin='b'.repeat(40),receipt={digest:pin,receipt:h,status:'reviewed'};let cases=0;
 for(let mask=0;mask<4096;mask++){
  const reach=ids.map((a,i)=>ids.map((b,k)=>i===k||edges.some(([x,y],e)=>x===a&&y===b&&!!(mask&(1<<e)))));
  for(let k=0;k<4;k++)for(let i=0;i<4;i++)for(let q=0;q<4;q++)reach[i][q]||=reach[i][k]&&reach[k][q];
  const before={schema:'butler.audit-capture/v2',target:'oracle',roots:['a'],scopes:[{id:'files',facet:'source',kind:'file',expected:4}],nodes:ids.map(id=>({id,scope:'files',digest:pin,review:{...receipt},links:edges.filter(([x],e)=>x===id&&!!(mask&(1<<e))).map(([,y])=>y)}))};
  for(let k=0;k<4;k++)for(let kind=0;kind<5;kind++){
   const after=structuredClone(before),n=after.nodes[k];if(kind===0)n.review=null;else if(kind===1)n.review.status='blocked';else if(kind===2)n.review.receipt=j;else if(kind===3){n.digest=nextPin;n.review=null;}
   const expected=ids.filter((_,i)=>kind!==4&&reach[i][k]);const reuse=ids.filter((id,i)=>reach[0][i]&&!expected.includes(id));const result=auditDelta(before,after);assert.deepEqual(result.impacted,expected);assert.deepEqual(result.reuseCandidates,reuse);cases++;
  }
 }assert.equal(cases,81920);
});

test('budget boundary prepares next round without dispatch; zero budget reconstructs pending tasks',async()=>{
 const a='https://docs.example.com/a',b='https://docs.example.com/b';
 const f=fixture({answer:q=>urlIn(q)?[[urlIn(q),h]]:[[a,h],[b,h]]});
 const r=await runAuditRuntime(config,f.call,{advanceBudget:6});
 assert.equal(r.stopReason,'budget_exhausted');assert.equal(r.advanceAttempts,6);assert.equal(r.rounds.length,2);assert.equal(f.db.size,8);assert.deepEqual(r.pendingFollowups,[a,b]);assert.deepEqual(r.observedFollowups,[]);assert.equal(f.advances(),6);
 const replay=await runAuditRuntime(config,f.call,{advanceBudget:0});
 assert.equal(replay.advanceAttempts,0);assert.equal(f.advances(),6);assert.equal(f.db.size,8);assert.deepEqual(replay.pendingFollowups,r.pendingFollowups);assert.equal(replay.coverage.captureSha256,r.coverage.captureSha256);
 const done=await runAuditRuntime(config,f.call,{advanceBudget:2});assert.equal(done.advanceAttempts,2);assert.deepEqual(done.observedFollowups,[a,b]);assert.equal(done.stopReason,'observed_frontier_exhausted');
});
