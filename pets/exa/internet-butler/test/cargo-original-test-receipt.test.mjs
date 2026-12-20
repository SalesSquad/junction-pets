import test from "node:test";
import assert from "node:assert/strict";
import {reviewOriginalTestReceipt as review} from "../src/research/originalTestReceipt.mjs";
const job="0123456789abcdef",host="conductor-rust-ci-02",name="checked_once",head="a".repeat(40),merge="b".repeat(40),tree="c".repeat(40);
const out=(target="tests/receipt.rs",binary="target/debug/deps/receipt-1111111111111111")=>`     Running ${target} (${binary})
running 1 test
test checked_once ... ok
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s`;
const fixture=()=>({request:{repository:"SalesSquad/example",number:3,sourceOwner:"SalesSquad",runner:"cargo-libtest",testPath:"tests/receipt.rs",testName:name},pr:{repository:"SalesSquad/example",number:3,author:"SalesSquad",merged:true,head,merge},discussion:{complete:true,comments:[{id:1,author:"SalesSquad",body:"Head `"+head+"` CI02 `"+job+"`."}]},testedCommit:{sha:head,tree},mergedCommit:{sha:merge,tree},receipts:[{job,host,terminal:true,job_state:"terminal",job_exit_code:0,execution_next:{host,job,source_binding:"original_dispatch",workload_exit_code:0},output_tail:"[upcloud_run] SalesSquad/example@"+head+"\n"+out()}]});
test("Cargo case is scoped to one selected target, not all tests or production",()=>{
 const f=fixture(),r=review(f);assert.equal(r.state,"matched_original_named_case");assert.deepEqual(r.matches.map(x=>[x.passed,x.skipped,x.total,x.countsScope]),[[1,0,1,"selected_target_only"]]);assert.equal(r.productionVerified,false);
});
test("nested same-name targets from another package do not qualify",()=>{
 const f=fixture();f.request.testPath="packages/second/tests/receipt.rs";assert.equal(review(f).observations[0].state,"held_cargo_target_binding");
 f.receipts[0].output_tail=f.receipts[0].output_tail.replace(" (target/"," (packages/second/target/");assert.equal(review(f).state,"matched_original_named_case");
});
for(const [label,change,reason] of [
 ["repeated target",s=>s+"\n"+out(),"held_ambiguous_test_target"],
 ["wrong target",s=>s.replace("tests/receipt.rs","tests/other.rs"),"held_test_path_unobserved"],
 ["wrong binary",s=>s.replace("deps/receipt-","deps/other-"),"held_cargo_target_binding"],
 ["skipped",s=>s.replace("... ok","... ignored"),"held_named_test_skipped"],
 ["truncated",s=>s.split("test result:")[0],"held_named_test_unconfirmed"],
 ["filtered",s=>s.replace("0 filtered out","1 filtered out"),"held_named_test_unconfirmed"],
 ["other test green",s=>s.replace("test checked_once","test something_else"),"held_named_test_unconfirmed"],
 ["wrong producer source",s=>s.replace(head,"e".repeat(40)),"held_provider_binding_or_summary"],
])test("Cargo refuses "+label,()=>{const f=fixture();f.receipts[0].output_tail=change(f.receipts[0].output_tail);assert.equal(review(f).observations[0].state,reason);});
