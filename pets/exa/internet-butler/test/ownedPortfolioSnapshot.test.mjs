import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,symlinkSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {acquireOwnedPortfolioSnapshot,composeOwnedPortfolioSnapshot,verifyOwnedPortfolioSnapshot,projectOwnedRadar} from "../src/research/ownedPortfolioSnapshot.mjs";
import {createOwnedPublicSearch,makeOwnedPublicCorpus} from "../src/research/ownedPublicCorpus.mjs";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
const PLAN={technical:[{sourceId:"rust-reference",limit:1},{sourceId:"rust-book",limit:1}],releases:["rust-lang/rust"]};
const res=(v,status=200,type="text/plain")=>new Response(typeof v==="string"?v:JSON.stringify(v),{status,headers:{"content-type":type}});
function fixture({rev="a",book="# Ownership\nBorrowing rules.",reference="# Expressions\nSyntax reference.",tag="1.100.0",releaseName="Rust stable release",failed=false}={}){
 const calls=[];
 return {calls,opts:{sleep:async()=>{},request:async(url,opts)=>{
  calls.push({url,opts});
  if(url.endsWith("/robots.txt"))return res("missing",404);
  if(url.includes("/releases?"))return res([{draft:false,prerelease:false,tag_name:tag,name:releaseName,html_url:"https://github.com/rust-lang/rust/releases/tag/"+tag,published_at:"2026-12-01T12:00:00Z"}],200,"application/json");
  const isBook=url.includes("rust-lang/book");
  if(url.endsWith("/repos/rust-lang/book")||url.endsWith("/repos/rust-lang/reference"))return res({full_name:isBook?"rust-lang/book":"rust-lang/reference",private:false,default_branch:"main"},200,"application/json");
  if(url.endsWith("/commits/main"))return res({sha:rev.repeat(40)},200,"application/json");
  if(url.endsWith("/LICENSE-MIT"))return res("Permission is hereby granted");
  if(url.endsWith("/LICENSE-APACHE"))return res("Apache License");
  if(url.endsWith("/src/SUMMARY.md"))return res("- [Page](page.md)");
  if(url.endsWith("/src/page.md"))return res(isBook?book:reference,!isBook&&failed?503:200);
  throw Error("unplanned "+url);
 }}};
}
const take=(params={})=>acquireOwnedPortfolioSnapshot(PLAN,fixture(params).opts);
const hash=x=>createHash("sha256").update(x).digest("hex");
test("one complete federation reuses both registered crawl lanes and release intake, exports incumbent local search",async()=>{
 const t=fixture(),s=await acquireOwnedPortfolioSnapshot(PLAN,t.opts);
 assert.equal(t.calls.length,17);
 assert.equal(s.corpus.sources.length,3);
 assert.deepEqual(s.plan.technical.map(x=>x.sourceId),["rust-book","rust-reference"]);
 assert.ok(t.calls.every(c=>c.opts.redirect==="error"&&!c.opts.headers.authorization));
 assert.deepEqual(await verifyOwnedPortfolioSnapshot(s),s);
 assert.deepEqual(await composeOwnedPortfolioSnapshot(s.plan,s.technical.slice().reverse(),s.releases),s);
 const search=await createOwnedPublicSearch(s.corpus);
 const r=await search.search({query:"borrowing",scope:"public",limit:3});
 assert.equal(r.sources.length,1);assert.match(r.sources[0].url,/rust-lang\/book/);
 assert.equal(r.providerCalls,0);assert.equal(r.networkCalls,0);
 const got=await search.fetchSources({scope:"public",urls:[r.sources[0].url]});
 assert.match(got.publicSources[0].excerpt,/Borrowing rules/);
});
test("no partial snapshot: unknown or duplicated plan, absent release, failed later source and tamper refused",async()=>{
 const t=fixture({failed:true});
 await assert.rejects(acquireOwnedPortfolioSnapshot(PLAN,t.opts));
 assert.equal(t.calls.length,16);assert.ok(t.calls.every(c=>!c.url.includes("/releases?")));
 const no=fixture();
 for(const plan of [{technical:[],releases:[]},{technical:[{sourceId:"arbitrary",limit:1}],releases:[]},{technical:[{sourceId:"rust-book",limit:17}],releases:[]},{technical:[PLAN.technical[0],PLAN.technical[0]],releases:[]},{technical:[],releases:["rust-lang/rust","rust-lang/rust"]}])await assert.rejects(acquireOwnedPortfolioSnapshot(plan,no.opts));
 assert.equal(no.calls.length,0);
 const s=await take();
 await assert.rejects(composeOwnedPortfolioSnapshot(s.plan,s.technical.slice(1),s.releases));
 await assert.rejects(composeOwnedPortfolioSnapshot(s.plan,s.technical,null));
 const altered=structuredClone(s);altered.corpus.sources[0].title="tampered";
 const {snapshotDigest,...body}=altered;
 await assert.rejects(verifyOwnedPortfolioSnapshot({...body,snapshotDigest:await sha256Hex(canonicalJson(body))}));
 const old=s.releases.sources[0],{captureDigest,...foreign}=old;
 foreign.url="https://github.com/other/project/releases/tag/1.100.0";
 const out=await makeOwnedPublicCorpus([{...foreign,captureDigest:await sha256Hex(canonicalJson(foreign))}]);
 await assert.rejects(composeOwnedPortfolioSnapshot(s.plan,s.technical,out));
});
test("radar identifies candidates only in new/changed retained excerpts, stable IDs on replay, missing not removal",async()=>{
 const a=await take(),b=await take({rev:"b",book:"# Ownership\nBorrowing rules and lifetimes.",tag:"1.101.0"});
 const rules=[{id:"rust-release",query:"stable release"},{id:"borrow",query:"lifetimes"},{id:"unchanged",query:"Syntax reference"}];
 const r=await projectOwnedRadar(a,b,rules);
 assert.equal(r.reports.find(x=>x.rule.id==="borrow").matchedCount,1);
 assert.equal(r.reports.find(x=>x.rule.id==="rust-release").matchedCount,1);
 assert.equal(r.reports.find(x=>x.rule.id==="unchanged").matchedCount,0);
 assert.equal(r.delta.rows.filter(x=>x.status==="only_before_snapshot").length,1);
 assert.equal(r.rawChanges.length,1);
 assert.equal(r.rawChanges[0].excerptChanged,true);
 assert.equal(r.realWorldChangeEstablished,false);assert.equal(r.externalActionExecuted,false);
 assert.deepEqual(await projectOwnedRadar(a,b,rules.slice().reverse()),r);
 const none=await projectOwnedRadar(b,b,rules);assert.ok(none.reports.every(x=>x.matchedCount===0));
 const narrow=await acquireOwnedPortfolioSnapshot({technical:[PLAN.technical[0]],releases:[]},fixture().opts);
 await assert.rejects(projectOwnedRadar(a,narrow,rules));
 await assert.rejects(projectOwnedRadar(a,b,[rules[0],rules[0]]));
});
test("raw change beyond excerpt is retained as review-only difference, not a lexical trigger",async()=>{
 const text="# Long\n"+"alpha ".repeat(2900);
 const a=await take({book:text+"tail one"}),b=await take({rev:"b",book:text+"tail two"});
 const r=await projectOwnedRadar(a,b,[{id:"alpha",query:"alpha"}]);
 assert.equal(r.rawChanges.length,1);assert.equal(r.rawChanges[0].excerptChanged,false);
 assert.equal(r.reports[0].matchedCount,0);
});
test("CLI verifies exact pinned bytes, rejects symlink or changed data and emits MCP-compatible corpus",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"owned-federation-"));
 try{
  const a=await take(),b=await take({rev:"b",book:"# Rust\nNew borrowing."});
  const first=join(dir,"before.json"),second=join(dir,"after.json"),link=join(dir,"link.json");
  writeFileSync(first,JSON.stringify(a));writeFileSync(second,JSON.stringify(b));symlinkSync(first,link);
  const pin=hash(readFileSync(first)),next=hash(readFileSync(second));
  const run=(...args)=>spawnSync(process.execPath,["scripts/owned-portfolio-cycle.mjs",...args],{encoding:"utf8"});
  let r=run("export",first,pin);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),a.corpus);
  r=run("radar",first,pin,second,next,JSON.stringify([{id:"borrow",query:"borrowing"}]));
  assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).reports[0].matchedCount,1);
  assert.notEqual(run("export",link,pin).status,0);
  assert.notEqual(run("export",first,"0".repeat(64)).status,0);
  writeFileSync(first,JSON.stringify(b));assert.notEqual(run("export",first,pin).status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("real stdio MCP loads pinned snapshots once, exposes local search and advisory radar only on explicit pair",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"owned-radar-mcp-"));
 try{
  const a=await take(),b=await take({rev:"b",book:"# Ownership\nNew borrowing rules."});
  const first=join(dir,"before.json"),second=join(dir,"after.json");
  writeFileSync(first,JSON.stringify(a));writeFileSync(second,JSON.stringify(b));
  const pin=hash(readFileSync(first)),next=hash(readFileSync(second));
  const cli=["scripts/butler-mcp.mjs","--owned-snapshot",second,"--owned-snapshot-sha256",next];
  const pair=["--owned-previous-snapshot",first,"--owned-previous-snapshot-sha256",pin];
  const rpc=(id,method,params)=>({jsonrpc:"2.0",id,method,params});
  const call=(id,name,args)=>rpc(id,"tools/call",{name,arguments:args});
  const frames=[rpc(1,"initialize",{protocolVersion:"2025-03-26"}),{jsonrpc:"2.0",method:"notifications/initialized"},rpc(2,"tools/list",{}),
   call(3,"butler_search",{scope:"public",query:"borrowing",limit:5}),
   call(4,"butler_owned_radar",{rules:[{id:"borrow",query:"borrowing"}]}),
   call(5,"butler_owned_radar",{rules:[{id:"borrow",query:"borrowing"}],path:first}),
   call(6,"butler_owned_research_brief",{scope:"public",query:"borrowing",limit:3}),
   call(7,"butler_owned_research_brief",{scope:"public",query:"nonesuchforeignterm",limit:3})];
  const run=args=>spawnSync(process.execPath,args,{input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,env:{...process.env,EXA_API_KEY:"must-not-use",EXA_MCP_URL:"https://invalid.invalid"}});
  const r=run([...cli,...pair]);assert.equal(r.status,0,r.stderr);
  const data=Object.fromEntries(r.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x.result]));
  assert.equal(data[2].tools.find(t=>t.name==="butler_owned_radar").annotations.openWorldHint,false);
  assert.equal(JSON.parse(data[3].content[0].text).networkCalls,0);
  assert.equal(JSON.parse(data[4].content[0].text).reports[0].matchedCount,1);
  assert.equal(data[5].isError,true);
  assert.deepEqual(data[2].tools.find(t=>t.name==="butler_owned_research_brief").annotations,{readOnlyHint:true,destructiveHint:false,openWorldHint:false});
  assert.equal(data[6].isError,false);assert.equal(data[7].isError,false);
  const research=JSON.parse(data[6].content[0].text),missing=JSON.parse(data[7].content[0].text);
  assert.equal(research.corpusDigest,b.corpus.corpusDigest);
  assert.equal(research.status,"matched");assert.ok(research.brief.rows.length>0);
  assert.equal(research.networkCalls,0);assert.equal(research.providerCalls,0);
  assert.equal(missing.status,"no_match_in_snapshot");assert.equal(missing.brief,null);

  const solo=run(cli);assert.equal(solo.status,0,solo.stderr);
  const listed=solo.stdout.trim().split("\n").map(x=>JSON.parse(x)).find(x=>x.id===2).result.tools;
  assert.ok(!listed.some(t=>t.name==="butler_owned_radar"));
  assert.ok(listed.some(t=>t.name==="butler_owned_research_brief"));
  for(const args of [[...cli,...pair,"--public-search"],[...cli,"--owned-corpus",second,"--owned-corpus-sha256",next],["scripts/butler-mcp.mjs",...pair],[...cli,"--owned-previous-snapshot",first,"--owned-previous-snapshot-sha256","0".repeat(64)]])assert.notEqual(run(args).status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
