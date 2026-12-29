/** Explicit source-native entity/field audit; rankings are discovery only. */
import {createHash} from "node:crypto";
import {canonicalJson} from "../lib/council.ts";
import {lexicalRank} from "../memory/ranking.ts";
import {auditLocalSources,replayLocalSourceAudit} from "./localSourceAudit.mjs";
const sha=(x,alg="sha256")=>createHash(alg).update(x).digest("hex");
const digest=x=>sha(canonicalJson(x));
const need=(v,msg="invalid scoped local source audit")=>{if(!v)throw Error(msg);};
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_.-]{1,80}$/u.test(x);
const text=(x,n)=>typeof x==="string"&&x.isWellFormed()&&x.trim().length>0&&x.length<=n;
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/u.test(x);
const pathParts=x=>Array.isArray(x)&&x.length<=16&&x.every(v=>(typeof v==="string"&&v.isWellFormed()&&v.length>0&&v.length<=200)||(Number.isSafeInteger(v)&&v>=0));
const E5_MODEL_REVISION="614241f622f53c4eeff9890bdc4f31cfecc418b3";
const E5_WINDOW_POLICY={contentTokens:384,overlapTokens:64,maxWindowsPerSource:32,maxModelTokens:512,aggregation:"max-cosine-per-source"};
const E5_MODEL_PINS={"model.onnx":"dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88","tokenizer.json":"0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"};
const asBytes=s=>Buffer.from(s,"utf8");
function span(b,start,end,max=128*1024){
 need(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&0<=start&&start<end&&end<=b.length&&end-start<=max);
 const raw=b.subarray(start,end);return {start,end,sha256:sha(raw),text:new TextDecoder("utf-8",{fatal:true}).decode(raw)};
}
function pinnedSpan(b,x,max){
 need(exact(x,"start,end,sha256")&&hex(x.sha256,64));
 const s=span(b,x.start,x.end,max);need(s.sha256===x.sha256,"source span digest mismatch");return s;
}
const withoutText=({start,end,sha256})=>({start,end,sha256});
/** Strict bounded JSON parser preserving token offsets and rejecting duplicate
 * decoded object keys. JSON object relations, not string-anchor co-occurrence,
 * bind a field to the explicit caller-selected entity object. */
