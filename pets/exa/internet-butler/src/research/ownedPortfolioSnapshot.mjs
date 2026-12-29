/** Federation of existing bounded publisher acquisitions. No second index, task scheduler or authority. */
import {openSync,fstatSync,readSync,closeSync,constants} from "node:fs";
import {createHash} from "node:crypto";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {lexicalRank} from "../memory/ranking.ts";
import {makeOwnedPublicCorpus,compareOwnedPublicCorpora} from "./ownedPublicCorpus.mjs";
import {technicalSourceIDs,acquireTechnicalCrawl,verifyTechnicalCrawl} from "./ownedTechnicalCrawler.mjs";
import {releaseSourceIDs,acquirePublicReleaseCorpus} from "./ownedReleaseSources.mjs";

const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const text=(x,max)=>typeof x==="string"&&x.isWellFormed()&&x.trim().length>0&&x.length<=max;
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const need=x=>{if(!x)throw Error("invalid, incomplete or incompatible owned portfolio snapshot");};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const hash=x=>sha256Hex(canonicalJson(x));

function planOf(plan){
 need(exact(plan,"technical,releases")&&Array.isArray(plan.technical)&&Array.isArray(plan.releases));
 need(plan.technical.length<=technicalSourceIDs().length&&plan.releases.length<=releaseSourceIDs().length&&plan.technical.length+plan.releases.length>0);
 need(plan.technical.every(t=>exact(t,"sourceId,limit")&&technicalSourceIDs().includes(t.sourceId)&&Number.isSafeInteger(t.limit)&&t.limit>=1&&t.limit<=16));
 need(new Set(plan.technical.map(t=>t.sourceId)).size===plan.technical.length&&new Set(plan.releases).size===plan.releases.length&&plan.releases.every(id=>releaseSourceIDs().includes(id)));
 return {technical:plan.technical.map(x=>({...x})).sort((a,b)=>cmp(a.sourceId,b.sourceId)),releases:[...plan.releases].sort(cmp)};
}

/** Compose exact previously acquired evidence, including original per-source crawl bundles.
 * The release corpus is caller-admitted metadata, not authenticated API evidence. */
export async function composeOwnedPortfolioSnapshot(plan,technical,releases){
 plan=planOf(plan);
 need(Array.isArray(technical)&&technical.length===plan.technical.length);
 const verified=[];
 for(const raw of technical)verified.push(await verifyTechnicalCrawl(raw));
 verified.sort((a,b)=>cmp(a.sourceId,b.sourceId));
 need(verified.every((b,i)=>b.sourceId===plan.technical[i].sourceId&&b.requestedLimit===plan.technical[i].limit));
 let releaseCorpus=null;
 if(plan.releases.length){
  need(exact(releases,"schema,scope,sources,corpusDigest"));
  releaseCorpus=await makeOwnedPublicCorpus(releases.sources);
  need(canonicalJson(releaseCorpus)===canonicalJson(releases));
  const counts=new Map(plan.releases.map(id=>[id,0]));
  for(const s of releaseCorpus.sources){
   const id=plan.releases.find(id=>s.url.startsWith("https://github.com/"+id+"/releases/tag/"));
   need(id&&s.publishedDate!==null&&s.title.startsWith(id+" ")&&s.excerpt.length<=2048);
   const tag=decodeURIComponent(s.url.slice(("https://github.com/"+id+"/releases/tag/").length));
   need(text(tag,128)&&s.title===id+" "+tag);
   counts.set(id,counts.get(id)+1);
  }
  need([...counts.values()].every(n=>n>=1&&n<=5));
 }else need(releases===null);
 const corpus=await makeOwnedPublicCorpus([...verified.flatMap(b=>b.corpus.sources),...(releaseCorpus?.sources??[])]);
 const body={schema:"butler.owned-portfolio-snapshot/v1",plan,technical:verified,releases:releaseCorpus,corpus,
  coverage:"explicit_bounded_publisher_frontiers_only",sourceRights:"no_training_or_publication_admission",publisherBytesAuthenticated:false,externalActionExecuted:false};
 return {...body,snapshotDigest:await hash(body)};
}

export async function verifyOwnedPortfolioSnapshot(raw){
 need(exact(raw,"schema,plan,technical,releases,corpus,coverage,sourceRights,publisherBytesAuthenticated,externalActionExecuted,snapshotDigest")&&hex(raw.snapshotDigest));
 const checked=await composeOwnedPortfolioSnapshot(raw.plan,raw.technical,raw.releases);
 need(canonicalJson(checked)===canonicalJson(raw));
 return checked;
}

