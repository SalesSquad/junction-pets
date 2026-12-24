import test from "node:test";
import assert from "node:assert/strict";
import {localShadowClient} from "../src/decide/localShadow.ts";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
const model="a".repeat(64),token="x".repeat(32);
const q={kind:"yesno",name:"q",instructions:"Does the evidence support this?"};
function fixture(mutate=()=>{}){
 return async (_,init)=>{
  const req=JSON.parse(init.body);
  const r={schema:"butler.typed-shadow/v1",provider:"own-decisions-shadow",model:"candidate",productionEligible:false,advisoryOnly:true,requestDigest:await sha256Hex(canonicalJson(req)),answers:req.questions.map(q=>({name:q.name,kind:q.kind,refused:true})),reports:[{backend:"fixture",modelSha256:model,ms:1,diagnostics:req.questions.map(q=>({name:q.name,kind:q.kind,probabilities:{yes:.2,no:.3},p:.2,unknownProbability:.5,confidence:.5,wouldAbstain:true,abstentionReason:"unknown"}))}],ms:1};
  mutate(r);return new Response(JSON.stringify(r));
 };
}
const client=f=>localShadowClient({baseUrl:"http://127.0.0.1:8792",token,expectedModels:[model],fetchImpl:f});
test("100 typed research answers stay refused and retain identity",async()=>{
 const qs=Array.from({length:100},(_,i)=>({...q,name:"q"+i}));const r=await client(fixture()).shadow("synthetic",qs);
 assert.equal(r.answers.length,100);assert.ok(r.answers.every(a=>a.refused));assert.equal(r.reports[0].diagnostics[99].name,"q99");
});
test("reject remote endpoint and missing pinned model",()=>{
 assert.throws(()=>localShadowClient({baseUrl:"https://api.example.com",token,expectedModels:[model]}));
 assert.throws(()=>localShadowClient({baseUrl:"http://127.0.0.1:8792",token,expectedModels:[]}));
});
test("shadow response cannot become authority",async()=>{
 for(const mutation of [r=>r.productionEligible=true,r=>r.answers[0].refused=false,r=>r.answers[0].p=.99,r=>r.requestDigest="bad",r=>r.reports[0].modelSha256="b".repeat(64),r=>r.reports[0].diagnostics[0].unknownProbability=.2]){
  await assert.rejects(client(fixture(mutation)).shadow("synthetic",[q]));
 }
});

test("shared shadow diagnostic binds winner, unknown, tie and conditional score",async()=>{
 const cases=[
  [{...q},{probabilities:{yes:.2,no:.3},p:.2,unknownProbability:.5,confidence:.5,wouldAbstain:true,abstentionReason:"unknown"},[{wouldAbstain:false},{abstentionReason:null}]],
  [{name:"q",kind:"choice",instructions:"Choose",options:{a:"A",b:"B"}},{probabilities:{a:.4,b:.4},unknownProbability:.2,confidence:.4,choice:"a",wouldAbstain:true,abstentionReason:"tie"},[{choice:"b"},{wouldAbstain:false},{abstentionReason:"low_confidence"}]],
  [{name:"q",kind:"choice",instructions:"Choose",options:{a:"A",b:"B"}},{probabilities:{a:.1,b:.2},unknownProbability:.7,confidence:.7,choice:null,wouldAbstain:true,abstentionReason:"unknown"},[{choice:"a"},{wouldAbstain:false}]],
  [{name:"q",kind:"score",instructions:"Score",levels:["low","high"]},{probabilities:{"0":.25,"1":.5},unknownProbability:.25,confidence:.5,score:2/3,scoreConditionalOnAnswerable:true,wouldAbstain:true,abstentionReason:"low_confidence"},[{score:.5},{scoreConditionalOnAnswerable:false},{abstentionReason:null}]],
  [{name:"q",kind:"score",instructions:"Score",levels:["low","high"]},{probabilities:{"0":0,"1":0},unknownProbability:1,confidence:1,score:null,scoreConditionalOnAnswerable:true,wouldAbstain:true,abstentionReason:"unknown"},[{score:0},{scoreConditionalOnAnswerable:false}]]
 ];
 for(const [question,diagnostic,mutations] of cases){
  const build=change=>fixture(r=>{r.reports[0].diagnostics[0]={name:question.name,kind:question.kind,...diagnostic,...change};});
  const result=await client(build({})).shadow("synthetic",[question]);
  assert.ok(result.answers[0].refused);
  for(const mutation of mutations)await assert.rejects(client(build(mutation)).shadow("synthetic",[question]));
 }
});
