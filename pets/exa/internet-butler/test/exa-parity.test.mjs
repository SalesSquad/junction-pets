import test from "node:test";
import assert from "node:assert/strict";
import { syntheticSuite, normalizeButler, normalizeExa, exaRequest } from "../src/decide/exaParity.mjs";
import { fromOpenAiAnswer, fromJevAnswer, openaiDecisions, typesafeJev, receiptsFor, replayReceipts } from "../src/decide/decide.ts";
test("Exa parity synthetic contract", async()=>{assert.equal((await syntheticSuite()).checks,31)});
const q={kind:"yesno",name:"a",instructions:"a?"};
test("missing is distinct from explicit refusal on existing adapters",()=>{
  for(const convert of [fromOpenAiAnswer,fromJevAnswer]){
    assert.equal(normalizeButler([q],[convert(undefined,q)])[0].status,"missing");
    assert.equal(normalizeButler([q],[convert({type:"refusal"},q)])[0].status,"refused");
  }
});
test("100 questions through actual adapters without network",async()=>{
  const questions=Array.from({length:100},(_,i)=>({...q,name:"q"+i}));
  let oaCalls=0,jevCalls=0;
  const oa=openaiDecisions({apiKey:"fixture",fetch:async(_,init)=>{oaCalls++;const req=JSON.parse(init.body);return new Response(JSON.stringify({answers:req.questions.slice(1).reverse().map(x=>({name:x.name,probability:.9}))}),{status:200})}});
  const jev=typesafeJev({systemOne:async req=>{jevCalls++;return {answers:Object.fromEntries(Object.keys(req.questions).slice(1).reverse().map(k=>[k,{noul:.9}]))}}});
  const oaResult=normalizeButler(questions,(await oa.decide({},questions)).answers);
  const jevResult=normalizeButler(questions,(await jev.decide({},questions)).answers);
  assert.equal(oaCalls,1);assert.equal(jevCalls,2);
  assert.equal(oaResult.filter(a=>a.status==="missing").length,1);
  assert.equal(jevResult.filter(a=>a.status==="missing").length,2);
});
test("receipt alignment and missing replay cannot claim agreement",async()=>{
  const b={...q,name:"b"};const answer={name:"b",kind:"yesno",p:.8};
  const r={provider:"mock",model:"fixture",answers:[answer],usage:{inputTokens:0,cachedTokens:0},ms:0};
  const receipts=await receiptsFor("fixture",{},[q,b],r,new Date(0));
  assert.equal(receipts[0].answer.missing,true);assert.equal(receipts[1].answer.name,"b");
  const provider={id:"mock",decide:async()=>({...r,answers:[]})};
  const replay=await replayReceipts(receipts,provider);
  assert.equal(replay.every(x=>!x.agree),true);
});

test("100 mixed answers retain exact identity and request character limits",()=>{
 const questions=Array.from({length:100},(_,i)=>i%3===0?{...q,name:"q"+i}:i%3===1?{kind:"choice",name:"q"+i,instructions:"Pick",options:{a:"A",b:"B"}}:{kind:"score",name:"q"+i,instructions:"Rate",levels:["low","high"]});
 const wire=exaRequest("fixed public query",questions,"public","Use the exact source");
 assert.equal(Object.keys(wire.decisions.questions).length,100);
 assert.equal(wire.decisions.decisionPrompt,"Use the exact source");
 const response=Object.fromEntries([...questions].reverse().map(x=>[x.name,x.kind==="yesno"?{type:"noul",noul:.9}:x.kind==="choice"?{type:"choice",choice:"a",probabilities:{a:.9,b:.1}}:{type:"score",score:.9,probabilities:{"0":.1,"1":.9}}]));
 const answers=normalizeExa(questions,{decisions:{answers:response}});
 assert.equal(answers.filter(x=>x.status==="ok").length,100);
 assert.deepEqual(answers.map(x=>x.name),questions.map(x=>x.name));
 assert.throws(()=>exaRequest("public",questions.map(x=>({...x,instructions:"a".repeat(200)})),"public"),/character limit/);
 assert.throws(()=>exaRequest("public",[{...q,name:"q".repeat(65)}],"public"));
 assert.throws(()=>exaRequest("public",[{kind:"score",name:"s",instructions:"score",levels:Array(11).fill("a")}],"public"));
});
