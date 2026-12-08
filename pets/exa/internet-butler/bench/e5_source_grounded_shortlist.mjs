/** Optional research shortlist to caller-defined exact literal source audit.
 * E5/lexical rank is never support. No inferred selectors, training or default.
 */
import {createHash} from "node:crypto";
import {auditLocalSources,replayLocalSourceAudit} from "../src/research/localSourceAudit.mjs";
const hash=(b,algo="sha256")=>createHash(algo).update(b).digest("hex");
const validId=x=>typeof x==="string"&&/^[\w.-]{1,80}$/.test(x);
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const token=c=>c!==undefined&&/[\p{L}\p{N}_]/u.test(c);
const TYPES={string:"text",integer:"integer",boolean:"boolean",text:"text"};
const REL=new Set(["after_colon","after_equals","inline_code","quoted","integer_after_anchor"]);
const utf8=(text,i)=>Buffer.byteLength(text.slice(0,i),"utf8");
export const TOP_K=3;
function prepare(doc){
 need(validId(doc.id)&&typeof doc.text==="string"&&doc.text.isWellFormed()&&doc.text.trim(),"invalid document");
 const s=doc.source; need(s&&typeof s.text==="string"&&s.text.isWellFormed()&&typeof s.repository==="string"&&/^[\w.-]+\/[\w.-]+$/.test(s.repository)&&/^[a-f0-9]{40}$/.test(s.revision)&&/^[a-f0-9]{40}$/.test(s.blobSha)&&/^[a-f0-9]{64}$/.test(s.sha256),"missing exact source identity");
 need(typeof s.path==="string"&&s.path.length>0&&!s.path.startsWith("/")&&!s.path.split("/").some(x=>!x||x==="."||x===".."),"source path");
 const bytes=Buffer.from(s.text,"utf8"),excerpt=Buffer.from(doc.text,"utf8"),start=doc.excerptStart;
 need(bytes.length<=128*1024&&excerpt.length<=24000&&Number.isSafeInteger(start)&&start>=0&&start+excerpt.length<=bytes.length,"source size/offset");
 need(bytes.subarray(start,start+excerpt.length).equals(excerpt),"source excerpt mismatch");
 need(hash(bytes)===s.sha256&&hash(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]),"sha1")===s.blobSha,"source digest mismatch");
 const coordinate=s.repository.toLowerCase()+"@"+s.revision+":"+s.path;
 return {...doc,coordinate,bytes,excerpt,start};
}
function extract(rest,relation){
 // All extraction is bounded to the same original source line.
 let m;
 if(relation==="after_colon"||relation==="after_equals"){
  const delimiter=relation==="after_colon"?":":"=";
  m=rest.match(new RegExp("^\\s*"+delimiter+"\\s*(\\S(?:.*\\S)?)\\s*$","u"));
 }else if(relation==="inline_code"||relation==="quoted"){
  const delimiter=relation==="inline_code"?"`":'"';
  const prefix=rest.match(/^\s*[:=]?\s*/u)[0].length;
  if(rest[prefix]!==delimiter)return null;
  const close=rest.indexOf(delimiter,prefix+1);
  if(close<=prefix+1||rest.slice(close+1).includes(delimiter))return null;
  return {start:prefix+1,value:rest.slice(prefix+1,close)};
 }else{
  m=rest.match(/^\s*[:=]?\s*(-?(?:0|[1-9][0-9]*))(?=$|\s|[.,;)\]])/u);
  // Integer followed immediately by decimal or thousands separator+digit
  // is not an integer literal; refuse rather than misparse.
  if(m&&/^[.,]\d/u.test(rest.slice(m[0].length)))return null;
 }
 if(!m)return null;
 const value=m[1],start=m[0].indexOf(value);
 return {start,value};
}
function typed(value,type){
 if(!value||value.trim()!==value||value.length>400||!value.isWellFormed())return false;
 if(type==="text")return true;
 if(type==="boolean")return value==="true"||value==="false";
 return /^-?(0|[1-9][0-9]*)$/u.test(value)&&Number.isSafeInteger(Number(value))&&!Object.is(Number(value),-0);
}
export function inspectLiteral(doc,selector){
 const matches=[];let malformed=0;
 const {anchor,relation,valueType}=selector;
 const type=TYPES[valueType];
 need(typeof anchor==="string"&&anchor.isWellFormed()&&anchor.trim()===anchor&&anchor.length>=3&&anchor.length<=120&&!/[\r\n]/u.test(anchor)&&REL.has(relation)&&type,"unsupported selector");
 for(const row of doc.text.matchAll(/[^\r\n]+/gu)){
  const line=row[0],lineIndex=row.index;
  for(let i=line.indexOf(anchor);i>=0;i=line.indexOf(anchor,i+anchor.length)){
   const end=i+anchor.length;
   if((token(anchor[0])&&token(line[i-1]))||(token(anchor.at(-1))&&token(line[end])))continue;
   const rest=line.slice(end),v=extract(rest,relation);
   if(!v||!typed(v.value,type)){malformed++;continue;}
   const start=lineIndex+end+v.start,endPos=start+v.value.length;
   const byteStart=doc.start+utf8(doc.text,start),byteEnd=doc.start+utf8(doc.text,endPos);
   const contextStart=doc.start+utf8(doc.text,lineIndex),contextEnd=doc.start+utf8(doc.text,lineIndex+line.length);
   if(contextEnd-contextStart>4096||byteEnd-byteStart>1600){malformed++;continue;}
   need(doc.bytes.subarray(byteStart,byteEnd).toString("utf8")===v.value,"literal byte offset");
   matches.push({documentId:doc.id,coordinate:doc.coordinate,value:v.value,
    start:byteStart,end:byteEnd,sha256:hash(doc.bytes.subarray(byteStart,byteEnd)),contextStart,contextEnd,contextSha256:hash(doc.bytes.subarray(contextStart,contextEnd))});
  }
 }
 return {matches,malformed,type};
}
export async function sourceGroundedShortlist({row,documents,rankedIds,mode="shortlist",rankingInvalid=false}){
 need(row&&validId(row.id)&&typeof row.query==="string"&&row.query.trim()&&row.query.length<=400&&["en","fi"].includes(row.locale)&&Array.isArray(row.candidateIds)&&row.candidateIds.length>=1&&row.candidateIds.length<=8,"row scope");
 need(["shortlist","full-selector","evidence-blind"].includes(mode),"mode");
 const byId=new Map(documents.map(d=>[d.id,d])); need(byId.size===documents.length,"duplicate document");
 need(new Set(row.candidateIds).size===row.candidateIds.length&&row.candidateIds.every(id=>byId.has(id)),"candidate IDs");
 need(Array.isArray(rankedIds)&&new Set(rankedIds).size===rankedIds.length&&rankedIds.every(id=>row.candidateIds.includes(id)),"rank scope");
 const pool=row.candidateIds.map(id=>prepare(byId.get(id)));
 const unique=new Map();
 for(const d of pool){
  const old=unique.get(d.coordinate);if(old)need(old.source.sha256===d.source.sha256,"source coordinate conflict");else unique.set(d.coordinate,d);
 }
 const sourceIds=new Map([...unique.keys()].map((coordinate,i)=>[coordinate,"source-"+i]));
 const sources=[...unique].map(([coordinate,d])=>({id:sourceIds.get(coordinate),repository:d.source.repository,revision:d.source.revision,path:d.source.path,blobSha:d.source.blobSha,sha256:d.source.sha256,text:d.source.text}));
 let result={matches:[],malformed:0,type:"text"};
 if(row.selector&&mode!=="evidence-blind"){
  for(const d of pool){const r=inspectLiteral(d,row.selector);result.matches.push(...r.matches);result.malformed+=r.malformed;result.type=r.type;}
 }
 const hits=result.matches,values=new Set(hits.map(x=>x.value)),rankSet=new Set(rankedIds.slice(0,TOP_K));
 const uniqueSpans=new Map(hits.map(x=>[x.coordinate+":"+x.start+":"+x.end,x]));
 const bounded=uniqueSpans.size<=8;
 let selected=[],reason="no exact selector evidence";
 if(mode==="evidence-blind"){reason="evidence-blind control";}
 else if(!row.selector){reason="no caller-supplied exact selector";}
 else if(!bounded){reason="literal count exceeds audit bound";}
 else if(values.size>1){selected=[...uniqueSpans.values()];reason="distinct exact values in whole bounded pool";}
 else if(hits.length&&result.malformed===0&&!rankingInvalid&&(mode==="full-selector"||hits.some(h=>rankSet.has(h.documentId)))){
  selected=[...uniqueSpans.values()];reason="unique exact typed literal with matched shortlist and whole-pool conflict guard";
 }else if(result.malformed>0){reason="malformed or unparseable selector occurrence";}
 else if(rankingInvalid){reason="invalid ranking evidence";}
 else if(hits.length){reason="literal available outside top-three retrieval";}
 const selections=selected.map(h=>({sourceId:sourceIds.get(h.coordinate),start:h.start,end:h.end,sha256:h.sha256,contextStart:h.contextStart,contextEnd:h.contextEnd,contextSha256:h.contextSha256}));
 const input={sources,fields:[{id:row.id,question:row.query,language:row.locale,query:row.query,type:result.type,selections}],challenger:"none"};
 const audit=await auditLocalSources(input);
 const replay=await replayLocalSourceAudit(input,audit);
 const state=audit.rows[0].status;
 need(replay.results.length===1&&replay.results[0].sourceBytesMatched&&replay.results[0].extractionReplayed&&!replay.results[0].humanReviewPerformed,"audit replay");
 need(state===(selected.length===0?"unknown":values.size>1?"conflict":"captured"),"audit state");
 return {rowId:row.id,state:state==="captured"?"present":state,reason,mode,rankedIds,shortlist:rankedIds.slice(0,TOP_K),
    matchedDocumentIds:[...new Set(hits.map(h=>h.documentId))],malformedOccurrences:result.malformed,
    selections:selected.map(h=>({documentId:h.documentId,startByte:h.start-pool.find(d=>d.id===h.documentId).start,endByte:h.end-pool.find(d=>d.id===h.documentId).start,sha256:h.sha256,value:h.value})),
    auditDigest:audit.auditDigest,replayDigest:replay.replayDigest,sourceBytesMatched:true,extractionReplayed:true,
    humanReviewPerformed:false,semanticSupportEstablished:false,sourceCurrentStateVerified:false,trainingEligible:false,productionEligible:false};
}
