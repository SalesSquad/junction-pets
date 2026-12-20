/** Bounded publisher-hosted Markdown frontier. No generalized or authenticated crawler. */
import {setTimeout as delay} from "node:timers/promises";
import {createHash} from "node:crypto";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {makeOwnedPublicCorpus} from "./ownedPublicCorpus.mjs";
const SOURCES=Object.freeze({"rust-book":"rust-lang/book","rust-reference":"rust-lang/reference"});
const API="https://api.github.com",RAW="https://raw.githubusercontent.com",AGENT="ButlerSovereignResearch/1.0";
const maxPages=32, maxBody=512*1024;
const hash=x=>createHash("sha256").update(x).digest("hex");
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const need=ok=>{if(!ok)throw Error("invalid, incomplete or disallowed technical source crawl");};
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const pathOK=x=>typeof x==="string"&&x.length<=180&&/^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.md$/.test(x)&&!x.split("/").some(s=>s==="."||s==="..")&&x!=="SUMMARY.md";
const decode=bytes=>new TextDecoder("utf-8",{fatal:true}).decode(bytes);
export const technicalSourceIDs=()=>Object.keys(SOURCES);

/** Conservative subset: all matching Disallow rules prohibit, regardless of agent
 * group. Allow never overrides; unsupported or explicit search opt-out fails closed. */
