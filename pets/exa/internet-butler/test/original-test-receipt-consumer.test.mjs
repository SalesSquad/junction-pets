import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {planOriginalTestReceipt,reviewOriginalTestReceipt} from "../src/research/originalTestReceipt.mjs";

// Exact owner PR #1474 and independent original Conductor tool readback.
// Only scoped lines are retained. The live connector authenticated the read;
// replay of these bytes does not re-authenticate it.
const fixture=()=>({
 "request": {
  "repository": "SalesSquad/Taimi-native",
  "number": 1474,
  "sourceOwner": "SalesSquad",
  "testPath": "apps/web/tests/server/studio-public-event-guardian.test.mjs",
  "testName": "public event preview → guardian approval → exactly one accepted calendar command"
 },
 "pr": {
  "repository": "SalesSquad/Taimi-native",
  "number": 1474,
  "author": "SalesSquad",
  "merged": true,
  "head": "3340e8b03746dd9a90112755d836eeada364ec3e",
  "merge": "0915b0fef78248f92f99ecd3634834508c8cc540"
 },
 "discussion": {
  "complete": true,
  "comments": [
   {
    "id": 7874412246,
    "author": "SalesSquad",
    "body": "### Live feed evidence changed the implementation\n\nThe first bounded-refusal candidate refused all four real Helsinki/Espoo day samples (CI02 `7a8d3d6e501ba9e1`), with provider counts 409/63/441/59 against 50 rows. Do not merge that first approach. Exact current HEAD `3340e8b03746dd9a90112755d836eeada364ec3e`, tree `81cf26c121b063276ca1bda949872cc2d70282cd`, instead uses one canonical event detail fallback at the same fixed origin/deadline without following pagination URLs. CI02 `3eb90af472f1cda1`: three of four exact real public leads independently verified, one remained `source-review-required`, no auth/provider write and at most two reads per review. Exact CI02 `2c3ca11f0a8364f8`: 15/15 focused assertions passed, two browser-only cases skipped; incumbent red `200 !== 503`; local authenticated Guardian accepted exactly one command with matching exact detail, refused unavailable/wrong identity/other municipality and recovered the original receipt after restart. Secure negative setup and formatting receipts retained. This is source qualification, not hosted or live-calendar acceptance."
   },
   {
    "id": 7874415949,
    "author": "SalesSquad",
    "body": "Merged exact source `0915b0fef78248f92f99ecd3634834508c8cc540`. Authenticated default-head and Git-commit readback independently match tested tree `81cf26c121b063276ca1bda949872cc2d70282cd`. Original public and actual isolated Guardian evidence above; no hosted rollout, real family-calendar write, booking, or third-party activation."
   }
  ]
 },
 "testedCommit": {
  "sha": "3340e8b03746dd9a90112755d836eeada364ec3e",
  "tree": "81cf26c121b063276ca1bda949872cc2d70282cd"
 },
 "mergedCommit": {
  "sha": "0915b0fef78248f92f99ecd3634834508c8cc540",
  "tree": "81cf26c121b063276ca1bda949872cc2d70282cd"
 },
 "receipts": [
  {
   "host": "conductor-rust-ci-02",
   "job": "7a8d3d6e501ba9e1",
   "terminal": true,
   "job_state": "terminal",
   "job_exit_code": 0,
   "execution_next": {
    "gate_passed": false,
    "host": "conductor-rust-ci-02",
    "job": "7a8d3d6e501ba9e1",
    "next": "VERIFY_REQUIRED_GATE_AND_RECEIVER",
    "observed": "WORKLOAD_EXIT_ZERO",
    "recipient_verified": false,
    "replay_authorized": false,
    "schema": "conductor.upcloud-execution-next/v1",
    "source_binding": "caller_must_match_original_dispatch",
    "workload_exit_code": 0
   },
   "output_tail": "[upcloud_run] SalesSquad/Taimi-native@9532301fa27861b6026e1bf973cec08e83a50233"
  },
  {
   "host": "conductor-rust-ci-02",
   "job": "3eb90af472f1cda1",
   "terminal": true,
   "job_state": "terminal",
   "job_exit_code": 0,
   "execution_next": {
    "gate_passed": false,
    "host": "conductor-rust-ci-02",
    "job": "3eb90af472f1cda1",
    "next": "VERIFY_REQUIRED_GATE_AND_RECEIVER",
    "observed": "WORKLOAD_EXIT_ZERO",
    "recipient_verified": false,
    "replay_authorized": false,
    "schema": "conductor.upcloud-execution-next/v1",
    "source_binding": "caller_must_match_original_dispatch",
    "workload_exit_code": 0
   },
   "output_tail": "[upcloud_run] SalesSquad/Taimi-native@3340e8b03746dd9a90112755d836eeada364ec3e"
  },
  {
   "host": "conductor-rust-ci-02",
   "job": "2c3ca11f0a8364f8",
   "terminal": true,
   "job_state": "terminal",
   "job_exit_code": 0,
   "execution_next": {
    "gate_passed": false,
    "host": "conductor-rust-ci-02",
    "job": "2c3ca11f0a8364f8",
    "next": "VERIFY_REQUIRED_GATE_AND_RECEIVER",
    "observed": "WORKLOAD_EXIT_ZERO",
    "recipient_verified": false,
    "replay_authorized": false,
    "schema": "conductor.upcloud-execution-next/v1",
    "source_binding": "caller_must_match_original_dispatch",
    "workload_exit_code": 0
   },
   "output_tail": "[upcloud_run] SalesSquad/Taimi-native@3340e8b03746dd9a90112755d836eeada364ec3e\napps/web/tests/server/studio-public-event-guardian.test.mjs\n✔ public event preview → guardian approval → exactly one accepted calendar command (205.795205ms)\nℹ tests 17\nℹ pass 15\nℹ fail 0\nℹ cancelled 0\nℹ skipped 2\nℹ todo 0"
  }
 ]
});
const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
function rpc(messages,opt=true){
 const rows=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
  {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list"},...messages];
 const out=spawnSync(process.execPath,["--disable-warning=ExperimentalWarning",script,...(opt?["--original-test-receipt"]:[])],
  {input:rows.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,maxBuffer:2*1024*1024,env:{PATH:process.env.PATH??""}});
 assert.equal(out.status,0,out.stderr);
 return out.stdout.trim().split("\n").map(JSON.parse);
}
const call=(id,name,arguments_)=>({jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:arguments_}});
const result=(rows,id)=>rows.find(r=>r.id===id).result;
test("default Butler tools unchanged and new locator is offline read-only",()=>{
 const a=result(rpc([],false),2).tools,b=result(rpc([]),2).tools;
 assert.deepEqual(b.slice(0,-2),a);
 for(const t of b.slice(-2))assert.deepEqual(t.annotations,{readOnlyHint:true,destructiveHint:false,openWorldHint:false});
});
test("no job provided in request; original owner discussion finds the named case through MCP",()=>{
 const f=fixture(),{request,pr,discussion}=f;
 const a=result(rpc([call(3,"butler_locate_original_test",{request,pr,discussion})]),3);
 assert.equal(a.isError,false);
 const plan=JSON.parse(a.content[0].text);
 assert.equal(plan.lookups.length,3);
 const b=result(rpc([call(3,"butler_review_original_test",f)]),3);
 assert.equal(b.isError,false);
 const r=JSON.parse(b.content[0].text);
 assert.equal(r.state,"matched_original_named_case");
 assert.deepEqual(r.matches.map(x=>[x.job,x.passed,x.skipped,x.total]),[["2c3ca11f0a8364f8",15,2,17]]);
 assert.deepEqual(r.observations.map(x=>x.state),["held_provider_binding_or_summary","held_test_path_unobserved","matched_named_case"]);
 assert.equal(r.productionVerified,false);
 assert.equal(r.coverage.externalPaymentTimeout,"not_established");
});
test("another commit tree, missing paginated discussion and unrelated author do not qualify",()=>{
 const a=fixture();a.mergedCommit.tree="e".repeat(40);
 assert.equal(reviewOriginalTestReceipt(a).state,"held_merge_tree_changed");
 const b=fixture();b.discussion.complete=false;
 assert.throws(()=>reviewOriginalTestReceipt(b),/incomplete discussion scope/);
 const c=fixture();c.discussion.comments.forEach(x=>x.author="another-user");c.receipts=[];
 assert.equal(reviewOriginalTestReceipt(c).state,"held_no_locator");
});
test("wrong head, contradictory execution, skipped case and same title in another test path stay held",()=>{
 const variant=[
  d=>{d.output_tail=d.output_tail.replace("3340e8b03746dd9a90112755d836eeada364ec3e","0".repeat(40));},
  d=>{d.execution_next.workload_exit_code=1;},
  d=>{d.output_tail=d.output_tail.replace("✔ public event preview","﹣ public event preview")+" # SKIP";},
  d=>{d.output_tail=d.output_tail.replace("apps/web/tests/server/studio-public-event-guardian.test.mjs","elsewhere.mjs");}
 ];
 for(const change of variant){
  const f=fixture();change(f.receipts.at(-1));
  assert.equal(reviewOriginalTestReceipt(f).state,"held_no_verified_named_case");
 }
});
test("duplicate locators do not dispatch or permit duplicate provider evidence",()=>{
 const f=fixture();const p=planOriginalTestReceipt(f.request,f.pr,f.discussion);
 f.discussion.comments.push({...f.discussion.comments[0],id:99});
 assert.equal(planOriginalTestReceipt(f.request,f.pr,f.discussion).lookups.length,p.lookups.length);
 f.receipts.push(f.receipts.at(-1));
 assert.throws(()=>reviewOriginalTestReceipt(f),/duplicate receipt/);
});

