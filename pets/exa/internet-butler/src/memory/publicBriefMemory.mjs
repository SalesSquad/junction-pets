/** Reviewed public research notes belong to the existing private Butler research DB.
 * No raw provider excerpt is retained by this adapter; notes are caller assertions, not verified claims.
 */
import {createHash} from "node:crypto";
import {privateDatabase} from "./privateResearchDatabase.mjs";
import {reviewPublicCaptures} from "../research/publicCaptureBrief.mjs";
import {lexicalRank} from "./ranking.ts";
import {canonicalJson} from "../lib/council.ts";
const digest=x=>createHash("sha256").update(canonicalJson(x)).digest("hex");
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const text=(x,n)=>typeof x==="string"&&x.isWellFormed()&&x.trim().length>0&&x.length<=n;
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const need=ok=>{if(!ok)throw Error("invalid reviewed research note");};
const RETENTION="reviewed-public-metadata-and-owner-note";
export function createPublicBriefMemory({path,clock=()=>Date.now(),maxRecords=200}){
 need(Number.isInteger(maxRecords)&&maxRecords>=1&&maxRecords<=1000);
 const db=privateDatabase(path);
 db.exec("CREATE TABLE IF NOT EXISTS research_public_briefs(id TEXT PRIMARY KEY, record_hash TEXT NOT NULL, data TEXT NOT NULL);");
 const get=db.prepare("SELECT id,record_hash,data FROM research_public_briefs WHERE id=?");
 const rows=db.prepare("SELECT id,record_hash,data FROM research_public_briefs ORDER BY id LIMIT ?");
 const count=db.prepare("SELECT COUNT(*) AS n FROM research_public_briefs");
 const put=db.prepare("INSERT INTO research_public_briefs(id,record_hash,data) VALUES(?,?,?)");
 function read(row){
  need(row&&hex(row.id)&&hex(row.record_hash)&&typeof row.data==="string"&&Buffer.byteLength(row.data)<=256*1024);
  const record=JSON.parse(row.data);
  need(record.id===row.id&&record.recordDigest===row.record_hash&&record.schema==="butler.reviewed-public-note/v1");
  const {recordDigest,...body}=record;need(digest(body)===recordDigest);
  need(digest({briefDigest:record.briefDigest,note:record.note,retention:record.retention})===record.id);
  return record;
 }
 async function retain(input){
  need(exact(input,"captureInput,expectedBriefDigest,note,retention")&&input.retention===RETENTION&&hex(input.expectedBriefDigest)&&text(input.note,2000));
  const brief=await reviewPublicCaptures(input.captureInput);need(brief.briefDigest===input.expectedBriefDigest&&brief.rows.length>0);
  const id=digest({briefDigest:brief.briefDigest,note:input.note,retention:input.retention});
  const retainedAt=clock();need(Number.isSafeInteger(retainedAt)&&retainedAt>=0);
  const body={schema:"butler.reviewed-public-note/v1",id,briefDigest:brief.briefDigest,retention:RETENTION,retainedAt,
   note:input.note,noteAuthority:"caller-asserted-reviewed-note",query:brief.query,
   sourceRefs:brief.rows.map(r=>({url:r.url,excerptSha256:r.excerptSha256,pins:r.pins,sourceCaptureDigests:r.sourceCaptureDigests})),
   providerExcerptFieldRetained:false,scope:"owner-private-public-research-metadata",rights:"unknown",trainingEligible:false,publicationEligible:false,
   semanticSupportEstablished:false,publisherBytesAuthenticated:false,sourceCurrentStateVerified:false,externalActionExecuted:false};
  const record={...body,recordDigest:digest(body)},encoded=JSON.stringify(record);need(Buffer.byteLength(encoded)<=256*1024);
  db.exec("BEGIN IMMEDIATE");
  try{
   const prior=get.get(id);
   if(prior){const existing=read(prior);db.exec("COMMIT");return {outcome:"duplicate",record:existing};}
   need(count.get().n<maxRecords);put.run(id,record.recordDigest,encoded);
   const confirmed=read(get.get(id));need(confirmed.recordDigest===record.recordDigest);
   db.exec("COMMIT");return {outcome:"committed",record:confirmed};
  }catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}
 }
 function recall(input){
  need(exact(input,"query,limit")&&text(input.query,512)&&Number.isInteger(input.limit)&&input.limit>=1&&input.limit<=20);
  const stored=rows.all(maxRecords+1);need(stored.length<=maxRecords);
  const records=stored.map(read),by=new Map(records.map(r=>[r.id,r]));
  const ids=lexicalRank(input.query,records.map(r=>({id:r.id,text:[r.query,r.note,...r.sourceRefs.map(x=>x.url)].join(" ")})));
  const body={schema:"butler.reviewed-public-note-recall/v1",authority:"advisory-only",scope:"caller-reviewed-local-notes-only",query:input.query,records:ids.slice(0,input.limit).map(id=>by.get(id)),
   storedRecords:records.length,matchingRecords:ids.length,providerCalls:0,modelCalls:0,sourceCurrentStateVerified:false,trainingEligible:false,publicationEligible:false,externalActionExecuted:false};
  return {...body,recallDigest:digest(body)};
 }
 return {retain,recall,close:()=>db.close()};
}
