import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileInvestigation,normalizeInvestigation,runInvestigation} from '../src/research/investigation.mjs';
const ids=['product','source','contracts','data','engineering','transfer'];
test('audit profile compiles six stable bounded public facets in all languages',()=>{
 for(const language of ['en','fi','de'])for(const objective of ['https://www.partly.com/us','A'.repeat(1700),'  Example vendor  ']){
  const m=compileInvestigation(objective,language,'system-audit'),p=normalizeInvestigation(m);
  assert.deepEqual(m.facets.map(f=>f.id),ids);assert.equal(m.objective,objective.trim());assert.equal(m.dataScope,'public');
  assert.equal(p.tasks.length,6);assert.equal(new Set(p.tasks.map(t=>t.create.requestKey)).size,6);
  assert.equal(p.missionId,normalizeInvestigation(structuredClone(m)).missionId);
  assert.ok(p.tasks.every(t=>t.create.maxRuns===1&&t.create.intervalMinutes===0&&t.create.input.dataScope==='public'&&t.create.input.question.endsWith(objective.trim())));
 }
});
test('legacy profile is unchanged and invalid profiles fail closed',()=>{
 const objective='Public product research';
 assert.deepEqual(compileInvestigation(objective),compileInvestigation(objective,'en','general'));
 assert.deepEqual(compileInvestigation(objective).facets.map(f=>f.id),['answer','authority','limitations','next_steps']);
 for(const profile of ['__proto__','constructor','audit',true,null])assert.throws(()=>compileInvestigation(objective,'en',profile));
 assert.throws(()=>compileInvestigation(objective,'xx','system-audit'));
 assert.throws(()=>compileInvestigation('short'.repeat(341),'en','system-audit'));
});
test('six-facet mission reuses existing task contract and never advances without budget',async()=>{
 const m=compileInvestigation('Public product research','en','system-audit'),jobs=new Map();let advances=0;
 const call=async x=>{
  if(x.op==='create'){
   if(!jobs.has(x.requestKey))jobs.set(x.requestKey,{schema:'butler.research-task/v1',id:x.requestKey,requestKey:x.requestKey,spec:{input:x.input,maxRuns:x.maxRuns,intervalMinutes:x.intervalMinutes,ttlMinutes:x.ttlMinutes},rev:1,state:'queued',expired:false,externalActionExecuted:false});
   return structuredClone(jobs.get(x.requestKey));
  }
  if(x.op==='advance'){advances++;throw Error('uncertain');}
  assert.equal(x.op,'get');return structuredClone(jobs.get(x.id));
 };
 const first=await runInvestigation(m,call),again=await runInvestigation(m,call);
 assert.equal(jobs.size,6);assert.equal(advances,0);assert.equal(first.missionId,again.missionId);assert.equal(first.reviewStatus,'review_required');assert.equal(first.coverage.complete,false);assert.equal(first.externalActionExecuted,false);
 const held=await runInvestigation(m,call,{advanceBudget:6});assert.equal(advances,1);assert.equal(held.facets[0].status,'unknown_or_denied');assert.ok(held.facets.slice(1).every(f=>f.status==='held_after_uncertain_call'));
});

test('CLI compiles and plans without provider calls; rejects profile on execution routes',async()=>{
 const {spawnSync}=await import('node:child_process');const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {fileURLToPath}=await import('node:url');
 const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
 const dir=mkdtempSync(join(tmpdir(),'butler-audit-'));
 try{
  const compiled=run('--compile=https://www.partly.com/us','--language=fi','--profile=system-audit');assert.equal(compiled.status,0,compiled.stderr);const manifest=JSON.parse(compiled.stdout);assert.deepEqual(manifest.facets.map(f=>f.id),ids);
  const path=join(dir,'mission.json');writeFileSync(path,compiled.stdout);const planned=run('--manifest='+path);assert.equal(planned.status,0,planned.stderr);const plan=JSON.parse(planned.stdout);assert.equal(plan.tasks.length,6);assert.equal(plan.providerCalls,0);assert.equal(plan.mode,'offline-plan');
  for(const args of [['--manifest='+path,'--profile=system-audit'],['--compile=Example vendor','--profile=system-audit','--execute=1'],['--compile=Example vendor','--profile=unknown']])assert.notEqual(run(...args).status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
