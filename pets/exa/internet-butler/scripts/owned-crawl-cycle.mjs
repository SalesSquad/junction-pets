#!/usr/bin/env node
import {createHash} from "node:crypto";
import {openSync, fstatSync, readSync, closeSync, constants} from "node:fs";
import {acquireTechnicalCrawl,technicalSourceIDs,verifyTechnicalCrawl} from "../src/research/ownedTechnicalCrawler.mjs";
const [op,...a]=process.argv.slice(2);
const emit=x=>process.stdout.write(JSON.stringify(x)+"\n");
const fail=()=>{throw Error("usage: crawl <source-id> <limit> | list | retain <absolute-private-db> <expected-head-or-none> <bundle-file> <file-sha256> | status <absolute-private-db> <source-id> <limit> | export <absolute-private-db> <source-id> <limit> <expected-head>");};
function readPinned(file,pin){
 if(!/^[a-f0-9]{64}$/.test(pin))fail();
 const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const s=fstatSync(fd);if(!s.isFile()||s.size<1||s.size>16*1024*1024)fail();
  const bytes=Buffer.alloc(s.size+1);let n=0,r;
  while(n<bytes.length&&(r=readSync(fd,bytes,n,bytes.length-n,null))>0)n+=r;
  if(n!==s.size||createHash("sha256").update(bytes.subarray(0,n)).digest("hex")!==pin)fail();
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,n)));
 }finally{closeSync(fd);}
}
if(op==="list"&&a.length===0)emit(technicalSourceIDs());
else if(op==="crawl"&&a.length===2)emit(await acquireTechnicalCrawl(a[0],Number(a[1])));
else if(["retain","status","export"].includes(op)){
 const {createOwnedCrawlStore}=await import("../src/research/ownedCrawlStore.mjs");
 if(op==="retain"&&a.length===4){
  const bundle=await verifyTechnicalCrawl(readPinned(a[2],a[3])),store=createOwnedCrawlStore(a[0]);
  try{emit(await store.retain(bundle,a[1]==="none"?null:a[1]));}finally{store.close();}
 }else if(op==="status"&&a.length===3){
  const store=createOwnedCrawlStore(a[0]);try{emit(await store.status(a[1],Number(a[2])));}finally{store.close();}
 }else if(op==="export"&&a.length===4){
  const store=createOwnedCrawlStore(a[0]);try{emit(await store.exportCorpus(a[1],Number(a[2]),a[3]));}finally{store.close();}
 }else fail();
}else fail();
