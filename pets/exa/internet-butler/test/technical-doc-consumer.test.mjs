import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

// Actual source-pinned, benign owner technical docs. This tests explicit literal
// source answer consumption, not autonomous semantic extraction or provider search.
const sourceRoot=process.env.BUTLER_TECHNICAL_SOURCE_ROOT;
const revision="ed50ee77bb9f4a97b9cc0879d9aa69ca5a18a48b";
const pins=[
 ["contract","packages/avatar-runtime/interop/CONTRACT.md","24eac9e6c1bba01f5f9c7ac01ef8b7d6eb33ba19","f313e25c2d44abae8993d4bb515e8753a1937925e54becdb920643e3a4ae4c11"],
 ["guide","packages/avatar-runtime/interop/README.md","cf57b8153cda53958427e2628979d129fc2dc55f","ebf7d633f2113845766b14c18c38da4bfc4c74f16613136d1737ece670641733"]
];
const sha=value=>createHash("sha256").update(value).digest("hex");
const cliPath=fileURLToPath(new URL("../scripts/local-source-audit.mjs",import.meta.url));
function cli(value){
 const result=spawnSync(process.execPath,["--experimental-strip-types",cliPath],{
  input:JSON.stringify(value),encoding:"utf8",maxBuffer:16*1024*1024,env:{PATH:process.env.PATH??""}
 });
 assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
}
function fixture(){
 const sources=pins.map(([id,path,blobSha,expected])=>{
  const bytes=execFileSync("git",["-C",sourceRoot,"show",revision+":"+path],{env:{PATH:process.env.PATH??"",GIT_TERMINAL_PROMPT:"0"}});
  assert.equal(sha(bytes),expected);
  assert.equal(createHash("sha1").update(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes])).digest("hex"),blobSha);
  assert.equal(execFileSync("git",["-C",sourceRoot,"rev-parse",revision+":"+path],{encoding:"utf8"}).trim(),blobSha);
  return {id,repository:"SalesSquad/chibi",revision,path,blobSha,sha256:expected,text:new TextDecoder("utf-8",{fatal:true}).decode(bytes)};
 });
 function select(id,context,literal){
  const bytes=Buffer.from(sources.find(s=>s.id===id).text),c=Buffer.from(context),l=Buffer.from(literal);
  const contextStart=bytes.indexOf(c),offset=c.indexOf(l);
  assert.ok(contextStart>=0&&offset>=0);
  assert.equal(bytes.indexOf(c,contextStart+1),-1,"Exact context must be unique");
  assert.equal(c.indexOf(l,offset+1),-1,"Exact literal must be unique within selected context");
  const start=contextStart+offset;
  return {sourceId:id,start,end:start+l.length,sha256:sha(l),contextStart,contextEnd:contextStart+c.length,contextSha256:sha(c)};
 }
 const field=(id,question,language,query,type,selections)=>({id,question,language,query,type,selections});
 const fields=[
  field("duration","What maximum duration in seconds does v1 document?","en","portable performance duration seconds","integer",[
   select("contract","maximum180seconds and16,000,000 mono frames","180"),
   select("guide","180 seconds and 16 million mono frames","180")]),
  field("sample-rate","Mikä on näytteenottotaajuuden dokumentoitu yläraja hertseinä?","fi","näytteenottotaajuuden yläraja","integer",[
   select("contract","finite sampleRate8000…192000","192000")]),
  field("pcm-format","What exact decoded PCM identifier does the contract require?","en","PCM identity pcmFormat","text",[
   select("contract","pcmFormat=mono-float32-le","mono-float32-le")]),
  field("cue-limit","Montako ajoitusvihjettä sopimus sallii enintään?","fi","ajoitusvihjeiden enimmäismäärä","integer",[
   select("contract","Cues at most100000","100000")]),
  field("streaming","What streaming claim does the implementation guide make?","en","transport streaming","text",[
   select("guide","it does not claim streaming.","does not claim streaming.")]),
  // These are two differently scoped literal limits, not a publisher contradiction.
  field("ambiguous-limit","What is the maximum (with neither duration nor asset count specified)?","en","maximum limit","integer",[
   select("contract","maximum180seconds and16,000,000 mono frames","180"),
   select("contract","at most64 descriptors with the same four","64")]),
  field("device-latency","Mikä on mitattu fyysisen laitteen toistoviive millisekunteina?","fi","mitattu laitteen toistoviive millisekunteina","integer",[])
 ];
 return {sources,fields,challenger:"none"};
}
test("actual technical-doc source spans reach the no-provider Butler CLI and replay exact independent answers",
 {skip:!sourceRoot?"Requires the exact owner technical-document checkout":false},()=>{
 const input=fixture(),audit=cli({mode:"audit",input});
 const expected=[
  ["duration","captured",[180]],
  ["sample-rate","captured",[192000]],
  ["pcm-format","captured",["mono-float32-le"]],
  ["cue-limit","captured",[100000]],
  ["streaming","captured",["does not claim streaming."]],
  ["ambiguous-limit","conflict",[180,64]],
  ["device-latency","unknown",[]]
 ];
 assert.deepEqual(audit.coverage,{captured:5,unknown:1,conflict:1});
 assert.deepEqual(audit.rows.map(r=>[r.id,r.status,r.choices.map(c=>c.value)]),expected);
 assert.deepEqual([audit.providerCalls,audit.externalActionExecuted,audit.trainingEligible,audit.publicationEligible],
  [0,false,false,false]);
 assert.equal(audit.semanticSupportEstablished,false);
 assert.equal(audit.sourceCurrentStateVerified,false);
 assert.equal(audit.humanReviewRequired,true);
 assert.equal(audit.rows[0].choices[0].refs.length,2);
 for(const row of audit.rows){
  assert.equal(row.discovery.scope,"retrieval hints only, do not select evidence");
  assert.equal(row.discovery.challenger,null);
  assert.equal(row.packet.payload.claim.status,row.status==="captured"?"supported":"abstained");
  assert.equal(row.packet.payload.review.current,null);
  for(const choice of row.choices)for(const ref of choice.refs){
   const entity=row.packet.payload.dataset.entities.find(x=>x.id===ref.id),loc=entity.locator;
   const original=input.sources.find(s=>s.id===loc.sourceId),bytes=Buffer.from(original.text);
   assert.equal(loc.revision,revision);assert.equal(loc.blobSha,original.blobSha);
   assert.equal(loc.sourceSha256,original.sha256);
   const literal=bytes.subarray(loc.start,loc.end),context=bytes.subarray(loc.contextStart,loc.contextEnd);
   assert.equal(sha(literal),loc.sha256);assert.equal(sha(context),loc.contextSha256);
   assert.equal(literal.toString("utf8"),String(choice.value));
   assert.equal(context.toString("utf8"),entity.data.context);
  }
 }
 assert.deepEqual(cli({mode:"audit",input}),audit);
 const replay=cli({mode:"replay",input,audit});
 assert.equal(replay.auditDigest,audit.auditDigest);assert.equal(replay.results.length,7);
 assert.ok(replay.results.every(x=>x.status==="replayed"&&x.sourceBytesMatched&&x.extractionReplayed&&!x.humanReviewPerformed));
 assert.deepEqual([replay.providerCalls,replay.externalActionExecuted],[0,false]);
 console.log("technical-doc consumer receipt",audit.auditDigest,replay.replayDigest,
  JSON.stringify(audit.rows.map(r=>({id:r.id,status:r.status,ranked:r.discovery.baselineRankedSourceIds}))));
});
