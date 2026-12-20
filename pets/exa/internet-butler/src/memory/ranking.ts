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
type PortfolioFields = {repoAliases:string[];projectAliases:string[];declared:string[];metadata:string;evidence:string;capabilities?:Array<{id:string;text:string}>};
type PortfolioDoc = {id:string;text:string;portfolioFields?:PortfolioFields};
/** Capability-level scoring for one query over the whole corpus.
 * Repo-granular coverage cannot separate the ~175 capabilities that share
 * one mega-repo record: query terms scattered across many capabilities of
 * a small repo tie with the same terms concentrated in the single right
 * capability of the mega-repo. This lane scores each capability on its
 * own fields — identifier tokens first (capability names are curated),
 * then its own declared text — plus a BM25 score over the capability
 * corpus. Advisory ordering only; it never adds or removes candidates. */
type CapabilityScore = {capabilityId:string;idCoverage:number;textCoverage:number;bm25:number};
function capabilityScores(query:string,docs:PortfolioDoc[],weights:Map<string,number>):Map<string,CapabilityScore[]> {
  const q=[...new Set(tokens(query))];
  const flat:Array<{id:string;text:string}>=[];
  for (const d of docs) (d.portfolioFields?.capabilities??[]).forEach((c,ci)=>flat.push({id:d.id+"\0"+ci,text:c.id+" "+c.text}));
  const bm=bm25(query,flat);
  const out=new Map<string,CapabilityScore[]>();
  for (const d of docs) {
    out.set(d.id,(d.portfolioFields?.capabilities??[]).map((c,ci)=>{
      const idTokens=new Set(tokens(c.id)),allTokens=new Set([...idTokens,...tokens(c.text)]);
      return {capabilityId:c.id,
        idCoverage:q.reduce((v,t)=>v+(idTokens.has(t)?weights.get(t)!:0),0),
        textCoverage:q.reduce((v,t)=>v+(allTokens.has(t)?weights.get(t)!:0),0),
        bm25:bm.get(d.id+"\0"+ci)??0};
    }));
  }
  return out;
}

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
  const capStats=capabilityScores(query,docs,weights);
  // Coverage counts distinct query terms once, preventing repeated paths or
  // identifiers from creating artificial confidence. Baseline decides ties.
  // Capability concentration (best single capability per doc) ranks ahead of
  // doc-level coverage: the right capability inside a mega-repo must beat
  // coincidental term spread across another repo's whole record.
  const rankable=stats.filter(s=>index.has(s.id)).map(s=>{
    const caps=capStats.get(s.id)??[];
    return {id:s.id,identity:s.identity,
    capId:Math.max(0,...caps.map(c=>c.idCoverage)),
    capText:Math.max(0,...caps.map(c=>c.textCoverage)),
    capBm25:Math.max(0,...caps.map(c=>c.bm25)),
    coverage:q.reduce((v,t)=>v+(s.combined.has(t)?weights.get(t)!:0),0),
    sourceCoverage:q.reduce((v,t)=>v+(s.evidence.has(t)?weights.get(t)!:0),0)};});
  return rankable.sort((a,b)=>b.identity-a.identity||b.capId-a.capId||b.capText-a.capText||b.capBm25-a.capBm25||b.coverage-a.coverage||b.sourceCoverage-a.sourceCoverage||index.get(a.id)!-index.get(b.id)!).map(s=>s.id);
}

// Explicit opt-in preserves the original custom ranking callback input shape.
Object.defineProperty(portfolioEvidenceRank,"portfolioFields",{value:true});
/**
 * Curated Finnish-to-English portfolio terminology for the zero-hit
 * fallback lane only. Butler's corpus is declared in English while
 * Finnish-speaking agents query with Finnish compounds
 * (raporttirekisteri, laskentaväylä) that no tokenizer or inflection
 * rule can bridge. Keys are single corpus tokens; values are corpus
 * phrases. Extend only with measured zero-hit failures.
 */
const portfolioQuerySynonyms: Record<string, string> = {
  raporttirekisteri: "report registry",
  laskentaväylä: "compute lane",
  hoivareititin: "care router",
  hoiva: "care",
  inventaario: "inventory",
  aineisto: "dataset",
  aineistot: "dataset",
  datasetti: "dataset",
  kanava: "channel",
  istunto: "session",
  istunnot: "sessions",
  avain: "key",
  reititin: "router",
  puhe: "speech",
  koulutus: "training",
};

