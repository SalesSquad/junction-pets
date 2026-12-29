import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {receiveOriginalTestReceipt as receive} from "../src/research/receiveOriginalTestReceipt.mjs";
const head="a".repeat(40),merge="b".repeat(40),tree="c".repeat(40),job="1234567890abcdef",host="conductor-rust-ci-02";
const repository="SalesSquad/example",number=7,testPath="tests/kept.rs",testName="kept_case";
const input={repository,number,sourceOwner:"SalesSquad",runner:"cargo-libtest",testPath,testName};
const src="#[test]\nfn kept_case() {}";
const blob=createHash("sha1").update("blob "+Buffer.byteLength(src)+"\0").update(src).digest("hex");
function fixture(){
 const calls=[];
 const g={repository,actor:"synthetic-agent",epoch:"one",scope:"read-original-test-receipt"};
 const io={authorize:async()=>g,readMergedPr:async(...a)=>{calls.push(a);return{repository,number,author:"SalesSquad",merged:true,head,merge}},
 readCompleteDiscussion:async()=>({complete:true,comments:[{id:1,author:"SalesSquad",body:"Head "+String.fromCharCode(96)+head+String.fromCharCode(96)+" CI02 "+String.fromCharCode(96)+job+String.fromCharCode(96)}]}),
 readCommit:async(r,sha)=>({repository:r,sha,tree}),readTrackedFile:async()=>({repository,revision:head,path:testPath,blob,text:src}),
 readOriginalJob:async(...a)=>{calls.push(a);return {job,host,terminal:true,job_state:"terminal",job_exit_code:0,execution_next:{host,job,source_binding:"original_dispatch",workload_exit_code:0},
 output_tail:"[upcloud_run] "+repository+"@"+head+"\n     Running tests/kept.rs (target/debug/deps/kept-1111111111111111)\nrunning 1 test\ntest kept_case ... ok\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s"};}};
 return {io,g,calls};
}
test("host issues bounded original reads without supplied locator and returns no raw logs",async()=>{
 const {io,calls}=fixture(),r=await receive(input,io);
 assert.equal(r.state,"matched_original_named_case");assert.equal(r.testBlob,blob);assert.equal(r.productionVerified,false);
 assert.deepEqual(calls,[[repository,number],[repository,head,host,job]]);assert.ok(!JSON.stringify(r).includes("output_tail"));
});
test("no authority, incomplete discussion or missing declaration cannot trigger a receipt read",async()=>{
 for(const [key,value,state,max] of [["authorize",null,"held_authority_denied",0],["readCompleteDiscussion",{complete:false},"held_unverified_reader_input",1],["readTrackedFile",{repository,revision:head,path:testPath,blob,text:"fn different_case() {}"},"held_named_source_unobserved",1]]){
  const {io,calls}=fixture();io[key]=async()=>value;assert.equal((await receive(input,io)).state,state);assert.equal(calls.length,max);
 }
});
test("revoked grant after receipt suppresses all evidence",async()=>{
 const {io,g}=fixture();let calls=0;io.authorize=async()=>++calls<3?g:{...g,epoch:"changed"};
 assert.deepEqual(await receive(input,io),{state:"held_authority_changed",productionVerified:false,actionAuthorized:false});
});
test("missing same-caller CI reader does not use a supplied job or return a partial pass",async()=>{
 const {io}=fixture();io.readOriginalJob=async()=>{throw Error("denied")};
 assert.equal((await receive(input,io)).state,"held_original_job_read_incomplete");
 await assert.rejects(receive({...input,job},io),/invalid receipt selection/);
});

test("a named declaration with a different Git blob is not evidence",async()=>{const {io}=fixture();const f=await io.readTrackedFile();io.readTrackedFile=async()=>({...f,text:f.text+"\n"});assert.equal((await receive(input,io)).state,"held_named_source_unobserved");});
