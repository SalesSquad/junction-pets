/** Shared owner-private research DB: immutable bounded crawl generations and CAS promotion. */
import {privateDatabase} from "../memory/privateResearchDatabase.mjs";
import {verifyTechnicalCrawl,technicalSourceIDs} from "./ownedTechnicalCrawler.mjs";
import {compareOwnedPublicCorpora} from "./ownedPublicCorpus.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const need=ok=>{if(!ok)throw Error("invalid, stale or corrupt owned crawl generation");};
function scope(sourceId,limit){need(technicalSourceIDs().includes(sourceId)&&Number.isSafeInteger(limit)&&limit>=1&&limit<=32);return sourceId+":"+limit;}
const MAX_GENERATIONS=30;
async function deltaBetween(prior,next){
 need(prior.sourceId===next.sourceId&&prior.requestedLimit===next.requestedLimit&&prior.branch===next.branch);
 const excerpts=await compareOwnedPublicCorpora(prior.corpus,next.corpus);
 const a=new Map(prior.captures.map(x=>[x.path,x])),b=new Map(next.captures.map(x=>[x.path,x]));
 const observations=[...new Set([...a.keys(),...b.keys()])].sort().map(path=>{
  const x=a.get(path),y=b.get(path);
  return {path,status:!x?"only_after_observation":!y?"only_before_observation":x.rawByteSha256===y.rawByteSha256?"raw_bytes_unchanged":"raw_bytes_changed",
    beforeRawSha256:x?.rawByteSha256??null,afterRawSha256:y?.rawByteSha256??null};
 });
 const body={schema:"butler.owned-crawl-observation-delta/v1",sourceId:next.sourceId,requestedLimit:next.requestedLimit,
  beforeBundle:prior.bundleDigest,afterBundle:next.bundleDigest,beforeRevision:prior.revision,afterRevision:next.revision,
  authority:"advisory_observed_snapshot_difference_only",realWorldChangeEstablished:false,externalActionExecuted:false,excerpts,observations};
 return {...body,deltaDigest:await sha256Hex(canonicalJson(body))};
}
export function createOwnedCrawlStore(path){
 const db=privateDatabase(path);
 db.exec("CREATE TABLE IF NOT EXISTS owned_crawl_generations(scope TEXT NOT NULL, seq INTEGER NOT NULL, bundle_digest TEXT NOT NULL, parent_digest TEXT, bundle TEXT NOT NULL, delta TEXT, PRIMARY KEY(scope,seq), UNIQUE(scope,bundle_digest));");
 let busy=false;
 function enter(){need(!busy);busy=true;}
 function leave(){busy=false;}
 const latest=db.prepare("SELECT * FROM owned_crawl_generations WHERE scope=? ORDER BY seq DESC LIMIT 1");
 const previous=db.prepare("SELECT * FROM owned_crawl_generations WHERE scope=? AND seq=?");
 const insert=db.prepare("INSERT INTO owned_crawl_generations(scope,seq,bundle_digest,parent_digest,bundle,delta) VALUES(?,?,?,?,?,?)");
 async function checked(row,key){
  need(row&&row.scope===key&&Number.isSafeInteger(row.seq)&&row.seq>=1&&row.seq<=MAX_GENERATIONS&&hex(row.bundle_digest));
  const bundle=await verifyTechnicalCrawl(JSON.parse(row.bundle));
  need(bundle.bundleDigest===row.bundle_digest&&scope(bundle.sourceId,bundle.requestedLimit)===key);
  if(row.seq===1)need(row.parent_digest===null&&row.delta===null);
  else{
   need(hex(row.parent_digest)&&typeof row.delta==="string");
   const p=previous.get(key,row.seq-1);need(p&&p.bundle_digest===row.parent_digest);
   const prior=await verifyTechnicalCrawl(JSON.parse(p.bundle));need(prior.bundleDigest===p.bundle_digest&&scope(prior.sourceId,prior.requestedLimit)===key);
   const delta=await deltaBetween(prior,bundle);need(canonicalJson(delta)===row.delta);
  }
  return bundle;
 }
 function statusProjection(row,bundle){
  return row?{state:"retained",sourceId:bundle.sourceId,requestedLimit:bundle.requestedLimit,sequence:row.seq,head:row.bundle_digest,
    prior:row.parent_digest,revision:bundle.revision,corpusDigest:bundle.corpus.corpusDigest,sourceCount:bundle.corpus.sources.length,
    delta:row.delta?JSON.parse(row.delta):null,externalActionExecuted:false}:null;
 }
 async function status(sourceId,limit){
  const key=scope(sourceId,limit);enter();
  try{const row=latest.get(key);return row?statusProjection(row,await checked(row,key)):{state:"empty",sourceId,requestedLimit:limit,sequence:0,head:null,externalActionExecuted:false};}
  finally{leave();}
 }
 async function retain(bundle,expectedHead){
  need(expectedHead===null||hex(expectedHead));bundle=await verifyTechnicalCrawl(bundle);
  const key=scope(bundle.sourceId,bundle.requestedLimit);enter();
  let active=false;
  try{
   db.exec("BEGIN IMMEDIATE");active=true;
   const row=latest.get(key),prior=row?await checked(row,key):null;
   if(row?.bundle_digest===bundle.bundleDigest&&(expectedHead===row.bundle_digest||expectedHead===row.parent_digest)){
    db.exec("COMMIT");active=false;return {...statusProjection(row,prior),disposition:"already_retained"};
   }
   need((row?.bundle_digest??null)===expectedHead&&(!row||row.seq<MAX_GENERATIONS));
   const seq=(row?.seq??0)+1,delta=prior?await deltaBetween(prior,bundle):null;
   insert.run(key,seq,bundle.bundleDigest,row?.bundle_digest??null,canonicalJson(bundle),delta?canonicalJson(delta):null);
   const promoted=latest.get(key),verified=await checked(promoted,key);need(verified.bundleDigest===bundle.bundleDigest);
   db.exec("COMMIT");active=false;return {...statusProjection(promoted,verified),disposition:"retained"};
  }finally{if(active)db.exec("ROLLBACK");leave();}
 }
 async function exportCorpus(sourceId,limit,expectedHead){
  need(hex(expectedHead));const key=scope(sourceId,limit);enter();
  try{const row=latest.get(key);need(row?.bundle_digest===expectedHead);const bundle=await checked(row,key);return bundle.corpus;}
  finally{leave();}
 }
 return Object.freeze({status,retain,exportCorpus,close:()=>{need(!busy);db.close();}});
}