/** Split one out-of-vocabulary token into corpus tokens, or return null.
 *  Deterministic: fewest parts wins; ties prefer the longest first part.
 *  Parts are corpus tokens (length >= 2, the tokenizer minimum); at most
 *  4 parts, so "lipsync" -> ["lip", "sync"] but gibberish stays unsplit. */
function segmentCompound(token: string, vocab: ReadonlySet<string>): string[] | null {
  if (token.length < 4 || token.length > 32) return null;
  const memo = new Map<number, string[] | null>();
  const solve = (at: number): string[] | null => {
    if (at === token.length) return [];
    const hit = memo.get(at);
    if (hit !== undefined) return hit;
    let best: string[] | null = null;
    for (let end = token.length; end >= at + 2; end--) {
      const part = token.slice(at, end);
      if (!vocab.has(part)) continue;
      const rest = solve(end);
      if (rest === null) continue;
      const candidate = [part, ...rest];
      if (candidate.length > 4) continue;
      if (!best || candidate.length < best.length) best = candidate;
    }
    memo.set(at, best);
    return best;
  };
  const parts = solve(0);
  return parts && parts.length >= 2 ? parts : null;
}

/** Expand a query the exact ranker cannot answer: replace each
 *  out-of-vocabulary token by its curated synonym phrase or by its
 *  compound segmentation against the corpus vocabulary. Returns the
 *  original query unchanged when nothing expands. */
export function expandPortfolioQuery(query: string, docs: PortfolioDoc[]): string {
  const vocab = new Set<string>();
  for (const d of docs) for (const w of tokens(d.text)) vocab.add(w);
  let changed = false;
  const out: string[] = [];
  for (const t of tokens(query)) {
    if (vocab.has(t)) { out.push(t); continue; }
    const synonym = portfolioQuerySynonyms[t];
    if (synonym) { out.push(synonym); changed = true; continue; }
    const parts = segmentCompound(t, vocab);
    if (parts) { out.push(...parts); changed = true; continue; }
    out.push(t);
  }
  return changed ? out.join(" ") : query;
}

/**
 * Portfolio search ranker with a zero-hit fallback lane: the exact
 * evidence ranker runs first and its result is returned untouched
 * whenever it finds anything. Only a zero-hit query is retried once
 * with compound segmentation plus the curated FI->EN synonym map, so an
 * expanded hit is candidate discovery, never exact evidence (the same
 * contract as finnishNominalRank below).
 */
export function portfolioSearchRank(query: string, docs: PortfolioDoc[]): string[] {
  const exact = portfolioEvidenceRank(query, docs);
  if (exact.length || !docs.length) return exact;
  const expanded = expandPortfolioQuery(query, docs);
  return expanded === query ? exact : portfolioEvidenceRank(expanded, docs);
}
Object.defineProperty(portfolioSearchRank, "portfolioFields", { value: true });

function capabilityOrderFor(query: string, docs: PortfolioDoc[]): Map<string, string[]> {
  const q = [...new Set(tokens(query))];
  const combined = docs.map(d => { const f = d.portfolioFields!; return new Set([...tokens(f.metadata), ...tokens(f.evidence)]); });
  const weights = new Map(q.map(t => [t, 1 + Math.log((docs.length + 1) / (1 + combined.filter(s => s.has(t)).length))]));
  const scored = capabilityScores(query, docs, weights);
  const out = new Map<string, string[]>();
  for (const d of docs) {
    const rows = scored.get(d.id) ?? [];
    out.set(d.id, rows.map((r, i) => ({ ...r, i })).sort((a, b) => b.idCoverage - a.idCoverage || b.textCoverage - a.textCoverage || b.bm25 - a.bm25 || a.i - b.i).map(r => r.capabilityId));
  }
  return out;
}

/** Per-document capability ordering for hit presentation: the capability
 * whose own fields match the query best comes first, so the top of a
 * mega-repo hit names the right capability instead of whichever the
 * catalog happened to declare first. Mirrors portfolioSearchRank's
 * zero-hit fallback: an exact query with no hits is ordered by its
 * expanded form. Zero-score capabilities keep catalog order at the end. */
export function portfolioCapabilityOrder(query: string, docs: PortfolioDoc[]): Map<string, string[]> {
  if (!docs.length || !docs.every(d => d.portfolioFields)) return new Map();
  const order = capabilityOrderFor(query, docs);
  if (portfolioEvidenceRank(query, docs).length) return order;
  const expanded = expandPortfolioQuery(query, docs);
  return expanded === query ? order : capabilityOrderFor(expanded, docs);
}
Object.defineProperty(portfolioSearchRank, "capabilityOrder", { value: portfolioCapabilityOrder });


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
