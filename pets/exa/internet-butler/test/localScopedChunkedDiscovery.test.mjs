import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {auditScopedLocalSources,replayScopedLocalAudit,prepareScopedDiscovery} from "../src/research/scopedSourceAudit.mjs";
const sha=(v,algorithm="sha256")=>createHash(algorithm).update(v).digest("hex");
const policy={contentTokens:384,overlapTokens:64,maxWindowsPerSource:32,maxModelTokens:512,aggregation:"max-cosine-per-source"};
const pins={"model.onnx":"dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88","tokenizer.json":"0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"};
function source(id,entity){
 const body="Mänty design patterns. ".repeat(90),text=JSON.stringify({id:entity,hour:24,body}),b=Buffer.from(text),discovery=Buffer.from(body),start=b.indexOf(discovery);
 return {id,repository:"synthetic/fixture",revision:"a".repeat(40),path:id+".json",blobSha:sha(Buffer.concat([Buffer.from("blob "+b.length+"\0"),b]),"sha1"),sha256:sha(b),text,discoverySpan:{start,end:start+discovery.length,sha256:sha(discovery)}};
}
function input(){
 const sources=[source("a","alpha"),source("b","beta")];
 return {sources,fields:[{id:"q",question:"Hour?",query:"Mikä on tarkka tunti?",language:"fi",type:"integer",selector:{kind:"json-object-field",entity:"alpha",entityKey:"id",fieldPath:["hour"]},scopes:sources.map(s=>({sourceId:s.id,objectPath:[]}))}]};
}
function receipt(packet){
 const docs=packet.documents.map(d=>{
  // Synthetic declared token metadata; module verifies bytes/coverage, not producer identity.
  const b=Buffer.from(d.text),base=d.sourceSpan.start;
  const first=Buffer.byteLength(d.text.slice(0,1600)),second=Buffer.byteLength(d.text.slice(0,1300));
  return {id:d.id,sourceTokenCount:450,unavailableReason:null,windows:[
   {index:0,start:base,end:base+first,sha256:sha(b.subarray(0,first)),tokenStart:0,tokenEnd:384,modelTokenCount:390},
   {index:1,start:base+second,end:d.sourceSpan.end,sha256:sha(b.subarray(second)),tokenStart:320,tokenEnd:450,modelTokenCount:136}
  ]};
 });
 const bytes=prepareScopedDiscovery(input(),{chunked:true});
 return {schema:"butler.scoped-e5-discovery/v2",inputSha256:bytes.inputSha256,modelRevision:"614241f622f53c4eeff9890bdc4f31cfecc418b3",modelPins:pins,windowPolicy:policy,documents:docs,
 rows:[{id:"q",rankedSourceIds:["b","a"],unavailableSourceIds:[],queryUnavailable:false,winningWindows:[{sourceId:"b",windowIndex:1},{sourceId:"a",windowIndex:0}]}]};
}
test("chunked packet exact original source spans; v2 ranking remains advisory",async()=>{
 const x=input(),p=prepareScopedDiscovery(x,{chunked:true}),old=prepareScopedDiscovery(x);
 assert.equal(p.packet.schema,"butler.scoped-discovery-input/v2");assert.notEqual(p.inputSha256,old.inputSha256);
 assert.equal(p.packet.documents[0].sourceSpan.start,x.sources[0].discoverySpan.start);
 const model=receipt(p.packet),a=await auditScopedLocalSources(x,{e5Receipt:model}),b=await auditScopedLocalSources(x);
 assert.deepEqual(a.rows[0].choices,b.rows[0].choices);assert.equal(a.rows[0].answerState,"captured");
 assert.equal(a.rows[0].discovery.e5.rankedSourceIds[0],"b");assert.deepEqual(a.rows[0].discovery.e5.windowPolicy,policy);
 assert.equal((await replayScopedLocalAudit(x,a,{e5Receipt:model})).sourceBytesMatched,true);
});
test("chunk byte tamper, incomplete coverage, token limits, wrong winning window refuse",async()=>{
 const x=input(),p=prepareScopedDiscovery(x,{chunked:true});
 for(const mutate of [
  r=>{r.documents[0].windows[0].sha256="0".repeat(64)},
  r=>{r.documents[0].windows[1].tokenStart=321},
  r=>{r.documents[0].windows[1].modelTokenCount=513},
  r=>{r.documents[0].sourceTokenCount=451},
  r=>{r.rows[0].winningWindows[0].windowIndex=3},
  r=>{r.rows[0].rankedSourceIds=["foreign","a"]},
  r=>{r.windowPolicy.contentTokens=385}
 ]){
  const r=structuredClone(receipt(p.packet));mutate(r);
  await assert.rejects(auditScopedLocalSources(x,{e5Receipt:r}));
 }
});
test("unavailable doc/query explicit and lexical/exact answer unchanged",async()=>{
 const x=input(),p=prepareScopedDiscovery(x,{chunked:true}),r=receipt(p.packet);
 r.documents[0]={id:"a",sourceTokenCount:12000,windows:[],unavailableReason:"window-limit"};
 r.rows[0]={id:"q",rankedSourceIds:["b"],unavailableSourceIds:["a"],queryUnavailable:false,winningWindows:[{sourceId:"b",windowIndex:0}]};
 const a=await auditScopedLocalSources(x,{e5Receipt:r});assert.equal(a.rows[0].answerState,"captured");assert.equal(a.rows[0].choices[0].value,24);
 assert.deepEqual(a.rows[0].discovery.e5.unavailableSourceIds,["a"]);
 r.rows[0]={id:"q",rankedSourceIds:[],unavailableSourceIds:["a","b"],queryUnavailable:true,winningWindows:[]};
 assert.equal((await auditScopedLocalSources(x,{e5Receipt:r})).rows[0].answerState,"captured");
});
