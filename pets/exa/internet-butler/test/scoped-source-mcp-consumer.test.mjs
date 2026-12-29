import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

// Independent stdio consumer of exact documented literal spans. No provider.
const sourceRoot=process.env.BUTLER_TECHNICAL_SOURCE_ROOT;
const revision="ed50ee77bb9f4a97b9cc0879d9aa69ca5a18a48b";
const pins=[
 ["earlier","docs/design/noto-kr-ui-coverage-478.json","0415cb8242794e1d172bcceee51fb675d93fd673","f831dccebe320a8d4d8d0a01eff6e31e03a45574aef49ed40e3cf98ac237ce80"],
 ["later","docs/design/noto-kr-ui-coverage-512.json","c0452c41906ae17df57379c28fe21702b45a8700","e16864b02bb00d9f6031c3c2cd786d5808b506e571cdfc5e212ae6697bcd6356"]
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
  return {id,repository:"SalesSquad/chibi",revision,path,blobSha,sha256:expected,text:new TextDecoder("utf-8",{fatal:true}).decode(bytes),discoverySpan:{start:0,end:bytes.length,sha256:expected}};
 });
 const field=(id,question,query,language,type,fieldPath,sourceIds)=>({id,question,query,language,type,
  selector:{kind:"json-object-field",entity:"chibi.final-korean-cmap-inventory/v1",entityKey:"schema",fieldPath},
  scopes:sourceIds.map(sourceId=>({sourceId,objectPath:[]}))});
 const both=["earlier","later"];
 const fields=[
  field("documented-version","What exact fonttools version is reported by both source snapshots?","fonttools version","en","text",["fonttools_version"],both),
  field("later-keys","Montako viestiavainta myöhemmässä 512-sukupolven lähderaportissa on?","viestiavainten määrä","fi","integer",["messages","keys"],["later"]),
  field("ambiguous-count","How many Korean code points are required, without selecting a generation?","required Korean codepoints","en","integer",["required_korean_codepoints"],both),
  field("runtime-latency","Mikä on todellinen selaimen renderöintiviive?","selaimen renderöintiviive","fi","integer",["browser_render_latency_ms"],both)
 ];
 return {sources,fields};
}
test("existing MCP default and local-source audit manifests remain unchanged",()=>{
 const normal=rpc([], [call(3,"butler_scoped_source_audit",{input:{}})]);
 const previous=rpc(["--local-source-audit"],[call(3,"butler_scoped_source_audit",{input:{}})]);
 assert.equal(normal.find(r=>r.id===3).error.code,-32602);
 assert.equal(previous.find(r=>r.id===3).error.code,-32602);
 assert.deepEqual(tools(normal).map(x=>x.name),["butler_portfolio_frontier","butler_report","butler_bundle","butler_compare","butler_history","butler_public_brief","butler_public_delta","butler_withdraw_evidence","butler_public_fields"]);
 assert.deepEqual(tools(previous).slice(0,tools(normal).length),tools(normal));
 assert.deepEqual(tools(previous).slice(tools(normal).length).map(x=>x.name),["butler_local_source_audit","butler_local_source_replay"]);
});

test("scoped local source opt-in is additive and exposes only two read-only non-open-world tools",()=>{
 const normal=tools(rpc([]));
 const local=tools(rpc(["--local-source-audit"]));
 const scoped=tools(rpc(["--scoped-source-audit"]));
 const combined=tools(rpc(["--local-source-audit","--scoped-source-audit"]));
 assert.deepEqual(scoped.slice(0,normal.length),normal);
 assert.deepEqual(combined.slice(0,local.length),local);
 assert.deepEqual(combined.slice(local.length),scoped.slice(normal.length));
 assert.deepEqual(scoped.slice(normal.length).map(t=>[t.name,t.annotations.readOnlyHint,t.annotations.destructiveHint,t.annotations.openWorldHint,t.inputSchema.additionalProperties]),
 [["butler_scoped_source_audit",true,false,false,false],["butler_scoped_source_replay",true,false,false,false]]);
 assert.equal(scoped.length,normal.length+2);assert.equal(combined.length,local.length+2);
});

