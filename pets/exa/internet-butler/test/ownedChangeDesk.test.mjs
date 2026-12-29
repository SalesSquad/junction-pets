import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {createOwnedPublicSearch,makeOwnedPublicCorpus} from "../src/research/ownedPublicCorpus.mjs";
import {createChangeDesk} from "../src/research/ownedChangeDesk.mjs";

const url="https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/";
const quote="Rust 1.101 adds the build.profile setting to choose the default profile for most build commands";
const sha=x=>createHash("sha256").update(x).digest("hex");
const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
function manifest(channel){
 const text='[toolchain]\nchannel = "'+channel+'"\nprofile = "minimal"\ncomponents = ["rustfmt", "clippy"]\n';
 return {path:"rust-toolchain.toml",blobSha:createHash("sha1").update("blob "+Buffer.byteLength(text)+"\0").update(text).digest("hex"),text};
}
function targets(){
 return {schema:"butler.owned-change-desk-targets/v1",targets:[
  {repo:"SalesSquad/example-one",revision:"a".repeat(40),treeSha:"1".repeat(40),manifest:manifest("1.100.1")},
  {repo:"SalesSquad/example-two",revision:"b".repeat(40),treeSha:"2".repeat(40),manifest:manifest("1.101.0")}
 ]};
}
const hashbody=async(x)=>{const {receiptDigest,...body}=x;return await sha256Hex(canonicalJson(body));};
async function setup(t,changes={},rows=targets()){
 const dir=mkdtempSync(join(tmpdir(),"change-desk-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const body={schema:"butler.public-source-excerpt/v1",scope:"public",url,title:"Rust 1.101.0 Cargo",excerpt:quote+".",publishedDate:"2026-12-24",...changes};
 const corpus=await makeOwnedPublicCorpus([{...body,captureDigest:await sha256Hex(canonicalJson(body))}]);
 const bytes=canonicalJson(rows)+"\n", targetPath=join(dir,"target.json"), corpusPath=join(dir,"corpus.json"),corpusBytes=canonicalJson(corpus);
 writeFileSync(targetPath,bytes);writeFileSync(corpusPath,corpusBytes);
 const input={scope:"public",rule:"cargo-build-profile-1-101",expectedCorpusDigest:corpus.corpusDigest};
 const owned=await createOwnedPublicSearch(corpus);
 const args=["--owned-corpus",corpusPath,"--owned-corpus-sha256",sha(corpusBytes),"--owned-change-targets",targetPath,"--owned-change-targets-sha256",sha(bytes)];
 return {dir,bytes,targetPath,owned,input,args,pin:sha(bytes)};
}
function invoke(args,input){
 const frames=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
  {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list",params:{}},
  ...(input?[{jsonrpc:"2.0",id:3,method:"tools/call",params:{name:"butler_review_owned_change",arguments:input}}]:[])];
 const r=spawnSync(process.execPath,[script,...args],{input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",
  encoding:"utf8",timeout:10000,env:{...process.env,EXA_API_KEY:"must-not-use",EXA_MCP_URL:"https://invalid.invalid"}});
 return {status:r.status,stderr:r.stderr,replies:r.status===0?Object.fromEntries(r.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x])):null};
}
test("exact read-only review distinguishes old and eligible pins without implying runtime effects",async t=>{
 const s=await setup(t),desk=await createChangeDesk(s.owned,s.targetPath,s.pin),out=await desk.review(s.input);
 assert.deepEqual(out.impact.map(x=>[x.channel,x.status]),[["1.100.1","review_on_upgrade"],["1.101.0","available_on_declared_pin_review_config"]]);
 assert.equal(out.status,"review_required");
 assert.equal(out.evidence.sourceUrl,url);
 assert.equal(out.evidence.literalSha256,sha(quote));
 assert.match(out.draft.command.id,/^[a-f0-9]{64}$/);
 assert.equal(out.draft.command.type,"signal.create");
 assert.equal(out.draft.automaticDelivery,false);
 assert.equal(out.draft.requiresEditorAuthorization,true);
 for(const k of ["consumerReceived","runtimeVerified","defaultChangeAsserted","externalActionExecuted","gitMembershipVerifiedByThisTool","publisherBytesAuthenticated"])assert.equal(out[k],false);
 assert.equal(out.receiptDigest,await hashbody(out));
 assert.equal(out.networkCalls,0);
 assert.deepEqual(await desk.review({...s.input,expectedReceiptDigest:out.receiptDigest}),out);
 await assert.rejects(desk.review({...s.input,expectedReceiptDigest:"9".repeat(64)}),/unpinned/);
 assert.equal(out.impact[0].text,undefined);
});
test("official URL and exact wording and publication date are all required",async t=>{
 for(const change of [{url:"https://example.org/counterfeit"},{excerpt:"Cargo build.profile is directly applied to all projects."},{publishedDate:"2026-12-25"}]){
  const s=await setup(t,change),desk=await createChangeDesk(s.owned,s.targetPath,s.pin),out=await desk.review(s.input);
  assert.equal(out.status,"hold_source_unverified");
  assert.equal(out.evidence,null);assert.equal(out.draft,null);
  assert.ok(out.impact.every(x=>x.status==="unknown_release_evidence"));
 }
});
test("unknown toolchains remain explicit and never gain a draft when all are unresolved",async t=>{
 const rows=targets();
 rows.targets[0].manifest=manifest("stable");rows.targets[1].manifest=null;
 const s=await setup(t,{},rows),desk=await createChangeDesk(s.owned,s.targetPath,s.pin),out=await desk.review(s.input);
 assert.equal(out.status,"hold_targets_unresolved");assert.equal(out.draft,null);
 assert.ok(out.impact.every(x=>x.status==="unknown_toolchain"));
});
test("invalid pins, foreign repo, unverified blob, and symlink are refused",async t=>{
 const s=await setup(t);
 for(const modify of [r=>r.targets[0].manifest.text+="\n",r=>r.targets[0].repo="External/example",r=>r.targets[1].repo="SalesSquad/EXAMPLE-ONE",r=>r.targets[0].manifest.path="../rust-toolchain.toml"]){
  const r=targets();modify(r);const bytes=canonicalJson(r)+"\n";writeFileSync(s.targetPath,bytes);
  await assert.rejects(createChangeDesk(s.owned,s.targetPath,sha(bytes)),/unpinned/);
 }
 writeFileSync(s.targetPath,s.bytes);await assert.rejects(createChangeDesk(s.owned,s.targetPath,"1".repeat(64)),/unpinned/);
 const sl=join(s.dir,"alias");symlinkSync(s.targetPath,sl);await assert.rejects(createChangeDesk(s.owned,sl,s.pin));
});
test("actual MCP opt-in and separate receiver processes reconcile the same exact receipt",async t=>{
 const s=await setup(t),initial=invoke(s.args,s.input);
 assert.equal(initial.status,0,initial.stderr);
 const tool=initial.replies[2].result.tools.find(x=>x.name==="butler_review_owned_change");
 assert.deepEqual(tool.annotations,{readOnlyHint:true,destructiveHint:false,openWorldHint:false});
 const read=r=>JSON.parse(r.replies[3].result.content[0].text);
 assert.equal(initial.replies[3].result.isError,false);
 const a=read(initial);
 const replay=invoke(s.args,{...s.input,expectedReceiptDigest:a.receiptDigest});
 assert.equal(replay.status,0,replay.stderr);assert.deepEqual(read(replay),a);
 assert.equal(invoke(s.args,{...s.input,expectedReceiptDigest:"1".repeat(64)}).replies[3].result.isError,true);
 assert.equal(invoke(s.args,{...s.input,path:"/tmp/secret"}).replies[3].result.isError,true);
 assert.ok(!invoke(s.args.slice(0,4)).replies[2].result.tools.some(x=>x.name===tool.name));
 assert.notEqual(invoke(s.args.slice(4)).status,0);
});

