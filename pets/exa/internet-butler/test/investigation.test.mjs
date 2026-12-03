import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectEvidenceCover,compileInvestigation,normalizeInvestigation,runInvestigation} from '../src/research/investigation.mjs';
const h='a'.repeat(64), other='b'.repeat(64);
const input=compileInvestigation('Find public museum opening information','en');
function fixture({uncertain=false,drift=false}={}){
 const jobs=new Map(),keys=new Map();let calls=0,advances=0;
 const call=async x=>{
  calls++;
  if(x.op==='create'){
   if(keys.has(x.requestKey))return structuredClone(jobs.get(keys.get(x.requestKey)));
   const id='task-'+jobs.size;const j={schema:'butler.research-task/v1',id,requestKey:x.requestKey,spec:{input:x.input,maxRuns:x.maxRuns,intervalMinutes:x.intervalMinutes,ttlMinutes:x.ttlMinutes},rev:1,state:'queued',expired:false,externalActionExecuted:false,observation:null};jobs.set(id,j);keys.set(x.requestKey,id);return structuredClone(j);
  }
  const j=jobs.get(x.id);assert.ok(j);
  if(x.op==='get')return structuredClone(j);
  if(x.op==='verify')return {id:j.id,revision:j.rev,observationPresent:!!j.observation,observationIntegrity:'verified'};
  assert.equal(x.op,'advance');assert.equal(x.expectedRevision,j.rev);assert.equal(j.state,'queued');advances++;j.rev++;
  if(uncertain&&advances===1){j.state='unknown';throw Error('lost response');}
  j.state='completed';const digest=drift&&advances===2?other:h;
  const source={id:'s',url:'https://museum.example.org/hours',title:'Hours',highlights:['The museum opens at 10 AM.'],sourceSha256:digest};
  j.observation={resultDigest:h,evidenceDigest:h,body:{schema:'butler.public-research/v1',status:'research_ready',authority:'advisory-only',externalActionExecuted:false,sources:[source],claims:[{sourceId:'s',verdict:'supported',needsReview:false,evidence:{sourceSha256:digest}}]}};
  return structuredClone(j);
 };return {call,jobs,calls:()=>calls,advances:()=>advances};
}
test('exact cover prefers a shared source; resource constraints yield explicit partial coverage',()=>{
 const c=[{id:'one',mask:1,bytes:1},{id:'two',mask:2,bytes:1},{id:'both',mask:3,bytes:3}];
 assert.deepEqual(selectEvidenceCover(3,c).ids,['both']);
 assert.deepEqual(selectEvidenceCover(3,c,{maxBytes:2}).ids,['one','two']);
 assert.equal(selectEvidenceCover(3,c,{maxBytes:1}).complete,false);
 assert.throws(()=>selectEvidenceCover(3,[c[0],c[0]]));
});
test('exact cover matches exhaustive subset oracle on 1000 independent seeded instances',()=>{
 let seed=712367;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};const pc=x=>x.toString(2).replaceAll('0','').length;
 for(let t=0;t<1000;t++){
  const required=15,items=Array.from({length:8},(_,i)=>({id:String(i),mask:1+rnd(15),bytes:1+rnd(20)})),maxSources=1+rnd(8),maxBytes=1+rnd(70);
  const candidates=[];for(let s=0;s<256;s++){let mask=0,n=0,bytes=0;for(let i=0;i<8;i++)if(s&(1<<i)){mask|=items[i].mask;n++;bytes+=items[i].bytes;}if(n<=maxSources&&bytes<=maxBytes)candidates.push({mask,n,bytes});}
  candidates.sort((a,b)=>pc(b.mask)-pc(a.mask)||a.n-b.n||a.bytes-b.bytes);const a=selectEvidenceCover(required,items,{maxSources,maxBytes}),b=candidates[0];assert.deepEqual([pc(a.mask),a.n,a.bytes],[pc(b.mask),b.n,b.bytes]);
 }
});
test('multilingual recipe and stable manifest, reject private/duplicate facets',()=>{
 assert.equal(compileInvestigation('Julkiset museon aukioloajat','fi').facets.length,4);
 assert.equal(normalizeInvestigation(input).missionId,normalizeInvestigation(structuredClone(input)).missionId);
 assert.throws(()=>normalizeInvestigation({...input,dataScope:'private'}));
 assert.throws(()=>normalizeInvestigation({...input,facets:[input.facets[0],input.facets[0]]}));
 assert.equal(new Set(normalizeInvestigation(input).tasks.map(x=>x.create.requestKey)).size,4);
});
test('prepare, bounded advance, repeat and complete reuse original tasks and minimal review packet',async()=>{
 const f=fixture();let r=await runInvestigation(input,f.call);assert.equal(f.advances(),0);assert.equal(f.jobs.size,4);assert.equal(r.reviewStatus,'review_required');
 r=await runInvestigation(input,f.call,{advanceBudget:2});assert.equal(r.advanceAttempts,2);assert.equal(r.coverage.complete,false);
 r=await runInvestigation(input,f.call,{advanceBudget:2});assert.equal(r.reviewStatus,'facet_evidence_ready');assert.equal(r.selectedSources.length,1);assert.equal(r.selectedSources[0].refs.length,4);
 r=await runInvestigation(input,f.call,{advanceBudget:4});assert.equal(r.advanceAttempts,0);assert.equal(f.advances(),4);assert.equal(f.jobs.size,4);
});
test('unknown external read delivery halts further advances; no implicit retry or resume',async()=>{
 const f=fixture({uncertain:true});const r=await runInvestigation(input,f.call,{advanceBudget:4});assert.equal(r.advanceAttempts,1);assert.equal(r.facets[0].status,'unknown_or_denied');assert.equal(f.advances(),1);
 const again=await runInvestigation(input,f.call,{advanceBudget:4});assert.equal(again.advanceAttempts,0);assert.equal(again.facets[0].status,'unknown');assert.equal(f.advances(),1);
});
test('different captures of the same URL require review even when every facet has evidence',async()=>{
 const f=fixture({drift:true});const r=await runInvestigation(input,f.call,{advanceBudget:4});assert.equal(r.coverage.complete,true);assert.equal(r.captureDrift.length,1);assert.equal(r.reviewStatus,'review_required');assert.equal(r.externalActionExecuted,false);
});

test('expired completed observations are not presented as current mission coverage',async()=>{
 const f=fixture();await runInvestigation(input,f.call,{advanceBudget:4});
 for(const j of f.jobs.values())j.expired=true;
 const r=await runInvestigation(input,f.call,{advanceBudget:4});assert.equal(r.advanceAttempts,0);assert.equal(r.coverage.complete,false);assert.equal(r.reviewStatus,'review_required');assert.ok(r.facets.every(x=>x.status==='expired'));
});
