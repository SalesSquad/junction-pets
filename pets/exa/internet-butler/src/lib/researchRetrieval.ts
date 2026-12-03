/** Search lanes are candidate generation only. No ranking result is an authority claim. */
import {canonicalJson,sha256Hex} from "./council.ts";
import {validPublicEvidence} from "./strictResearch.ts";
import {reciprocalRankFusion} from "../memory/ranking.ts";
import type {Evidence} from "./types.ts";
export interface RetrievalTrace {
 strategy:"dual"; lanes:2; rawCaptures:number; admittedCaptures:number;
 uniqueCaptures:number; selectedCaptures:number; repeatedCaptures:number;
 multiCaptureUrls:string[];
}
export async function mergeResearchLanes(lanes:Evidence[][]):Promise<{evidence:Evidence[];trace:RetrievalTrace}>{
 if(lanes.length!==2||lanes.some(l=>!Array.isArray(l)||l.length>5))throw Error("bounded two-lane results required");
 const byId=new Map<string,Evidence>(),versions=new Map<string,Set<string>>();
 const rankings:string[][]=[];let admitted=0;
 for(const lane of lanes){
  const rank:string[]=[];
  for(const e of validPublicEvidence(lane)){
   admitted++;
   const digest=await sha256Hex(canonicalJson({url:e.url,title:e.title,highlights:e.highlights,publishedDate:e.publishedDate}));
   const id="capture_"+digest;
   if(!byId.has(id))byId.set(id,{...e,id});
   rank.push(id);
   const v=versions.get(e.url)??new Set<string>();v.add(digest);versions.set(e.url,v);
  }
  rankings.push(rank);
 }
 const evidence=reciprocalRankFusion(rankings).slice(0,8).map(([id])=>byId.get(id)!);
 return {evidence,trace:{strategy:"dual",lanes:2,rawCaptures:lanes.reduce((n,x)=>n+x.length,0),admittedCaptures:admitted,uniqueCaptures:byId.size,selectedCaptures:evidence.length,repeatedCaptures:admitted-byId.size,multiCaptureUrls:[...versions].filter(([,v])=>v.size>1).map(([url])=>url).sort()}};
}
