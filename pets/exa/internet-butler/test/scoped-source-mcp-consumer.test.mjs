import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

// Independent stdio consumer of exact documented literal spans. No provider.
const sourceRoot=process.env.BUTLER_TECHNICAL_SOURCE_ROOT;
const revision="ed50ee77bb9f4a97b9cc0879d9aa69ca5a18a48b";
const pins=[
 ["contract","packages/avatar-runtime/interop/CONTRACT.md","24eac9e6c1bba01f5f9c7ac01ef8b7d6eb33ba19","f313e25c2d44abae8993d4bb515e8753a1937925e54becdb920643e3a4ae4c11"],
 ["guide","packages/avatar-runtime/interop/README.md","cf57b8153cda53958427e2628979d129fc2dc55f","ebf7d633f2113845766b14c18c38da4bfc4c74f16613136d1737ece670641733"]
];
const sha=value=>createHash("sha256").update(value).digest("hex");
const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
function rpc(flags,requests=[]){
 const messages=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
 {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list"},...requests];
 const result=spawnSync(process.execPath,["--experimental-strip-types",script,...flags],{
  input:messages.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",maxBuffer:8*1024*1024,
  timeout:15000,env:{PATH:process.env.PATH??""}
 });
 assert.equal(result.status,0,result.stderr);
 return result.stdout.trim().split("\n").map(JSON.parse);
}
const call=(id,name,arguments_)=>({jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:arguments_}});
const tools=rows=>rows.find(r=>r.id===2).result.tools;
const toolValue=(rows,id)=>{const row=rows.find(r=>r.id===id);assert.equal(row.result.isError,false);return JSON.parse(row.result.content[0].text);};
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

test("existing MCP default and local-source audit manifests remain unchanged",()=>{
 const normal=rpc([], [call(3,"butler_scoped_source_audit",{input:{}})]);
 const previous=rpc(["--local-source-audit"],[call(3,"butler_scoped_source_audit",{input:{}})]);
 assert.equal(normal.find(r=>r.id===3).error.code,-32602);
 assert.equal(previous.find(r=>r.id===3).error.code,-32602);
 assert.deepEqual(tools(normal).map(x=>x.name),["butler_report","butler_bundle","butler_compare","butler_history","butler_public_brief","butler_public_delta","butler_withdraw_evidence","butler_public_fields"]);
 assert.deepEqual(tools(previous).slice(0,8),tools(normal));
 assert.deepEqual(tools(previous).slice(8).map(x=>x.name),["butler_local_source_audit","butler_local_source_replay"]);
});
