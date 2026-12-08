#!/usr/bin/env node
/** Owner-local read-only recipient for the existing non-browser task API.
 * No task creation/advance, provider request, timer, credential output or remote host.
 */
import { projectResearchTable } from "../relay/research-table.mjs";
import { projectResearchBundle } from "../src/memory/researchBundle.mjs";
import { projectResearchReport } from "../src/memory/researchReport.mjs";
import { projectResearchHistory } from "../src/memory/researchHistory.mjs";
import { canonicalJson, sha256Hex } from "../src/lib/council.ts";
import { restoreDataset } from "../../../../services/evidence-kit/src/dataset.mjs";

const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===keys.split(",").sort().join(",");
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const digest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const revision=v=>Number.isSafeInteger(v)&&v>=1;
const require=(ok)=>{if(!ok)throw Error("invalid or inconsistent capture");};
const authority=v=>v?.authority==="advisory-only"&&v.humanReviewRequired===true&&v.trainingEligible===false&&v.publicationEligible===false&&v.externalActionExecuted===false;
async function bytes(source,max){
 let total=0;const parts=[];
 for await(const part of source){total+=part.length;if(total>max)throw Error("byte limit");parts.push(part);}
 return new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts));
}
async function main(){
 require(process.argv.length===2);
 const input=JSON.parse(await bytes(process.stdin,1024*1024));
 const token=process.env.BUTLER_PUBLIC_RESEARCH_TOKEN,port=Number(process.env.RELAY_PORT??8787);
 require(typeof token==="string"&&/^[A-Za-z0-9_.~-]{32,256}$/.test(token)&&Number.isInteger(port)&&port>=1&&port<=65535);
 const deadline=AbortSignal.timeout(120000);let responseBytes=0;
 const call=async body=>{
  // Do not expose a caller-controlled path or URL to this authenticated transport.
  require(["collect","history","snapshot"].includes(body.op));
  const r=await fetch("http://127.0.0.1:"+port+"/api/agent/tasks",{method:"POST",
   headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body),
   redirect:"error",signal:AbortSignal.any([deadline,AbortSignal.timeout(15000)])});
  require(r.ok&&r.headers.get("content-type")?.startsWith("application/json")&&r.body);
  const raw=await bytes(r.body,Math.min(8*1024*1024,16*1024*1024-responseBytes));
  responseBytes+=Buffer.byteLength(raw,"utf8");
  return JSON.parse(raw);
 };
 if(["collection","table","report","bundle"].includes(input?.mode)){
  require(exact(input,input.mode==="collection"?"mode,items":"mode,items,plan")&&Array.isArray(input.items)&&input.items.length>=2&&input.items.length<=6&&
   input.items.every(x=>exact(x,"id,expectedRevision,snapshotDigest")&&uuid(x.id)&&revision(x.expectedRevision)&&digest(x.snapshotDigest))&&
   new Set(input.items.map(x=>x.id)).size===input.items.length);
  const collection=await call({op:"collect",items:input.items});
  require(exact(collection,"schema,authority,humanReviewRequired,trainingEligible,publicationEligible,externalActionExecuted,items,collectionDigest")&&
   collection.schema==="butler.research-collection/v1"&&authority(collection)&&Array.isArray(collection.items)&&collection.items.length===input.items.length&&digest(collection.collectionDigest));
  const {collectionDigest,...body}=collection;
  require(collectionDigest===await sha256Hex(canonicalJson(body)));
  const byId=new Map(input.items.map(x=>[x.id,x]));
  let last="";
  for(const item of collection.items){
   require(exact(item,"taskId,revision,taskState,retention,snapshot,dataset")&&uuid(item.taskId)&&item.taskId>last&&byId.has(item.taskId));
   last=item.taskId;const ref=byId.get(item.taskId);
   require(item.revision===ref.expectedRevision&&item.snapshot?.snapshotDigest===ref.snapshotDigest&&digest(item.snapshot?.resultDigest)&&
    ["legacy_prefix_unavailable","retained_since_creation"].includes(item.retention));
   const data=await restoreDataset(item.dataset),source=data.manifest().source;
   require(source.sha256===item.snapshot.resultDigest&&source.adapter.id==="butler.research-task"&&source.adapter.version==="1"&&source.rights.kind==="unknown");
  }
  if(input.mode==="bundle")return await projectResearchBundle(collection,input.plan);
  if(input.mode==="report")return await projectResearchReport(collection,input.plan);
  return input.mode==="table"?await projectResearchTable(collection,input.plan):collection;
 }
 if(input?.mode==="history"){
  require(exact(input,"mode,id,expectedRevision")&&uuid(input.id)&&revision(input.expectedRevision));
  const ref={id:input.id,expectedRevision:input.expectedRevision},history=await call({op:"history",...ref});
  require(history?.schema==="butler.research-history/v1"&&authority(history)&&history.taskId===ref.id&&history.revision===ref.expectedRevision&&
   Array.isArray(history.snapshots)&&history.snapshots.length<=30&&history.snapshots.every(x=>digest(x?.snapshotDigest))&&
   new Set(history.snapshots.map(x=>x.snapshotDigest)).size===history.snapshots.length);
  const snapshots=[];
  // Bound exact observations to the supplied revision. A stale read refuses the entire result.
  for(const meta of history.snapshots)snapshots.push(await call({op:"snapshot",...ref,snapshotDigest:meta.snapshotDigest}));
  const final=await call({op:"history",...ref});
  require(canonicalJson(final)===canonicalJson(history));
  return await projectResearchHistory(history,snapshots);
 }
 throw Error("unsupported mode");
}
try{process.stdout.write(JSON.stringify(await main())+"\n");}
catch{process.stderr.write("Butler research review refused: invalid, stale, unavailable or unverified input.\n");process.exitCode=2;}
