#!/usr/bin/env node
// Local operator input only. No fetching, persistence, provider calls or grants.
import {openSync,readSync,closeSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseArgs} from "node:util";
import {buildPortfolio,searchPortfolio} from "../src/memory/portfolio.mjs";
import {lexicalRank} from "../src/memory/ranking.ts";
const MAX=16*1024*1024;
function readPinned(path,pin){
 if(typeof path!=="string"||!path||typeof pin!=="string"||!/^[0-9a-f]{40}$/.test(pin))throw Error("explicit file and Git blob pin required");
 const fd=openSync(path,"r");
 try{
  const bytes=Buffer.alloc(MAX+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got;}
  if(n>MAX)throw Error("portfolio input exceeds byte limit");
  const raw=bytes.subarray(0,n);
  if(createHash("sha1").update("blob "+n+"\0").update(raw).digest("hex")!==pin)throw Error("portfolio Git blob mismatch");
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
 }finally{closeSync(fd);}
}
try{
 const {values:v}=parseArgs({options:{registry:{type:"string"},"registry-blob":{type:"string"},catalog:{type:"string"},"catalog-blob":{type:"string"},reviews:{type:"string"},"reviews-blob":{type:"string"},query:{type:"string"},repo:{type:"string"},project:{type:"string"},limit:{type:"string"},archived:{type:"boolean"},candidates:{type:"boolean"}}});
 const p=buildPortfolio(readPinned(v.registry,v["registry-blob"]),readPinned(v.catalog,v["catalog-blob"]),readPinned(v.reviews,v["reviews-blob"]));
 const result=searchPortfolio(p,{query:v.query,repo:v.repo,project:v.project,limit:v.limit===undefined?8:Number(v.limit),includeArchived:v.archived,includeCandidates:v.candidates},lexicalRank);
 console.log(JSON.stringify({...result,sourceBlobs:{registry:v["registry-blob"],catalog:v["catalog-blob"],reviews:v["reviews-blob"]}},null,2));
}catch(error){console.error("Portfolio lookup refused:",error.message);process.exitCode=1;}
