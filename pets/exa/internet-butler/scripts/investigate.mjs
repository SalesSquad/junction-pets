#!/usr/bin/env node
import { readFileSync,statSync } from 'node:fs';
import {compileInvestigation,normalizeInvestigation,runInvestigation} from '../src/research/investigation.mjs';
const args=process.argv.slice(2), flags=new Map();
for(const a of args){const m=a.match(/^--(compile|language|manifest|prepare|execute)(?:=(.*))?$/);if(!m||flags.has(m[1]))throw Error('invalid or duplicate argument');flags.set(m[1],m[2]??true);}
if(flags.has('compile')){
 if(flags.has('manifest')||flags.has('prepare')||flags.has('execute'))throw Error('compile is offline only');
 console.log(JSON.stringify(compileInvestigation(flags.get('compile'),flags.get('language')??'en'),null,2));
}else{
 const path=flags.get('manifest');if(typeof path!=='string'||flags.has('language')||!statSync(path).isFile()||statSync(path).size>32768)throw Error('bounded manifest file required');
 const input=JSON.parse(readFileSync(path,'utf8'));const plan=normalizeInvestigation(input);
 if(!flags.has('prepare')&&!flags.has('execute'))console.log(JSON.stringify({...plan,mode:'offline-plan',providerCalls:0},null,2));
 else{
  if(flags.has('prepare')&&flags.has('execute')||flags.has('prepare')&&flags.get('prepare')!==true)throw Error('choose prepare or explicit execute budget');
  const value=flags.get('execute'),budget=value===undefined?0:typeof value==='string'&&/^[1-6]$/.test(value)?Number(value):NaN;
  if(!Number.isInteger(budget)||budget>plan.tasks.length)throw Error('explicit --execute=1..6 bounded by facets required');
  const token=process.env.BUTLER_PUBLIC_RESEARCH_TOKEN,port=Number(process.env.RELAY_PORT??8787);
  if(typeof token!=='string'||!/^[A-Za-z0-9_.~-]{32,256}$/.test(token)||!Number.isInteger(port)||port<1||port>65535)throw Error('existing authorized local task-service configuration required');
  const call=async b=>{const r=await fetch('http://127.0.0.1:'+port+'/api/agent/tasks',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(b),redirect:'error',signal:AbortSignal.timeout(b.op==='advance'?540000:10000)});if(!r.ok)throw Error('task service HTTP '+r.status);return r.json();};
  const result=await runInvestigation(input,call,{advanceBudget:budget});console.log(JSON.stringify(result,null,2));if(result.reviewStatus!=='facet_evidence_ready')process.exitCode=2;
 }
}
