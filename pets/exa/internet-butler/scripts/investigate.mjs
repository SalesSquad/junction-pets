#!/usr/bin/env node
import { readFileSync,statSync,openSync,fstatSync,readSync,closeSync,constants } from 'node:fs';
import {compileInvestigation,normalizeInvestigation,runInvestigation} from '../src/research/investigation.mjs';
import {importOpenAISearchCapture,MAX_CAPTURE_BYTES} from '../src/research/openai-discovery.mjs';
import {compareSearchCaptures} from '../src/research/search-comparison.mjs';
import {auditCoverage,auditDelta,importGitInventory,importOpenApi,planAudit} from '../src/research/auditCoverage.mjs';
import {compileAuditRuntime,runAuditRuntime} from '../src/research/auditRuntime.mjs';
import {importProtocolInventory} from '../src/research/protocolInventory.mjs';
const args=process.argv.slice(2), flags=new Map();
for(const a of args){const m=a.match(/^--(repository-structure|rust-parser|rust-parser-sha256|rust-root|protocol-inventory|protocol|audit-runtime|audit-source|source-identity|audit-capture|git-inventory|openapi-inventory|audit-target|audit-before|audit-assumptions|compile|language|profile|manifest|prepare|execute|readback-parallel|search-capture|exa-capture|encoder-ranking|conflict-dossier|reviewed-applicability|official-version-capture|provision-review|data-scope)(?:=(.*))?$/);if(!m||flags.has(m[1]))throw Error('invalid or duplicate argument');flags.set(m[1],m[2]??true);}
if(flags.has('readback-parallel')&&(!flags.has('audit-runtime')&&!flags.has('manifest')||!flags.has('prepare')&&!flags.has('execute')||typeof flags.get('readback-parallel')!=='string'||!/^[1-6]$/.test(flags.get('readback-parallel'))))throw Error('readback parallelism requires explicit execution mode and 1..6 reads');
const readbackParallelism=Number(flags.get('readback-parallel')??1);
if(flags.has('profile')&&(!flags.has('compile')||[...flags.keys()].some(k=>!['compile','language','profile'].includes(k))))throw Error('profile requires offline compile');
function readCapture(path){
 if(typeof path!=='string'||!path)throw Error('capture file required');
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try {
  const before=fstatSync(fd,{bigint:true});
  if(!before.isFile()||before.size<1n||before.size>BigInt(MAX_CAPTURE_BYTES))throw Error('bounded regular capture file required');
  const bytes=Buffer.alloc(Number(before.size));let offset=0;
  while(offset<bytes.length){const n=readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)throw Error('capture changed during read');offset+=n;}
  const extra=Buffer.alloc(1), n=readSync(fd,extra,0,1,null), after=fstatSync(fd,{bigint:true});
  if(n!==0||before.size!==after.size||before.mtimeNs!==after.mtimeNs||before.ctimeNs!==after.ctimeNs)throw Error('capture changed during read');
  return bytes;
 } finally { closeSync(fd); }
}
function taskClient(){
 const token=process.env.BUTLER_PUBLIC_RESEARCH_TOKEN,port=Number(process.env.RELAY_PORT??8787);
 if(typeof token!=='string'||!/^[A-Za-z0-9_.~-]{32,256}$/.test(token)||!Number.isInteger(port)||port<1||port>65535)throw Error('existing authorized local task-service configuration required');
 return async b=>{const r=await fetch('http://127.0.0.1:'+port+'/api/agent/tasks',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(b),redirect:'error',signal:AbortSignal.timeout(b.op==='advance'?540000:10000)});if(!r.ok)throw Error('task service HTTP '+r.status);return r.json();};
}
if(flags.has('repository-structure')||['rust-parser','rust-parser-sha256','rust-root'].some(k=>flags.has(k))){
 if(!['public','private'].includes(flags.get('data-scope'))||[...flags.keys()].some(k=>!['repository-structure','data-scope','audit-before','rust-parser','rust-parser-sha256','rust-root'].includes(k)))throw Error('repository structure requires explicit offline data scope');
 const parse=path=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readCapture(path)));
 const {inspectRepositoryStructure}=await import('../src/research/repositoryStructure.mjs');const imported=await import('typescript-ast');
 const rustKeys=['rust-parser','rust-parser-sha256','rust-root'],count=rustKeys.filter(k=>flags.has(k)).length;
 if(count!==0&&count!==3)throw Error('Rust parser, SHA-256 and root must be supplied together');
 const input=parse(flags.get('repository-structure'));const result=count? (await import('../src/research/rustSurface.mjs')).withRustSurface(flags.get('rust-parser'),flags.get('rust-parser-sha256'),rustSurface=>inspectRepositoryStructure(input,imported.default??imported,{rustSurface,rustRoot:flags.get('rust-root')})):inspectRepositoryStructure(input,imported.default??imported);
 console.log(JSON.stringify({...result,delta:flags.has('audit-before')?auditDelta(parse(flags.get('audit-before')),result.capture):null},null,2));process.exitCode=2;
}else if(flags.has('protocol-inventory')||flags.has('protocol')){
 const keys=['protocol-inventory','protocol','audit-target','audit-before','data-scope'];
 if(flags.get('data-scope')!=='public'||[...flags.keys()].some(k=>!keys.includes(k))||!flags.has('protocol-inventory')||!flags.has('protocol')||!flags.has('audit-target'))throw Error('protocol inventory requires explicit public offline inputs');
 const parse=path=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readCapture(path)));
 const capture=importProtocolInventory(flags.get('protocol'),parse(flags.get('protocol-inventory')),flags.get('audit-target'));
 console.log(JSON.stringify({capture,coverage:auditCoverage(capture),delta:flags.has('audit-before')?auditDelta(parse(flags.get('audit-before')),capture):null},null,2));process.exitCode=2;
}else if(flags.has('audit-runtime')){
 if(flags.get('data-scope')!=='public'||[...flags.keys()].some(k=>!['audit-runtime','data-scope','prepare','execute','readback-parallel'].includes(k))||flags.has('prepare')&&flags.has('execute')||flags.has('prepare')&&flags.get('prepare')!==true)throw Error('runtime requires explicit public scope and one execution mode');
 const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readCapture(flags.get('audit-runtime')))),plan=compileAuditRuntime(input);
 if(!flags.has('prepare')&&!flags.has('execute'))console.log(JSON.stringify({...plan,providerCalls:0},null,2));
 else{
  const value=flags.get('execute'),budget=value===undefined?0:typeof value==='string'&&/^(?:[1-9]|1[0-9]|2[0-4])$/.test(value)?Number(value):NaN;
  if(!Number.isInteger(budget)||budget>6+(plan.config.maxRounds-1)*plan.config.maxFollowups)throw Error('explicit bounded runtime advance budget required');
  const result=await runAuditRuntime(input,taskClient(),{advanceBudget:budget,readbackParallelism});console.log(JSON.stringify(result,null,2));
  process.exitCode=2;
 }
}else if(flags.has('audit-source')||flags.has('source-identity')){
 if(flags.get('data-scope')!=='public'||flags.size!==3||!flags.has('audit-source')||!flags.has('source-identity'))throw Error('source structure requires explicit public offline inputs');
 const {inspectTypeScriptSource}=await import('../src/research/sourceStructure.mjs');const imported=await import('typescript-ast');
 const result=inspectTypeScriptSource(readCapture(flags.get('audit-source')),JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readCapture(flags.get('source-identity')))),imported.default??imported);
 console.log(JSON.stringify(result,null,2));if(result.status!=='parsed')process.exitCode=2;
}else if(['audit-capture','git-inventory','openapi-inventory','audit-target','audit-before','audit-assumptions'].some(k=>flags.has(k))){
 const keys=['audit-capture','git-inventory','openapi-inventory','audit-target','audit-before','audit-assumptions','data-scope'];
 if(flags.get('data-scope')!=='public'||[...flags.keys()].some(k=>!keys.includes(k))||['audit-capture','git-inventory','openapi-inventory'].filter(k=>flags.has(k)).length!==1||(!flags.has('audit-capture'))!==flags.has('audit-target'))throw Error('audit requires explicit public offline inputs');
 const parse=path=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readCapture(path)));
 const input=flags.has('git-inventory')?importGitInventory(parse(flags.get('git-inventory')),flags.get('audit-target')):flags.has('openapi-inventory')?importOpenApi(parse(flags.get('openapi-inventory')),flags.get('audit-target')):parse(flags.get('audit-capture'));
 const result={coverage:auditCoverage(input),delta:flags.has('audit-before')?auditDelta(parse(flags.get('audit-before')),input):null,plan:flags.has('audit-assumptions')?planAudit(input,parse(flags.get('audit-assumptions'))):null};
 console.log(JSON.stringify(result,null,2));if(!result.coverage.declaredReviewComplete)process.exitCode=2;
}else if(flags.has('conflict-dossier')){
 if(flags.size!==(flags.has('official-version-capture')?4:3)+(flags.has('provision-review')?1:0)||flags.has('provision-review')&&!flags.has('official-version-capture')||!flags.has('reviewed-applicability')||flags.get('data-scope')!=='public')throw Error('conflict classification requires public offline inputs');
 const parse=path=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readCapture(path)));
 const dossier=parse(flags.get('conflict-dossier')),review=parse(flags.get('reviewed-applicability'));
 if(flags.has('official-version-capture')){
  const {replayConflictVersions}=await import('../relay/conflict-version-replay.mjs');
  const result=await replayConflictVersions(dossier,review,parse(flags.get('official-version-capture')),{provisionReview:flags.has('provision-review')?parse(flags.get('provision-review')):undefined});
  console.log(JSON.stringify(result,null,2));if(result.status!=='comparison_ready')process.exitCode=2;
 }else{
  const {classifyReviewedConflict}=await import('../relay/conflict-dossier.mjs');
  console.log(JSON.stringify(classifyReviewedConflict(dossier,review),null,2));
 }
}else if(flags.has('reviewed-applicability')||flags.has('official-version-capture')||flags.has('provision-review'))throw Error('reviewed applicability or version capture requires conflict dossier');
else if(flags.has('search-capture')){
 if(flags.get('data-scope')!=='public'||[...flags.keys()].some(k=>!['search-capture','exa-capture','encoder-ranking','data-scope'].includes(k))||flags.has('encoder-ranking')&&!flags.has('exa-capture'))throw Error('search capture requires explicit public scope and is offline only');
 const bytes=readCapture(flags.get('search-capture'));
 const result=flags.has('exa-capture')?compareSearchCaptures(bytes,readCapture(flags.get('exa-capture')),{dataScope:'public',encoderBytes:flags.has('encoder-ranking')?readCapture(flags.get('encoder-ranking')):undefined}):importOpenAISearchCapture(bytes,{dataScope:'public'});
 console.log(JSON.stringify(result,null,2));if(!['candidates_ready','comparison_ready'].includes(result.status))process.exitCode=2;
}else if(['data-scope','exa-capture','encoder-ranking'].some(k=>flags.has(k)))throw Error('capture flags require search capture');
else if(flags.has('compile')){
 if(flags.has('manifest')||flags.has('prepare')||flags.has('execute'))throw Error('compile is offline only');
 console.log(JSON.stringify(compileInvestigation(flags.get('compile'),flags.get('language')??'en',flags.get('profile')??'general'),null,2));
}else{
 const path=flags.get('manifest');if(typeof path!=='string'||flags.has('language')||!statSync(path).isFile()||statSync(path).size>32768)throw Error('bounded manifest file required');
 const input=JSON.parse(readFileSync(path,'utf8'));const plan=normalizeInvestigation(input);
 if(!flags.has('prepare')&&!flags.has('execute'))console.log(JSON.stringify({...plan,mode:'offline-plan',providerCalls:0},null,2));
 else{
  if(flags.has('prepare')&&flags.has('execute')||flags.has('prepare')&&flags.get('prepare')!==true)throw Error('choose prepare or explicit execute budget');
  const value=flags.get('execute'),budget=value===undefined?0:typeof value==='string'&&/^[1-6]$/.test(value)?Number(value):NaN;
  if(!Number.isInteger(budget)||budget>plan.tasks.length)throw Error('explicit --execute=1..6 bounded by facets required');
  const call=taskClient();
  const result=await runInvestigation(input,call,{advanceBudget:budget,readbackParallelism});console.log(JSON.stringify(result,null,2));if(result.reviewStatus!=='facet_evidence_ready')process.exitCode=2;
 }
}
