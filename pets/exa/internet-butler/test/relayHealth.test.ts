import assert from "node:assert/strict";
import { test } from "node:test";
import { relayHealth } from "../src/lib/egress.ts";

test("relay health reports configuration, not live provider execution",async()=>{
 let requests=0;
 const health=await relayHealth((async(path,init)=>{
  requests++;assert.equal(path,"/api/health");assert.equal(init?.cache,"no-store");assert.ok(init?.signal);
  return Response.json({exa:true,exaMode:"mcp-keyless",typesafe:true,model:"fixture-only",writer:true,decisions:["ignored"]});
 }) as typeof fetch);
 assert.equal(requests,1);assert.deepEqual(health,{relayStatus:"reachable",exa:true,exaMode:"mcp-keyless",typesafe:true,model:"fixture-only",writer:true});
});
test("unreachable and malformed relay health never produce false live providers",async()=>{
 for(const impl of [
  async()=>{throw Error("unavailable")},
  async()=>new Response("",{status:503}),
  async()=>new Response("<html>not the relay</html>"),
  async()=>Response.json({exa:"true",typesafe:true}),
  async()=>Response.json({exa:true}),
 ]){
  assert.deepEqual(await relayHealth(impl as typeof fetch),{exa:false,typesafe:false,relayStatus:"unavailable"});
 }
 assert.deepEqual(await relayHealth((async()=>Response.json({exa:false,typesafe:false,exaMode:"api",model:"stale",writer:false})) as typeof fetch),{exa:false,typesafe:false,relayStatus:"reachable"});
});
