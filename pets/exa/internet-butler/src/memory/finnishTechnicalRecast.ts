/** Opt-in Finnish technical query recasting research candidate.
 *
 * Adds advisory recall after the exact existing rank. Does not modify the
 * original candidate/ambiguous/unknown decision or accept any evidence.
 * The fixed general glossary is not a model, translator or product catalog.
 */
import { lexicalRank, technicalDocumentRank, type TechnicalDocumentDiscovery } from "./ranking.ts";

type Doc = { id: string; text: string };
type Concept = readonly [string, readonly string[]];

// General technical vocabulary frozen before the source-family evaluation.
// Multiple Finnish forms can map to the same semantic search hint; they are
// not counted as independent evidence.
const glossary: readonly Concept[] = [
 ["tiedosto",["file"]],
 ["hakemisto",["directory"]],
 ["polku",["path"]],
 ["pääte",["suffix","extension"]],
 ["taulukko",["table","array"]],
 ["sarake",["column"]],
 ["rivi",["row"]],
 ["otsikko",["header","title"]],
 ["erotin",["delimiter","separator"]],
 ["merkkijono",["string"]],
 ["merkki",["character"]],
 ["kokonaisluku",["integer"]],
 ["desimaali",["decimal"]],
 ["pyöristys",["rounding"]],
 ["tarkkuus",["precision"]],
 ["keskiarvo",["mean","average"]],
 ["mediaani",["median"]],
 ["hajonta",["deviation"]],
 ["varianssi",["variance"]],
 ["järjestys",["order"]],
 ["lajittelu",["sorting","sort"]],
 ["aikaleima",["timestamp"]],
 ["päivämäärä",["date"]],
 ["aikavyöhyke",["timezone"]],
 ["matriisi",["matrix"]],
 ["alkio",["element"]],
 ["pituus",["length"]],
 ["muoto",["format","shape"]],
] as const;

const known=new Map(glossary);
const suffixes=["issakin","issäkin","istakin","istäkin","istaan","istään","issa","issä","ista","istä",
 "ihin","ille","ilta","illä","illa","iksi","iden","jen","ien","ssa","ssä","sta","stä",
 "lla","llä","lta","ltä","lle","ksi","tta","ttä","aan","ään","iin","na","nä","en","ja","jä","ta","tä","n","t","a","ä"];
const words=(s:string)=>(s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)??[]);
const fiWord=/^[a-zåäö]{4,40}$/u;
const concept=(word:string):string|null=>{
 if(!fiWord.test(word))return null;
 if(known.has(word))return word;
 for(const suffix of suffixes){
  if(word.endsWith(suffix)){
   const stem=word.slice(0,-suffix.length);
   if(known.has(stem))return stem;
  }
 }
 return null;
};
const unique=<T>(v:readonly T[]):T[]=>[...new Set(v)];

export type FinnishTechnicalRecast = TechnicalDocumentDiscovery & {
 recast:{
  state:"not_applicable"|"insufficient_concepts"|"no_additional_candidate"|"supplemental_candidates";
  concepts:string[];
  recastTerms:string[];
  supplementalIds:string[];
  requiredConceptCoverage:"all";
  defaultActivated:false;
  evidenceEstablished:false;
 };
};

export function finnishTechnicalRecast(query:string,docs:Doc[],locale:"en"|"fi"="fi"):FinnishTechnicalRecast{
 const baseline=technicalDocumentRank(query,docs,locale);
 const concepts=locale==="fi"?unique(words(query).map(concept).filter((v):v is string=>v!==null)).sort():[];
 const termGroups=concepts.map(c=>known.get(c)!);
 const recastTerms=unique(termGroups.flat());
 const selected=new Set(baseline.rankedIds);
 let supplementalIds:string[]=[];
 let state:FinnishTechnicalRecast["recast"]["state"]=locale!=="fi"?"not_applicable":"insufficient_concepts";
 if(locale==="fi"&&concepts.length>=2&&concepts.length<=8){
  const eligible=docs.filter(d=>{
   if(selected.has(d.id))return false;
   const source=new Set(words(d.text));
   // All distinct concepts must have a literal token witness in this source.
   // This is lexical coverage, not phrase, scope, factual or semantic support.
   return termGroups.every(group=>group.some(term=>source.has(term)));
  });
  supplementalIds=lexicalRank(recastTerms.join(" "),eligible);
  state=supplementalIds.length?"supplemental_candidates":"no_additional_candidate";
 }
 return {...baseline,rankedIds:[...baseline.rankedIds,...supplementalIds],
   recast:{state,concepts,recastTerms,supplementalIds,requiredConceptCoverage:"all",
    defaultActivated:false,evidenceEstablished:false}};
}
