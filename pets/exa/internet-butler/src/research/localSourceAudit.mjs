/** Explicit owner-local literal research answers, via existing Evidence Kit.
 * Caller supplies immutable source bytes and exact selections; no semantic
 * inference, external lookup, note persistence, grant or human confirmation.
 */
import {createHash} from "node:crypto";
import {admitSource,createDataset} from "../../../../../services/evidence-kit/src/dataset.mjs";
import {createClaim} from "../../../../../services/evidence-kit/src/claim.mjs";
import {createReview} from "../../../../../services/evidence-kit/src/review.mjs";
import {exportPacket,replayPacket} from "../../../../../services/evidence-kit/src/packet.mjs";
import {canonicalJson} from "../lib/council.ts";
import {lexicalRank,finnishNominalRank} from "../memory/ranking.ts";
const hash=(v,algorithm="sha256")=>createHash(algorithm).update(v).digest("hex");
const digest=v=>hash(canonicalJson(v));
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const require=ok=>{if(!ok)throw Error("invalid owner-local source audit");};
const text=(s,max)=>typeof s==="string"&&s.isWellFormed()&&s.trim().length>0&&s.length<=max;
const id=s=>typeof s==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(s);
const compare=(a,b)=>a<b?-1:a>b?1:0;
const adapterId="butler.owner-local-literal-audit";
const rights={kind:"user_supplied",attribution:"Caller-supplied local source bytes; no publication or training rights inferred"};
function decodeSpan(bytes,start,end,max){
 require(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=bytes.length&&end-start<=max);
 const span=bytes.subarray(start,end);
 return {text:new TextDecoder("utf-8",{fatal:true}).decode(span),sha256:hash(span)};
}
function typed(type,literal){
 require(literal.trim()===literal&&text(literal,400));
 if(type==="text")return literal;
 if(type==="boolean"){require(literal==="true"||literal==="false");return literal==="true";}
 require(type==="integer"&&/^-?(0|[1-9][0-9]*)$/.test(literal)&&Number.isSafeInteger(Number(literal))&&!Object.is(Number(literal),-0));
 return Number(literal);
}
function normalize(input){
 require(exact(input,"sources,fields,challenger")&&["none","fi-nominal-research"].includes(input.challenger)&&
  Array.isArray(input.sources)&&input.sources.length>=1&&input.sources.length<=8&&Array.isArray(input.fields)&&input.fields.length>=1&&input.fields.length<=16);
 const sourceById=new Map(),sourceCoordinates=new Set(),entities=new Map(),fields=[];
 for(const s of input.sources){
  require(exact(s,"id,repository,revision,path,blobSha,sha256,text")&&id(s.id)&&!sourceById.has(s.id)&&typeof s.repository==="string"&&/^[\w.-]+\/[\w.-]+$/.test(s.repository)&&
   hex(s.revision,40)&&hex(s.blobSha,40)&&hex(s.sha256,64)&&text(s.path,400)&&!s.path.startsWith("/")&&!s.path.split("/").some(p=>!p||p===".."||p===".")&&
   text(s.text,131072));
  const coordinate=s.repository.toLowerCase()+"@"+s.revision+":"+s.path;
  require(!sourceCoordinates.has(coordinate));sourceCoordinates.add(coordinate);
  const bytes=Buffer.from(s.text,"utf8");
  require(bytes.length<=128*1024&&hash(bytes)===s.sha256&&hash(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]),"sha1")===s.blobSha);
  sourceById.set(s.id,{s,bytes});
  entities.set("source:"+s.id,{id:"source:"+s.id,kind:"source_descriptor",locator:{repository:s.repository,revision:s.revision,path:s.path,blobSha:s.blobSha,sha256:s.sha256},data:{byteLength:bytes.length}});
 }
 let totalSelections=0;
 const seen=new Set();
 for(const f of input.fields){
  require(exact(f,"id,question,language,query,type,selections")&&id(f.id)&&!seen.has(f.id)&&text(f.question,400)&&text(f.query,512)&&["en","fi"].includes(f.language)&&
   ["integer","boolean","text"].includes(f.type)&&Array.isArray(f.selections)&&f.selections.length<=8);
  seen.add(f.id);totalSelections+=f.selections.length;require(totalSelections<=64);
  const choices=new Map(),selectionIds=new Set();
  for(const sel of f.selections){
   require(exact(sel,"sourceId,start,end,sha256,contextStart,contextEnd,contextSha256")&&sourceById.has(sel.sourceId)&&hex(sel.sha256,64)&&hex(sel.contextSha256,64));
   const {s,bytes}=sourceById.get(sel.sourceId),literal=decodeSpan(bytes,sel.start,sel.end,1600),context=decodeSpan(bytes,sel.contextStart,sel.contextEnd,4096);
   require(sel.contextStart<=sel.start&&sel.contextEnd>=sel.end&&literal.sha256===sel.sha256&&context.sha256===sel.contextSha256);
   const value=typed(f.type,literal.text),entityId="span:"+digest(sel);
   require(!selectionIds.has(entityId));selectionIds.add(entityId);
   const locator={sourceId:s.id,repository:s.repository,revision:s.revision,path:s.path,blobSha:s.blobSha,sourceSha256:s.sha256,
    start:sel.start,end:sel.end,sha256:sel.sha256,contextStart:sel.contextStart,contextEnd:sel.contextEnd,contextSha256:sel.contextSha256};
   const entity={id:entityId,kind:"selected_literal",locator,data:{literal:literal.text,context:context.text}};
   if(entities.has(entityId))require(canonicalJson(entities.get(entityId))===canonicalJson(entity));else entities.set(entityId,entity);
   const key=canonicalJson(value),choice=choices.get(key)??{value,entityIds:[]};choice.entityIds.push(entityId);choices.set(key,choice);
  }
  fields.push({id:f.id,question:f.question,query:f.query,language:f.language,type:f.type,choices:[...choices.entries()].sort(([a],[b])=>compare(a,b)).map(([,c])=>({...c,entityIds:c.entityIds.sort(compare)}))});
 }
 // Canonical bytes are explicitly a local audit input including the plan,
 // not a publisher file; individual Git blob/SHA pins are independently checked.
 const bytes=Buffer.from(canonicalJson(input),"utf8");require(bytes.length<=1024*1024);
 const docs=[...sourceById].map(([id,{s}])=>({id,text:s.text}));
 return {bytes,entities:[...entities.values()].sort((a,b)=>compare(a.id,b.id)),fields,docs,challenger:input.challenger};
}
async function build(normalized){
 const source=await admitSource(normalized.bytes,{filename:"owner-local-audit-input.json",mediaType:"application/json",adapter:{id:adapterId,version:"1"},units:null,frame:null,rights},
  {expectedSha256:hash(normalized.bytes)});
 return createDataset(source,normalized.entities);
}
async function claimFor(dataset,field){
 const captured=field.choices.length===1,status=captured?"captured":field.choices.length?"conflict":"unknown";
 const choices=field.choices.map(c=>({value:c.value,refs:c.entityIds.map(i=>dataset.ref(i))}));
 const claim=await createClaim(dataset,{method:{id:adapterId,version:"1",parameters:{fieldId:field.id,type:field.type,status}},question:field.question,
  status:captured?"supported":"abstained",level:captured?"source_observed":"unavailable",value:captured?String(choices[0].value):null,refs:captured?choices[0].refs:[],checks:[],
  reason:captured?"Exact selected source literal only; no semantic or current-state verification.":status==="conflict"?"Multiple distinct supplied literal values; unresolved scope/version.":"No explicit selected source literal."});
 return {status,choices,claim};
}
export async function auditLocalSources(input){
 const n=normalize(input),dataset=await build(n),rows=[];
 for(const f of n.fields){
  const result=await claimFor(dataset,f),review=await createReview(dataset,result.claim);
  const packet=await exportPacket(dataset,result.claim,review);
  const baseline=lexicalRank(f.query,n.docs);
  const challenger=n.challenger==="fi-nominal-research"&&f.language==="fi"?{method:"finnishNominalRank",status:"research-only-not-promoted",rankedSourceIds:finnishNominalRank(f.query,n.docs,"fi")}:null;
  rows.push({id:f.id,question:f.question,language:f.language,type:f.type,status:result.status,choices:result.choices,
   discovery:{scope:"retrieval hints only, do not select evidence",baselineRankedSourceIds:baseline,challenger},packet});
 }
 const body={schema:"butler.owner-local-source-audit/v1",sourceInputSha256:hash(n.bytes),sourceManifest:dataset.manifest(),
  authority:"advisory-only",humanReviewRequired:true,publisherIdentityAuthenticated:false,semanticSupportEstablished:false,
  sourceCurrentStateVerified:false,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,providerCalls:0,
  coverage:{captured:rows.filter(r=>r.status==="captured").length,unknown:rows.filter(r=>r.status==="unknown").length,conflict:rows.filter(r=>r.status==="conflict").length},rows};
 return {...body,auditDigest:digest(body)};
}
export async function replayLocalSourceAudit(input,audit){
 const n=normalize(input),fresh=await auditLocalSources(input);
 require(canonicalJson(fresh)===canonicalJson(audit));
 const results=[];
 const adapter={id:adapterId,async ingest(bytes,options){
  require(hash(bytes)===options.expectedSha256&&Buffer.from(bytes).equals(n.bytes));
  return build(normalize(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))));
 }};
 for(const row of fresh.rows){
  const field=n.fields.find(f=>f.id===row.id);
  const r=await replayPacket(row.packet,{bytes:n.bytes,adapter,run:async dataset=>(await claimFor(dataset,field)).claim});
  require(r.status==="replayed"&&r.verification.sourceBytesMatched&&r.verification.extractionReplayed&&r.verification.currentClaimMatches);
  require(r.review.snapshot().current===null&&r.review.snapshot().events.length===0);
  results.push({id:row.id,status:r.status,packetSha256:row.packet.integrity.sha256,sourceBytesMatched:true,extractionReplayed:true,humanReviewPerformed:false});
 }
 const body={schema:"butler.owner-local-source-audit-replay/v1",auditDigest:fresh.auditDigest,sourceInputSha256:fresh.sourceInputSha256,results,providerCalls:0,externalActionExecuted:false};
 return {...body,replayDigest:digest(body)};
}