export function robotsPolicy(status,bytes){
 need(status===200||status===404);
 const text=decode(bytes);
 if(status===404)return {delayMs:1000,allows:()=>true};
 const deny=[];let delayMs=1000;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.split("#")[0].trim();
  if(!line)continue;
  const i=line.indexOf(":");need(i>0);
  const k=line.slice(0,i).trim().toLowerCase(),v=line.slice(i+1).trim();
  if(k==="disallow"&&v){
   need(v.startsWith("/")&&v.length<=2048&&!/[\x00-\x1f]/.test(v));
   const anchored=v.endsWith("$"),pattern=(anchored?v.slice(0,-1):v).split("*").map(x=>[...x].map(ch=>".*+?^${}()|[]".includes(ch)||ch===String.fromCharCode(92)?String.fromCharCode(92)+ch:ch).join("")).join(".*");
   deny.push(new RegExp("^"+pattern+(anchored?"$":"")));
   // Encoded robots patterns cannot silently miss an equivalent decoded path.
   need(!v.includes("%"));
  }else if(k==="crawl-delay"){
   need(/^\d+(?:\.\d+)?$/.test(v)&&Number(v)<=5);
   delayMs=Math.max(delayMs,Math.ceil(Number(v)*1000));
  }else if(k==="content-signal"){need(!/search\s*=\s*no/i.test(v));}
  else need(["user-agent","allow","disallow","sitemap","host"].includes(k));
 }
 return {delayMs,allows:path=>!deny.some(rule=>rule.test(path))};
}
async function boundedResponse(response,limit){
 need(response.body);
 const reader=response.body.getReader(),chunks=[];let count=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;need(count<=limit);chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return Buffer.concat(chunks);
}
function rejectRobotsHeader(response){
 const header=response.headers.get("x-robots-tag")??"";
 need(!/\b(noindex|nofollow|none)\b/i.test(header));
}
function summaryPaths(text){
 const paths=[],seen=new Set();
 // mdBook's list links are the only discovery frontier. No HTML, credentials,
 // guessed URLs, cross-origin links, queries, percent encodings, or traversal.
 for(const line of text.split(/\r?\n/)){
  const m=line.match(/^\s*[-*+]\s+\[[^\]\r\n]+\]\(([^()\s]+)\)\s*$/);
  if(!m)continue;
  const path=m[1].replace(/^\.\//,"");
  if(!pathOK(path)||seen.has(path))continue;
  seen.add(path);paths.push(path);
  need(paths.length<=1000);
 }
 need(paths.length>0);
 return paths;
}
const stableURL=(repo,branch,path)=>"https://github.com/"+repo+"/blob/"+branch+"/src/"+path;
const rawURL=(repo,revision,path)=>RAW+"/"+repo+"/"+revision+"/"+path;
const sliceExcerpt=t=>{let s=t.slice(0,16000);if(!s.isWellFormed())s=s.slice(0,-1);need(s.trim()&&s.isWellFormed());return s;};
export async function acquireTechnicalCrawl(sourceId,limit,{request=fetch,sleep=delay}={}){
 need(Object.hasOwn(SOURCES,sourceId)&&Number.isSafeInteger(limit)&&limit>=1&&limit<=maxPages);
 const repo=SOURCES[sourceId],policies=new Map(),robots=[];
 let requests=0;
 // There are only two fixed publisher origins and a single selected repository.
 // Serial requests honor origin pacing; no redirect, auth, proxy override or retry.
 async function get(url,kind,policy=null){
  const u=new URL(url);
  need([API,RAW].includes(u.origin)&&!u.username&&!u.password&&!u.search&&!u.hash);
  if(policy){need(policy.allows(u.pathname));await sleep(policy.delayMs);}
  need(++requests<=maxPages+8);
  const r=await request(url,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"user-agent":AGENT,accept:kind==="json"?"application/vnd.github+json":"text/plain, text/markdown"}});
  if(kind==="robots"){need(r.status===200||r.status===404);const bytes=await boundedResponse(r,128*1024);return {status:r.status,bytes};}
  need(r.status===200);rejectRobotsHeader(r);
  const type=r.headers.get("content-type")?.toLowerCase()??"";
  need(kind==="json"?type.includes("application/json"):/^text\/(plain|markdown)(?:[;]|$)/.test(type));
  return boundedResponse(r,kind==="json"?2*1024*1024:maxBody);
 }
 for(const origin of [API,RAW]){
  const {status,bytes}=await get(origin+"/robots.txt","robots");
  policies.set(origin,robotsPolicy(status,bytes));
  robots.push({origin,status,sha256:hash(bytes)});
 }
 const repoMeta=JSON.parse(decode(await get(API+"/repos/"+repo,"json",policies.get(API))));
 need(repoMeta?.full_name===repo&&repoMeta.private===false&&["main","master"].includes(repoMeta.default_branch));
 const branch=repoMeta.default_branch,revMeta=JSON.parse(decode(await get(API+"/repos/"+repo+"/commits/"+branch,"json",policies.get(API))));
 need(sha(revMeta?.sha));
 const revision=revMeta.sha,licenses=[];
 for(const path of ["LICENSE-MIT","LICENSE-APACHE"]){
  const url=rawURL(repo,revision,path),bytes=await get(url,"text",policies.get(RAW)),content=decode(bytes);
  need(path==="LICENSE-MIT"?/permission is hereby granted/i.test(content):/apache license/i.test(content));
  licenses.push({path,url,sha256:hash(bytes)});
 }
 const summary=await get(rawURL(repo,revision,"src/SUMMARY.md"),"text",policies.get(RAW));
 const frontier=summaryPaths(decode(summary)),selected=frontier.slice(0,limit);
 const sources=[],captures=[];
 for(const path of selected){
  const url=rawURL(repo,revision,"src/"+path),bytes=await get(url,"text",policies.get(RAW)),text=decode(bytes),excerpt=sliceExcerpt(text);
  const title=(text.match(/^#\s+([^\r\n]+)$/m)?.[1]?.trim()||path).slice(0,512);
  need(title.isWellFormed());
  const body={schema:"butler.public-source-excerpt/v1",scope:"public",url:stableURL(repo,branch,path),title,excerpt,publishedDate:null};
  const source={...body,captureDigest:await sha256Hex(canonicalJson(body))};
  sources.push(source);captures.push({path,rawUrl:url,rawByteSha256:hash(bytes),excerptSha256:hash(excerpt),sourceCaptureDigest:source.captureDigest,rawBytes:bytes.length,truncated:excerpt.length!==text.length});
 }
 const corpus=await makeOwnedPublicCorpus(sources);
 const body={schema:"butler.owned-technical-crawl/v1",sourceId,repo,branch,revision,requestedLimit:limit,frontierCount:frontier.length,
  summarySha256:hash(summary),robots,licenses,captures,corpus,requestCount:requests,
  publisherBytesAuthenticated:false,coverage:"bounded_publisher_markdown_frontier",trainingEligible:false,publicationEligible:false};
 return {...body,bundleDigest:await sha256Hex(canonicalJson(body))};
}

/** Integrity replay, not independent publisher authentication. No network. */
export async function verifyTechnicalCrawl(bundle){
 need(exact(bundle,"schema,sourceId,repo,branch,revision,requestedLimit,frontierCount,summarySha256,robots,licenses,captures,corpus,requestCount,publisherBytesAuthenticated,coverage,trainingEligible,publicationEligible,bundleDigest"));
 const {bundleDigest,...body}=bundle;
 need(hex(bundleDigest)&&await sha256Hex(canonicalJson(body))===bundleDigest&&body.schema==="butler.owned-technical-crawl/v1"&&Object.hasOwn(SOURCES,body.sourceId)&&SOURCES[body.sourceId]===body.repo&&["main","master"].includes(body.branch)&&sha(body.revision)&&
  Number.isSafeInteger(body.requestedLimit)&&body.requestedLimit>=1&&body.requestedLimit<=maxPages&&Number.isSafeInteger(body.frontierCount)&&body.frontierCount>=1&&body.frontierCount<=1000&&hex(body.summarySha256)&&
  body.publisherBytesAuthenticated===false&&body.coverage==="bounded_publisher_markdown_frontier"&&body.trainingEligible===false&&body.publicationEligible===false);
 need(Array.isArray(body.robots)&&body.robots.length===2&&body.robots.every((r,i)=>exact(r,"origin,status,sha256")&&r.origin===[API,RAW][i]&&[200,404].includes(r.status)&&hex(r.sha256)));
 need(Array.isArray(body.licenses)&&body.licenses.length===2&&body.licenses.every((r,i)=>exact(r,"path,url,sha256")&&r.path===["LICENSE-MIT","LICENSE-APACHE"][i]&&r.url===rawURL(body.repo,body.revision,r.path)&&hex(r.sha256)));
 need(exact(body.corpus,"schema,scope,sources,corpusDigest"));const corpus=await makeOwnedPublicCorpus(body.corpus.sources);need(body.corpus.corpusDigest===corpus.corpusDigest&&canonicalJson(body.corpus)===canonicalJson(corpus));
 const lookup=new Map(corpus.sources.map(s=>[s.url,s])),seen=new Set();
 need(Array.isArray(body.captures)&&body.captures.length===Math.min(body.frontierCount,body.requestedLimit)&&body.captures.length===lookup.size&&body.requestCount===7+lookup.size);
 for(const c of body.captures){
  need(exact(c,"path,rawUrl,rawByteSha256,excerptSha256,sourceCaptureDigest,rawBytes,truncated")&&pathOK(c.path)&&!seen.has(c.path)&&c.rawUrl===rawURL(body.repo,body.revision,"src/"+c.path)&&hex(c.rawByteSha256)&&hex(c.excerptSha256)&&
    Number.isSafeInteger(c.rawBytes)&&c.rawBytes>0&&c.rawBytes<=maxBody&&typeof c.truncated==="boolean");
  const s=lookup.get(stableURL(body.repo,body.branch,c.path));
  need(s&&s.publishedDate===null&&s.captureDigest===c.sourceCaptureDigest&&hash(s.excerpt)===c.excerptSha256&&Buffer.byteLength(s.excerpt)<=c.rawBytes);
  if(!c.truncated)need(c.rawByteSha256===c.excerptSha256&&Buffer.byteLength(s.excerpt)===c.rawBytes);
  seen.add(c.path);
 }
 return JSON.parse(canonicalJson(bundle));
}