function parseSourceJson(src){
 let i=0,nodes=0;
 const fail=()=>{throw Error("invalid or duplicate-key source JSON");};
 const ws=()=>{while(i<src.length&&/[ \t\r\n]/u.test(src[i]))i++;};
 function string(){
  const start=i;need(src[i++]==='"');let closed=false;
  while(i<src.length){
   const c=src[i++];if(c==='"'){closed=true;break;}
   if(c==="\\"){if(i>=src.length)fail();i++;}
  }
  if(!closed)fail();
  let value;try{value=JSON.parse(src.slice(start,i));}catch{fail();}
  if(typeof value!=="string"||!value.isWellFormed())fail();
  return {kind:"string",start,end:i,value};
 }
 function value(depth){
  if(depth>64||++nodes>50000)fail();ws();const start=i,c=src[i];
  if(c==='"')return string();
  if(c==="{"){
   i++;ws();const entries=new Map();
   if(src[i]==="}"){i++;return {kind:"object",start,end:i,entries};}
   while(i<src.length){
    ws();if(src[i]!=='"')fail();const key=string();if(entries.has(key.value))fail();
    ws();if(src[i++]!==":")fail();const child=value(depth+1);entries.set(key.value,{key,node:child});
    ws();if(src[i]==="}"){i++;return {kind:"object",start,end:i,entries};}
    if(src[i++]!==",")fail();
   }
   fail();
  }
  if(c==="["){
   i++;ws();const items=[];
   if(src[i]==="]"){i++;return {kind:"array",start,end:i,items};}
   while(i<src.length){items.push(value(depth+1));ws();if(src[i]==="]"){i++;return {kind:"array",start,end:i,items};}if(src[i++]!==",")fail();}
   fail();
  }
  const rest=src.slice(i),m=rest.match(/^(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/u);
  if(!m)fail();i+=m[0].length;
  let literal;try{literal=JSON.parse(m[0]);}catch{fail();}
  if(typeof literal==="number"&&!Number.isFinite(literal))fail();
  return {kind:literal===null?"null":typeof literal,start,end:i,value:literal};
 }
 const root=value(0);ws();if(i!==src.length)fail();return root;
}
function at(root,path){
 let n=root,entry=null;
 for(const p of path){
  if(n?.kind==="object"&&typeof p==="string"){entry=n.entries.get(p);n=entry?.node;}
  else if(n?.kind==="array"&&Number.isSafeInteger(p)){entry=null;n=n.items[p];}
  else return null;
  if(!n)return null;
 }
 return {node:n,entry};
}
function sourceIdentity(s){
 need(exact(s,"id,repository,revision,path,blobSha,sha256,text,discoverySpan")&&id(s.id)&&typeof s.repository==="string"&&/^[\w.-]+\/[\w.-]+$/u.test(s.repository)&&hex(s.revision,40)&&hex(s.blobSha,40)&&hex(s.sha256,64)&&text(s.path,400)&&!s.path.startsWith("/")&&!s.path.split("/").some(p=>!p||p==="."||p==="..")&&text(s.text,131072));
 const b=asBytes(s.text);need(b.length<=128*1024&&sha(b)===s.sha256&&sha(Buffer.concat([Buffer.from("blob "+b.length+"\0"),b]),"sha1")===s.blobSha,"source bytes or Git blob mismatch");
 const d=pinnedSpan(b,s.discoverySpan,24000);return {s,b,discovery:d,parsed:null};
}
function validateField(f,byId){
 need(exact(f,"id,question,query,language,type,selector,scopes")&&id(f.id)&&text(f.question,400)&&text(f.query,512)&&["en","fi"].includes(f.language)&&["integer","boolean","text"].includes(f.type)&&Array.isArray(f.scopes)&&f.scopes.length>=1&&f.scopes.length<=8);
 const q=f.selector;need(q&&text(q.entity,200));
 if(q.kind==="json-object-field"){
  need(exact(q,"kind,entity,entityKey,fieldPath")&&text(q.entityKey,200)&&pathParts(q.fieldPath)&&q.fieldPath.length>0&&typeof q.fieldPath.at(-1)==="string");
  for(const a of f.scopes)need(exact(a,"sourceId,objectPath")&&byId.has(a.sourceId)&&pathParts(a.objectPath));
 }else if(q.kind==="record-block"){
  need(exact(q,"kind,entity,field")&&text(q.field,200)&&!/[\r\n]/u.test(q.entity+q.field));
  for(const a of f.scopes)need(exact(a,"sourceId,recordSpan")&&byId.has(a.sourceId)&&exact(a.recordSpan,"start,end,sha256"));
 }else need(false,"unsupported explicit selector");
 need(new Set(f.scopes.map(a=>canonicalJson(a))).size===f.scopes.length,"duplicate scope");
}
function normalize(input){
 need(exact(input,"sources,fields")&&Array.isArray(input.sources)&&input.sources.length>=1&&input.sources.length<=8&&Array.isArray(input.fields)&&input.fields.length>=1&&input.fields.length<=16);
 const byId=new Map(),coords=new Set();
 for(const s of input.sources){const r=sourceIdentity(s),c=s.repository.toLowerCase()+"@"+s.revision+":"+s.path;need(!byId.has(s.id)&&!coords.has(c),"duplicate source");coords.add(c);byId.set(s.id,r);}
 const ids=new Set();for(const f of input.fields){validateField(f,byId);need(!ids.has(f.id),"duplicate field");ids.add(f.id);}
 return byId;
}
function typedLiteral(raw,t){
 if(!text(raw,400)||raw.trim()!==raw)return null;
 if(t==="text")return raw;
 if(t==="boolean")return raw==="true"?true:raw==="false"?false:null;
 if(!/^-?(0|[1-9][0-9]*)$/u.test(raw)||!Number.isSafeInteger(Number(raw))||Object.is(Number(raw),-0))return null;
 return Number(raw);
}
function makeSelection(sourceId,b,value,context){
 return {sourceId,start:value.start,end:value.end,sha256:value.sha256,contextStart:context.start,contextEnd:context.end,contextSha256:context.sha256};
}
function jsonObservation(src,field,scope){
 const q=field.selector,b=src.b,s=src.s.text,base={sourceId:scope.sourceId,objectPath:scope.objectPath};
 if(src.parsed===null)src.parsed=parseSourceJson(s); // malformed JSON refuses, never silently ignores duplicates
 const root=at(src.parsed,scope.objectPath)?.node;
 if(root?.kind!=="object")return {...base,status:"unresolved_entity"};
 const en=root.entries.get(q.entityKey);
 if(en?.node.kind!=="string")return {...base,status:"unresolved_entity"};
 const offset=i=>Buffer.byteLength(s.slice(0,i),"utf8");
 const tok=n=>withoutText(span(b,offset(n.start),offset(n.end)));
 const entityAnchor=tok(en.node),objectAnchor=tok(root);
 if(en.node.value!==q.entity)return {...base,status:"different_entity",entityAnchor,objectAnchor};
 const target=at(root,q.fieldPath);
 if(!target)return {...base,status:"field_missing",entityAnchor,objectAnchor};
 const n=target.node,key=target.entry?.key;
 if(!key||!["string","number","boolean"].includes(n.kind))return {...base,status:"field_unsupported",entityAnchor,objectAnchor};
 const fieldAnchor=tok(key);
 let start=n.start,end=n.end;
 if(n.kind==="string"){
  if(field.type!=="text")return {...base,status:"field_unsupported",entityAnchor,objectAnchor,fieldAnchor};
  start++;end--;
  // A decoded escaped value is not the same byte literal; abstain.
  if(s.slice(start,end)!==n.value)return {...base,status:"field_unsupported",entityAnchor,objectAnchor,fieldAnchor};
 }else if((n.kind==="number"&&field.type!=="integer")||(n.kind==="boolean"&&field.type!=="boolean"))return {...base,status:"field_unsupported",entityAnchor,objectAnchor,fieldAnchor};
 if(start>=end)return {...base,status:"field_unsupported",entityAnchor,objectAnchor,fieldAnchor};
 const v=span(b,offset(start),offset(end)),typed=typedLiteral(v.text,field.type);
 if(typed===null||offset(n.end)-offset(key.start)>4096)return {...base,status:"field_unsupported",entityAnchor,objectAnchor,fieldAnchor};
 const ctx=span(b,offset(key.start),offset(n.end),4096);
 return {...base,status:"literal",entityAnchor,objectAnchor,fieldAnchor,valueAnchor:withoutText(v),value:typed,selection:makeSelection(scope.sourceId,b,v,ctx)};
}
function recordObservation(src,field,scope){
 const b=src.b,q=field.selector,whole=pinnedSpan(b,scope.recordSpan,4096),base={sourceId:scope.sourceId,recordAnchor:withoutText(whole)};
 // An explicit complete record block; no inferred boundaries or regex from caller.
 if(!((whole.start===0||b[whole.start-1]===10)&&(whole.end===b.length||b[whole.end]===10||(b[whole.end]===13&&b[whole.end+1]===10)||b[whole.end-1]===10)))return {...base,status:"unresolved_entity"};
 const m=whole.text.match(/^Entity: ([^\r\n]+)\r?\nField: ([^\r\n]+)\r?\nValue: ([^\r\n]+)(?:\r?\n)?$/u);
 if(!m)return {...base,status:"unresolved_entity"};
 const loc=(marker,v)=>{const at=marker==="Entity: "?marker.length:whole.text.indexOf("\n"+marker)+1+marker.length;return span(b,whole.start+Buffer.byteLength(whole.text.slice(0,at)),whole.start+Buffer.byteLength(whole.text.slice(0,at+v.length)));};
 const entity=loc("Entity: ",m[1]),fieldToken=loc("Field: ",m[2]);
 const anchors={entityAnchor:withoutText(entity),fieldAnchor:withoutText(fieldToken)};
 if(m[1]!==q.entity)return {...base,...anchors,status:"different_entity"};
 if(m[2]!==q.field)return {...base,...anchors,status:"field_missing"};
 const v=loc("Value: ",m[3]),typed=typedLiteral(v.text,field.type);
 if(typed===null)return {...base,...anchors,status:"field_unsupported"};
 return {...base,...anchors,status:"literal",value:typed,valueAnchor:withoutText(v),selection:makeSelection(scope.sourceId,b,v,whole)};
}
function discoveryPacket(input,byId,chunked=false){
 const used=new Set(input.fields.flatMap(f=>f.scopes.map(s=>s.sourceId)));
 return {schema:chunked?"butler.scoped-discovery-input/v2":"butler.scoped-discovery-input/v1",documents:input.sources.filter(s=>used.has(s.id)).map(s=>({id:s.id,text:byId.get(s.id).discovery.text,...(chunked?{sourceSpan:withoutText(byId.get(s.id).discovery)}:{})})),queries:input.fields.map(f=>({id:f.id,query:f.query,language:f.language,sourceIds:[...new Set(f.scopes.map(s=>s.sourceId))]}))};
}
export function prepareScopedDiscovery(input,{chunked=false}={}){
 need(typeof chunked==="boolean");
 const byId=normalize(input),packet=discoveryPacket(input,byId,chunked),bytes=Buffer.from(canonicalJson(packet),"utf8");
 return {packet,bytes,inputSha256:sha(bytes)};
}
function validateE5(receipt,packet,inputSha256){
 need(exact(receipt,"schema,inputSha256,modelRevision,modelPins,rows")&&receipt.schema==="butler.scoped-e5-discovery/v1"&&receipt.inputSha256===inputSha256&&receipt.modelRevision===E5_MODEL_REVISION&&canonicalJson(receipt.modelPins)===canonicalJson(E5_MODEL_PINS)&&Array.isArray(receipt.rows)&&receipt.rows.length===packet.queries.length,"invalid E5 discovery binding");
 const map=new Map();
 for(const r of receipt.rows){
  need(exact(r,"id,rankedSourceIds,unavailableSourceIds,queryUnavailable")&&typeof r.queryUnavailable==="boolean"&&!map.has(r.id));
  const q=packet.queries.find(x=>x.id===r.id);need(q&&Array.isArray(r.rankedSourceIds)&&Array.isArray(r.unavailableSourceIds));
  const seen=new Set([...r.rankedSourceIds,...r.unavailableSourceIds]);
  need(seen.size===r.rankedSourceIds.length+r.unavailableSourceIds.length&&[...seen].every(x=>q.sourceIds.includes(x))&&seen.size===q.sourceIds.length&&(!r.queryUnavailable||r.rankedSourceIds.length===0),"invalid E5 rank scope");
  map.set(r.id,r);
 }
 return map;
}
function validateE5Chunked(receipt,packet,inputSha256){
 need(exact(receipt,"schema,inputSha256,modelRevision,modelPins,windowPolicy,documents,rows")&&receipt.schema==="butler.scoped-e5-discovery/v2"&&receipt.inputSha256===inputSha256&&receipt.modelRevision===E5_MODEL_REVISION&&canonicalJson(receipt.modelPins)===canonicalJson(E5_MODEL_PINS)&&canonicalJson(receipt.windowPolicy)===canonicalJson(E5_WINDOW_POLICY)&&Array.isArray(receipt.documents)&&receipt.documents.length===packet.documents.length&&Array.isArray(receipt.rows)&&receipt.rows.length===packet.queries.length,"invalid chunked E5 binding");
 const docs=new Map(),map=new Map(),reasons=new Set(["empty-tokenization","token-offset-invalid","window-limit","window-token-limit","embedding-invalid"]);
 for(const d of receipt.documents){
  need(exact(d,"id,sourceTokenCount,windows,unavailableReason")&&!docs.has(d.id)&&Number.isSafeInteger(d.sourceTokenCount)&&d.sourceTokenCount>=0&&Array.isArray(d.windows)&&d.windows.length<=E5_WINDOW_POLICY.maxWindowsPerSource,"invalid chunk document");
  const src=packet.documents.find(x=>x.id===d.id);need(src,"chunk document scope");
  if(d.unavailableReason!==null){need(reasons.has(d.unavailableReason)&&d.windows.length===0,"invalid unavailable chunk source");docs.set(d.id,d);continue;}
  need(d.sourceTokenCount>0&&d.windows.length>0,"no available windows");
  const bytes=asBytes(src.text),base=src.sourceSpan.start,limit=src.sourceSpan.end;
  let previous=null;
  for(const [index,w] of d.windows.entries()){
   need(exact(w,"index,start,end,sha256,tokenStart,tokenEnd,modelTokenCount")&&w.index===index&&Number.isSafeInteger(w.start)&&Number.isSafeInteger(w.end)&&w.start>=base&&w.end<=limit&&w.end>w.start&&hex(w.sha256,64)&&Number.isSafeInteger(w.tokenStart)&&Number.isSafeInteger(w.tokenEnd)&&w.tokenStart>=0&&w.tokenEnd>w.tokenStart&&w.tokenEnd<=d.sourceTokenCount&&w.tokenEnd-w.tokenStart<=E5_WINDOW_POLICY.contentTokens&&Number.isSafeInteger(w.modelTokenCount)&&w.modelTokenCount>=1&&w.modelTokenCount<=E5_WINDOW_POLICY.maxModelTokens,"invalid chunk window");
   const actual=span(bytes,w.start-base,w.end-base,24000);need(actual.sha256===w.sha256,"chunk source digest mismatch");
   if(previous)need(w.tokenStart===previous.tokenEnd-E5_WINDOW_POLICY.overlapTokens&&previous.tokenEnd-previous.tokenStart===E5_WINDOW_POLICY.contentTokens&&w.start<=previous.end&&w.end>previous.end,"chunk coverage gap");
   else need(w.tokenStart===0&&w.start===base,"chunk prefix coverage");
   previous=w;
  }
  need(previous.tokenEnd===d.sourceTokenCount&&previous.end===limit,"chunk suffix coverage");
  docs.set(d.id,d);
 }
 for(const r of receipt.rows){
  need(exact(r,"id,rankedSourceIds,unavailableSourceIds,queryUnavailable,winningWindows")&&typeof r.queryUnavailable==="boolean"&&!map.has(r.id)&&Array.isArray(r.rankedSourceIds)&&Array.isArray(r.unavailableSourceIds)&&Array.isArray(r.winningWindows),"invalid chunked E5 rank");
  const q=packet.queries.find(x=>x.id===r.id);need(q,"unknown query");
  const ids=new Set([...r.rankedSourceIds,...r.unavailableSourceIds]);
  need(ids.size===r.rankedSourceIds.length+r.unavailableSourceIds.length&&ids.size===q.sourceIds.length&&[...ids].every(x=>q.sourceIds.includes(x)),"chunked rank scope");
  if(r.queryUnavailable)need(r.rankedSourceIds.length===0&&r.winningWindows.length===0,"unavailable query ranked");
  else{
   need(r.winningWindows.length===r.rankedSourceIds.length&&r.unavailableSourceIds.every(x=>docs.get(x)?.unavailableReason!==null),"chunked unavailable scope");
   for(const [i,win] of r.winningWindows.entries()){
    const doc=docs.get(r.rankedSourceIds[i]);
    need(exact(win,"sourceId,windowIndex")&&win.sourceId===r.rankedSourceIds[i]&&doc?.unavailableReason===null&&Number.isSafeInteger(win.windowIndex)&&win.windowIndex>=0&&win.windowIndex<doc.windows.length,"invalid winning window");
   }
  }
  map.set(r.id,r);
 }
 return map;
}
async function build(input,{e5Receipt=null,e5Unavailable=false}={}){
 need(typeof e5Unavailable==="boolean"&&!(e5Unavailable&&e5Receipt));
 const byId=normalize(input),chunked=e5Receipt?.schema==="butler.scoped-e5-discovery/v2",packet=discoveryPacket(input,byId,chunked),inputSha=sha(Buffer.from(canonicalJson(packet),"utf8")),e5=e5Receipt?(chunked?validateE5Chunked(e5Receipt,packet,inputSha):validateE5(e5Receipt,packet,inputSha)):null;
 const legacyFields=[],meta=[];
 for(const f of input.fields){
  const observations=f.scopes.map(scope=>{const src=byId.get(scope.sourceId);return f.selector.kind==="json-object-field"?jsonObservation(src,f,scope):recordObservation(src,f,scope);});
  const good=observations.filter(x=>x.status==="literal"),values=new Set(good.map(x=>canonicalJson(x.value)));
  const unresolved=observations.some(x=>["unresolved_entity","field_unsupported"].includes(x.status));
  // Known distinct values conflict even if other scopes are unavailable.
  // A unique value cannot establish support alongside unresolved scopes.
  const selected=values.size>1||!unresolved?good:[];
  const distinct=[...new Map(selected.map(x=>[canonicalJson(x.selection),x.selection])).values()];
  legacyFields.push({id:f.id,question:f.question,query:f.query,language:f.language,type:f.type,selections:distinct});
  const docs=packet.documents.filter(d=>f.scopes.some(x=>x.sourceId===d.id));
  const rank=lexicalRank(f.query,docs),r=e5?.get(f.id);
  meta.push({id:f.id,selector:f.selector,scopeObservations:observations.map(({selection,...x})=>x),
   answerScope:"exact caller-bound source-native entity and field only",unresolvedScope:unresolved,
   discovery:{authority:"discovery-only; ranks do not select or establish evidence",lexicalRankedSourceIds:rank,
    e5:r?{status:"receipt",modelRevision:E5_MODEL_REVISION,rankedSourceIds:r.rankedSourceIds,unavailableSourceIds:r.unavailableSourceIds,queryUnavailable:r.queryUnavailable,producerIdentityAuthenticated:false,...(chunked?{windowPolicy:E5_WINDOW_POLICY,winningWindows:r.winningWindows}:{})}:e5Unavailable?{status:"unavailable"}:{status:"not-requested"}}});
 }
 const legacyInput={sources:input.sources.map(({discoverySpan,...s})=>s),fields:legacyFields,challenger:"none"};
 const sourceAudit=await auditLocalSources(legacyInput);
 const rows=sourceAudit.rows.map((r,i)=>({...meta[i],answerState:r.status,choices:r.choices,packet:r.packet}));
 const body={schema:"butler.scoped-local-source-audit/v1",sourceInputSha256:digest(input),discoveryInputSha256:inputSha,sourceAuditDigest:sourceAudit.auditDigest,sourceManifest:sourceAudit.sourceManifest,
  discoveryReceipt:e5Receipt,discoveryUnavailable:e5Unavailable,authority:"advisory-only",humanReviewRequired:true,publisherIdentityAuthenticated:false,semanticSupportEstablished:false,sourceCurrentStateVerified:false,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,providerCalls:0,
  coverage:{captured:rows.filter(x=>x.answerState==="captured").length,unknown:rows.filter(x=>x.answerState==="unknown").length,conflict:rows.filter(x=>x.answerState==="conflict").length},rows};
 return {audit:{...body,auditDigest:digest(body)},legacyInput,sourceAudit};
}
export async function auditScopedLocalSources(input,options={}){return (await build(input,options)).audit;}
export async function replayScopedLocalAudit(input,audit,options={}){
 const b=await build(input,options);need(canonicalJson(b.audit)===canonicalJson(audit),"scoped audit replay mismatch");
 const replay=await replayLocalSourceAudit(b.legacyInput,b.sourceAudit);
 const body={schema:"butler.scoped-local-source-audit-replay/v1",auditDigest:b.audit.auditDigest,sourceAuditReplayDigest:replay.replayDigest,sourceBytesMatched:true,extractionReplayed:true,humanReviewPerformed:false,providerCalls:0,externalActionExecuted:false,results:replay.results};
 return {...body,replayDigest:digest(body)};
}

/** A reusable observation about exact caller-pinned bytes, never about current
 * product state. Derive only after the incumbent replay validates the audit. */
export async function replayScopedNegativeKnowledge(input,audit,options={}){
 input=structuredClone(input);audit=structuredClone(audit);
 const replay=await replayScopedLocalAudit(input,audit,options);
 const receipts=[];
 const sources=new Map(input.sources.map(x=>[x.id,x]));
 for(const [i,row] of audit.rows.entries()){
  const field=input.fields[i];
  // Nested paths can fail at an intermediate node; a record block is not
  // exhaustive even for one entity. Only a direct key in each exact object
  // can be proved missing, and only when every requested scope agrees.
  if(row.answerState!=="unknown"||row.unresolvedScope||
     field.selector.kind!=="json-object-field"||field.selector.fieldPath.length!==1||
     !row.scopeObservations.length||
     row.scopeObservations.some(x=>x.status!=="field_missing"||!x.objectAnchor||!x.entityAnchor))continue;
  const bindings=row.scopeObservations.map(x=>{
   const {repository,revision,path,blobSha,sha256}=sources.get(x.sourceId);
   return digest({repository,revision,path,blobSha,sha256,objectPath:x.objectPath,
    objectAnchor:x.objectAnchor,entityAnchor:x.entityAnchor});
  }).sort();
  receipts.push({kind:"direct_key_missing_in_declared_objects",
   selectorSha256:digest({selector:field.selector,type:field.type}),
   scopeSha256:digest(bindings),objectCount:bindings.length});
 }
 const body={schema:"butler.scoped-negative-knowledge-replay/v1",authority:"advisory-only",
  auditDigest:replay.auditDigest,replayDigest:replay.replayDigest,sourceInputSha256:audit.sourceInputSha256,
  sourceCurrentStateVerified:false,publisherIdentityAuthenticated:false,
  independentReplication:false,maySuppressDiscovery:false,providerCalls:0,receipts};
 return {...body,projectionDigest:digest(body)};
}

/** Plan local re-review of explicit, validated source dependencies. This is
 * not an audit of the next input, an inherited review, or fresh permission. */
export async function planScopedAuditRefresh(request){
 need(exact(request,"before,audit,after,beforeReviewScopeSha256,afterReviewScopeSha256")&&
      hex(request.beforeReviewScopeSha256,64)&&hex(request.afterReviewScopeSha256,64));
 const {before,audit,after,beforeReviewScopeSha256,afterReviewScopeSha256}=structuredClone(request);
 const replay=await replayScopedLocalAudit(before,audit,{
  e5Receipt:audit?.discoveryReceipt??null,e5Unavailable:audit?.discoveryUnavailable??false
 });
 const current=normalize(after),priorFields=new Map(before.fields.map(x=>[x.id,x]));
 const priorSources=new Map(before.sources.map(s=>[s.id,s]));
 const liveIds=new Set(after.fields.map(x=>x.id));
 const policyChanged=beforeReviewScopeSha256!==afterReviewScopeSha256, actions=[];
 for(const f of after.fields){
  for(const scope of f.scopes)if(f.selector.kind==="record-block")pinnedSpan(current.get(scope.sourceId).b,scope.recordSpan,4096);
  const old=priorFields.get(f.id);
  let disposition="full_review",reason="new_field";
  if(old){
   if(policyChanged)reason="declared_review_scope_changed";
   else if(canonicalJson(old)!==canonicalJson(f))reason="field_or_dependency_scope_changed";
   else{
    disposition="unchanged_dependencies";reason="exact_dependencies_match";
    for(const scope of f.scopes){
     const oldSource=priorSources.get(scope.sourceId),fresh=current.get(scope.sourceId).s;
     if(oldSource.repository!==fresh.repository||oldSource.path!==fresh.path||
        oldSource.sha256!==fresh.sha256||oldSource.blobSha!==fresh.blobSha||
        canonicalJson(oldSource.discoverySpan)!==canonicalJson(fresh.discoverySpan)){
      disposition="full_review";reason="source_identity_bytes_or_span_changed";break;
     }
     if(oldSource.revision!==fresh.revision){
      disposition="recheck_provenance";reason="revision_changed_bytes_match";
     }
    }
   }
  }
  actions.push({fieldId:f.id,disposition,reason});
 }
 for(const f of before.fields)if(!liveIds.has(f.id))actions.push({fieldId:f.id,disposition:"withdraw",reason:"field_removed"});
 actions.sort((a,b)=>a.fieldId<b.fieldId?-1:a.fieldId>b.fieldId?1:0);
 const body={schema:"butler.scoped-audit-refresh-plan/v1",priorAuditDigest:replay.auditDigest,
  priorReplayDigest:replay.replayDigest,nextInputSha256:digest(after),beforeReviewScopeSha256,afterReviewScopeSha256,
  authority:"advisory-only",nextAuditPerformed:false,sourceCurrentStateVerified:false,
  currentAuthorizationVerified:false,approvalCarriedForward:false,providerCalls:0,actions};
 return {...body,planDigest:digest(body)};
}
