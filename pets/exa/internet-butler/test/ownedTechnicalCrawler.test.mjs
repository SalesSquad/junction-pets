import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,chmodSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {acquireTechnicalCrawl,robotsPolicy,verifyTechnicalCrawl} from "../src/research/ownedTechnicalCrawler.mjs";
import {createOwnedCrawlStore} from "../src/research/ownedCrawlStore.mjs";
import {createOwnedPublicSearch} from "../src/research/ownedPublicCorpus.mjs";
import {reviewPublicCaptures} from "../src/research/publicCaptureBrief.mjs";
const RESPONSE=(value,status=200,type="text/plain",headers={})=>new Response(typeof value==="string"?value:JSON.stringify(value),{status,headers:{"content-type":type,...headers}});
function transport({revision="a".repeat(40),first="# Ownership\nRust ownership and borrowing.",second="# Lifetime\nA Rust lifetime.",block=false,failed=false,noindex=false}={}){
 const calls=[],sleep=[];
 return {calls,sleep,options:{sleep:async n=>sleep.push(n),request:async(url,opts)=>{
  calls.push({url,opts});
  if(url.endsWith("/robots.txt"))return url.includes("raw.githubusercontent.com")?RESPONSE(block?"User-agent: *\nDisallow: /rust-lang/book/*/src/\n":"User-agent: *\nDisallow: /private\nCrawl-delay: 2\n"):RESPONSE("missing",404);
  if(url.endsWith("/repos/rust-lang/book"))return RESPONSE({full_name:"rust-lang/book",private:false,default_branch:"main"},200,"application/json");
  if(url.endsWith("/commits/main"))return RESPONSE({sha:revision},200,"application/json");
  if(url.endsWith("/LICENSE-MIT"))return RESPONSE("Permission is hereby granted");
  if(url.endsWith("/LICENSE-APACHE"))return RESPONSE("Apache License");
  if(url.endsWith("/src/SUMMARY.md"))return RESPONSE("- [Unsafe](../secret.md)\n- [External](https://bad.example/x.md)\n- [Raw](a.md)\n  - [Life](./b.md)\n- [Duplicate](a.md)\n- [Encoded](%2e%2e/secret.md)\n");
  if(url.endsWith("/src/a.md"))return RESPONSE(first,200,"text/plain",noindex?{"x-robots-tag":"noindex"}:{});
  if(url.endsWith("/src/b.md"))return RESPONSE(second,failed?503:200);
  throw Error("unplanned request: "+url);
 }}};
}
test("robots conservative policy blocks wildcard, encoded paths, no-index signal, and excessive delay",()=>{
 const p=robotsPolicy(200,Buffer.from("User-agent: *\nDisallow: /hidden/*/page.md$\nAllow: /hidden/x/page.md\nCrawl-delay: 2\n"));
 assert.equal(p.allows("/hidden/x/page.md"),false);assert.equal(p.allows("/hidden/x/page.md/other"),true);assert.equal(p.delayMs,2000);
 assert.throws(()=>robotsPolicy(200,Buffer.from("User-agent: *\nDisallow: /x%2f\n")));
 assert.throws(()=>robotsPolicy(200,Buffer.from("Content-Signal: search=no")));
 assert.throws(()=>robotsPolicy(200,Buffer.from("Crawl-delay: 60")));
 assert.throws(()=>robotsPolicy(429,Buffer.from("rate limited")));
});
test("pinned licensed markdown acquisition yields original excerpt and exact stable source binding",async()=>{
 const t=transport(),bundle=await acquireTechnicalCrawl("rust-book",2,t.options);
 assert.equal(bundle.frontierCount,2);assert.equal(bundle.captures.length,2);assert.equal(bundle.requestCount,9);
 assert.equal(t.calls.length,9);assert.equal(bundle.revision,"a".repeat(40));
 assert.deepEqual(t.calls.filter(c=>c.url.includes("/src/")).map(c=>c.url.split("/").at(-1)),["SUMMARY.md","a.md","b.md"]);
 assert.ok(t.calls.every(c=>c.opts.redirect==="error"&&c.opts.headers.authorization===undefined));assert.ok(t.sleep.includes(2000));
 assert.deepEqual(await verifyTechnicalCrawl(bundle),bundle);
 const search=await createOwnedPublicSearch(bundle.corpus),r=await search.search({scope:"public",query:"borrowing",limit:5});
 assert.equal(r.sources.length,1);const got=await search.fetchSources({scope:"public",urls:[r.sources[0].url]});
 const brief=await reviewPublicCaptures({query:"Rust borrowing",searchCaptures:[],fetchCaptures:[],publicSources:got.publicSources,limit:2});
 assert.equal(brief.providerIndependent,true);assert.match(brief.rows[0].exactProviderExcerpt,/borrowing/);
});
test("no partial promotion: denied path, unreadable page, robots header, unregistered source",async()=>{
 for(const t of [transport({block:true}),transport({failed:true}),transport({noindex:true})]){
  await assert.rejects(acquireTechnicalCrawl("rust-book",2,t.options));
  assert.ok(t.calls.every(c=>!c.url.includes("bad.example")));
 }
 await assert.rejects(acquireTechnicalCrawl("https://example.com",1,transport().options));
 const bundle=await acquireTechnicalCrawl("rust-book",2,transport().options);
 const {bundleDigest,...body}=bundle;body.captures[0].rawByteSha256="0".repeat(64);
 await assert.rejects(verifyTechnicalCrawl({...body,bundleDigest:await sha256Hex(canonicalJson(body))}));
});
test("real SQLite CAS retains evidence, survives reopen, rejects stale promotion and exports pinned query",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"butler-owned-crawl-"));chmodSync(dir,0o700);
 const dbPath=join(dir,"research.sqlite");
 const a=await acquireTechnicalCrawl("rust-book",2,transport().options);
 const b=await acquireTechnicalCrawl("rust-book",2,transport({revision:"b".repeat(40),first:"# Ownership\nRust borrowing changed."}).options);
 let store=createOwnedCrawlStore(dbPath);
 try{
  assert.equal((await store.status("rust-book",2)).state,"empty");
  assert.equal((await store.retain(a,null)).sequence,1);
  assert.equal((await store.retain(a,null)).disposition,"already_retained");
  await assert.rejects(store.retain(b,null));
  const second=await store.retain(b,a.bundleDigest);
  assert.equal(second.sequence,2);
  assert.deepEqual(second.delta.observations.map(x=>x.status),["raw_bytes_changed","raw_bytes_unchanged"]);
  assert.equal(second.delta.realWorldChangeEstablished,false);
  store.close();store=createOwnedCrawlStore(dbPath);
  const status=await store.status("rust-book",2);assert.equal(status.head,b.bundleDigest);assert.equal(status.prior,a.bundleDigest);
  await assert.rejects(store.exportCorpus("rust-book",2,a.bundleDigest));
  const corpus=await store.exportCorpus("rust-book",2,b.bundleDigest);
  assert.equal(corpus.corpusDigest,b.corpus.corpusDigest);
  const search=await createOwnedPublicSearch(corpus);assert.equal((await search.search({scope:"public",query:"changed",limit:5})).sources.length,1);
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
