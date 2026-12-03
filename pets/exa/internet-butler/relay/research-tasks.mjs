/** Durable public-research task state. This is not an action authority.
 * The existing request-local Council still mediates each provider call.
 * No daemon, external write, credential storage, or automatic retry.
 */
import { DatabaseSync } from "node:sqlite";
import { constants, openSync, closeSync, fstatSync, lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { canonicalJson, sha256Hex } from "../src/lib/council.ts";
import { THRESHOLDS } from "../src/lib/judge.ts";
import { validatePublicResearchInput } from "./public-research.mjs";

const ZERO="0".repeat(64), MAX_RESULT=256*1024;
const hash=x=>sha256Hex(canonicalJson(x));
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const text=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
const number=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const error=(status,error)=>({status,error});
const okay=body=>({status:200,body});
const terminal=new Set(["completed","cancelled","expired"]);
const externalDenied=new Set(["action.send","exa.contents"]);
const allowedCapabilities=new Set(["exa.search","typesafe.judge","writer.hosted"]);

function privateDatabase(path){
 if(typeof path!=="string"||!isAbsolute(path)||path!==resolve(path))throw Error("absolute private task database path required");
 const dir=dirname(path), d=lstatSync(dir);
 if(!d.isDirectory()||d.isSymbolicLink()||realpathSync(dir)!==dir||(d.mode&0o077)!==0||d.uid!==process.getuid())throw Error("task database requires an existing owner-only real directory");
 const fd=openSync(path,constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
 try{
  const f=fstatSync(fd);
  if(!f.isFile()||f.nlink!==1||(f.mode&0o077)!==0||f.uid!==process.getuid())throw Error("task database must be an owner-only regular file");
 }finally{closeSync(fd);}
 const db=new DatabaseSync(path);
 db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;");
 db.exec("CREATE TABLE IF NOT EXISTS research_jobs(id TEXT PRIMARY KEY, request_key TEXT NOT NULL UNIQUE, spec_hash TEXT NOT NULL, rev INTEGER NOT NULL, state TEXT NOT NULL, due INTEGER, lease INTEGER, updated INTEGER NOT NULL, data TEXT NOT NULL); CREATE INDEX IF NOT EXISTS research_jobs_due ON research_jobs(state,due);");
 return db;
}

async function verifiedObservation(body){
 if(!object(body)||body.schema!=="butler.public-research/v1"||body.status!=="research_ready"||
    body.authority!=="advisory-only"||body.humanReviewRequired!==true||body.externalActionExecuted!==false||
    body.receiptChainVerified!==true||body.omittedClaimCount!==0||!Array.isArray(body.claims)||!body.claims.length||
    body.claims.length>16||!Array.isArray(body.sources)||!Array.isArray(body.receipts)||
    !body.receipts.length||body.receipts.length>256||!object(body.proposal)||
    body.proposal.kind!=="human-review-draft"||body.proposal.executed!==false||body.proposal.requiresApproval!==true||body.proposal.recipient!==null)return null;
 if(Buffer.byteLength(JSON.stringify(body))>MAX_RESULT)return null;
 let prev=ZERO,seq=0,searchAllowed=0,judgeAllowed=0;
 for(const receipt of body.receipts){
  if(!object(receipt))return null;
  const {hash:actual,...unsigned}=receipt;
  if(!hex(actual)||receipt.seq!==++seq||receipt.prevHash!==prev||actual!==await hash(unsigned))return null;
  if(externalDenied.has(receipt.capability)||!allowedCapabilities.has(receipt.capability)||receipt.kind!=="allowed")return null;
  if(!hex(receipt.payloadHash)||!Array.isArray(receipt.fields)||!number(receipt.bytes,1,1024*1024))return null;
  if(receipt.capability==="exa.search")searchAllowed++;
  if(receipt.capability==="typesafe.judge")judgeAllowed++;
  prev=actual;
 }
 if(searchAllowed!==1||judgeAllowed<2)return null;
 const sources=new Map();
 for(const s of body.sources){
  if(!object(s)||!text(s.id,512)||sources.has(s.id)||!text(s.url,4096)||!text(s.title,2000)||s.provenance!=="LIVE"||!object(s.judgment))return null;
  try{const u=new URL(s.url);if(u.protocol!=="https:"||u.username||u.password||u.port)return null;}catch{return null;}
  if(typeof s.judgment.injection!=="number"||!Number.isFinite(s.judgment.injection)||s.judgment.injection<0||s.judgment.injection>=THRESHOLDS.no)return null;
  sources.set(s.id,s);
 }
 const bindings=[];
 for(const c of body.claims){
  if(!object(c)||c.verdict!=="supported"||c.needsReview!==false||!text(c.text,16000)||!text(c.quote,16000)||
     typeof c.probability!=="number"||!Number.isFinite(c.probability)||c.probability<THRESHOLDS.citationAccept||c.probability>1||!object(c.evidence))return null;
  const e=c.evidence,s=sources.get(c.sourceId);
  if(!s||e.url!==s.url||!number(e.highlightIndex,0,1000)||!text(e.highlight,16000)||!e.highlight.includes(c.quote)||
     !hex(e.sourceSha256)||e.quoteSha256!==await sha256Hex(c.quote)||e.highlightSha256!==await sha256Hex(e.highlight))return null;
  // Exact content, not provider-generated IDs or timestamps. A change is
  // a changed captured excerpt, NOT a proven change in the real world.
  bindings.push({url:s.url,quoteSha256:e.quoteSha256,highlightSha256:e.highlightSha256});
 }
 if(body.proposal.body!==body.claims.map(c=>c.text).join("\n"))return null;
 const keys=[...new Set(bindings.map(canonicalJson))].sort();
 return {evidenceDigest:await hash(keys),keys,resultDigest:await hash(body),receiptRoot:prev,body};
}

export function createResearchTasks({research,path,clock=()=>Date.now(),leaseMs=10*60*1000,maxJobs=200}={}){
 const enabled=!!research?.enabled&&typeof path==="string"&&path.length>0;
 if(!enabled)return {enabled:false,admit:()=>error(503,"durable public research is disabled"),run:async()=>error(503,"durable public research is disabled"),close(){}};
 if(!number(leaseMs,1,60*60*1000)||!number(maxJobs,1,1000))throw Error("invalid task engine limits");
 const db=privateDatabase(path);
 const find=db.prepare("SELECT data FROM research_jobs WHERE id=?");
 const byKey=db.prepare("SELECT data,spec_hash FROM research_jobs WHERE request_key=?");
 const insert=db.prepare("INSERT INTO research_jobs(id,request_key,spec_hash,rev,state,due,lease,updated,data) VALUES(?,?,?,?,?,?,?,?,?)");
 const update=db.prepare("UPDATE research_jobs SET rev=?,state=?,due=?,lease=?,updated=?,data=? WHERE id=? AND rev=?");
 const load=id=>{const r=find.get(id);return r?JSON.parse(r.data):null;};
 const save=(j,prior)=>{
  j.rev=prior+1;
  j.updatedAt=clock();
  const r=update.run(j.rev,j.state,j.dueAt,j.leaseUntil,j.updatedAt,JSON.stringify(j),j.id,prior);
  if(r.changes!==1)throw Error("task revision conflict");
  return j;
 };
 const txn=fn=>{db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r;}catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}};
 const getView=j=>({...j,schema:"butler.research-task/v1",authority:"advisory-only",externalActionExecuted:false,
  recoverable:j.state==="running"&&j.leaseUntil<=clock(),expired:j.expiresAt<=clock()});
 const lite=j=>({id:j.id,rev:j.rev,state:j.state,dueAt:j.dueAt,expiresAt:j.expiresAt,attempts:j.attempts,maxRuns:j.spec.maxRuns,
  recoverable:j.state==="running"&&j.leaseUntil<=clock(),observationDigest:j.observation?.evidenceDigest??null,change:j.observation?.change??null});
 function admit(req){return research.admit(req);}
 function validId(id){return typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);}
 async function run(req,b){
  const denial=admit(req);if(denial)return denial;
  if(!object(b)||typeof b.op!=="string")return error(400,"invalid task operation");
  if(b.op==="create"){
   if(!exact(b,"op,requestKey,input,maxRuns,intervalMinutes,ttlMinutes")||!text(b.requestKey,64)||!/^[A-Za-z0-9_-]{16,64}$/.test(b.requestKey)||
      !number(b.maxRuns,1,30)||!number(b.intervalMinutes,0,10080)||!number(b.ttlMinutes,1,43200)||
      (b.maxRuns>1&&(b.intervalMinutes<60||b.ttlMinutes<=b.intervalMinutes))||
      (b.maxRuns===1&&b.intervalMinutes!==0))return error(400,"bounded task specification required");
   const invalid=validatePublicResearchInput(b.input);if(invalid)return invalid;
   const spec={input:{dataScope:"public",question:b.input.question.trim()},maxRuns:b.maxRuns,intervalMinutes:b.intervalMinutes,ttlMinutes:b.ttlMinutes};
   const specHash=await hash(spec);
   return txn(()=>{
    const prior=byKey.get(b.requestKey);
    if(prior)return prior.spec_hash===specHash?okay(getView(JSON.parse(prior.data))):error(409,"idempotency key already bound to different terms");
    if(db.prepare("SELECT COUNT(*) AS n FROM research_jobs").get().n>=maxJobs)return error(409,"local task capacity reached; operator retention review required");
    const now=clock(),j={id:randomUUID(),requestKey:b.requestKey,spec,specHash,rev:1,state:"queued",attempts:0,createdAt:now,updatedAt:now,expiresAt:now+b.ttlMinutes*60000,dueAt:now,leaseUntil:null,attemptId:null,observation:null,previousObservation:null,feedback:null,feedbackHistory:[],lastAttempt:null};
    insert.run(j.id,j.requestKey,j.specHash,j.rev,j.state,j.dueAt,j.leaseUntil,j.updatedAt,JSON.stringify(j));
    return {status:201,body:getView(j)};
   });
  }
  if(b.op==="due"){
   if(!exact(b,"op,limit")||!number(b.limit,1,50))return error(400,"bounded due query required");
   const jobs=db.prepare("SELECT data FROM research_jobs WHERE state IN ('queued','waiting') AND due<=? ORDER BY due,id LIMIT ?").all(clock(),maxJobs).map(r=>JSON.parse(r.data)).filter(j=>j.expiresAt>clock()&&j.attempts<j.spec.maxRuns).slice(0,b.limit);
   return okay({schema:"butler.research-tasks-due/v1",jobs:jobs.map(lite)});
  }
  if(b.op==="get"||b.op==="verify"){
   if(!exact(b,"op,id")||!validId(b.id))return error(400,"invalid task ID");
   const j=load(b.id);if(!j)return error(404,"task not found");
   if(j.specHash!==await hash(j.spec))return error(409,"stored task specification integrity failure");
   if(j.observation){
    const checked=await verifiedObservation(j.observation.body);
    if(!checked||checked.resultDigest!==j.observation.resultDigest||checked.evidenceDigest!==j.observation.evidenceDigest||
       checked.receiptRoot!==j.observation.receiptRoot||canonicalJson(checked.keys)!==canonicalJson(j.observation.keys))return error(409,"stored observation integrity failure");
   }
   return b.op==="verify"?okay({id:j.id,revision:j.rev,observationPresent:!!j.observation,observationIntegrity:j.observation?"verified":"not_present",authority:"advisory-only"}):okay(getView(j));
  }
  if(!validId(b.id)||!number(b.expectedRevision,1,Number.MAX_SAFE_INTEGER))return error(400,"task ID and expected revision required");
  if(b.op==="feedback"){
   if(!exact(b,"op,id,expectedRevision,observationDigest,label")||!hex(b.observationDigest)||!["useful","not_useful"].includes(b.label))return error(400,"bound operator feedback required");
   return txn(()=>{
    const j=load(b.id);if(!j)return error(404,"task not found");
    if(j.rev!==b.expectedRevision||j.observation?.evidenceDigest!==b.observationDigest||j.state==="running")return error(409,"stale observation or active task");
    if(j.feedback?.resultDigest===j.observation.resultDigest)return j.feedback.label===b.label?okay(getView(j)):error(409,"feedback already recorded for observation");
    j.feedback={resultDigest:j.observation.resultDigest,evidenceDigest:b.observationDigest,label:b.label,at:clock(),kind:"operator-usefulness-not-ground-truth"};
    j.feedbackHistory=[...(j.feedbackHistory??[]),j.feedback].slice(-30);
    return okay(getView(save(j,j.rev)));
   });
  }
  if(b.op==="cancel"){
   if(!exact(b,"op,id,expectedRevision"))return error(400,"invalid cancellation");
   return txn(()=>{
    const j=load(b.id);if(!j)return error(404,"task not found");
    if(j.rev!==b.expectedRevision)return error(409,"stale revision");
    if(j.state==="cancelled")return okay(getView(j));
    if(j.state==="running"&&j.leaseUntil>clock())return error(409,"research attempt in flight; no cancellation claim");
    if(terminal.has(j.state))return error(409,"task already terminal");
    j.state="cancelled";j.dueAt=null;j.leaseUntil=null;j.attemptId=null;
    return okay(getView(save(j,j.rev)));
   });
  }
  if(!["advance","resume"].includes(b.op)||!exact(b,"op,id,expectedRevision"))return error(400,"unknown task operation");
  const snapshot=load(b.id);
  if(snapshot&&snapshot.specHash!==await hash(snapshot.spec))return error(409,"stored task specification integrity failure");
  const started=txn(()=>{
   const j=load(b.id);if(!j)return error(404,"task not found");
   if(j.rev!==b.expectedRevision||snapshot?.rev!==j.rev||snapshot.specHash!==j.specHash||canonicalJson(snapshot.spec)!==canonicalJson(j.spec))return error(409,"stale revision; read task first");
   const now=clock();
   if(terminal.has(j.state))return error(409,"task already terminal");
   if(j.state==="running"&&j.leaseUntil>now)return error(409,"research attempt in flight");
   if(now>=j.expiresAt){j.state="expired";j.dueAt=null;j.leaseUntil=null;j.attemptId=null;return okay(getView(save(j,j.rev)));}
   if(j.attempts>=j.spec.maxRuns)return error(409,"attempt budget exhausted; no automatic retry");
   const needsResume=j.state==="running"||j.state==="unknown"||j.state==="review_required";
   if(needsResume!==(b.op==="resume"))return error(409,needsResume?"explicit resume required; previous outcome may be unknown":"advance required for scheduled task");
   if(!needsResume&&j.dueAt>now)return error(409,"task is not due");
   if(db.prepare("SELECT 1 FROM research_jobs WHERE state='running' AND lease>? LIMIT 1").get(now))return error(429,"one durable research attempt at a time");
   j.attempts++;j.state="running";j.dueAt=null;j.leaseUntil=now+leaseMs;j.attemptId=randomUUID();
   j.lastAttempt={id:j.attemptId,startedAt:now,finishedAt:null,outcome:"pending"};
   save(j,j.rev);
   return {job:j};
  });
  if(!started.job)return started;
  const j=started.job;
  // The attempt is durably reserved BEFORE external research. A crash leaves
  // it uncertain, never "success"; re-entry requires explicit resume + budget.
  let response,verified=null;
  try{response=await research.run(req,j.spec.input);if(response.status===200)verified=await verifiedObservation(response.body);}catch{}
  return txn(()=>{
   const current=load(j.id);
   if(!current||current.rev!==j.rev||current.attemptId!==j.attemptId||current.state!=="running")return error(409,"attempt superseded; result not committed");
   const now=clock();
   current.leaseUntil=null;current.attemptId=null;
   current.lastAttempt={...current.lastAttempt,finishedAt:now,outcome:verified?"verified_advisory":response?.status===200?"review_required":"unknown"};
   if(now>=current.expiresAt){
    current.state="expired";current.dueAt=null;current.lastAttempt.outcome="expired_during_attempt";
   }else if(verified){
    const prior=current.observation;
    const change=!prior?"initial":prior.evidenceDigest===verified.evidenceDigest?"unchanged":"evidence_changed";
    current.previousObservation=prior?{evidenceDigest:prior.evidenceDigest,resultDigest:prior.resultDigest,observedAt:prior.observedAt,keys:prior.keys}:null;
    current.observation={...verified,observedAt:now,change,added:verified.keys.filter(k=>!prior?.keys.includes(k)).length,removed:prior?prior.keys.filter(k=>!verified.keys.includes(k)).length:0};
    current.feedback=null;
    const due=now+current.spec.intervalMinutes*60000;
    if(current.attempts<current.spec.maxRuns&&due<current.expiresAt){current.state="waiting";current.dueAt=due;}
    else{current.state="completed";current.dueAt=null;}
   }else{
    // Do not overwrite the last good evidence with failed/partial retrieval.
    current.state=response?.status===200?"review_required":"unknown";current.dueAt=null;
   }
   return okay(getView(save(current,current.rev)));
  });
 }
 return {enabled,admit,run,close(){db.close();}};
}
