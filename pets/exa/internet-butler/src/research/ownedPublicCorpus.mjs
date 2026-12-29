/** Owner-admitted, provider-independent snapshot retrieval. No network or provider fallback. */
import {openSync, fstatSync, readSync, closeSync, constants} from "node:fs";
import {createHash} from "node:crypto";
import {lexicalRank} from "../memory/ranking.ts";
import {candidateUrl} from "./openai-discovery.mjs";
import {reviewPublicCaptures} from "./publicCaptureBrief.mjs";
import {projectPublicFieldDatasetBundle} from "../memory/researchBundle.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
const MAX_BYTES=16*1024*1024, MAX_SOURCES=1000;
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===keys.split(",").sort().join(",");
const str=(v,max)=>typeof v==="string"&&v.isWellFormed()&&v.trim().length>0&&v.length<=max;
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const need=ok=>{if(!ok)throw Error("invalid or unpinned owned public corpus");};
const date=v=>v===null||(typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v);
const cmp=(a,b)=>a<b?-1:a>b?1:0;

export async function makeOwnedPublicCorpus(sources){
 need(Array.isArray(sources)&&sources.length>0&&sources.length<=MAX_SOURCES);
 const urls=new Set();
 const accepted=[];
 for(const x of sources){
  need(exact(x,"schema,scope,url,title,excerpt,publishedDate,captureDigest")&&
   x.schema==="butler.public-source-excerpt/v1"&&x.scope==="public"&&str(x.url,2048)&&candidateUrl(x.url)===x.url&&
   str(x.title,2048)&&str(x.excerpt,16000)&&date(x.publishedDate)&&hex(x.captureDigest)&&!urls.has(x.url));
  const {captureDigest,...body}=x;
  need(await sha256Hex(canonicalJson(body))===captureDigest);
  urls.add(x.url);accepted.push(Object.freeze({...x}));
 }
 accepted.sort((a,b)=>cmp(a.url,b.url));
 const body={schema:"butler.owned-public-corpus/v1",scope:"owner-admitted-public-excerpts",sources:accepted};
 need(Buffer.byteLength(canonicalJson(body))<=MAX_BYTES-128);
 return {...body,corpusDigest:await sha256Hex(canonicalJson(body))};
}

