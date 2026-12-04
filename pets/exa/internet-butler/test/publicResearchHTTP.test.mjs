import assert from "node:assert/strict";
import { test } from "node:test";
// Explicit keyless test environment; no paid or live provider call.
process.env.EXA_API_KEY="";
process.env.EXA_MCP_FALLBACK="0";
process.env.TYPESAFE_API_KEY="";
process.env.TYPESAFE_ENV_FILE="/nonexistent/typesafe.env";
process.env.OPENAI_API_KEY="";
process.env.OPENAI_ENV_FILE="/nonexistent/openai.env";
process.env.VERDA_INFERENCE_KEY="";
process.env.LOCAL_JUDGE_URL="";
process.env.CATALOG_URL="";
process.env.BUTLER_PUBLIC_RESEARCH_TOKEN="";
const {createRelay}=await import("../relay/server.mjs");
const token="synthetic-http-test-token-0000000000000";
async function withRelay(options,fn){
 const server=createRelay(options).listen(0,"127.0.0.1");
 await new Promise((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)});
 try{await fn("http://127.0.0.1:"+server.address().port)}finally{await new Promise(r=>server.close(r))}
}
test("HTTP route default disabled; invalid official-date input rejected without network",async()=>{
 await withRelay({publicResearch:{token:"",health:{exa:false,typesafe:false}}},async base=>{
  const card=await (await fetch(base+"/api/agent/card")).json();
  assert.equal(card.alsoOffers.find(x=>x.path==="/api/agent/research").enabled,false);
  assert.equal((await fetch(base+"/api/agent/research",{method:"POST",body:"{}"})).status,503);
  assert.equal((await fetch(base+"/api/official/resolve",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({celex:"32004R0261",date:"2026-02-30"})})).status,400);
 });
});
test("HTTP route authenticates before JSON parsing; refuses private fields and browser origins; executes only injected fixture providers",async()=>{
 let searches=0,judgeCalls=0;
 const transport=async(path,init)=>{
  const body=JSON.parse(init.body);
  if(path==="/api/exa/search"){searches++;return Response.json({results:[{id:"a",url:"https://museum.example.org",title:"Museum",highlights:["The museum opens at 10 AM every weekday."]}]})}
  assert.equal(path,"/api/typesafe/judge");judgeCalls++;
  const answers=Object.fromEntries(Object.entries(body.questions).map(([k,q])=>{
   if(q.type==="noul")return [k,{type:"noul",noul:k.endsWith("injection")?.01:.99}];
   if(q.type==="choice"){const choice=k==="handler"?"general_errand":"supports";return [k,{type:"choice",choice,confidence:.95,probabilities:Object.fromEntries(Object.keys(q.criteria).map(x=>[x,x===choice?1:0]))}]}
   return [k,{type:"score",score:1,confidence:.99,probabilities:{}}]
  }));
  return Response.json({answers});
 };
 await withRelay({publicResearch:{token,health:{exa:true,typesafe:true},fetchRelay:transport,enabledHost:true}},async base=>{
   const headers={"content-type":"application/json",authorization:"Bearer "+token};
   const post=(body,h=headers)=>fetch(base+"/api/agent/research",{method:"POST",headers:h,body:typeof body==="string"?body:JSON.stringify(body)});
   assert.equal((await post("not json",{"content-type":"application/json"})).status,401);
   assert.equal((await post({question:"Find public museum hours",dataScope:"public",document:"private"})).status,400);
   assert.equal((await post({question:"Find public museum hours",dataScope:"public"},{...headers,origin:"https://example.org"})).status,403);
   assert.equal(searches+judgeCalls,0);
   const card=await (await fetch(base+"/api/agent/card")).json();assert.equal(card.alsoOffers.find(x=>x.path==="/api/agent/research").enabled,true);
   const res=await post({question:"Find public museum hours",dataScope:"public"});assert.equal(res.status,200);
   const data=await res.json();assert.equal(data.status,"research_ready");assert.equal(data.externalActionExecuted,false);
   assert.equal(data.claims[0].evidence.url,"https://museum.example.org");assert.equal(searches,1);assert.ok(judgeCalls>0);
 });
});
