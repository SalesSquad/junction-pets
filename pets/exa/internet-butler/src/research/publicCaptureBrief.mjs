/** Reuse reviewed public provider captures without a provider/model call.
 * Exact excerpts are from provider output, not authenticated publisher bytes. */
import {candidateUrl} from "./openai-discovery.mjs";
import {lexicalRank} from "../memory/ranking.ts";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const str=(x,max)=>typeof x==="string"&&x.isWellFormed()&&x.length<=max;
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const need=ok=>{if(!ok)throw Error("invalid public capture review");};
const words=s=>[...new Set(s.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{2,}/gu)??[])].sort(cmp);
const validURL=u=>typeof u==='string'&&candidateUrl(u)===u;
async function checkDigest(x){
 const {captureDigest,...body}=x;
 need(hex(captureDigest)&&await sha256Hex(canonicalJson(body))===captureDigest);
}
export async function reviewPublicCaptures(input){
 need(exact(input,"query,searchCaptures,fetchCaptures,limit")&&str(input.query,512)&&input.query.trim()&&
  Array.isArray(input.searchCaptures)&&input.searchCaptures.length>=1&&input.searchCaptures.length<=8&&
  Array.isArray(input.fetchCaptures)&&input.fetchCaptures.length<=12&&Number.isInteger(input.limit)&&input.limit>=1&&input.limit<=12);
 const known=new Map(),seenCaptures=new Set(),docs=new Map(),titles=new Map(),sourceCaptures=[];
 const queryTerms=words(input.query);need(queryTerms.length>0);
 async function add(url,text,sourceType,captureDigest,sourceIndex,highlightIndex){
  if(!text.trim())return;
  // Chunk on whole whitespace-delimited tokens, retain literal UTF-16 offsets.
  const tokens=[...text.matchAll(/\S+/gu)];
  for(let i=0;i<tokens.length;i+=20){
   const list=tokens.slice(i,i+20),start=list[0].index,end=list.at(-1).index+list.at(-1)[0].length;
   const excerpt=text.slice(start,end);
   if(!excerpt.isWellFormed()||excerpt.length>400)continue;
   const excerptSha256=await sha256Hex(excerpt),id=await sha256Hex(canonicalJson({url,excerptSha256}));
   const pin={captureDigest,sourceType,sourceIndex,highlightIndex,start,end,excerptSha256};
   const existing=docs.get(id);
   if(existing){existing.pins.push(pin);continue;}
   need(docs.size<20000);docs.set(id,{id,url,text:excerpt,pins:[pin]});
  }
 }
 for(const x of input.searchCaptures){
  need(exact(x,"schema,provider,scope,query,sources,authority,trainingEligible,publicationEligible,captureDigest")&&x.schema==="butler.public-search-capture/v1"&&x.provider==="exa-keyless"&&x.scope==="public"&&x.authority==="discovery-only"&&x.trainingEligible===false&&x.publicationEligible===false&&str(x.query,512)&&Array.isArray(x.sources)&&x.sources.length<=5);
  await checkDigest(x);need(!seenCaptures.has(x.captureDigest));seenCaptures.add(x.captureDigest);
  sourceCaptures.push({captureDigest:x.captureDigest,kind:"search",provider:x.provider,query:x.query});
  for(let i=0;i<x.sources.length;i++){
   const s=x.sources[i];
   need(exact(s,"url,title,highlights")&&validURL(s.url)&&str(s.title,2048)&&Array.isArray(s.highlights)&&s.highlights.length<=4&&s.highlights.every(h=>str(h,2401)));
   if(!known.has(s.url)){known.set(s.url,new Set());titles.set(s.url,new Set());}
   known.get(s.url).add(x.captureDigest);titles.get(s.url).add(s.title);
   for(let j=0;j<s.highlights.length;j++)await add(s.url,s.highlights[j],"provider-search-highlight",x.captureDigest,i,j);
  }
 }
 for(const x of input.fetchCaptures){
  need(exact(x,"schema,provider,scope,requestedUrls,excerpt,authority,trainingEligible,publicationEligible,captureDigest")&&x.schema==="butler.public-fetch-capture/v1"&&x.provider==="exa-keyless"&&x.scope==="public"&&x.authority==="provider-output-only"&&x.trainingEligible===false&&x.publicationEligible===false&&Array.isArray(x.requestedUrls)&&x.requestedUrls.length===1&&known.has(x.requestedUrls[0])&&str(x.excerpt,16000));
  await checkDigest(x);need(!seenCaptures.has(x.captureDigest));seenCaptures.add(x.captureDigest);
  const url=x.requestedUrls[0];sourceCaptures.push({captureDigest:x.captureDigest,kind:"fetch",provider:x.provider,url});known.get(url).add(x.captureDigest);
  await add(url,x.excerpt,"provider-fetch-excerpt",x.captureDigest,0,null);
 }
 const candidates=[...docs.values()].sort((a,b)=>cmp(a.id,b.id));
 const ordered=lexicalRank(input.query,candidates.map(({id,text})=>({id,text})));
 const matched=new Set(),chosenURLs=new Set(),rows=[];
 for(const id of ordered){
  const d=docs.get(id);if(chosenURLs.has(d.url))continue;
  const match=words(d.text).filter(w=>queryTerms.includes(w));
  if(!match.length)continue;
  chosenURLs.add(d.url);match.forEach(w=>matched.add(w));
  const pins=d.pins.sort((a,b)=>cmp(canonicalJson(a),canonicalJson(b)));
  rows.push({url:d.url,titles:[...titles.get(d.url)].sort(cmp),exactProviderExcerpt:d.text,excerptSha256:pins[0].excerptSha256,
   matchingTerms:match,pins,sourceCaptureDigests:[...known.get(d.url)].sort(cmp)});
  if(rows.length>=input.limit)break;
 }
 const body={schema:"butler.public-capture-brief/v1",scope:"public-captured-provider-output-only",authority:"discovery-only",
  query:input.query,sourceCaptures:sourceCaptures.sort((a,b)=>cmp(a.captureDigest,b.captureDigest)),captureIntegrityChecked:true,
  publisherBytesAuthenticated:false,semanticSupportEstablished:false,realWorldCompletenessEstablished:false,providerCalls:0,modelCalls:0,
  trainingEligible:false,publicationEligible:false,externalActionExecuted:false,
  coverage:{sources:known.size,uniqueCandidateExcerpts:candidates.length,rankedExcerpts:ordered.length,selectedSources:rows.length,matchedQueryTerms:[...matched].sort(cmp),unmatchedQueryTerms:queryTerms.filter(x=>!matched.has(x))},rows};
 return {...body,briefDigest:await sha256Hex(canonicalJson(body))};
}

