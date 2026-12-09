const tokens = (s: string) => (s.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{2,}/gu) ?? []);

export function bm25(query: string, docs: Array<{ id: string; text: string }>, k1 = 1.2, b = 0.75): Map<string, number> {
  const q = new Set(tokens(query));
  if (!q.size) return new Map();
  const df = new Map<string, number>();
  let total = 0;
  // Retain only query-term counts; each document is scanned once.
  const stats = docs.map(d => {
    const t = tokens(d.text);
    total += t.length;
    const counts = new Map<string, number>();
    for (const w of t) if (q.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const w of counts.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    return { length: t.length, counts };
  });
  const avg = total / Math.max(1, docs.length);
  const idfs = new Map([...df].map(([w, n]) => [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]));
  const scores = new Map<string, number>();
  docs.forEach((d, i) => {
    const t = stats[i]!;
    let s = 0;
    for (const w of q) {
      const f = t.counts.get(w) ?? 0;
      if (!f) continue;
      const idf = idfs.get(w)!;
      s += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * t.length) / avg));
    }
    if (s > 0) scores.set(d.id, s);
  });
  return scores;
}


/** Stable rank fusion; a repeated identifier cannot accumulate votes in one lane. */
export function reciprocalRankFusion(lanes: readonly (readonly string[])[], k = 60): Array<[string, number]> {
  if (!Number.isFinite(k) || k <= 0) throw new Error("positive finite RRF constant required");
  const scores = new Map<string, number>();
  for (const lane of lanes) {
    const seen = new Set<string>();
    for (const id of lane) {
      if (seen.has(id)) continue;
      seen.add(id);
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + seen.size));
    }
  }
  return [...scores].sort((a,b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

export function lexicalRank(query: string, docs: Array<{id:string;text:string}>): string[] {
  return [...bm25(query,docs)].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0)).map(([id])=>id);
}

/** Portfolio lookup remains lexical and advisory: preserve exact candidate IDs,
 * prioritize explicit repo/capability identity and distinct matched evidence
 * over coincidental repeated generic terms. No semantic or current-state claim. */
type PortfolioFields = {repoAliases:string[];projectAliases:string[];declared:string[];metadata:string;evidence:string};
type PortfolioDoc = {id:string;text:string;portfolioFields?:PortfolioFields};
export function portfolioEvidenceRank(query:string,docs:PortfolioDoc[]):string[] {
  const baseline=lexicalRank(query,docs);
  if (!docs.length || !docs.every(d=>d.portfolioFields)) return baseline;
  const q=[...new Set(tokens(query))].sort();
  if (!q.length) return baseline;
  const literal=(s:string)=>s.trim().toLowerCase().normalize("NFKC");
  const phrase=(s:string)=>tokens(s).join(" ");
  const qLiteral=literal(query),qPhrase=phrase(query), stats=docs.map(d=>{
    const f=d.portfolioFields!;
    const evidence=new Set(tokens(f.evidence)),combined=new Set([...tokens(f.metadata),...evidence]);
    const identity=f.repoAliases.some(a=>literal(a)===qLiteral)?3:f.declared.some(a=>phrase(a)===qPhrase)?2:f.projectAliases.some(a=>literal(a)===qLiteral)?1:0;
    return {id:d.id,identity,evidence,combined};
  });
  const weights=new Map(q.map(t=>[t,1+Math.log((docs.length+1)/(1+stats.filter(s=>s.combined.has(t)).length))]));
  const index=new Map(baseline.map((id,i)=>[id,i]));
  // Coverage counts distinct query terms once, preventing repeated paths or
  // identifiers from creating artificial confidence. Baseline decides ties.
  const rankable=stats.filter(s=>index.has(s.id)).map(s=>({id:s.id,identity:s.identity,
    coverage:q.reduce((v,t)=>v+(s.combined.has(t)?weights.get(t)!:0),0),
    sourceCoverage:q.reduce((v,t)=>v+(s.evidence.has(t)?weights.get(t)!:0),0)}));
  return rankable.sort((a,b)=>b.identity-a.identity||b.coverage-a.coverage||b.sourceCoverage-a.sourceCoverage||index.get(a.id)!-index.get(b.id)!).map(s=>s.id);
}

