import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {evaluate,summarize,receipt} from "../bench/eval_abstention.mjs";
const sha=x=>createHash("sha256").update(x).digest("hex");
const item=id=>({id,premise:"The amount is EUR 250.",question:"How much is the amount?",anchors:[["250"]]});
const observed=id=>({errand:id,arm:"question",top:[{url:"https://example.invalid",title:"Synthetic example",highlights:["The amount is EUR 250."]}]});
const fixture=()=>({spec:{errands:[item("a"),item("b"),item("c"),{...item("d"),anchors:[["unreferenced"]]}]},run:{rows:[observed("a"),{...observed("b"),error:"timeout"}]}});
test("fixed cohort includes absent, failed and no-reference",()=>{
 const {spec,run}=fixture(),rows=evaluate(spec,run),out=summarize(rows);
 assert.equal(rows.length,4);assert.equal(out.eligible,3);assert.equal(out.noReference,1);
 assert.equal(out.transport.missing,2);assert.equal(out.transport["transport-error"],1);
 assert.equal(out.outcomes.missing,1);assert.equal(out.outcomes["transport-error"],1);
 assert.equal(out.eligibleCoverage.denominator,3);assert.equal(out.registeredMatchYield.denominator,4);
 assert.equal(out.promotionEligible,false);
});
test("error row cannot be laundered by duplicate or foreign success",()=>{
 const {spec,run}=fixture();
 assert.throws(()=>evaluate(spec,{rows:[...run.rows,observed("b")]}),/duplicate/);
 assert.throws(()=>evaluate(spec,{rows:[...run.rows,observed("foreign")]}),/foreign/);
 assert.throws(()=>evaluate({errands:[...spec.errands,item("a")]},run),/duplicate/);
});
test("explicit invalid response and empty result abstention remain denominator",()=>{
 const {spec}=fixture();
 const r=evaluate(spec,{rows:[{...observed("a"),top:null},{...observed("b"),top:[]}]});
 assert.equal(r[0].state,"invalid");assert.equal(r[1].state,"abstained");
 const out=summarize(r);assert.equal(out.matchedWhenAnswered.rate,null);
 assert.equal(out.matchedWhenAnswered.wilson95,null);
});
test("independently expected input bytes and result digest",()=>{
 const {spec,run}=fixture(),s=Buffer.from(JSON.stringify(spec)),r=Buffer.from(JSON.stringify(run));
 const got=receipt(s,r,sha(s),sha(r)),{receiptSha256,...body}=got;
 assert.equal(receiptSha256,sha(JSON.stringify(body)));assert.equal(got.currentProviderCalls,0);
 assert.throws(()=>receipt(s,r,"a".repeat(64),sha(r)),/pins/);
 assert.throws(()=>receipt(s,Buffer.concat([r,Buffer.from(" ")]),sha(s),sha(r)),/pins/);
});
test("non-question observations do not inflate answer coverage",()=>{
 const {spec}=fixture();const r=evaluate(spec,{rows:[{...observed("a"),arm:"citation"}]});
 const out=summarize(r);assert.equal(out.transport.missing,4);assert.equal(out.eligibleMatchYield.rate,0);
});