/** Explicit pair of retained public captures. No chronological claim or scheduler. */
export async function comparePublicCaptureBriefs(input){
 need(exact(input,"before,after"));
 const [a,b]=await Promise.all([reviewPublicCaptures(input.before),reviewPublicCaptures(input.after)]);
 const queries=x=>[...new Set(x.searchCaptures.map(c=>c.query))].sort(cmp);
 need(a.query===b.query&&input.before.limit===input.after.limit&&canonicalJson(queries(input.before))===canonicalJson(queries(input.after)));
 async function summarize(raw,brief){
  const by=new Map();
  const make=url=>{if(!by.has(url))by.set(url,{highlights:new Set(),fetches:new Set(),captureDigests:new Set(),selected:null});return by.get(url);};
  for(const capture of raw.searchCaptures)for(const row of capture.sources){
   const s=make(row.url);s.captureDigests.add(capture.captureDigest);
   for(const h of row.highlights)s.highlights.add(await sha256Hex(h));
  }
  for(const capture of raw.fetchCaptures){
   const s=make(capture.requestedUrls[0]);s.captureDigests.add(capture.captureDigest);s.fetches.add(await sha256Hex(capture.excerpt));
  }
  for(const row of brief.rows)make(row.url).selected=row.excerptSha256;
  return by;
 }
 const [before,after]=await Promise.all([summarize(input.before,a),summarize(input.after,b)]);
 const status=(x,y)=>!x.size||!y.size?"not_observed":canonicalJson([...x].sort(cmp))===canonicalJson([...y].sort(cmp))?"same":"changed";
 const sources=[];
 for(const url of [...new Set([...before.keys(),...after.keys()])].sort(cmp)){
  const x=before.get(url),y=after.get(url);
  const encode=v=>v?{highlightDigests:[...v.highlights].sort(cmp),fetchDigests:[...v.fetches].sort(cmp),captureDigests:[...v.captureDigests].sort(cmp),selectedExcerptDigest:v.selected}:null;
  sources.push({url,presence:!x?"only_after_capture":!y?"only_before_capture":"both_captures",
   highlightComparison:x&&y?status(x.highlights,y.highlights):"not_observed",
   fetchComparison:x&&y?status(x.fetches,y.fetches):"not_observed",
   selectionComparison:x?.selected&&y?.selected?(x.selected===y.selected?"same":"changed_selection"):"not_observed",
   before:encode(x),after:encode(y)});
 }
 const body={schema:"butler.public-capture-delta/v1",authority:"discovery-only",scope:"explicit_paired_provider_captures",
  pairing:"caller_supplied_order_not_verified_time",query:a.query,beforeBriefDigest:a.briefDigest,afterBriefDigest:b.briefDigest,
  realWorldChangeEstablished:false,publisherBytesAuthenticated:false,semanticSupportEstablished:false,trainingEligible:false,publicationEligible:false,
  externalActionExecuted:false,providerCalls:0,modelCalls:0,sources};
 return {...body,deltaDigest:await sha256Hex(canonicalJson(body))};
}