test("real later Taimi Git tree preserves original evidence but does not inherit the pass",()=>{
 const f=fixture();
 f.target={repository:f.request.repository,expectedRevision:"b5aedd475ca810f4d885a24964920ea840f6db48",
  commit:{sha:"b5aedd475ca810f4d885a24964920ea840f6db48",tree:"e03696a3cdae843c44c7d973ea87dae97cd742e2"}};
 const response=result(rpc([call(3,"butler_review_original_test",f)]),3);
 assert.equal(response.isError,false);
 const r=JSON.parse(response.content[0].text);
 assert.equal(r.state,"held_target_tree_changed");
 assert.equal(r.originalState,"matched_original_named_case");
 assert.equal(r.targetApplicability.state,"held_target_tree_changed");
 assert.equal(r.targetApplicability.dependencyReuseAcrossChangedTrees,"not_qualified");
 assert.deepEqual(r.matches.map(x=>[x.passed,x.skipped]),[[15,2]]);
 assert.equal(r.productionVerified,false);
});
test("target use requires an exact repository and pinned revision; identical trees preserve only the selected evidence",()=>{
 const f=fixture();
 f.target={repository:f.request.repository,expectedRevision:f.pr.merge,commit:{...f.mergedCommit}};
 assert.equal(reviewOriginalTestReceipt(f).targetApplicability.state,"matched_exact_tree");
 f.target.repository="SalesSquad/chibi";
 assert.throws(()=>reviewOriginalTestReceipt(f),/exact independent target source/);
 f.target.repository=f.request.repository;
 f.target.commit.sha=f.pr.head;
 assert.throws(()=>reviewOriginalTestReceipt(f),/exact independent target source/);
 f.target.commit={...f.mergedCommit};f.receipts=[];
 assert.equal(reviewOriginalTestReceipt(f).targetApplicability.state,"held_no_original_named_case");
});
