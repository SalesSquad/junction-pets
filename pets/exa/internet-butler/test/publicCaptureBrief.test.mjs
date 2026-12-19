import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {canonicalJson} from "../src/lib/council.ts";
import {reviewPublicCaptures,comparePublicCaptureBriefs} from "../src/research/publicCaptureBrief.mjs";
const sha=s=>createHash("sha256").update(s).digest("hex");
const seal=body=>({...body,captureDigest:sha(canonicalJson(body))});
const search=(query,sources)=>seal({schema:"butler.public-search-capture/v1",provider:"exa-keyless",scope:"public",query,sources,authority:"discovery-only",trainingEligible:false,publicationEligible:false});
const fetch=(url,excerpt)=>seal({schema:"butler.public-fetch-capture/v1",provider:"exa-keyless",scope:"public",requestedUrls:[url],excerpt,authority:"provider-output-only",trainingEligible:false,publicationEligible:false});
const a="https://example.org/catalog",b="https://example.org/manual";
const fixture=()=>{
 const text="The fictional catalog lists blue ceramic bowls and twelve ceramic cups.";
 const s1=search("ceramic catalog",[{url:a,title:"Catalog",highlights:[text]},{url:b,title:"Manual",highlights:["The manual explains ceramic care."]}]);
 const s2=search("ceramic reference",[{url:a,title:"Catalog",highlights:[text]}]);
 const f=fetch(b,"The fictional manual describes ceramic care and cleaning. The notes mention lavender scent.");
 return {query:"ceramic care unknownword",searchCaptures:[s1,s2],fetchCaptures:[f],limit:2};
};
test("offline public brief retains exact literal provider spans, deduplicates and reports misses",async()=>{
 const input=fixture(),r=await reviewPublicCaptures(input);
 assert.equal(r.coverage.sources,2);assert.equal(r.coverage.selectedSources,2);
 assert.deepEqual(r.coverage.matchedQueryTerms,["care","ceramic"]);assert.deepEqual(r.coverage.unmatchedQueryTerms,["unknownword"]);
 assert.equal(r.publisherBytesAuthenticated,false);assert.equal(r.semanticSupportEstablished,false);assert.equal(r.modelCalls,0);assert.equal(r.providerCalls,0);
 for(const row of r.rows)for(const pin of row.pins){
  let capture=[...input.searchCaptures,...input.fetchCaptures].find(x=>x.captureDigest===pin.captureDigest);assert.ok(capture);
  const original=pin.sourceType==="provider-search-highlight"?capture.sources[pin.sourceIndex].highlights[pin.highlightIndex]:capture.excerpt;
  const literal=original.slice(pin.start,pin.end);assert.equal(literal,row.exactProviderExcerpt);assert.equal(sha(literal),pin.excerptSha256);
 }
 assert.equal(r.rows.find(x=>x.url===a).pins.length,2);
 const {briefDigest,...body}=r;assert.equal(briefDigest,sha(canonicalJson(body)));
 assert.deepEqual(await reviewPublicCaptures({...input,searchCaptures:[...input.searchCaptures].reverse()}),r);
 const empty=await reviewPublicCaptures({...input,query:"unfindableword"});
 assert.deepEqual(empty.rows,[]);assert.deepEqual(empty.coverage.unmatchedQueryTerms,["unfindableword"]);
});
test("malformed or unrelated captures refuse; offline MCP produces identical result",async()=>{
 const input=fixture();
 const wrong=structuredClone(input);wrong.searchCaptures[0].sources[0].title="changed";await assert.rejects(reviewPublicCaptures(wrong));
 await assert.rejects(reviewPublicCaptures({...input,fetchCaptures:[fetch("https://example.org/unobserved","ceramic")] }));
 await assert.rejects(reviewPublicCaptures({...input,searchCaptures:[input.searchCaptures[0],input.searchCaptures[0]]}));
 await assert.rejects(reviewPublicCaptures({...input,searchCaptures:[search("fixture",[{url:null,title:"bad",highlights:["ceramic"]}])],fetchCaptures:[]}));
 const malformed=structuredClone(input.fetchCaptures[0]);const {captureDigest,...body}=malformed;
 await assert.rejects(reviewPublicCaptures({...input,fetchCaptures:[seal({...body,requestedUrls:[a,b]})]}));
 const msgs=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"test",version:"1"}}},
 {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"butler_public_brief",arguments:input}}];
 const result=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url))],{input:msgs.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",env:{PATH:process.env.PATH??""}});
 assert.equal(result.status,0,result.stderr);const reply=JSON.parse(result.stdout.trim().split("\n")[1]);
 assert.equal(reply.result.isError,false);assert.deepEqual(JSON.parse(reply.result.content[0].text),await reviewPublicCaptures(input));
});

