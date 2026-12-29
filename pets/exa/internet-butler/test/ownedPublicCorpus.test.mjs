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
test("owned research brief reuses exact search, selected fetch and incumbent review",async()=>{
 const rows=await fixture(),corpus=await makeOwnedPublicCorpus(rows),service=await createOwnedPublicSearch(corpus);
 const args={scope:"public",query:"Rust vector",limit:3};
 const packet=await service.researchBrief(args);
 assert.equal(packet.schema,"butler.owned-research-brief/v1");
 assert.equal(packet.status,"matched");
 assert.equal(packet.corpusDigest,corpus.corpusDigest);
 assert.equal(packet.coverage,"admitted_snapshot_only");
 const search=await service.search(args);
 const fetched=await service.fetchSources({scope:"public",urls:search.sources.map(x=>x.url)});
 const brief=await reviewPublicCaptures({query:args.query,searchCaptures:[],fetchCaptures:[],publicSources:fetched.publicSources,limit:args.limit});
 assert.deepEqual(packet.searchCapture,search);
 assert.deepEqual(packet.fetchCapture,fetched);
 assert.deepEqual(packet.brief,brief);
 assert.equal(packet.brief.rows[0].url,rows[0].url);
 assert.equal(packet.brief.rows[0].pins[0].captureDigest,rows[0].captureDigest);
 assert.equal(packet.authority,"discovery-only");
 for(const flag of ["publisherBytesAuthenticated","semanticSupportEstablished","realWorldCompletenessEstablished","trainingEligible","publicationEligible","externalActionExecuted"])assert.equal(packet[flag],false,flag);
 for(const count of ["networkCalls","providerCalls","modelCalls"])assert.equal(packet[count],0,count);
 const {captureDigest,...body}=packet;assert.equal(await sha256Hex(canonicalJson(body)),captureDigest);
 assert.deepEqual(await service.researchBrief(args),packet);
 // No unrelated previously observed URL can be included by the composed route.
 await service.search({scope:"public",query:"food",limit:3});
 assert.deepEqual(await service.researchBrief(args),packet);
});
test("owned research brief preserves no-match and title-only discovery without evidence",async()=>{
 const titleOnly=await source("https://example.com/title","Raretoken","Unrelated retained words.");
 const service=await createOwnedPublicSearch(await makeOwnedPublicCorpus([...await fixture(),titleOnly]));
 for(const query of ["nonexistentword","!"]){
  const result=await service.researchBrief({scope:"public",query,limit:3});
  assert.equal(result.status,"no_match_in_snapshot");
  assert.deepEqual(result.searchCapture.sources,[]);
  assert.equal(result.fetchCapture,null);assert.equal(result.brief,null);
  assert.equal(result.realWorldCompletenessEstablished,false);
 }
 const title=await service.researchBrief({scope:"public",query:"Raretoken",limit:1});
 assert.equal(title.status,"no_matching_excerpt_in_selected_sources");
 assert.equal(title.searchCapture.sources[0].url,titleOnly.url);
 assert.equal(title.fetchCapture.publicSources[0].captureDigest,titleOnly.captureDigest);
 assert.deepEqual(title.brief.rows,[]);
 assert.deepEqual(title.brief.coverage.unmatchedQueryTerms,["raretoken"]);
 assert.equal(title.semanticSupportEstablished,false);
});
test("owned research brief rejects foreign scope, URL overrides and limits before selection",async()=>{
 const [a]=await fixture(),service=await createOwnedPublicSearch(await makeOwnedPublicCorpus(await fixture()));
 const args={scope:"public",query:"Rust",limit:3};
 for(const bad of [{...args,scope:"private"},{...args,limit:4},{...args,limit:0},{...args,limit:1.5},{...args,query:" "},{...args,query:"x".repeat(513)},{...args,urls:[a.url]},{...args,path:"corpus.json"},{...args,filters:{}},null])await assert.rejects(service.researchBrief(bad));
 await assert.rejects(service.fetchSources({scope:"public",urls:[a.url]}));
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
   call(6,"butler_search",{scope:"public",query:"unknownterm",limit:5}),
   call(7,"butler_owned_research_brief",{scope:"public",query:"Rust vector",limit:3}),
   call(8,"butler_owned_research_brief",{scope:"public",query:"unknownterm",limit:3}),
   call(9,"butler_owned_research_brief",{scope:"private",query:"Rust",limit:3}),
   call(10,"butler_owned_research_brief",{scope:"public",query:"Rust",limit:4}),
   call(11,"butler_owned_research_brief",{scope:"public",query:"Rust",limit:3,urls:["https://example.com/food"]})];
  const args=[script,"--owned-corpus",path,"--owned-corpus-sha256",hash(bytes)];
  const run=spawnSync(process.execPath,args,{input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,env:{...process.env,EXA_MCP_URL:"https://invalid.invalid",EXA_API_KEY:"must-not-use"}});
  assert.equal(run.status,0,run.stderr);
  const responses=Object.fromEntries(run.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x.result]));
  const tools=responses[2].tools;assert.equal(tools.find(t=>t.name==="butler_search").annotations.openWorldHint,false);
  const research=tools.find(t=>t.name==="butler_owned_research_brief");
  assert.deepEqual(research.annotations,{readOnlyHint:true,destructiveHint:false,openWorldHint:false});
  assert.equal(research.inputSchema.properties.limit.maximum,3);
  assert.equal(responses[3].isError,true);
  for(const id of [4,5,6,7,8])assert.equal(responses[id].isError,false);
  for(const id of [9,10,11])assert.equal(responses[id].isError,true);
  const result=id=>JSON.parse(responses[id].content[0].text);
  assert.equal(result(4).provider,"owned-corpus");assert.equal(result(5).publicSources[0].url,"https://example.com/kernel");assert.equal(result(6).status,"no_match_in_snapshot");
  assert.equal(result(7).brief.rows[0].url,"https://example.com/kernel");
  assert.equal(result(7).networkCalls,0);assert.equal(result(7).providerCalls,0);
  assert.equal(result(8).status,"no_match_in_snapshot");assert.equal(result(8).brief,null);
  const defaultRun=spawnSync(process.execPath,[script],{input:frames.slice(0,3).map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000});
  assert.equal(defaultRun.status,0,defaultRun.stderr);
  assert.ok(!JSON.parse(defaultRun.stdout.trim().split("\n").at(-1)).result.tools.some(t=>t.name==="butler_owned_research_brief"));
  const mixed=spawnSync(process.execPath,[...args,"--public-search"],{encoding:"utf8",timeout:10000});
  assert.notEqual(mixed.status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("real stdio MCP composed journey preserves the four-call typed field result with two calls",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"owned-mcp-matched-"));
 try{
  const path=join(dir,"corpus.json"),corpus=await makeOwnedPublicCorpus(await fixture()),bytes=JSON.stringify(corpus);writeFileSync(path,bytes);
  const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
  const args=[script,"--owned-corpus",path,"--owned-corpus-sha256",hash(bytes)];
  const query={scope:"public",query:"Rust vector",limit:3};
  const owned=await createOwnedPublicSearch(corpus),reference=await owned.researchBrief(query);
  const captureInput={query:query.query,limit:query.limit,searchCaptures:[],fetchCaptures:[],publicSources:reference.fetchCapture.publicSources};
  const row=reference.brief.rows[0],literal="Rust vector",start=row.exactProviderExcerpt.indexOf(literal);assert.ok(start>=0);
  const fieldInput={captureInput,fields:[{key:"literal",type:"text",selections:[{url:row.url,excerptSha256:row.excerptSha256,start,end:start+literal.length}]},{key:"unsupported",type:"text",selections:[]}]};
  const invoke=calls=>{
   const frames=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},{jsonrpc:"2.0",method:"notifications/initialized"},...calls.map(([name,params],i)=>({jsonrpc:"2.0",id:i+2,method:"tools/call",params:{name,arguments:params}}))];
   const run=spawnSync(process.execPath,args,{input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,env:{...process.env,EXA_MCP_URL:"https://invalid.invalid",EXA_API_KEY:"must-not-use"}});
   assert.equal(run.status,0,run.stderr);
   const responses=run.stdout.trim().split("\n").map(x=>JSON.parse(x)).filter(x=>x.id>=2);
   assert.equal(responses.length,calls.length);
   return responses.map((x,i)=>{assert.equal(x.id,i+2);assert.equal(x.result.isError,false);return JSON.parse(x.result.content[0].text);});
  };
  const full=invoke([["butler_search",query],["butler_fetch_sources",{scope:"public",urls:reference.searchCapture.sources.map(x=>x.url)}],["butler_public_brief",captureInput],["butler_public_fields",fieldInput]]);
  const composed=invoke([["butler_owned_research_brief",query],["butler_public_fields",fieldInput]]);
  assert.equal(full.length,4);assert.equal(composed.length,2);
  assert.deepEqual(composed[0].searchCapture,full[0]);
  assert.deepEqual(composed[0].fetchCapture,full[1]);
  assert.deepEqual(composed[0].brief,full[2]);
  assert.deepEqual(composed[1],full[3]);
  assert.deepEqual(composed[1].counts,{captured:1,unknown:1,conflict:0});
  assert.equal(composed[1].fields.find(x=>x.key==="literal").choices[0].value,literal);
  for(const name of ["networkCalls","providerCalls","modelCalls"])assert.equal(composed[0][name],0,name);
  assert.equal(composed[1].providerCalls,0);assert.equal(composed[1].modelCalls,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
