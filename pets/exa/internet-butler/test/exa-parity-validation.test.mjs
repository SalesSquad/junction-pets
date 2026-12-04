import test from "node:test";
import assert from "node:assert/strict";
import { exaRequest, judgeSources, metrics, normalizeButler, normalizeExa, syntheticSuite, validateQuestions } from "../bench/lib/exaParity.mjs";

const q = {kind:"yesno", name:"q", instructions:"Does evidence support the claim?"};
const good = {name:"q", kind:"yesno", status:"ok", p:0.9};

test("question identity cannot be coerced or collapsed by JSON object keys", () => {
  for (const name of [1, true, null, undefined, ["q"], {toString:()=>"q"}]) {
    assert.throws(()=>validateQuestions([{...q,name}]));
  }
  assert.throws(()=>exaRequest("public", [{...q,name:1},{...q,name:"1"}], "public"));
  assert.equal(Object.keys(exaRequest("public", [{...q,name:"1"},{...q,name:"q"}], "public").decisions.questions).length,2);
});

test("question containers retain the declared types", () => {
  assert.throws(()=>validateQuestions([{...q,yes:{text:"yes"}}]));
  assert.throws(()=>validateQuestions([{...q,kind:"choice",options:["a","b"]}]));
  const sparse = ["low", , "high"];
  assert.throws(()=>validateQuestions([{...q,kind:"score",levels:sparse}]));
  assert.doesNotThrow(()=>validateQuestions([{...q,kind:"choice",options:{a:"A",b:"B"}},{...q,name:"s",kind:"score",levels:["low","high"]}]));
});

test("malformed answer envelopes are invalid rather than fabricated answers or missing", () => {
  const numeric = {...q,name:"0"};
  assert.equal(normalizeExa([numeric],{decisions:{answers:[{type:"noul",noul:.9}]}})[0].status,"invalid");
  assert.equal(normalizeExa([q],{decisions:{answers:"not a record"}})[0].status,"invalid");
  assert.equal(normalizeButler([q],{q:good})[0].status,"invalid");
  assert.equal(normalizeExa([q],{decisions:{answers:{}}})[0].status,"missing");
  assert.equal(normalizeButler([q],[])[0].status,"missing");
});

test("evaluation validates every ground truth and exact answer identity, even abstentions", () => {
  const missing={name:"q",kind:"yesno",status:"missing"};
  assert.throws(()=>metrics([{question:q,answer:missing,truth:"bad-label"}]));
  assert.throws(()=>metrics([{question:q,answer:{...good,name:"wrong"},truth:true}]));
  assert.throws(()=>metrics([{question:q,answer:{...good,p:2},truth:true}]));
  assert.throws(()=>metrics([{question:q,answer:{...good,status:"invented"},truth:true}]));
  assert.equal(metrics([{question:q,answer:missing,truth:true}]).coverage,0);
});

test("a later malformed question batch is refused before any external judge call", async () => {
  let calls=0;
  const sources=[{id:"a"},{id:"b"}];
  const judge={decide:async()=>{calls++;return {answers:[]}}};
  await assert.rejects(judgeSources(judge,sources,s=>s.id==="a"?[q]:[{...q,name:7}],"public"));
  assert.equal(calls,0);
  await assert.rejects(judgeSources(judge,[{id:"a"}, , {id:"c"}],()=>[q],"public"));
  assert.equal(calls,0);
});

test("existing 31-check synthetic contract remains intact",async()=>{
  assert.equal((await syntheticSuite()).checks,31);
});