test("offline capture delta distinguishes provider content, missing observations and selection without time claims",async()=>{
 const before=fixture(),after=structuredClone(before);
 after.fetchCaptures=[fetch(b,"The fictional manual describes different ceramic cleaning steps.")];
 const changed=await comparePublicCaptureBriefs({before,after});
 assert.equal(changed.sources.find(s=>s.url===b).fetchComparison,"changed");
 assert.equal(changed.sources.find(s=>s.url===a).highlightComparison,"same");
 assert.equal(changed.realWorldChangeEstablished,false);assert.equal(changed.providerCalls,0);
 const {deltaDigest,...body}=changed;assert.equal(deltaDigest,sha(canonicalJson(body)));
 const missing=structuredClone(before);missing.fetchCaptures=[];
 assert.equal((await comparePublicCaptureBriefs({before,after:missing})).sources.find(s=>s.url===b).fetchComparison,"not_observed");
 const same=await comparePublicCaptureBriefs({before,after:{...before,searchCaptures:[...before.searchCaptures].reverse()}});
 assert.ok(same.sources.every(s=>s.highlightComparison==="same"&&s.selectionComparison==="same"));
 await assert.rejects(comparePublicCaptureBriefs({before,after:{...after,query:"other query"}}));
 const req=(id,method,params)=>({jsonrpc:"2.0",id,method,params});
 const msgs=[req(1,"initialize",{protocolVersion:"2025-03-26",clientInfo:{name:"test",version:"1"},capabilities:{}}),{jsonrpc:"2.0",method:"notifications/initialized"},
 req(2,"tools/call",{name:"butler_public_delta",arguments:{before,after}})];
 const p=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url))],{input:msgs.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",env:{PATH:process.env.PATH??""}});
 assert.equal(p.status,0,p.stderr);const reply=JSON.parse(p.stdout.trim().split("\n")[1]);assert.equal(reply.result.isError,false);assert.deepEqual(JSON.parse(reply.result.content[0].text),changed);
});

const ownExcerpt=(url,publishedDate,excerpt="Ceramic tools for careful research.")=>seal({
 schema:"butler.public-source-excerpt/v1",scope:"public",url,title:"Reference",excerpt,publishedDate
});
test("provider-independent MCP search brief filters exact domains and observed dates before ranking", async()=>{
 const sources=[ownExcerpt("https://docs.example.org/okay","2026-01-02"),
 ownExcerpt("https://preview.example.org/old","2026-01-02"),
 ownExcerpt("https://example.org.other.org/wrong","2026-01-02"),
 ownExcerpt("https://example.org/unknown",null),ownExcerpt("https://example.org/ancient","2025-01-01")];
 const input={query:"ceramic research",searchCaptures:[],fetchCaptures:[],publicSources:sources,limit:8,
  filters:{includeDomains:["example.org"],excludeDomains:["preview.example.org"],
   publishedFrom:"2026-01-01",publishedThrough:"2026-01-02"}};
 const r=await reviewPublicCaptures(input);
 assert.equal(r.providerIndependent,true);
 assert.equal(r.publisherBytesAuthenticated,false);
 assert.equal(r.providerCalls,0);
 assert.deepEqual(r.rows.map(x=>x.url),["https://docs.example.org/okay"]);
 assert.deepEqual(r.filterCoverage,{domainExcluded:2,publicationDateUnknown:1,outsidePublicationRange:1,
  publicationDateAuthority:"attributed_capture_metadata_only"});
 assert.equal(r.rows[0].pins[0].sourceType,"public-source-excerpt");
 assert.doesNotMatch(JSON.stringify(r),/preview\.example|other\.org|\/unknown|\/ancient/);
 const rpc=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url))],{
  input:[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"holdout",version:"1"}}},
   {jsonrpc:"2.0",method:"notifications/initialized"},
   {jsonrpc:"2.0",id:12,method:"tools/call",params:{name:"butler_public_brief",arguments:input}}].map(e=>JSON.stringify(e)).join("\n")+"\n",
  encoding:"utf8",env:{PATH:process.env.PATH??""},timeout:10000});
 assert.equal(rpc.status,0,rpc.stderr);
 const msg=rpc.stdout.trim().split("\n").map(line=>JSON.parse(line)).find(x=>x.id===12);
 assert.ok(msg.result,JSON.stringify(msg));
 assert.match(JSON.stringify(msg.result),new RegExp(r.briefDigest));
});
test("provider-independent input refuses mixed scope, changed bytes, false dates and URL outliers",async()=>{
 const good=ownExcerpt("https://docs.example.org/public","2026-01-02"), input={query:"ceramic",searchCaptures:[],fetchCaptures:[],publicSources:[good],limit:1};
 for(const changes of [{publicSources:null},{filters:null},{filters:{publishedFrom:"2026-02-29"}},
  {filters:{includeDomains:["https://example.org"]}},{filters:{publishedFrom:"2026-02-01",publishedThrough:"2026-01-01"}},
  {publicSources:[{...good,excerpt:"changed"}]},{publicSources:[ownExcerpt("https://127.0.0.1/x","2026-01-02")]},
  {publicSources:[seal({...Object.fromEntries(Object.entries(good).filter(([k])=>k!=="captureDigest")),scope:"private"})]}]){
   await assert.rejects(reviewPublicCaptures({...input,...changes}),/invalid public capture review/);
 }
 const legacy=fixture(),r=await reviewPublicCaptures({...legacy,filters:{publishedFrom:"2020-01-01"}});
 assert.deepEqual(r.rows,[]);
 assert.equal(r.filterCoverage.publicationDateUnknown,4);
});
