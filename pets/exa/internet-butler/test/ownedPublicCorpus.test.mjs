import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {makeOwnedPublicCorpus,readOwnedPublicCorpus,createOwnedPublicSearch} from "../src/research/ownedPublicCorpus.mjs";
import {reviewPublicCaptures} from "../src/research/publicCaptureBrief.mjs";
const source=async(url,title,excerpt,publishedDate=null)=>{
 const body={schema:"butler.public-source-excerpt/v1",scope:"public",url,title,excerpt,publishedDate};
 return {...body,captureDigest:await sha256Hex(canonicalJson(body))};
};
const fixture=async()=>Promise.all([source("https://example.com/kernel","Rust kernel","Rust vector indexing provides bounded retrieval.","2026-12-01"),source("https://example.com/food","Food","Apple banana and pear."),source("https://example.com/haku","Haku","Suomenkielinen hakukone etsii tietoa.")]);
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
test("reuses owned ranker, no ghost hits, source-scoped fetch and existing public brief",async()=>{
 const rows=await fixture(),corpus=await makeOwnedPublicCorpus(rows);
 assert.deepEqual(corpus,await makeOwnedPublicCorpus([...rows].reverse()));
 const service=await createOwnedPublicSearch(corpus);
 await assert.rejects(service.fetchSources({scope:"public",urls:[rows[0].url]}));
 const result=await service.search({scope:"public",query:"Rust kernel",limit:5});
 assert.equal(result.sources[0].url,rows[0].url); assert.equal(result.sources.length,1);
 assert.equal(result.networkCalls,0); assert.equal(result.providerCalls,0);
 assert.equal((await service.search({scope:"public",query:"nonexistentword",limit:5})).status,"no_match_in_snapshot");
 assert.equal((await service.search({scope:"public",query:"hakukone",limit:5})).sources[0].url,rows[2].url);
 const fetched=await service.fetchSources({scope:"public",urls:[rows[0].url]});
 const brief=await reviewPublicCaptures({query:"Rust vector",searchCaptures:[],fetchCaptures:[],publicSources:fetched.publicSources,limit:2});
 assert.equal(brief.providerIndependent,true); assert.equal(brief.rows[0].url,rows[0].url);
 await assert.rejects(service.fetchSources({scope:"public",urls:[rows[1].url]}));
 await assert.rejects(service.search({scope:"private",query:"Rust",limit:5}));
});
test("rejects tampered, duplicated, foreign/private and overspec corpus rows",async()=>{
 const [a,b]=await fixture();
 await assert.rejects(makeOwnedPublicCorpus([{...a,excerpt:"tampered"}]));
 await assert.rejects(makeOwnedPublicCorpus([a,a]));
 await assert.rejects(makeOwnedPublicCorpus([{...b,scope:"private"}]));
 await assert.rejects(makeOwnedPublicCorpus([{...a,publishedDate:"2026-02-31"}]));
 await assert.rejects(makeOwnedPublicCorpus([{...a,extra:true}]));
});
test("pins exact file bytes, refuses changed files and symlinks",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"owned-corpus-"));
 try{
  const path=join(dir,"corpus.json"),corpus=await makeOwnedPublicCorpus(await fixture());
  const bytes=JSON.stringify(corpus);writeFileSync(path,bytes);
  assert.deepEqual(await readOwnedPublicCorpus(path,hash(bytes)),corpus);
  await assert.rejects(readOwnedPublicCorpus(path,"0".repeat(64)));
  const link=join(dir,"alias");symlinkSync(path,link);await assert.rejects(readOwnedPublicCorpus(link,hash(bytes)));
  writeFileSync(path,bytes+" ");await assert.rejects(readOwnedPublicCorpus(path,hash(bytes)));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("real stdio MCP reuses owned search/fetch names without Exa fallback",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"owned-mcp-"));
 try{
  const path=join(dir,"corpus.json"),corpus=await makeOwnedPublicCorpus(await fixture()),bytes=JSON.stringify(corpus);writeFileSync(path,bytes);
  const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
  const rpc=(id,method,params)=>({jsonrpc:"2.0",id,method,params});
  const call=(id,name,a)=>rpc(id,"tools/call",{name,arguments:a});
  const frames=[rpc(1,"initialize",{protocolVersion:"2025-03-26"}),{jsonrpc:"2.0",method:"notifications/initialized"},rpc(2,"tools/list",{}),
   call(3,"butler_fetch_sources",{scope:"public",urls:["https://example.com/kernel"]}),
   call(4,"butler_search",{scope:"public",query:"Rust kernel",limit:5}),
   call(5,"butler_fetch_sources",{scope:"public",urls:["https://example.com/kernel"]}),
   call(6,"butler_search",{scope:"public",query:"unknownterm",limit:5})];
  const args=[script,"--owned-corpus",path,"--owned-corpus-sha256",hash(bytes)];
  const run=spawnSync(process.execPath,args,{input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,env:{...process.env,EXA_MCP_URL:"https://invalid.invalid",EXA_API_KEY:"must-not-use"}});
  assert.equal(run.status,0,run.stderr);
  const responses=Object.fromEntries(run.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x.result]));
  const tools=responses[2].tools;assert.equal(tools.find(t=>t.name==="butler_search").annotations.openWorldHint,false);
  assert.equal(responses[3].isError,true);
  for(const id of [4,5,6])assert.equal(responses[id].isError,false);
  const result=id=>JSON.parse(responses[id].content[0].text);
  assert.equal(result(4).provider,"owned-corpus");assert.equal(result(5).publicSources[0].url,"https://example.com/kernel");assert.equal(result(6).status,"no_match_in_snapshot");
  const mixed=spawnSync(process.execPath,[...args,"--public-search"],{encoding:"utf8",timeout:10000});
  assert.notEqual(mixed.status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
