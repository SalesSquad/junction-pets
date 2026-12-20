#!/usr/bin/env node
/** Explicit manual acquisition / offline export / review. No scheduler or implicit delivery. */
import {openSync,fstatSync,readSync,closeSync,constants} from "node:fs";
import {createHash} from "node:crypto";
import {acquireOwnedPortfolioSnapshot,verifyOwnedPortfolioSnapshot,projectOwnedRadar} from "../src/research/ownedPortfolioSnapshot.mjs";
const args=process.argv.slice(2),[op,...a]=args;
const emit=x=>process.stdout.write(JSON.stringify(x)+"\n");
const fail=()=>{throw Error("usage: capture <plan-json> | export <snapshot-file> <sha256> | radar <before-file> <before-sha256> <after-file> <after-sha256> <rules-json>");};
function pinned(file,pin){
 if(!/^[a-f0-9]{64}$/.test(pin))fail();
 const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const s=fstatSync(fd);
  if(!s.isFile()||s.size<1||s.size>16*1024*1024)fail();
  const b=Buffer.alloc(s.size+1);let n=0,r;
  while(n<b.length&&(r=readSync(fd,b,n,b.length-n,null))>0)n+=r;
  if(n!==s.size||createHash("sha256").update(b.subarray(0,n)).digest("hex")!==pin)fail();
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b.subarray(0,n)));
 }finally{closeSync(fd);}
}
if(op==="capture"&&a.length===1&&a[0].length<=4096)emit(await acquireOwnedPortfolioSnapshot(JSON.parse(a[0])));
else if(op==="export"&&a.length===2)emit((await verifyOwnedPortfolioSnapshot(pinned(a[0],a[1]))).corpus);
else if(op==="radar"&&a.length===5&&a[4].length<=16384)emit(await projectOwnedRadar(pinned(a[0],a[1]),pinned(a[2],a[3]),JSON.parse(a[4])));
else fail();
