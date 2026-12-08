import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
const sha=(bytes,algorithm="sha256")=>createHash(algorithm).update(bytes).digest("hex");
function source(id,text){
 const bytes=Buffer.from(text);
 return {id,repository:"Example/benign-technical-docs",revision:"a".repeat(40),
  path:id+".md",blobSha:sha(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]),"sha1"),sha256:sha(bytes),text};
}
function select(s,context,literal){
 const b=Buffer.from(s.text),c=Buffer.from(context),l=Buffer.from(literal);
 const contextStart=b.indexOf(c),start=contextStart+c.indexOf(l);
 assert.ok(contextStart>=0&&c.indexOf(l)>=0);
 return {sourceId:s.id,start,end:start+l.length,sha256:sha(l),contextStart,
  contextEnd:contextStart+c.length,contextSha256:sha(c)};
}
function rpc(args,requests){
 const messages=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
  {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list"},...requests];
 const out=spawnSync(process.execPath,["--experimental-strip-types",script,...args],{
  input:messages.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",maxBuffer:8*1024*1024,
  env:{PATH:process.env.PATH??""},timeout:15000});
 assert.equal(out.status,0,out.stderr);
 return out.stdout.trim().split("\n").map(JSON.parse);
}
const call=(id,name,arguments_)=>({jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:arguments_}});
const result=(row)=>JSON.parse(row.result.content[0].text);
test("local source tools opt-in only; actual stdio audit and repeat with conflict and unknown",()=>{
 const a=source("current","Output supports 44 frames.\n"),b=source("prior","Output supports 48 frames.\n");
 const input={sources:[a,b],challenger:"none",fields:[
  {id:"frames",question:"How many frames are documented?",language:"en",query:"frames",type:"integer",selections:[select(a,"Output supports 44 frames.","44")]},
  {id:"conflict",question:"Montako kehystä?",language:"fi",query:"frames",type:"integer",selections:[select(a,"Output supports 44 frames.","44"),select(b,"Output supports 48 frames.","48")]},
  {id:"unknown",question:"Mikä on todellinen käyttömäärä?",language:"fi",query:"usage count",type:"integer",selections:[]}
 ]};
 const ordinary=rpc([], [call(3,"butler_local_source_audit",{input})]);
 assert.equal(ordinary[1].result.tools.length,8);assert.equal(ordinary[2].error.code,-32602);
 const actual=rpc(["--local-source-audit"],[call(3,"butler_local_source_audit",{input}),call(4,"butler_local_source_audit",{input})]);
 assert.equal(actual[1].result.tools.length,10);assert.deepEqual(actual[1].result.tools.slice(-2).map(t=>[t.name,t.annotations.readOnlyHint,t.annotations.openWorldHint]),[["butler_local_source_audit",true,false],["butler_local_source_replay",true,false]]);
 const audit=result(actual[2]);assert.deepEqual(result(actual[3]),audit);
 assert.deepEqual(audit.coverage,{captured:1,unknown:1,conflict:1});
 assert.deepEqual(audit.rows.map(x=>[x.status,x.choices.map(c=>c.value)]),[["captured",[44]],["conflict",[44,48]],["unknown",[]]]);
 assert.equal(audit.providerCalls,0);assert.equal(audit.semanticSupportEstablished,false);assert.equal(audit.trainingEligible,false);
 const replay=rpc(["--local-source-audit"],[call(3,"butler_local_source_replay",{input,audit})]);
 const receipt=result(replay[2]);assert.equal(receipt.providerCalls,0);assert.equal(receipt.results.length,3);
 assert.ok(receipt.results.every(x=>x.status==="replayed"&&!x.humanReviewPerformed));
});
test("tool rejects inconsistent source bytes and does not promote arbitrary arguments",()=>{
 const s=source("fixture","Output supports 44 frames.");
 const input={sources:[{...s,text:"changed"}],challenger:"none",fields:[{id:"frames",question:"Frames?",language:"en",query:"frames",type:"integer",selections:[]}]};
 const out=rpc(["--local-source-audit"],[call(3,"butler_local_source_audit",{input}),call(4,"butler_local_source_audit",{input,extra:true})]);
 assert.equal(out[2].result.isError,true);assert.equal(out[3].result.isError,true);
 assert.equal(out[2].result.content[0].text,"Butler refused invalid, stale, unavailable or unverified input.");
});
