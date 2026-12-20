import test from "node:test";
import assert from "node:assert/strict";
import {acquirePublicReleaseCorpus} from "../src/research/ownedReleaseSources.mjs";
import {compareOwnedPublicCorpora,createOwnedPublicSearch} from "../src/research/ownedPublicCorpus.mjs";
const release=(tag,name,extra={})=>({tag_name:tag,name,html_url:"https://github.com/rust-lang/rust/releases/tag/"+tag,published_at:"2026-12-01T10:00:00Z",draft:false,prerelease:false,body:"not eligible for retention",author:{login:"not eligible for retention"},...extra});
const response=(rows,status=200)=>new Response(JSON.stringify(rows),{status,headers:{"content-type":"application/json"}});
test("fixed publisher route, minimal metadata, deterministic scope and local query",async()=>{
 const seen=[];const rows=[release("1.2.3","Rust compiler 1.2.3"),release("1.2.4-beta","Beta",{prerelease:true})];
 const corpus=await acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async(url,options)=>{seen.push({url,options});return response(rows);}});
 assert.equal(seen.length,1);assert.equal(seen[0].url,"https://api.github.com/repos/rust-lang/rust/releases?per_page=5");assert.equal(seen[0].options.redirect,"error");assert.equal(seen[0].options.headers.authorization,undefined);
 assert.equal(corpus.sources.length,1);assert.equal(corpus.sources[0].excerpt,"Rust compiler 1.2.3");
 assert.ok(!JSON.stringify(corpus).includes("not eligible for retention"));
 const search=await createOwnedPublicSearch(corpus);assert.equal((await search.search({scope:"public",query:"Rust compiler",limit:2})).sources.length,1);
});
test("refuses unknown origins, drift, malformed and incomplete acquisition",async()=>{
 await assert.rejects(acquirePublicReleaseCorpus(["https://example.com/"],{request:()=>{throw Error("must not reach transport");}}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async()=>response([],429)}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async()=>response([release("1.2.3","Invalid",{html_url:"https://evil.example/rust-lang/rust/releases/tag/1.2.3"})])}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async()=>response([release("1.2.3","Invalid",{html_url:"https://github.com/rust-lang/rust/releases/tag/other"})])}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async()=>response([])}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust","rust-lang/rust"],{request:async()=>response([])}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust","tokio-rs/tokio"],{request:async(url)=>url.includes("tokio")?response([],503):response([release("1.2.3","Rust")])}));
 await assert.rejects(acquirePublicReleaseCorpus(["rust-lang/rust","tokio-rs/tokio"],{request:async(url)=>url.includes("tokio")?response([]):response([release("1.2.3","Rust")])}));
});
test("owned observations diff: changed, unchanged, only-in-snapshot and tamper refusal",async()=>{
 const a=await acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async()=>response([release("a","old"),release("b","same"),release("c","removed")])});
 const b=await acquirePublicReleaseCorpus(["rust-lang/rust"],{request:async()=>response([release("a","new"),release("b","same"),release("d","added")])});
 const result=await compareOwnedPublicCorpora(a,b);
 assert.deepEqual(result.rows.map(row=>row.status),["capture_changed","unchanged","only_before_snapshot","only_after_snapshot"]);
 assert.equal(result.realWorldChangeEstablished,false);assert.equal(result.networkCalls,0);
 await assert.rejects(compareOwnedPublicCorpora({...a,corpusDigest:"0".repeat(64)},b));
});
