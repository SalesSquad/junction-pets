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
