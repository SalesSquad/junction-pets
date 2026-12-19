import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {sourceTestDigest} from "../src/research/sourceTestEvidence.mjs";

const sourceRevision="b65996802f0aea0c5774f10fed1eec4b59f34d4d";
const repository="SalesSquad/junction-pets";
const testName="provider-independent MCP search brief filters exact domains and observed dates before ranking";
const jobId="aebfda9467600f72";
const environment="conductor-rust-ci-02";
const tap="TAP version 13\n# Subtest: provider-independent MCP search brief filters exact domains and observed dates before ranking\nok 1 - provider-independent MCP search brief filters exact domains and observed dates before ranking\n  ---\n  duration_ms: 88.372104\n  type: 'test'\n  ...\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 166.01048\n";

function item(path,blobSha,from,to,anchor){
 const bytes=readFileSync(new URL("../"+path,import.meta.url));
 const sha256=createHash("sha256").update(bytes).digest("hex");
 assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),blobSha);
 return {spec:{path,blobSha,sha256,from,to,anchor},source:{repository,revision:sourceRevision,path,text:bytes.toString("utf8")}};
}
function original(){
 const a=item("src/research/publicCaptureBrief.mjs","6e01a2990b6d63c49cbc6af70987ed5dcccc8962",17,32,"export async function reviewPublicCaptures");
 const b=item("test/publicCaptureBrief.test.mjs","b848b52cd21d9c18e639becc3af29f0d7730be71",74,86,"test("+JSON.stringify(testName));
 const terminal={schema:"butler.source-test-terminal/v1",repository,revision:sourceRevision,environment,jobId,exitCode:0,
   testPath:b.spec.path,testBlobSha:b.spec.blobSha,implementationBlobSha:a.spec.blobSha,tap};
 const selection={schema:"butler.source-test-selection/v1",repository,revision:sourceRevision,environment,jobId,
  implementation:a.spec,test:b.spec,testName,terminalSha256:sourceTestDigest(terminal)};
 return {selection,expectedSelectionSha256:sourceTestDigest(selection),implementation:a.source,test:b.source,terminal};
}
const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
function rpc(messages,opt=true){
 const rows=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
  {jsonrpc:"2.0",method:"notifications/initialized"}, {jsonrpc:"2.0",id:2,method:"tools/list"},...messages];
 const out=spawnSync(process.execPath,["--disable-warning=ExperimentalWarning",script,...(opt?["--source-test-evidence"]:[])],
  {input:rows.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,maxBuffer:2*1024*1024,
   env:{PATH:process.env.PATH??""}});
 assert.equal(out.status,0,out.stderr);
 return out.stdout.trim().split("\n").map(JSON.parse);
}
const call=(id,x)=>({jsonrpc:"2.0",id,method:"tools/call",params:{name:"butler_source_test_evidence",arguments:x}});
const reply=(rows,id)=>rows.find(x=>x.id===id);
const value=(rows,id)=>{const a=reply(rows,id);assert.equal(a.result.isError,false);return JSON.parse(a.result.content[0].text);};
const refusal=(a)=>Boolean(a.error||a.result?.isError);
test("default MCP unchanged; opt-in is read only and cannot fetch or execute",()=>{
 const a=rpc([] ,false),b=rpc([]);
 const manifest=x=>reply(x,2).result.tools;
 assert.deepEqual(manifest(b).slice(0,-1),manifest(a));
 const tool=manifest(b).at(-1);
 assert.equal(tool.name,"butler_source_test_evidence");
 assert.deepEqual(tool.annotations,{readOnlyHint:true,destructiveHint:false,openWorldHint:false});
 assert.ok(refusal(reply(rpc([call(3,original())],false),3)));
});
test("real exact source and authentic prior single TAP run replay through two fresh stdio receivers",()=>{
 const originalInput=original(),a=value(rpc([call(3,originalInput)]),3),b=value(rpc([call(3,originalInput)]),3);
 assert.deepEqual(a,b);assert.equal(a.state,"matched_source_and_named_test");
 assert.equal(a.jobId,jobId);
 assert.match(a.implementation.excerpt,/^export async function reviewPublicCaptures/u);
 assert.match(a.test.excerpt,/^test\("provider-independent MCP search brief/u);
 assert.ok(a.implementation.url.endsWith("#L17-L32"));
 for(const k of ["productionVerified","actionAuthorized","semanticSupportEstablished","providerAuthenticated"])assert.equal(a[k],false);
});
test("unknown terminal and failed executed terminal remain held",()=>{
 const a=original();a.terminal=null;
 const b=original();b.terminal.exitCode=1;repin(b);
 const x=rpc([call(3,a),call(4,b)]);
 assert.equal(value(x,3).state,"held_no_terminal_receipt");
 assert.equal(value(x,4).state,"held_test_failed");
});
function repin(i){
 i.selection.terminalSha256=sourceTestDigest(i.terminal);
 i.expectedSelectionSha256=sourceTestDigest(i.selection);
}
test("wrong repo/revision, altered bytes or a different original job are refused",()=>{
 const a=original();a.implementation.repository="SalesSquad/elsewhere";
 const b=original();b.test.revision="8".repeat(40);
 const c=original();c.test.text+="\n";
 const d=original();d.terminal.jobId="other-job";repin(d);
 const e=original();e.expectedSelectionSha256="8".repeat(64);
 const x=rpc([a,b,c,d,e].map((x,i)=>call(3+i,x)));
 for(let id=3;id<8;id++)assert.ok(refusal(reply(x,id)));
});
test("named skip, unrelated green test and only a textual pass cannot satisfy receipts",()=>{
 const a=original();a.terminal.tap=a.terminal.tap.replace("ok 1 - "+testName,"ok 1 - "+testName+" # SKIP");repin(a);
 const b=original();b.terminal.tap=b.terminal.tap.replace("ok 1 - "+testName,"ok 1 - other true test");repin(b);
 const c=original();c.terminal.tap="PASS";repin(c);
 const d=original();d.selection.test.from=75;repin(d);
 const e=original();e.terminal.tap=e.terminal.tap.replace("# fail 0","# fail 1");repin(e);
 const x=rpc([a,b,c,d,e].map((x,i)=>call(3+i,x)));
 for(let id=3;id<8;id++)assert.ok(refusal(reply(x,id)));
});