test("exact source scopes through stdio preserve literal capture, historical ambiguity and runtime unknown",
 {skip:!sourceRoot?"Requires the exact owner technical-document checkout":false},()=>{
 const flags=["--scoped-source-audit"];
 const input=fixture();
 const out=rpc(flags,[call(3,"butler_scoped_source_audit",{input}),call(4,"butler_scoped_source_audit",{input})]);
 const audit=toolValue(out,3);
 assert.equal(audit.schema,"butler.scoped-local-source-audit/v1");
 assert.deepEqual(toolValue(out,4),audit);
 assert.deepEqual(audit.rows.map(r=>[r.id,r.answerState,r.choices.map(c=>c.value)]),[
  ["documented-version","captured",["4.61.1"]],
  ["later-keys","captured",[512]],
  ["ambiguous-count","conflict",[411,416]],
  ["runtime-latency","unknown",[]]
 ]);
 for(const row of audit.rows)for(const observation of row.scopeObservations) {
  // Each literal anchor must independently agree with the original source bytes.
  if(observation.status!=="literal")continue;
  const source=input.sources.find(s=>s.id===observation.sourceId);
  assert.ok(source,"literal source association");
  for(const key of ["entityAnchor","objectAnchor","fieldAnchor","valueAnchor"]){
   const anchor=observation[key];assert.ok(anchor,key);
   const b=Buffer.from(source.text);
   assert.ok(Number.isInteger(anchor.start)&&Number.isInteger(anchor.end)&&anchor.start>=0&&anchor.end<=b.length&&anchor.start<anchor.end,key);
   assert.equal(sha(b.subarray(anchor.start,anchor.end)),anchor.sha256,key);
  }
 }
 const replay=toolValue(rpc(flags,[call(3,"butler_scoped_source_replay",{input,audit})]),3);
 assert.equal(replay.schema,"butler.scoped-local-source-audit-replay/v1");
 assert.equal(audit.providerCalls,0);
 assert.equal(audit.semanticSupportEstablished,false);
 assert.equal(replay.providerCalls,0);
 // A changed local byte sequence cannot be reused as an exact original source.
 const stale=structuredClone(input);stale.sources[0].text+=" ";
 const bad=rpc(flags,[call(3,"butler_scoped_source_audit",{input:stale}),call(4,"butler_scoped_source_replay",{input:stale,audit})]);
 assert.equal(bad.find(r=>r.id===3).result.isError,true);
 assert.equal(bad.find(r=>r.id===4).result.isError,true);
 console.log("scoped source MCP receipt",audit.auditDigest,replay.replayDigest,JSON.stringify(audit.rows.map(r=>({id:r.id,state:r.answerState}))));
});

const e5FixtureRoot=process.env.BUTLER_SCOPED_E5_FIXTURE_ROOT;
test("actual local E5 discovery receipt travels over scoped MCP and exact replay; evidence does not depend on ranks",
 {skip:!e5FixtureRoot?"Requires the exact actual local E5 execution fixture":false},()=>{
 function actual(name,pin) {
  const b=readFileSync(join(e5FixtureRoot,name));assert.equal(sha(b),pin);
  return JSON.parse(b);
 }
 const {input}=actual("actual-request.json","c227d67f033ca8ff86a3b49206abcf07b80b1ae43b6bfad3c2f6486e8169dbd0");
 const original=actual("actual-e5.json","2c1fdcdbfc8407d972a34895cff2813f17c81d693f1ac2ffab593a0fe8848061");
 const e5Receipt=original.discoveryReceipt,flags=["--scoped-source-audit"];
 const args={input,e5Receipt};
 assert.equal(original.auditDigest,"e4605a25b7525445d4cd478027216c08f5cda60de058d4904727c39fbde021b1");
 assert.equal(original.discoveryInputSha256,"accf0378cb39942cd40d7bc1c006cf1e4f4f797bc1a4acac6c2b54c0070e8631");
 const out=rpc(flags,[call(3,"butler_scoped_source_audit",args),call(4,"butler_scoped_source_audit",{input}),call(5,"butler_scoped_source_audit",{input,e5Unavailable:true})]);
 const audit=toolValue(out,3),lexical=toolValue(out,4),unavailable=toolValue(out,5);
 const answers=a=>a.rows.map(r=>[r.id,r.answerState,r.choices.map(c=>c.value)]);
 assert.deepEqual(audit,original);
 assert.deepEqual(answers(audit),[["analog-hour24","captured",[true]],["digital-zone","captured",["Europe/Helsinki"]],["missing-clock","unknown",[]]]);
 assert.deepEqual(answers(lexical),answers(audit));assert.deepEqual(answers(unavailable),answers(audit));
 assert.equal(audit.sourceAuditDigest,lexical.sourceAuditDigest);assert.equal(audit.sourceAuditDigest,unavailable.sourceAuditDigest);
 for(const row of audit.rows) {
  assert.equal(row.discovery.e5.status,"receipt");assert.equal(row.discovery.e5.producerIdentityAuthenticated,false);
  assert.deepEqual(row.discovery.e5.rankedSourceIds,["analog","digital"]);
 }
 assert.ok(lexical.rows.every(r=>r.discovery.e5.status==="not-requested"));
 assert.ok(unavailable.rows.every(r=>r.discovery.e5.status==="unavailable"));
 const replay=toolValue(rpc(flags,[call(3,"butler_scoped_source_replay",{...args,audit})]),3);
 assert.equal(replay.auditDigest,audit.auditDigest);
 assert.ok(replay.results.every(r=>r.status==="replayed"&&r.extractionReplayed));
 assert.equal(audit.providerCalls,0);assert.equal(replay.providerCalls,0);
 const wrong=structuredClone(e5Receipt);wrong.inputSha256="0".repeat(64);
 const refusals=rpc(flags,[
  call(3,"butler_scoped_source_audit",{input,e5Receipt:wrong}),
  call(4,"butler_scoped_source_replay",{input,audit,e5Receipt:wrong}),
  call(5,"butler_scoped_source_replay",{input,audit}),
  call(6,"butler_scoped_source_audit",{input,e5Receipt,e5Unavailable:true}),
  call(7,"butler_scoped_source_audit",{input,e5Unavailable:"true"}),
  call(8,"butler_scoped_source_audit",{input,e5Receipt:null}),
  call(9,"butler_scoped_source_audit",{input,e5Receipt,modelDir:"/not-used"})
 ]);
 for(const id of [3,4,5,6,7,8,9])assert.equal(refusals.find(r=>r.id===id).result.isError,true,String(id));
 console.log("actual E5 stdio receipt",audit.auditDigest,replay.replayDigest);
});

