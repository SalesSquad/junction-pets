import {createHash} from "node:crypto";
import {planOriginalTestReceipt,reviewOriginalTestReceipt} from "./originalTestReceipt.mjs";

const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/u.test(x);
const repo=x=>typeof x==="string"&&/^[\w.-]{1,60}\/[\w.-]{1,75}$/u.test(x)&&!x.split("/").some(y=>y==="."||y==="..");
const path=x=>typeof x==="string"&&x.length<320&&/^[\w./-]+$/u.test(x)&&!x.split("/").some(y=>!y||y==="."||y==="..");
const keys=new Set(["repository","number","sourceOwner","testPath","testName","runner","targetRevision"]);
const hold=state=>({state,productionVerified:false,actionAuthorized:false});
function selection(x){
 if(!x||Object.keys(x).some(k=>!keys.has(k))||!repo(x.repository)||!Number.isSafeInteger(x.number)||x.number<1||
 typeof x.sourceOwner!=="string"||!/^[\w-]{1,39}$/u.test(x.sourceOwner)||!path(x.testPath)||
 typeof x.testName!=="string"||!x.testName.isWellFormed()||!x.testName.length||x.testName.length>239||
 /[\u0000-\u001f#]/u.test(x.testName)||(x.targetRevision!==undefined&&!sha(x.targetRevision))||
 (x.runner!==undefined&&x.runner!=="cargo-libtest"))throw Error("invalid receipt selection");
 if(x.runner==="cargo-libtest"&&(!/^(?:[\w.-]+\/)*tests\/[\w-]+\.rs$/u.test(x.testPath)||
   !/^[A-Za-z0-9_:]+$/u.test(x.testName)))throw Error("invalid Cargo receipt selection");
 return Object.freeze({...x});
}
function grant(x,repository){
 if(!x||x.repository!==repository||x.scope!=="read-original-test-receipt"||
   typeof x.actor!=="string"||!x.actor||typeof x.epoch!=="string"||!x.epoch)return null;
 return [x.actor,x.epoch];
}
function declares(text,name,runner,blob){
 if(typeof text!=="string"||!text.isWellFormed()||Buffer.byteLength(text)>256*1024)return false;
 const bytes=Buffer.from(text,"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==blob)return false;
 const literal=name.replace(/[.*+?^\u0024{}()|[\]\\]/gu,"\\\u0024&");
 const rule=runner==="cargo-libtest"
  ?new RegExp("^\\s*(?:async\\s+)?fn\\s+"+literal+"\\s*\\(","u")
  :new RegExp("^\\s*(?:test|it)\\(\\s*([\"'\u0060])"+literal+"\\1\\s*,","u");
 return text.split(/\r?\n/u).filter(line=>rule.test(line)).length===1;
}

// This is the receiving adapter, not an ingress. Hooks must be provided by
// one existing authenticated caller, never by client arguments or a token
// forwarded from the request. They expose only typed read operations.
export async function receiveOriginalTestReceipt(input,io){
 const s=selection(input),{targetRevision,...request}=s, r=s.repository;
 const first=async()=>grant(await io.authorize(s),r);
 let admitted;
 try{admitted=await first();}catch{return hold("held_authority_unavailable");}
 if(!admitted)return hold("held_authority_denied");
 try{
  const [pr,discussion]=await Promise.all([io.readMergedPr(r,s.number),io.readCompleteDiscussion(r,s.number)]);
  const plan=planOriginalTestReceipt(request,pr,discussion);
  if(plan.state!=="authorized_reader_lookup_required")return hold(plan.state);
  const [testedCommit,mergedCommit,source,target]=await Promise.all([
   io.readCommit(r,pr.head),io.readCommit(r,pr.merge),io.readTrackedFile(r,pr.head,s.testPath),
   targetRevision?io.readCommit(r,targetRevision):null
  ]);
  if(![testedCommit,mergedCommit,...(targetRevision?[target]:[])].every(x=>x?.repository===r)||
    source?.repository!==r||source.revision!==pr.head||source.path!==s.testPath||!sha(source.blob)||
    !declares(source.text,s.testName,s.runner,source.blob))return hold("held_named_source_unobserved");
  if(targetRevision&&target.sha!==targetRevision)return hold("held_target_revision_unobserved");
  // No log data is disclosed on the basis of an old grant. Host read hooks
  // must independently enforce repository/tenant scope on each operation.
  if(JSON.stringify(await first())!==JSON.stringify(admitted))return hold("held_authority_changed");
  const rows=await Promise.allSettled(plan.lookups.map(({host,job})=>io.readOriginalJob(r,pr.head,host,job)));
  if(JSON.stringify(await first())!==JSON.stringify(admitted))return hold("held_authority_changed");
  if(rows.some(x=>x.status!=="fulfilled"||!x.value))return hold("held_original_job_read_incomplete");
  const evidence=reviewOriginalTestReceipt({request,pr,discussion,testedCommit,mergedCommit,
   receipts:rows.map(x=>x.value),...(targetRevision?{target:{repository:r,expectedRevision:targetRevision,commit:target}}:{})});
  return {...evidence,testBlob:source.blob,testSource:"https://github.com/"+r+"/blob/"+pr.head+"/"+s.testPath};
 }catch{return hold("held_unverified_reader_input");}
}
