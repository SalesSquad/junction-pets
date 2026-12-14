#!/usr/bin/env node
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {prepareScopedDiscovery,auditScopedLocalSources,replayScopedLocalAudit,replayScopedNegativeKnowledge,planScopedAuditRefresh} from "../src/research/scopedSourceAudit.mjs";
try{
 const args=process.argv.slice(2);let modelDir=null,chunked=false;
 if(args.length){if(args.length!==2||!["--e5-model-dir","--e5-chunked-model-dir"].includes(args[0])||!args[1])throw Error("usage");modelDir=args[1];chunked=args[0]==="--e5-chunked-model-dir";}
 let size=0;const chunks=[];
 for await(const p of process.stdin){size+=p.length;if(size>16*1024*1024)throw Error("input limit");chunks.push(p);}
 const r=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
 const plan=r?.mode==="plan-refresh";
 if(!r||Object.keys(r).sort().join(",")!==(plan?"input,mode":r.mode==="audit"?"input,mode":"audit,input,mode")||
    !["audit","replay","negative-replay","plan-refresh"].includes(r.mode))throw Error("request");
 if((plan||r.mode==="negative-replay")&&modelDir)throw Error("local evidence operation is offline only");
 const options={};
 if(modelDir){
  const p=prepareScopedDiscovery(r.input,{chunked}),helper=fileURLToPath(new URL("./local-e5-discovery.py",import.meta.url));
  // Fixed local helper, active task-local Python environment; no shell, network or arbitrary callback.
  const out=spawnSync("python3",[helper,"--model-dir",modelDir,"--input-sha256",p.inputSha256,...(chunked?["--chunked"]:[])],{input:p.bytes,timeout:120000,maxBuffer:1024*1024,encoding:"utf8",env:{...process.env,HF_HUB_OFFLINE:"1",TRANSFORMERS_OFFLINE:"1"}});
  if(out.status===0){try{options.e5Receipt=JSON.parse(out.stdout);}catch{options.e5Unavailable=true;}}
  else options.e5Unavailable=true;
 }else if(!plan&&r.mode!=="audit"){
  options.e5Receipt=r.audit?.discoveryReceipt??null;options.e5Unavailable=r.audit?.discoveryUnavailable??false;
 }
 const result=plan?await planScopedAuditRefresh(r.input):
  r.mode==="audit"?await auditScopedLocalSources(r.input,options):
  r.mode==="negative-replay"?await replayScopedNegativeKnowledge(r.input,r.audit,options):
  await replayScopedLocalAudit(r.input,r.audit,options);
 const output=JSON.stringify(result)+"\n";if(Buffer.byteLength(output)>15*1024*1024)throw Error("output limit");
 process.stdout.write(output);
}catch{process.stderr.write("Butler scoped local source audit refused invalid or inconsistent input.\n");process.exitCode=2;}