// Explicit opt-in preserves the original custom ranking callback input shape.
Object.defineProperty(portfolioEvidenceRank,"portfolioFields",{value:true});

// Experimental, explicitly Finnish, single-token lexical fallback. Exact
// matches retain their original BM25 ordering; this is candidate discovery,
// not semantic entailment, answer acceptance or a full morphological analyzer.
const finnishNominalSuffixes = new Set(["ssa","ssä","sta","stä","lla","llä","lta","ltä","lle","ksi","na","nä","tta","ttä","issa","issä","ista","istä","illa","illä","ilta","iltä","ille","iksi","ina","inä"]);
export function finnishNominalRank(query:string,docs:Array<{id:string;text:string}>,locale:string):string[]{
 const exact=lexicalRank(query,docs);
 if(exact.length||locale!=="fi")return exact;
 const words=tokens(query);
 if(words.length!==1||words[0]!.length<5||!/^[a-zåäö]+$/u.test(words[0]!))return exact;
 const stem=words[0]!;
 const matches=new Set<string>();
 for(const doc of docs){
  if(tokens(doc.text).some(w=>w.startsWith(stem)&&finnishNominalSuffixes.has(w.slice(stem.length))))matches.add(doc.id);
 }
 return [...matches].sort((a,b)=>a<b?-1:a>b?1:0);
}

// Bounded technical-document navigation challenger. Exact BM25 ordering is
// preserved as a prefix; identifier aliases add recall, not evidence authority.
export type TechnicalDocumentDiscovery = {
 rankedIds:string[]; lexicalIds:string[]; fallbackIds:string[];
 method:"none"|"exact-lexical"|"identifier-alias"|"exact-plus-alias"|"finnish-nominal";
 discovery:{state:"candidate"|"ambiguous"|"unknown";candidateId:string|null;reason:string};
 semanticSupportEstablished:false;
};
const identifierWords=(s:string):string[]=>s
 .replace(/([A-Z]+)([A-Z][a-z])/g,"$1 $2")
 .replace(/([a-z0-9])([A-Z])/g,"$1 $2")
 .split(/[._-]+|\s+/g).filter(Boolean).map(x=>x.toLowerCase());
const techWord=/^[A-Za-z][A-Za-z0-9]*(?:[._-][A-Za-z0-9]+)*$/;
const techParts=(s:string):string[]=>{
 const p=identifierWords(s);
 return p.length>=2&&p.length<=6&&p.every(x=>/^[a-z0-9]+$/.test(x))&&p.join("").length>=4?p:[];
};
const stable=(a:string,b:string)=>a<b?-1:a>b?1:0;
export function technicalDocumentRank(query:string,docs:Array<{id:string;text:string}>,locale:"en"|"fi"="en"):TechnicalDocumentDiscovery{
 if(typeof query!=="string"||query.length>512||!Array.isArray(docs)||docs.length>1000||!["en","fi"].includes(locale))
  throw Error("invalid bounded technical discovery input");
 const ids=new Set<string>();let total=0;
 for(const d of docs){
  if(!d||typeof d.id!=="string"||!d.id.trim()||d.id.length>128||ids.has(d.id)||typeof d.text!=="string"||d.text.length>131072)
   throw Error("invalid technical candidate");
  ids.add(d.id);total+=d.text.length;
  if(total>4*1024*1024)throw Error("technical discovery text budget exceeded");
 }
 const lexicalIds=lexicalRank(query,docs),lexicalSet=new Set(lexicalIds);
 const raw=query.trim().normalize("NFKC"),queryTerms=tokens(raw);
 const explicitIdentifier=techWord.test(raw)?techParts(raw):[];
 const plainParts=raw.split(/\s+/).map(x=>x.toLowerCase());
 const queryAlias=explicitIdentifier.length?explicitIdentifier:
  plainParts.length>=2&&plainParts.length<=6&&plainParts.every(x=>/^[a-z0-9]+$/.test(x))&&plainParts.join("").length>=4?plainParts:[];
 const key=queryAlias.join(" "),exact:string[]=[],alias:string[]=[],literal:string[]=[];
 for(const d of docs){
  const text=d.text.normalize("NFKC"),whole=tokens(text);
  const phrase=(p:string[])=>p.length>0&&(" "+whole.join(" ")+" ").includes(" "+p.join(" ")+" ");
  const words=text.match(/[A-Za-z][A-Za-z0-9]*(?:[._-][A-Za-z0-9]+)*/g)??[];
  if(explicitIdentifier.length&&words.some(w=>w.toLowerCase()===raw.toLowerCase()))exact.push(d.id);
  if(queryTerms.length&&phrase(queryTerms))literal.push(d.id);
  if(queryAlias.length&&(
    (explicitIdentifier.length>0&&phrase(queryAlias))||
    words.some(w=>{const p=techParts(w);return p.length>0&&p.join(" ")===key;})
  ))alias.push(d.id);
 }
 // Exact identifier witnesses outrank alias ambiguity only for an explicit
 // identifier query. Search results always retain the unchanged BM25 prefix.
 let strongest=explicitIdentifier.length&&exact.length?[...new Set(exact)]:[...new Set([...literal,...alias])];
 let fallbackIds=[...new Set([...exact,...alias])].filter(id=>!lexicalSet.has(id)).sort(stable);
 let method:TechnicalDocumentDiscovery["method"]=lexicalIds.length?(fallbackIds.length?"exact-plus-alias":"exact-lexical"):
  fallbackIds.length?"identifier-alias":"none";
 if(!lexicalIds.length&&!fallbackIds.length&&locale==="fi"){
  fallbackIds=finnishNominalRank(query,docs,"fi");
  if(fallbackIds.length){method="finnish-nominal";strongest=fallbackIds.slice();}
 }
 strongest.sort(stable);
 const discovery:TechnicalDocumentDiscovery["discovery"]=strongest.length===1?
  {state:"candidate",candidateId:strongest[0]!,reason:explicitIdentifier.length&&exact.length?"unique_exact_identifier":method==="finnish-nominal"?"unique_nominal_discovery":"unique_literal_or_identifier_alias"}:
  strongest.length>1?{state:"ambiguous",candidateId:null,reason:"multiple_literal_or_identifier_candidates"}:
  {state:"unknown",candidateId:null,reason:"no_complete_literal_or_identifier"};
 return {rankedIds:[...lexicalIds,...fallbackIds],lexicalIds,fallbackIds,method,discovery,semanticSupportEstablished:false};
}


