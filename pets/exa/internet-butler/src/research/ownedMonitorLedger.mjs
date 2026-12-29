/** One-shot observation receiver and advisory Factory Signal command drafts.
 * Reuses existing private research DB; scheduler/approval/delivery are external.
 * No daemon, credential, hosted write, clock claim, or task-receipt impersonation. */
import {privateDatabase} from "../memory/privateResearchDatabase.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {verifyOwnedPortfolioSnapshot,projectOwnedRadar,normalizeOwnedPortfolioPlan,normalizeOwnedRadarRules,acquireOwnedPortfolioSnapshot} from "./ownedPortfolioSnapshot.mjs";

const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const idOK=v=>typeof v==="string"&&/^[a-z0-9][a-z0-9_-]{0,47}$/.test(v);
const need=x=>{if(!x)throw Error("invalid, stale, incompatible or corrupt owned monitor observation");};
const hash=x=>sha256Hex(canonicalJson(x));
const MAX_RUNS=30,MAX_MONITORS=100;
const FACTORY_IR="https://github.com/SalesSquad/factory/blob/1cea98606f1d539ef4a374c81c114c7089240cfa/factory/ir/examples/signal-board.ir.json";
function scope(plan,rules){return {plan:normalizeOwnedPortfolioPlan(plan),rules:normalizeOwnedRadarRules(rules)};}
async function signalDraft(monitorId,event){
 const id=await hash({monitorId,eventId:event.eventId});
 const title="Review web signal: "+event.rule.id;
 const detail="Advisory lexical match only; no verified chronology, relevance or world-change claim. Review cited capture before planning work.\n"+
  "Source: "+event.sourceUrl+"\nCapture SHA256: "+event.sourceCaptureDigest+"\nObservation: "+event.observedDifference+"\nEvent SHA256: "+event.eventId;
 need(title.length<=160&&detail.length<=4000);
 const command={type:"signal.create",id,title,detail,source:"Butler sovereign radar",urgency:"normal"};
 return {eventId:event.eventId,sourceUrl:event.sourceUrl,sourceCaptureDigest:event.sourceCaptureDigest,requestId:id,
  command,consumerContract:FACTORY_IR,requiresEditorAuthorization:true,automaticDelivery:false};
}
async function receipt(id,scope,snapshot,prior,seen){
 const specDigest=await hash(scope);
 const report=prior?await projectOwnedRadar(prior.snapshot,snapshot,scope.rules):null;
 const fresh=[],suppressed=[];
 for(const hit of report?.reports.flatMap(r=>r.matches)??[]){
  if(seen.has(hit.eventId)){suppressed.push(hit.eventId);continue;}
  seen.add(hit.eventId);fresh.push(await signalDraft(id,hit));
 }
 const body={schema:"butler.owned-monitor-observation/v1",monitorId:id,specDigest,sequence:(prior?.receipt.sequence??0)+1,
  previousHead:prior?.receipt.receiptDigest??null,snapshotDigest:snapshot.snapshotDigest,corpusDigest:snapshot.corpus.corpusDigest,
  reportDigest:report?.reportDigest??null,baseline:!prior,matchedCandidates:report?.reports.reduce((n,r)=>n+r.matchedCount,0)??0,
  selectedCandidates:(report?.reports.flatMap(r=>r.matches)??[]).length,selectionTruncated:report?.reports.some(r=>r.selectionTruncated)??false,
  suppressedEventIds:suppressed,drafts:fresh,authority:"advisory_observed_snapshot_difference_only",chronologyVerified:false,externalActionExecuted:false};
 return {...body,receiptDigest:await hash(body)};
}

