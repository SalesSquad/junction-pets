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
 const extras=Object.keys(input??{}).filter(k=>k==="publicSources"||k==="filters");
 const sourceRows=extras.includes("publicSources")?input.publicSources:[], filter=extras.includes("filters")?input.filters:{};
 need(exact(input,["query","searchCaptures","fetchCaptures","limit",...extras].join(","))&&str(input.query,512)&&input.query.trim()&&
  Array.isArray(input.searchCaptures)&&input.searchCaptures.length<=8&&
  Array.isArray(sourceRows)&&sourceRows.length<=12&&(input.searchCaptures.length+sourceRows.length)>0&&
  Array.isArray(input.fetchCaptures)&&input.fetchCaptures.length<=12&&Number.isInteger(input.limit)&&input.limit>=1&&input.limit<=12);
 const domain=x=>typeof x==="string"&&x.length<=253&&/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(x);
 const date=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
 need(filter&&typeof filter==="object"&&!Array.isArray(filter)&&
   Object.keys(filter).every(k=>["includeDomains","excludeDomains","publishedFrom","publishedThrough"].includes(k)));
 const keep="includeDomains" in filter?filter.includeDomains:[],drop="excludeDomains" in filter?filter.excludeDomains:[];
 need([keep,drop].every(x=>Array.isArray(x)&&x.length<=8&&x.every(domain)&&new Set(x).size===x.length));
 const from=filter.publishedFrom, through=filter.publishedThrough;
 need((from===undefined||date(from))&&(through===undefined||date(through))&&(!from||!through||from<=through));
 const hostIncludes=(host,d)=>host===d||host.endsWith("."+d);
 const missed={domain:0,unknownDate:0,dateRange:0};
 function admitted(url,publishedDate){
  const host=new URL(url).hostname;
  if((keep.length&&!keep.some(d=>hostIncludes(host,d)))||drop.some(d=>hostIncludes(host,d))){missed.domain++;return false;}
  if((from||through)&&publishedDate===null){missed.unknownDate++;return false;}
  if((from&&publishedDate<from)||(through&&publishedDate>through)){missed.dateRange++;return false;}
  return true;
 }
 const known=new Map(),observedSearch=new Set(),seenCaptures=new Set(),docs=new Map(),titles=new Map(),sourceCaptures=[];
 function register(url,title,digest){
  if(!known.has(url)){known.set(url,new Set());titles.set(url,new Set());}
  known.get(url).add(digest);titles.get(url).add(title);
 }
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
   observedSearch.add(s.url);
   if(!admitted(s.url,null))continue;
   register(s.url,s.title,x.captureDigest);
   for(let j=0;j<s.highlights.length;j++)await add(s.url,s.highlights[j],"provider-search-highlight",x.captureDigest,i,j);
  }
 }
 for(const x of sourceRows){
  need(exact(x,"schema,scope,url,title,excerpt,publishedDate,captureDigest")&&
   x.schema==="butler.public-source-excerpt/v1"&&x.scope==="public"&&
   validURL(x.url)&&str(x.title,2048)&&str(x.excerpt,16000)&&x.excerpt.trim()&&
   (x.publishedDate===null||date(x.publishedDate)));
  await checkDigest(x);need(!seenCaptures.has(x.captureDigest));seenCaptures.add(x.captureDigest);
  if(!admitted(x.url,x.publishedDate))continue;
  register(x.url,x.title,x.captureDigest);
  sourceCaptures.push({captureDigest:x.captureDigest,kind:"public-source-excerpt",url:x.url,publishedDate:x.publishedDate});
  await add(x.url,x.excerpt,"public-source-excerpt",x.captureDigest,0,null);
 }
 for(const x of input.fetchCaptures){
  need(exact(x,"schema,provider,scope,requestedUrls,excerpt,authority,trainingEligible,publicationEligible,captureDigest")&&x.schema==="butler.public-fetch-capture/v1"&&x.provider==="exa-keyless"&&x.scope==="public"&&x.authority==="provider-output-only"&&x.trainingEligible===false&&x.publicationEligible===false&&Array.isArray(x.requestedUrls)&&x.requestedUrls.length===1&&observedSearch.has(x.requestedUrls[0])&&str(x.excerpt,16000));
  await checkDigest(x);need(!seenCaptures.has(x.captureDigest));seenCaptures.add(x.captureDigest);
  const url=x.requestedUrls[0];
  if(!admitted(url,null))continue;
  sourceCaptures.push({captureDigest:x.captureDigest,kind:"fetch",provider:x.provider,url});known.get(url).add(x.captureDigest);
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
  query:input.query,...(extras.length?{providerIndependent:sourceRows.length>0&&input.searchCaptures.length===0,
   filterCoverage:{domainExcluded:missed.domain,publicationDateUnknown:missed.unknownDate,outsidePublicationRange:missed.dateRange,
    publicationDateAuthority:"attributed_capture_metadata_only"}}:{}),sourceCaptures:sourceCaptures.sort((a,b)=>cmp(a.captureDigest,b.captureDigest)),captureIntegrityChecked:true,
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
 need(!["publicSources","filters"].some(k=>k in input.before||k in input.after)&&
  a.query===b.query&&input.before.limit===input.after.limit&&canonicalJson(queries(input.before))===canonicalJson(queries(input.after)));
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