test("ambiguous TOML declarations never look like an eligible toolchain",async t=>{
 for(const suffix of ['profile = "minimal"\n','components = ["rustfmt"]\n','[metadata]\n']){
  const rows=targets(), a=rows.targets[1].manifest;
  a.text+=suffix;a.blobSha=createHash("sha1").update("blob "+Buffer.byteLength(a.text)+"\0").update(a.text).digest("hex");
  const s=await setup(t,{},rows),desk=await createChangeDesk(s.owned,s.targetPath,s.pin),out=await desk.review(s.input);
  assert.equal(out.status,"review_partial");
  assert.equal(out.impact[1].status,"unknown_toolchain");
  assert.equal(out.draft,null);
 }
});

test("existing owned corpus comparison gates release draft and keeps stable proposal ID",async t=>{
 const s=await setup(t), prev=await setup(t,{url:"https://blog.rust-lang.org/2026/12/17/Previous/",excerpt:"Earlier Cargo release source."});
 const newArgs=[...s.args,"--owned-change-previous-corpus",prev.args[1],"--owned-change-previous-corpus-sha256",prev.args[3]];
 const read=r=>{assert.equal(r.status,0,r.stderr);assert.equal(r.replies[3].result.isError,false);return JSON.parse(r.replies[3].result.content[0].text);};
 const base=read(invoke(s.args,s.input));
 const fresh=read(invoke(newArgs,s.input));
 assert.equal(fresh.observation.state,"candidate_difference");
 assert.equal(fresh.observation.sourceCaptureDigest,fresh.evidence.sourceCaptureDigest);
 assert.equal(fresh.observation.chronologicalChangeVerified,false);
 assert.equal(fresh.status,"review_required");
 assert.equal(fresh.draft.command.id,base.draft.command.id);
 assert.notEqual(fresh.receiptDigest,base.receiptDigest);
 assert.deepEqual(read(invoke(newArgs,{...s.input,expectedReceiptDigest:fresh.receiptDigest})),fresh);
 assert.equal(invoke(newArgs,{...s.input,expectedReceiptDigest:base.receiptDigest}).replies[3].result.isError,true);
 const already=await setup(t,{title:"Same note, new title",excerpt:quote+". Further context."});
 const held=read(invoke([...s.args,"--owned-change-previous-corpus",already.args[1],"--owned-change-previous-corpus-sha256",already.args[3]],s.input));
 assert.equal(held.status,"hold_observation_not_new");
 assert.equal(held.observation.state,"rule_already_observed");
 assert.equal(held.draft,null);
 assert.notEqual(invoke(newArgs.slice(0,-2)).status,0);
 assert.notEqual(invoke([...newArgs.slice(0,-1),"a".repeat(64)]).status,0);
 assert.notEqual(invoke([...newArgs.slice(0,4),...newArgs.slice(-4)]).status,0);
});
test("an observed diff alone cannot replace literal evidence or unresolved target",async t=>{
 const prev=await setup(t,{url:"https://blog.rust-lang.org/2026/12/17/Previous/",excerpt:"Earlier Cargo release source."});
 const testReview=(s)=>JSON.parse(invoke([...s.args,"--owned-change-previous-corpus",prev.args[1],"--owned-change-previous-corpus-sha256",prev.args[3]],s.input).replies[3].result.content[0].text);
 const missing=testReview(await setup(t,{excerpt:"Rust 1.101 Cargo build profile not quoted."}));
 assert.equal(missing.observation.state,"candidate_difference");
 assert.equal(missing.status,"hold_source_unverified");assert.equal(missing.draft,null);
 const rows=targets();rows.targets[1].manifest=null;
 const partial=testReview(await setup(t,{},rows));
 assert.equal(partial.status,"review_partial");assert.equal(partial.draft,null);
});
