import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ownEncoderProvider, makeFeaturizer, corpus, fitHead, calibrate, grade, logits, softmax, prepare } from "../src/decide/ownEncoder.mjs";
const backbone=JSON.parse(readFileSync(new URL("../bench/models/warpfield-v2-encoder.json",import.meta.url),"utf8"));
const heads=JSON.parse(readFileSync(new URL("../bench/models/own-evidence-heads-v1.json",import.meta.url),"utf8"));
const q={kind:"yesno",name:"evidence_support",instructions:"Does the evidence support the claim?"};
const state={task:"evidence-relation/v1",claim:"A loan lasts 21 days.",evidence:"A loan lasts 21 days."};
test("pretrained weights are real and preserve both encoder layer shapes",()=>{
 const layers=prepare(backbone);assert.equal(layers.e1.w.length,1036*128);assert.equal(layers.e2.w.length,128*96);
 assert.ok(layers.e1.w.some(x=>x!==0));assert.ok(layers.e2.w.some(x=>x!==0));
});
test("synthetic transfer splits disjoint by family, no heldout training",()=>{
 const c=corpus();assert.equal(c.train.length,600);assert.equal(c.valid.length,180);assert.equal(c.test.length,300);
 for(const a of ["train","valid","test"])for(const b of ["train","valid","test"])if(a!==b)assert.ok(c[a].every(r=>!c[b].some(s=>s.family===r.family)));
});
test("encoder candidate refuses when calibration gate has zero eligible coverage",async()=>{
 const p=ownEncoderProvider(backbone,heads.hybrid);
 assert.equal(heads.hybrid.threshold,1.01);
 const r=await p.decide(state,[q]);assert.equal(r.answers[0].refused,true);
});
test("unsupported state, question, asset and duplicate name fail closed",async()=>{
 const p=ownEncoderProvider(backbone,heads.lexical);
 assert.equal((await p.decide({task:"other"},[q])).answers[0].refused,true);
 assert.equal((await p.decide(state,[{...q,instructions:"Send a message"}])).answers[0].refused,true);
 assert.equal((await p.decide(state,[q],{x:"fixture"})).answers[0].refused,true);
 await assert.rejects(p.decide(state,[q,q]));
});
test("100-question contract returns exactly named answers and refuses unknown kinds",async()=>{
 const p=ownEncoderProvider(backbone,heads.lexical);
 const qs=Array.from({length:100},(_,i)=>({...q,name:i?"q"+i:q.name}));
 const r=await p.decide(state,qs);assert.deepEqual(r.answers.map(a=>a.name),qs.map(q=>q.name));assert.ok(r.answers.slice(1).every(a=>a.refused));
});
test("invalid tensors and temperatures cannot be used",()=>{
 assert.throws(()=>ownEncoderProvider(backbone,{...heads.hybrid,temperature:Infinity}));
 assert.throws(()=>ownEncoderProvider(backbone,{...heads.hybrid,b:[NaN,0,0]}));
});
