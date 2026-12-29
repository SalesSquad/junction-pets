import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {runAuditRuntime} from '../src/research/auditRuntime.mjs';
import {auditDelta} from '../src/research/auditCoverage.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const urls=['a','b','c'].map(s=>'https://example.com/'+s);
const config={schema:'butler.audit-runtime/v1',dataScope:'public',target:'https://example.com/',cycle:'oracle-v1',allowedHosts:['example.com'],maxRounds:4,maxFollowups:2,ttlMinutes:60};
// Actual runtime versus independent transitive closure over every three-node
// directed graph (including self loops) and two starting sets; synthetic transport.
test('1024 exhaustive recursive discovery cases and graph projection match independent fixed point',async()=>{
 let comparisons=0;
 for(let mask=0;mask<512;mask++)for(const seeds of [[0],[1,2]]){
  const edges=urls.map((_,i)=>urls.flatMap((_,j)=>mask&(1<<(3*i+j))?[j]:[]));
  const reach=new Set(seeds);for(let n=0;n<3;n++)for(const i of [...reach])for(const j of edges[i])reach.add(j);
  const jobs=new Map();let advances=0;
  const call=async b=>{
   if(b.op==='create'){
    const id=b.requestKey;if(!jobs.has(id))jobs.set(id,{id,schema:'butler.research-task/v1',requestKey:id,spec:{input:b.input,maxRuns:b.maxRuns,intervalMinutes:b.intervalMinutes,ttlMinutes:b.ttlMinutes},rev:1,state:'queued',expired:false,externalActionExecuted:false});return structuredClone(jobs.get(id));
   }
   const j=jobs.get(b.id);assert.ok(j);
   if(b.op==='get')return structuredClone(j);
   if(b.op==='verify')return {id:j.id,revision:j.rev,observationPresent:true,observationIntegrity:'verified'};
   if(b.op==='export')return {schema:'butler.research-dataset/v1',taskId:j.id,revision:j.rev,evidenceDigest:j.observation.evidenceDigest,resultDigest:j.observation.resultDigest,taskState:'completed',observationalStatus:'last_verified',lastAttemptOutcome:'verified_advisory',authority:'advisory-only',humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,dataset:{sources:j.observation.body.sources}};
   assert.equal(b.op,'advance');assert.equal(b.expectedRevision,j.rev);assert.equal(j.state,'queued');advances++;
   const q=j.spec.input.question,i=urls.findIndex(u=>q.includes('about this URL: '+u+'.'));const next=i<0?seeds:edges[i].length?edges[i]:[i];
   const sources=next.map(k=>({id:'s'+k,url:urls[k],sourceSha256:sha(urls[k])}));
   j.rev++;j.state='completed';j.observation={resultDigest:sha(j.id),evidenceDigest:sha(j.id+'e'),body:{schema:'butler.public-research/v1',status:'research_ready',authority:'advisory-only',externalActionExecuted:false,sources,claims:sources.map(s=>({sourceId:s.id,verdict:'supported',needsReview:false,evidence:{sourceSha256:s.sourceSha256}}))}};
   return structuredClone(j);
  };
  const r=await runAuditRuntime(config,call,{advanceBudget:9});assert.equal(r.stopReason,'observed_frontier_exhausted');assert.deepEqual(r.observedFollowups,[...reach].sort().map(i=>urls[i]));assert.equal(advances,6+reach.size);assert.equal(r.coverage.frontier.length,0);assert.equal(r.coverage.unreachable.length,0);assert.equal(r.coverage.reportedFacetMask,0);assert.equal(r.exhaustiveCoverageVerified,false);assert.equal(r.auditCapture.nodes.filter(n=>n.scope==='sources').length,reach.size);
  const rerun=await runAuditRuntime(config,call,{advanceBudget:0});assert.equal(rerun.advanceAttempts,0);assert.equal(rerun.stopReason,r.stopReason);assert.deepEqual(rerun.observedFollowups,r.observedFollowups);assert.equal(rerun.coverage.captureSha256,r.coverage.captureSha256);assert.deepEqual(auditDelta(r.auditCapture,rerun.auditCapture).impacted,[]);comparisons++;
 }
 assert.equal(comparisons,1024);
});