/** Explicit opt-in discovery hints for bounded same-language nominal queries.
 * Preserve the complete technical rank and its decision. Only regular
 * suffixes on distinct terms with distinct document-token witnesses are
 * considered; no stem alternation, translation, semantics or acceptance. */
export function finnishMultiwordNominalRank(
 query:string,docs:Array<{id:string;text:string}>,locale:"en"|"fi"="fi"
):TechnicalDocumentDiscovery & {nominalMultiword:{
 supplementalIds:string[]; evidenceEstablished:false; defaultActivated:false
}}{
 const incumbent=technicalDocumentRank(query,docs,locale);
 const supplementalIds:string[]=[];
 const result=()=>({...incumbent,rankedIds:[...incumbent.rankedIds,...supplementalIds],
  nominalMultiword:{supplementalIds,evidenceEstablished:false as const,defaultActivated:false as const}});
 if(locale!=="fi")return result();
 const terms=query.trim().normalize("NFKC").toLowerCase().split(/\s+/);
 if(terms.length<2||terms.length>4||new Set(terms).size!==terms.length||
  terms.some(t=>t.length<5||!/^[a-zåäö]+$/u.test(t)))return result();
 const incumbentIds=new Set(incumbent.rankedIds);
 for(const doc of docs){
  if(incumbentIds.has(doc.id))continue;
  const words=new Set(tokens(doc.text));
  // Enumerate only literal and declared regular-suffix forms, not prefixes.
  const choices=terms.map(t=>[t,...[...finnishNominalSuffixes].map(s=>t+s)].filter(w=>words.has(w)));
  if(choices.some(c=>!c.length))continue;
  const assigned=new Map<string,number>();
  const match=(i:number,seen:Set<string>):boolean=>{
   for(const w of choices[i]!){
    if(seen.has(w))continue;
    seen.add(w);
    const old=assigned.get(w);
    if(old===undefined||match(old,seen)){assigned.set(w,i);return true;}
   }
   return false;
  };
  if(terms.every((_,i)=>match(i,new Set())))supplementalIds.push(doc.id);
 }
 supplementalIds.sort(stable);
 return result();
}
