#!/usr/bin/env node
// Owner-local input only; no network, persistence, provider calls or grants.
import {parseArgs} from "node:util";
import {buildPortfolio,searchPortfolio} from "../src/memory/portfolio.mjs";
import {portfolioEvidenceRank} from "../src/memory/ranking.ts";
import {createPortfolioRuntime,readPinned,portfolioGenerationDiagnostic} from "../src/memory/portfolio-runtime.mjs";
const MAX_REQUEST=8192;
let checkGeneration=false;
async function stdio(runtime){
 let pending=Buffer.alloc(0);
 function reply(line){
  try{
   const input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(line));
   console.log(JSON.stringify({ok:true,result:runtime.query(input)}));
  }catch(error){const diagnostic=portfolioGenerationDiagnostic(error);console.log(JSON.stringify({ok:false,error:"portfolio lookup refused",...(diagnostic?{diagnostic}:{})}));}
 }
 for await(const chunk of process.stdin){
  let offset=0;
  while(offset<chunk.length){
   const end=chunk.indexOf(10,offset),stop=end<0?chunk.length:end;
   const part=chunk.subarray(offset,stop);
   if(pending.length+part.length>MAX_REQUEST)throw Error("portfolio request exceeds byte limit");
   pending=Buffer.concat([pending,part]);
   if(end<0)break;
   reply(pending);pending=Buffer.alloc(0);offset=end+1;
  }
 }
 if(pending.length)reply(pending);
}
try{
 const {values:v}=parseArgs({options:{registry:{type:"string"},"registry-blob":{type:"string"},catalog:{type:"string"},"catalog-blob":{type:"string"},reviews:{type:"string"},"reviews-blob":{type:"string"},query:{type:"string"},repo:{type:"string"},project:{type:"string"},limit:{type:"string"},archived:{type:"boolean"},candidates:{type:"boolean"},summary:{type:"boolean"},"capability-id":{type:"string"},"expected-revision":{type:"string"},"notes-root":{type:"string"},stdio:{type:"boolean"},"check-generation":{type:"boolean"}}});
 checkGeneration=v["check-generation"]===true;
 const input={query:v.query,repo:v.repo,project:v.project,limit:v.limit===undefined?8:Number(v.limit),includeArchived:v.archived,includeCandidates:v.candidates,summary:v.summary,capabilityId:v["capability-id"],expectedRevision:v["expected-revision"]};
 const manual=["registry","registry-blob","catalog","catalog-blob","reviews","reviews-blob"];
 if(v["notes-root"]!==undefined){
  if(manual.some(k=>v[k]!==undefined))throw Error("choose owner pointer or explicit input pins");
  const runtime=createPortfolioRuntime(v["notes-root"]);
  if(checkGeneration){
   if(v.stdio||["query","repo","project","limit","archived","candidates","summary","capability-id","expected-revision"].some(k=>v[k]!==undefined))throw Error("generation check accepts no query or stdio options");
   console.log(JSON.stringify(runtime.check(),null,2));
  }else if(v.stdio){
   if(["query","repo","project","limit","archived","candidates","summary","capability-id","expected-revision"].some(k=>v[k]!==undefined))throw Error("stdio accepts request options only on stdin");
   await stdio(runtime);
  }else console.log(JSON.stringify(runtime.query(input),null,2));
 }else{
  if(v.stdio||checkGeneration)throw Error("stdio and generation check require --notes-root");
  const p=buildPortfolio(readPinned(v.registry,v["registry-blob"]),readPinned(v.catalog,v["catalog-blob"]),readPinned(v.reviews,v["reviews-blob"]));
  const result=searchPortfolio(p,input,portfolioEvidenceRank);
  console.log(JSON.stringify({...result,sourceBlobs:{registry:v["registry-blob"],catalog:v["catalog-blob"],reviews:v["reviews-blob"]}},null,2));
 }
}catch(error){const diagnostic=portfolioGenerationDiagnostic(error);if(checkGeneration&&diagnostic){console.log(JSON.stringify(diagnostic,null,2));process.exitCode=2;}else{console.error("Portfolio lookup refused:",diagnostic?JSON.stringify(diagnostic):error.message);process.exitCode=1;}}