export async function readOwnedPublicCorpus(path,expectedSha256){
 need(str(path,4096)&&hex(expectedSha256));
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 let bytes;
 try{
  const stat=fstatSync(fd);
  need(stat.isFile()&&stat.size>0&&stat.size<=MAX_BYTES);
  bytes=Buffer.alloc(stat.size+1);
  let length=0,n;
  while(length<bytes.length&&(n=readSync(fd,bytes,length,bytes.length-length,null))>0)length+=n;
  need(length===stat.size);
  bytes=bytes.subarray(0,length);
 }finally{closeSync(fd);}
 need(createHash("sha256").update(bytes).digest("hex")===expectedSha256);
 const raw=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 need(exact(raw,"schema,scope,sources,corpusDigest")&&raw.schema==="butler.owned-public-corpus/v1"&&raw.scope==="owner-admitted-public-excerpts"&&hex(raw.corpusDigest));
 const corpus=await makeOwnedPublicCorpus(raw.sources);
 need(corpus.corpusDigest===raw.corpusDigest);
 return corpus;
}
export async function createOwnedPublicSearch(corpus){
 need(exact(corpus,"schema,scope,sources,corpusDigest"));
 const checked=await makeOwnedPublicCorpus(corpus.sources);
 need(corpus.schema===checked.schema&&corpus.scope===checked.scope&&corpus.corpusDigest===checked.corpusDigest);
 const byURL=new Map(checked.sources.map(s=>[s.url,s]));
 const docs=checked.sources.map(s=>({id:s.url,text:s.title+" "+s.excerpt}));
 // This observed-set is session-scoped, bounded by the admitted snapshot.
 const seen=new Set();
 const info={provider:"owned-corpus",scope:"public",corpusDigest:checked.corpusDigest,
  corpusSourceCount:byURL.size,coverage:"admitted_snapshot_only",providerCalls:0,networkCalls:0,
  publisherBytesAuthenticated:false,realWorldCompletenessEstablished:false,trainingEligible:false,publicationEligible:false};
 const capture=async (schema,body)=>{const payload={schema,...info,...body};return {...payload,captureDigest:await sha256Hex(canonicalJson(payload))};};
 async function search(a){
  need(exact(a,"scope,query,limit")&&a.scope==="public"&&str(a.query,512)&&Number.isInteger(a.limit)&&a.limit>=1&&a.limit<=5);
  const hits=lexicalRank(a.query,docs).slice(0,a.limit).map(url=>byURL.get(url));
  for(const s of hits)seen.add(s.url);
  return capture("butler.owned-search-capture/v1",{query:a.query,status:hits.length?"matched":"no_match_in_snapshot",
   sources:hits.map(({url,title,publishedDate,captureDigest})=>({url,title,publishedDate,sourceCaptureDigest:captureDigest})),authority:"discovery-only"});
 }
 async function fetchSources(a){
  need(exact(a,"scope,urls")&&a.scope==="public"&&Array.isArray(a.urls)&&a.urls.length>=1&&a.urls.length<=3&&new Set(a.urls).size===a.urls.length&&a.urls.every(u=>typeof u==="string"&&seen.has(u)&&byURL.has(u)));
  return capture("butler.owned-source-fetch/v1",{publicSources:a.urls.map(u=>byURL.get(u)),authority:"admitted-source-excerpts-only"});
 }
 // Compose only the URLs selected by this specific query; prior session hits
 // never broaden the brief. The incumbent fetch bound is three excerpts.
 async function researchBrief(a){
  need(exact(a,"scope,query,limit")&&Number.isInteger(a.limit)&&a.limit>=1&&a.limit<=3);
  const searchCapture=await search(a);
  let fetchCapture=null,brief=null,status=searchCapture.status;
  if(searchCapture.sources.length){
   fetchCapture=await fetchSources({scope:"public",urls:searchCapture.sources.map(s=>s.url)});
   brief=await reviewPublicCaptures({query:a.query,searchCaptures:[],fetchCaptures:[],
    publicSources:fetchCapture.publicSources,limit:a.limit});
   // Title discovery alone is not excerpt evidence.
   if(!brief.rows.length)status="no_matching_excerpt_in_selected_sources";
  }
  return capture("butler.owned-research-brief/v1",{query:a.query,status,searchCapture,fetchCapture,brief,
   authority:"discovery-only",semanticSupportEstablished:false,modelCalls:0,externalActionExecuted:false});
 }
 async function publicDataset(a){
  const required=Object.hasOwn(a??{},"requiredEvidence");
  need(exact(a,"scope,query,limit,expectedCorpusDigest,expectedBriefDigest,plan"+(required?",requiredEvidence":""))&&
   a.expectedCorpusDigest===checked.corpusDigest&&hex(a.expectedBriefDigest));
  const packet=await researchBrief({scope:a.scope,query:a.query,limit:a.limit});
  // No-match remains a discovery outcome, not a fabricated dataset source.
  need(packet.status==="matched"&&packet.brief?.briefDigest===a.expectedBriefDigest&&packet.fetchCapture);
  const captureInput={query:a.query,searchCaptures:[],fetchCaptures:[],
   publicSources:packet.fetchCapture.publicSources,limit:a.limit};
  return projectPublicFieldDatasetBundle({captureInput,plan:a.plan,
   ...(required?{requiredEvidence:a.requiredEvidence}:{}),sourceBinding:{corpusDigest:checked.corpusDigest,
   briefDigest:packet.brief.briefDigest,searchCaptureDigest:packet.searchCapture.captureDigest,fetchCaptureDigest:packet.fetchCapture.captureDigest}});
 }
 return Object.freeze({search,fetchSources,researchBrief,publicDataset,status:()=>({...info})});
}

/** Compare two explicit immutable snapshot observations, not the live world. */
export async function compareOwnedPublicCorpora(before,after){
 async function verify(x){
  need(exact(x,"schema,scope,sources,corpusDigest"));
  const c=await makeOwnedPublicCorpus(x.sources);
  need(c.schema===x.schema&&c.scope===x.scope&&c.corpusDigest===x.corpusDigest);
  return c;
 }
 const [a,b]=await Promise.all([verify(before),verify(after)]);
 const old=new Map(a.sources.map(s=>[s.url,s])),next=new Map(b.sources.map(s=>[s.url,s]));
 const rows=[...new Set([...old.keys(),...next.keys()])].sort(cmp).map(url=>{
  const x=old.get(url),y=next.get(url);
  return {url,status:!x?"only_after_snapshot":!y?"only_before_snapshot":x.captureDigest===y.captureDigest?"unchanged":"capture_changed",beforeDigest:x?.captureDigest??null,afterDigest:y?.captureDigest??null};
 });
 const body={schema:"butler.owned-corpus-delta/v1",beforeCorpusDigest:a.corpusDigest,afterCorpusDigest:b.corpusDigest,
  pairing:"caller_supplied_order_not_verified_time",realWorldChangeEstablished:false,providerCalls:0,networkCalls:0,externalActionExecuted:false,rows};
 return {...body,deltaDigest:await sha256Hex(canonicalJson(body))};
}
