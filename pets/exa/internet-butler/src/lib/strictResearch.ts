/** Safer, per-object judge path for agent-facing public research. Models provide advisory signals only. */
import { citationQuestions, evidenceQuestions, HANDLERS, THRESHOLDS, type JevAnswers, type JevQuestions } from "./judge.ts";
import { redact } from "./redact.ts";
import type { Claim, Evidence } from "./types.ts";
const p=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
const noul=(a: JevAnswers|null,k:string):number|undefined=>{
 const x=a?.[k];return x?.type==="noul"&&p(x.noul)?x.noul:undefined;
};
function choice(a:JevAnswers|null,k:string,keys:string[]):{choice:string;probability:number}|null{
 const x=a?.[k];
 if(x?.type!=="choice"||!keys.includes(x.choice)||!x.probabilities||
    Object.keys(x.probabilities).length!==keys.length||keys.some(k=>!Object.hasOwn(x.probabilities,k)||!p(x.probabilities[k])))return null;
 const values=keys.map(k=>x.probabilities[k]!);
 if(Math.abs(values.reduce((s,n)=>s+n,0)-1)>0.001)return null;
 const probability=x.probabilities[x.choice]!;
 if(probability!==Math.max(...values)||values.filter(n=>n===probability).length!==1)return null;
 return {choice:x.choice,probability};
}
export function validRouteAnswers(a:JevAnswers):boolean{
 return !!choice(a,"handler",Object.keys(HANDLERS))&&noul(a,"in_scope")!==undefined&&noul(a,"needs_fresh_web")!==undefined;
}
function publicUrl(s:string):boolean{
 try {
  const u=new URL(s);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname)&&
    !/^\d+(?:\.\d+){3}$/.test(u.hostname)&&!/\.(local|internal|localhost|test|invalid)$/i.test(u.hostname);
 }catch{return false;}
}
export function validPublicEvidence(rows:Evidence[]):Evidence[]{
 if(!Array.isArray(rows))return [];
 const counts=new Map<string,number>();
 for(const e of rows)counts.set(e?.id,(counts.get(e?.id)??0)+1);
 return rows.filter(e=>!!e&&typeof e.id==="string"&&e.id.length>0&&counts.get(e.id)===1&&typeof e.title==="string"&&typeof e.url==="string"&&publicUrl(e.url)&&Array.isArray(e.highlights)&&e.highlights.length>0&&e.highlights.every(h=>typeof h==="string"&&h.trim())&&e.highlights.join("\n").length<=16000&&e.provenance==="LIVE").slice(0,8);
}
type Ask=(state:object,questions:JevQuestions)=>Promise<JevAnswers|null>;
async function pool<T,R>(xs:T[],fn:(x:T)=>Promise<R>):Promise<R[]>{
 const out:R[]=new Array(xs.length);let next=0;
 await Promise.all(Array.from({length:Math.min(4,xs.length)},async()=>{while(next<xs.length){const i=next++;out[i]=await fn(xs[i]!);}}));
 return out;
}
export async function strictSourceJudgments(evidence:Evidence[],errand:string,knownFacts:string[],ask:Ask){
 const results=await pool(evidence,async e=>{
  let a:JevAnswers|null=null;
  try { a=await ask({errand,known_facts:knownFacts,results:[{url:e.url,title:e.title,domain:e.domain,published:e.publishedDate??null,text:e.highlights.join(" … ")}]},evidenceQuestions(1)); }catch{}
  const usable=noul(a,"r0_usable"),primary=noul(a,"r0_primary"),injection=noul(a,"r0_injection"),novel=noul(a,"r0_novel");
  if(usable===undefined||primary===undefined||injection===undefined||novel===undefined)return {dropped:{evidence:e,reason:"missing or invalid source judgment"}};
  const judged:Evidence={...e,judgment:{usable,primary,injection,novel,provenance:"LIVE"}};
  if(injection>=THRESHOLDS.no)return {dropped:{evidence:judged,reason:"injection not confidently excluded"}};
  if(usable<THRESHOLDS.usableKeep)return {dropped:{evidence:judged,reason:"insufficient usable evidence"}};
  return {kept:{...judged,rank:usable*(.6+.4*primary)+.15*novel}};
 });
 const kept=results.flatMap(r=>r.kept?[r.kept]:[]).sort((a,b)=>(b.rank??0)-(a.rank??0));
 const dropped=results.flatMap(r=>r.dropped?[r.dropped]:[]);
 return {kept,dropped};
}
export async function strictCitationJudgments(claims:Claim[],ask:Ask):Promise<Claim[]>{
 return pool(claims,async c=>{
   if(c.verdict==="fabricated")return {...c,needsReview:true};
   // Don't present a judgment on redacted content as a judgment of the original claim.
   if(redact(c.text).text!==c.text||redact(c.quote).text!==c.quote)return {...c,verdict:"unchecked",needsReview:true};
   let a:JevAnswers|null=null;
   try{a=await ask({claims:[{text:c.text,quote:c.quote}]},citationQuestions([c]));}catch{}
   const x=choice(a,"c0",["supports","contradicts","says_nothing"]);
   if(!x)return {...c,verdict:"unchecked",needsReview:true};
   const verdict=x.choice==="supports"?"supported":x.choice==="contradicts"?"contradicts":"says_nothing";
   return {...c,verdict,probability:x.probability,needsReview:!(verdict==="supported"&&x.probability>=THRESHOLDS.citationAccept)};
 });
}

/** A quote must exist in one exact captured highlight, not a normalized join of unrelated excerpts. */
export function bindStrictQuotes(claims:Claim[],evidence:Evidence[]):Claim[]{
 return claims.map(c=>{
   const e=evidence.find(x=>x.id===c.sourceId);
   if(c.verdict==="fabricated"||typeof c.quote!=="string"||c.quote.trim().length<8||
      !e?.highlights.some(h=>h.includes(c.quote)))return {...c,verdict:"fabricated",needsReview:true};
   return c;
 });
}