/** Read an explicitly pinned regular local file, not a path supplied by a tool call. */
export async function readOwnedPortfolioSnapshot(path,pin){
 need(text(path,4096)&&hex(pin));
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 let raw;
 try{
  const s=fstatSync(fd);
  need(s.isFile()&&s.size>=1&&s.size<=16*1024*1024);
  const bytes=Buffer.alloc(s.size+1);let n=0,r;
  while(n<bytes.length&&(r=readSync(fd,bytes,n,bytes.length-n,null))>0)n+=r;
  need(n===s.size&&createHash("sha256").update(bytes.subarray(0,n)).digest("hex")===pin);
  raw=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,n)));
 }finally{closeSync(fd);}
 return verifyOwnedPortfolioSnapshot(raw);
}

/** One bounded cycle; sequential across sources because they share GitHub origins.
 * Failure throws; caller cannot receive a partial valid snapshot. No implicit retry. */
export async function acquireOwnedPortfolioSnapshot(plan,{request=fetch,sleep}={}){
 plan=planOf(plan);
 let technical=[];
 for(const t of plan.technical)technical.push(await acquireTechnicalCrawl(t.sourceId,t.limit,{request,...(sleep?{sleep}:{})}));
 const releases=plan.releases.length?await acquirePublicReleaseCorpus(plan.releases,{request}):null;
 return composeOwnedPortfolioSnapshot(plan,technical,releases);
}

function rulesOf(rules){
 need(Array.isArray(rules)&&rules.length>=1&&rules.length<=16&&rules.every(r=>exact(r,"id,query")&&typeof r.id==="string"&&/^[a-z0-9][a-z0-9_-]{0,47}$/.test(r.id)&&text(r.query,512)));
 need(new Set(rules.map(r=>r.id)).size===rules.length);
 return rules.map(r=>({...r})).sort((a,b)=>cmp(a.id,b.id));
}
/** Review candidates from changed/new excerpts only. No causal, chronological,
 * source-authenticity or relevance claim; no event delivery or external action. */
export async function projectOwnedRadar(before,after,rules){
 rules=rulesOf(rules);
 const [a,b]=await Promise.all([verifyOwnedPortfolioSnapshot(before),verifyOwnedPortfolioSnapshot(after)]);
 need(canonicalJson(a.plan)===canonicalJson(b.plan));
 const delta=await compareOwnedPublicCorpora(a.corpus,b.corpus);
 const changed=new Map(delta.rows.filter(r=>r.status==="capture_changed"||r.status==="only_after_snapshot").map(r=>[r.url,r]));
 const docs=b.corpus.sources.filter(s=>changed.has(s.url)).map(s=>({id:s.url,text:s.title+" "+s.excerpt}));
 const byUrl=new Map(b.corpus.sources.map(s=>[s.url,s]));
 const rawChanges=[];
 for(const [i,t] of b.technical.entries()){
  const p=a.technical[i];need(p.branch===t.branch&&p.repo===t.repo);
  const old=new Map(p.captures.map(c=>[c.path,c]));
  for(const c of t.captures){
   const prev=old.get(c.path);
   if(prev&&prev.rawByteSha256!==c.rawByteSha256)rawChanges.push({sourceId:t.sourceId,path:c.path,beforeRawSha256:prev.rawByteSha256,afterRawSha256:c.rawByteSha256,excerptChanged:prev.excerptSha256!==c.excerptSha256});
  }
 }
 const reports=[];
 for(const rule of rules){
  const ranked=lexicalRank(rule.query,docs);
  const matches=[];
  for(const url of ranked.slice(0,5)){
   const source=byUrl.get(url),change=changed.get(url);
   const body={schema:"butler.owned-radar-candidate/v1",rule,sourceUrl:url,sourceCaptureDigest:source.captureDigest,observedDifference:change.status,beforeCaptureDigest:change.beforeDigest,afterCaptureDigest:change.afterDigest,
    authority:"lexical_review_candidate_only"};
   matches.push({...body,eventId:await hash(body)});
  }
  reports.push({rule,matchedCount:ranked.length,selectionTruncated:ranked.length>5,matches});
 }
 const body={schema:"butler.owned-radar-report/v1",beforeSnapshot:a.snapshotDigest,afterSnapshot:b.snapshotDigest,plan:a.plan,delta,rawChanges,reports,
  authority:"advisory_observed_snapshot_difference_only",chronologyVerified:false,realWorldChangeEstablished:false,externalActionExecuted:false,providerCalls:0,networkCalls:0};
 return {...body,reportDigest:await hash(body)};
}

// Same scope/rule admission for the existing external scheduler's one-shot monitor adapter.
export {planOf as normalizeOwnedPortfolioPlan,rulesOf as normalizeOwnedRadarRules};