const chunkedFixtureRoot=process.env.BUTLER_SCOPED_CHUNKED_FIXTURE_ROOT;
test("actual independent official-document chunked E5 v2 receipt passes stdio, replay and source-bound negative controls",
 {skip:!chunkedFixtureRoot?"Requires the exact actual chunked E5 execution fixture":false},()=>{
 const actual=(name,pin)=>{const b=readFileSync(join(chunkedFixtureRoot,name));assert.equal(sha(b),pin);return JSON.parse(b);};
 const {input}=actual("request.json","6a37c12af76602cecd7ada81dbb3ad24cf73cbce7663f8a5a6066e950ad15a62");
 const original=actual("chunked.json","59599f45666fec2a18e8c39c3f10e98dcda4323904078a561711c568ab30a744");
 const e5Receipt=original.discoveryReceipt,flags=["--scoped-source-audit"];
 assert.equal(e5Receipt.schema,"butler.scoped-e5-discovery/v2");
 const audit=toolValue(rpc(flags,[call(3,"butler_scoped_source_audit",{input,e5Receipt})]),3);
 assert.deepEqual(audit,original);
 assert.equal(audit.auditDigest,"14dc59dffcc4cfaf5cef3336e6164c286789e5998480d13d04e36a7a9791551b");
 assert.deepEqual(audit.coverage,{captured:10,unknown:2,conflict:0});
 assert.equal(e5Receipt.documents.reduce((n,d)=>n+d.windows.length,0),39);
 for(const r of audit.rows) {
  assert.equal(r.discovery.e5.rankedSourceIds.length,6);
  assert.equal(r.discovery.e5.unavailableSourceIds.length,0);
  assert.equal(r.discovery.e5.producerIdentityAuthenticated,false);
 }
 const replay=toolValue(rpc(flags,[call(3,"butler_scoped_source_replay",{input,audit,e5Receipt})]),3);
 assert.equal(replay.replayDigest,"83b8e8272c7ddb3a2029b611cd97272eb944f957a3e753b36246571b2ef55014");
 assert.equal(replay.results.length,12);
 assert.ok(replay.results.every(r=>r.status==="replayed"&&r.extractionReplayed));
 assert.deepEqual([audit.providerCalls,replay.providerCalls,audit.semanticSupportEstablished],[0,0,false]);
 const badHash=structuredClone(e5Receipt);badHash.documents[0].windows[0].sha256="0".repeat(64);
 const badOffset=structuredClone(e5Receipt);badOffset.documents[0].windows[0].start+=1;
 const badSource=structuredClone(input);badSource.sources[0].text+=" ";
 const badWinner=structuredClone(e5Receipt);badWinner.rows[0].winningWindows[0].windowIndex=32;
 const refusals=rpc(flags,[
  call(3,"butler_scoped_source_audit",{input,e5Receipt:badHash}),
  call(4,"butler_scoped_source_replay",{input,audit,e5Receipt:badOffset}),
  call(5,"butler_scoped_source_audit",{input:badSource,e5Receipt}),
  call(6,"butler_scoped_source_audit",{input,e5Receipt:badWinner}),
  call(7,"butler_scoped_source_replay",{input,audit})
 ]);
 for(const id of [3,4,5,6,7])assert.equal(refusals.find(r=>r.id===id).result.isError,true,String(id));
 console.log("actual chunked E5 v2 stdio receipt",audit.auditDigest,replay.replayDigest);
});