export function createOwnedMonitorLedger(path){
 const db=privateDatabase(path);
 db.exec("CREATE TABLE IF NOT EXISTS owned_monitor_observations(monitor_id TEXT NOT NULL, seq INTEGER NOT NULL, spec TEXT NOT NULL, snapshot TEXT NOT NULL, receipt TEXT NOT NULL, PRIMARY KEY(monitor_id,seq));");
 const rows=db.prepare("SELECT * FROM owned_monitor_observations WHERE monitor_id=? ORDER BY seq");
 const count=db.prepare("SELECT COUNT(DISTINCT monitor_id) AS n FROM owned_monitor_observations");
 const insert=db.prepare("INSERT INTO owned_monitor_observations(monitor_id,seq,spec,snapshot,receipt) VALUES(?,?,?,?,?)");
 let busy=false;
 function enter(){need(!busy);busy=true;}
 function leave(){busy=false;}
 async function replay(id){
  need(idOK(id));const raw=rows.all(id);need(raw.length<=MAX_RUNS);
  let prior=null,seen=new Set(),drafts=[],spec=null;
  for(const [i,row] of raw.entries()){
   need(row.monitor_id===id&&row.seq===i+1);
   const snapshot=await verifyOwnedPortfolioSnapshot(JSON.parse(row.snapshot)),s=JSON.parse(row.spec);
   const checked=scope(s.plan,s.rules);
   need(canonicalJson(checked)===row.spec&&canonicalJson(checked.plan)===canonicalJson(snapshot.plan)&&(!spec||canonicalJson(spec)===row.spec));
   const expected=await receipt(id,checked,snapshot,prior,seen);
   need(canonicalJson(expected)===row.receipt);prior={snapshot,receipt:expected};spec=checked;
   drafts.push(...expected.drafts.map(d=>({...d,observationHead:expected.receiptDigest,sequence:expected.sequence})));
  }
  return {prior,spec,seen,drafts};
 }
 async function status(id){
  enter();try{
   const a=await replay(id);
   return {monitorId:id,state:a.prior?"retained":"empty",head:a.prior?.receipt.receiptDigest??null,sequence:a.prior?.receipt.sequence??0,
    spec:a.spec,latest:a.prior?.receipt??null,uniqueDraftCount:a.drafts.length,externalActionExecuted:false};
  }finally{leave();}
 }
 async function draftPage(id,expectedHead,offset=0,limit=25){
  need(hex(expectedHead)&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50);
  enter();try{
   const a=await replay(id);need(a.prior?.receipt.receiptDigest===expectedHead&&offset<=a.drafts.length);
   const page=a.drafts.slice(offset,offset+limit);
   return {monitorId:id,head:expectedHead,total:a.drafts.length,drafts:page,nextOffset:offset+page.length<a.drafts.length?offset+page.length:null,
    automaticDelivery:false,externalActionExecuted:false};
  }finally{leave();}
 }
 async function observe(id,expectedHead,raw,rules){
  need(idOK(id)&&(expectedHead===null||hex(expectedHead)));
  const snapshot=await verifyOwnedPortfolioSnapshot(raw),s=scope(snapshot.plan,rules);
  enter();let active=false;
  try{
   db.exec("BEGIN IMMEDIATE");active=true;
   const a=await replay(id),p=a.prior;
   need(!a.spec||canonicalJson(a.spec)===canonicalJson(s));
   if(p?.snapshot.snapshotDigest===snapshot.snapshotDigest&&(expectedHead===p.receipt.receiptDigest||expectedHead===p.receipt.previousHead)){
    db.exec("COMMIT");active=false;return {disposition:"already_retained",receipt:p.receipt};
   }
   need((p?.receipt.receiptDigest??null)===expectedHead&&(!p?count.get().n<MAX_MONITORS:p.receipt.sequence<MAX_RUNS));
   const r=await receipt(id,s,snapshot,p,a.seen);
   insert.run(id,r.sequence,canonicalJson(s),canonicalJson(snapshot),canonicalJson(r));
   db.exec("COMMIT");active=false;return {disposition:"retained",receipt:r};
  }finally{if(active)db.exec("ROLLBACK");leave();}
 }
 /** Called once by an existing owner scheduler/operator; preflight rejects stale config before requests.
  * Cross-process concurrent acquisition may repeat network reads, but CAS prevents duplicate retention. */
 async function tick(id,expectedHead,plan,rules,options={}){
  const s=scope(plan,rules),a=await status(id);
  need(a.head===expectedHead&&(!a.spec||canonicalJson(a.spec)===canonicalJson(s)));
  const snapshot=await acquireOwnedPortfolioSnapshot(s.plan,options);
  return observe(id,expectedHead,snapshot,s.rules);
 }
 return Object.freeze({status,observe,draftPage,tick,close:()=>{need(!busy);db.close();}});
}
