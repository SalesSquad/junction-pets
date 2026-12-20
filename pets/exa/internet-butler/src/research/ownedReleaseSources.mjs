/** Bounded first public acquisition lane: literal technical release metadata from fixed publisher API routes.
 * No general URL fetch, personal records, credentials, link following, or automatic fallback. */
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {makeOwnedPublicCorpus} from "./ownedPublicCorpus.mjs";
const repos=Object.freeze(["rust-lang/rust","rust-lang/cargo","tokio-rs/tokio"]);
export const releaseSourceIDs=()=>repos.slice();
const limitBytes=2*1024*1024;
const need=ok=>{if(!ok)throw Error("unavailable or invalid public release acquisition");};
const text=(x,max)=>typeof x==="string"&&x.isWellFormed()&&x.trim().length>0&&x.length<=max;
async function boundedJSON(response){
 need(response.status===200&&response.headers.get("content-type")?.toLowerCase().includes("application/json")&&response.body);
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;need(total<=limitBytes);chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}
export async function acquirePublicReleaseCorpus(ids,{request=fetch}={}){
 need(Array.isArray(ids)&&ids.length>=1&&ids.length<=3&&new Set(ids).size===ids.length&&ids.every(id=>repos.includes(id)));
 const rows=[];
 for(const id of [...ids].sort()){
  const endpoint="https://api.github.com/repos/"+id+"/releases?per_page=5";
  const response=await request(endpoint,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"accept":"application/vnd.github+json","user-agent":"ButlerSovereignResearch/1.0","x-github-api-version":"2022-11-28"}});
  const releases=await boundedJSON(response);
  need(Array.isArray(releases)&&releases.length<=5);
  const startCount=rows.length;
  for(const item of releases){
   need(item&&typeof item==="object"&&!Array.isArray(item)&&typeof item.draft==="boolean"&&typeof item.prerelease==="boolean");
   // Preserve only public, non-draft, released version metadata. No release notes,
   // author/profile, commits, contact data, or asset download URLs are retained.
   if(item.draft||item.prerelease)continue;
   need(text(item.tag_name,128)&&text(item.html_url,2048)&&text(item.published_at,64));
   const url=new URL(item.html_url),prefix="/"+id+"/releases/tag/";
   need(url.protocol==="https:"&&url.hostname==="github.com"&&!url.port&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.startsWith(prefix)&&url.pathname.length>prefix.length);
   const tag=decodeURIComponent(url.pathname.slice(prefix.length));need(tag===item.tag_name);
   const date=new Date(item.published_at);
   need(Number.isFinite(date.getTime())&&date.toISOString().startsWith(item.published_at.slice(0,10)));
   const excerpt=text(item.name,2048)?item.name:item.tag_name;
   const body={schema:"butler.public-source-excerpt/v1",scope:"public",url:url.href,title:id+" "+item.tag_name,excerpt,publishedDate:date.toISOString().slice(0,10)};
   rows.push({...body,captureDigest:await sha256Hex(canonicalJson(body))});
  }
  need(rows.length>startCount); // never silently omit a selected source
 }
 // Atomic output: if any source read fails, throw, never replace a good snapshot
 // with a partially fetched or empty generation.
 return makeOwnedPublicCorpus(rows);
}
