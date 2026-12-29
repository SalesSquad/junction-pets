import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {fetchPublicSources} from "../src/research/publicFetchSources.mjs";
import {reviewPublicCaptures} from "../src/research/publicCaptureBrief.mjs";

const urls=["https://example.org/a","https://example.com/b","https://example.net/c"], observed=new Set(urls);
const query="shared shopping";
const request=(selected=urls)=>({scope:"public",urls:selected});
test("separately attributed provider captures feed the existing brief without URL mixing",async()=>{
  const seen=[];
  const result=await fetchPublicSources(request(),{observed,fetchOne:async ({urls:[url]})=>{
    seen.push(url);return `Shared shopping description from ${new URL(url).pathname} only.`;
  }});
  assert.deepEqual(seen,urls);
  assert.deepEqual(result.sources.map(x=>x.capture.requestedUrls),urls.map(x=>[x]));
  const body={schema:"butler.public-search-capture/v1",provider:"exa-keyless",scope:"public",query,
    sources:urls.map(url=>({url,title:url,highlights:[]})),authority:"discovery-only",trainingEligible:false,publicationEligible:false};
  const brief=await reviewPublicCaptures({query,searchCaptures:[{...body,captureDigest:await sha256Hex(canonicalJson(body))}],
    fetchCaptures:result.sources.map(x=>x.capture),limit:3});
  assert.equal(brief.rows.length,3);
  assert.ok(brief.rows.every(row=>row.exactProviderExcerpt.includes(new URL(row.url).pathname+" only.")));
  assert.equal(brief.publisherBytesAuthenticated,false);
});
test("prevalidates the full batch and never calls provider for an undiscovered or duplicate URL",async()=>{
  let n=0; const options={observed,fetchOne:async()=>{n++;return "not allowed"}};
  for (const input of [request([]),request([urls[0],urls[0]]),request([urls[0],"https://example.org/unseen"]),
    {...request(),scope:"private"},{...request(),commands:["irrelevant"]}]) {
    await assert.rejects(fetchPublicSources(input,options),/invalid public source request/);
  }
  assert.equal(n,0);
});
test("partial failure preserves good evidence, and rate limit does not trigger more requests",async()=>{
  const attempted=[];
  const r=await fetchPublicSources(request(),{observed,fetchOne:async ({urls:[url]})=>{
    attempted.push(url);if(url===urls[1])throw Object.assign(new Error("provider quota message"),{statusCode:429});return "public content";
  }});
  assert.deepEqual(attempted,urls.slice(0,2));
  assert.deepEqual(r.sources.map(s=>s.status),["captured","rate_limited","not_attempted_rate_limit"]);
  assert.ok(!JSON.stringify(r).includes("quota message"));
  const r2=await fetchPublicSources(request(),{observed,fetchOne:async ({urls:[url]})=>{
    if(url===urls[0])throw Error("temporary provider message");if(url===urls[1])return " ";return "public content";
  }});
  assert.deepEqual(r2.sources.map(s=>s.status),["unavailable","unavailable","captured"]);
});
test("MCP advertises separate source captures only under explicit public mode",()=>{
  for(const publicMode of [false,true]) {
    const calls=[
      {jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
      {jsonrpc:"2.0",method:"notifications/initialized"},
      {jsonrpc:"2.0",id:2,method:"tools/list"},
      {jsonrpc:"2.0",id:3,method:"tools/call",params:{name:"butler_fetch_sources",arguments:request()}},
    ];
    const result=spawnSync(process.execPath,["scripts/butler-mcp.mjs",...(publicMode?["--public-search"]:[])],
      {cwd:new URL("../",import.meta.url), input:calls.map(x=>JSON.stringify(x)).join("\n")+"\n",
       encoding:"utf8",env:{PATH:process.env.PATH??""},timeout:5000});
    assert.equal(result.status,0,result.stderr);
    const [,tools,reply]=result.stdout.trim().split("\n").map(x=>JSON.parse(x));
    const tool=tools.result.tools.find(t=>t.name==="butler_fetch_sources");
    assert.equal(Boolean(tool),publicMode);
    if(publicMode){assert.equal(tool.annotations.openWorldHint,true);assert.equal(reply.result.isError,true);}
    else assert.equal(reply.error.code,-32602);
  }
});
test("a provider JSON-RPC application error cannot masquerade as a capture",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async (_url, options)=>{
    const call=JSON.parse(options.body);
    const response=call.method==="tools/call" ? {jsonrpc:"2.0",id:call.id,result:{isError:true,content:[{type:"text",text:"Title: Error\nURL: https://example.org/a"}]}} : {};
    return new Response(JSON.stringify(response),{headers:{"mcp-session-id":"fixture"}});
  };
  try {
    const {exaMcpFetch,exaMcpSearch}=await import("../relay/exa-mcp.mjs");
    await assert.rejects(exaMcpFetch({urls:[urls[0]]}),/no successful result/);
    await assert.rejects(exaMcpSearch({query,numResults:1}),/no successful result/);
  } finally {globalThis.fetch=original;}
});
