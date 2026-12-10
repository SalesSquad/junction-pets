import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {compileInvestigation,normalizeInvestigation,runInvestigation} from '../src/research/investigation.mjs';
import {runAuditRuntime} from '../src/research/auditRuntime.mjs';
const manifest=compileInvestigation('Public research test','en','system-audit'),plan=normalizeInvestigation(manifest),h='a'.repeat(64),sha=s=>createHash('sha256').update(s).digest('hex');
function fixture({failAt=-1,preflightAt=-1}={}){
 const jobs=new Map(),calls=[];let active=0,peak=0,attempts=0,reads=0,readPeak=0;
 const call=async op=>{
  calls.push(structuredClone(op));
  if(op.op==='create'){
   if(!jobs.has(op.requestKey))jobs.set(op.requestKey,{schema:'butler.research-task/v1',id:op.requestKey,requestKey:op.requestKey,spec:{input:op.input,maxRuns:op.maxRuns,intervalMinutes:op.intervalMinutes,ttlMinutes:op.ttlMinutes},rev:1,state:'queued',expired:false,externalActionExecuted:false,observation:null});
   return structuredClone(jobs.get(op.requestKey));
  }
  const job=jobs.get(op.id);assert.ok(job);const i=plan.tasks.findIndex(t=>t.create.requestKey===job.id);
  if(op.op==='get'){reads++;readPeak=Math.max(readPeak,reads);try{await delay(2);if(i===preflightAt)throw Error('uncertain read');return structuredClone(job);}finally{reads--;}}
  if(op.op==='verify')return {id:job.id,revision:job.rev,observationPresent:true,observationIntegrity:'verified'};
  assert.equal(op.op,'advance');assert.equal(op.expectedRevision,job.rev);assert.equal(job.state,'queued');attempts++;active++;peak=Math.max(peak,active);
  try{await delay(2+Math.max(0,6-i));job.rev+=2;if(i===failAt){job.state='unknown';throw Error('lost reply');}job.state='completed';const s={id:'s',url:'https://example.com/'+i,sourceSha256:h};job.observation={resultDigest:sha(job.id),evidenceDigest:h,body:{schema:'butler.public-research/v1',status:'research_ready',authority:'advisory-only',externalActionExecuted:false,sources:[s],claims:[{sourceId:s.id,verdict:'supported',needsReview:false,evidence:{sourceSha256:h}}]}};return structuredClone(job);}
  finally{active--;}
 };
 return {call,jobs,calls,peak:()=>peak,readPeak:()=>readPeak,attempts:()=>attempts};
}
test('bounded parallel readbacks preserve deterministic evidence order and serial advance budget',async()=>{
 for(const width of [2,3,6])for(const budget of [0,1,2,4,6]){
  const a=fixture(),b=fixture();const x=await runInvestigation(manifest,a.call,{advanceBudget:budget}),y=await runInvestigation(manifest,b.call,{advanceBudget:budget,readbackParallelism:width});assert.equal(b.attempts(),budget);assert.equal(b.peak(),Math.min(1,budget));assert.equal(b.readPeak(),width);assert.deepEqual(y.facets,x.facets);assert.deepEqual(y.selectedSources,x.selectedSources);assert.deepEqual(y.observedSourceRefs,x.observedSourceRefs);assert.deepEqual(y.coverage,x.coverage);assert.equal(y.readbackParallelism,width);assert.equal(b.jobs.size,6);
 }
});
test('preflight failure anywhere prevents every new advance; no retry on uncertain delivery',async()=>{
 const p=fixture({preflightAt:5});const x=await runInvestigation(manifest,p.call,{advanceBudget:6,readbackParallelism:2});assert.equal(x.advanceAttempts,0);assert.equal(p.attempts(),0);assert.equal(x.facets[5].status,'unknown_or_denied');assert.ok(x.facets.slice(0,5).every(r=>r.status==='held_after_uncertain_call'));
 for(const width of [2,3,6]){
  const f=fixture({failAt:1});const r=await runInvestigation(manifest,f.call,{advanceBudget:6,readbackParallelism:width});assert.equal(r.advanceAttempts,2);assert.equal(f.attempts(),2);assert.equal(r.facets[1].status,'unknown_or_denied');assert.ok(r.facets.slice(2).every(r=>r.status==='held_after_uncertain_call'));
  const replay=await runInvestigation(manifest,f.call,{advanceBudget:6,readbackParallelism:2});assert.equal(replay.advanceAttempts,0);assert.equal(f.attempts(),2);assert.ok(!f.calls.some(c=>c.op==='resume'));
 }
});
test('invalid concurrency fails before task calls',async()=>{
 const f=fixture();for(const readbackParallelism of [0,7,1.5,NaN]){await assert.rejects(runInvestigation(manifest,f.call,{advanceBudget:6,readbackParallelism}));await assert.rejects(runAuditRuntime({schema:'butler.audit-runtime/v1',dataScope:'public',target:'https://example.com/',allowedHosts:['example.com'],cycle:'v1',ttlMinutes:60,maxRounds:2,maxFollowups:2},f.call,{advanceBudget:6,readbackParallelism}));}assert.equal(f.calls.length,0);
});
