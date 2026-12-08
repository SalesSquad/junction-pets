/** Curated first-party source spans; question and translation labels authored by an agent,
 * literal answer spans bound to source. No provider/model calls or external corpus. */
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

export const revision="f6d265df6f047197dfe46474d1f5c703dd312493";
const sha=x=>createHash("sha256").update(x).digest("hex");
const root=fileURLToPath(new URL("../../../../../",import.meta.url));
const getGit=(...args)=>execFileSync("git",["-C",root,...args],{maxBuffer:8*1024*1024});
const f=(id,split,path,foil,...facts)=>({id,split,path,foil,facts});
const q=(span,answer,en,fi)=>({span,answer,en,fi});
export const sourceFamilies=[
 f("catalog","development","apps/catalog/README.md",
   "This is the event discovery surface.",
   q("The workspace name is `@chibi/junction-catalog`.","@chibi/junction-catalog","What is the catalogue workspace called?","Mikä on luettelon työtilan nimi?"),
   q("The stable atlas mapping follows package `artIndex`; rows have six equal cells.","six","How many equal cells does each atlas row contain?","Kuinka monta yhtä suurta solua atlasrivillä on?")),
 f("browser-catalog","development","apps/companion-browser-apps/README.md",
   "One pet may have more than one app; each has its own directory and entry point.",
   q("The output directory must not exist","not exist","What condition must the output directory meet before export?","Mikä ehto vientihakemiston on täytettävä ennen vientiä?"),
   q("Stoa's DXF parser and conservative evidence-bound question engine run inside\nthe browser and keep imported drawings in tab memory.","tab memory","Where does the browser Stoa retain imported drawings?","Missä Stoan selainversio säilyttää tuodut piirustukset?")),
 f("knowledge-shell","test","apps/knowledge-os/README.md",
   "It ships no private documents, owner operational URLs, counts, keys or runtime claims.",
   q("The public-safe shell lets the owner select a project/module and an **explicit immutable snapshot**","explicit immutable snapshot","What kind of snapshot must be selected in the Knowledge OS shell?","Millainen tilannekuva Knowledge OS:n käyttöliittymässä valitaan?"),
   q("copies **only `public/`** into the catalog's generated","public/","Which source directory does the catalogue producer copy?","Minkä lähdehakemiston luettelon muodostaja kopioi?")),
 f("evidence-kit","development","services/evidence-kit/README.md",
   "This package itself requires no dependency installation.",
   q("Executable consumers: DXF room area, CSV exact-decimal total, and corpus review.","CSV exact-decimal total","Which tabular-data calculation is an executable Evidence Kit consumer?","Mikä taulukkomuotoinen laskentatehtävä on Evidence Kitin suoritettava käyttökohde?"),
   q("`@salessquad/evidence-kit@0.1.0` is an internal package","0.1.0","Which version is named for the internal Evidence Kit package?","Mikä versio sisäiselle Evidence Kit -paketille on merkitty?")),
 f("experiment-registry","test","services/experiment-registry/README.md",
   "Run IDs are stable and immutable.",
   q("The repository retains only *redacted run metadata* and source/artifact hashes","redacted run metadata","What kind of run metadata is retained in the registry repository?","Millaista ajometatietoa rekisterin lähdekoodivarasto säilyttää?"),
   q("Re-ingesting the same\ncanonical JSON is idempotent","idempotent","How is re-ingestion of identical canonical JSON described?","Miten saman kanonisen JSON-aineiston uudelleentuontia kuvataan?")),
 f("synthetic-learning","development","services/lens-learning/README.md",
   "Goals and feedback can change the suggested amount of help.",
   q("Episodes, confirmed preferences, and user-attested learning outcomes stay\nseparate.","separate","How are episodes, preferences and learning outcomes related in this design?","Miten jaksot, mieltymykset ja oppimistulokset pidetään tässä toteutuksessa?"),
   q("The Junction implementation is a portable reference and developer simulation","portable reference and developer simulation","What kind of implementation is the Junction learning loop described as?","Millaiseksi Junctionin oppimissilmukan toteutus on kuvattu?")),
 f("green-edge","test","solutions/arduino-green-edge/README.md",
   "controls are native keyboard inputs with visible focus, labels and status text.",
   q("Replay state and last eight decision fingerprints live only in\nmemory","eight","How many recent decision fingerprints does the local replay retain?","Kuinka monta viimeisintä päätössormenjälkeä paikallinen toisto säilyttää?"),
   q("ES modules require HTTP; opening the HTML as a file is not supported.","HTTP","Which transport is required by the browser ES modules?","Mitä siirtoprotokollaa selaimen ES-moduulit edellyttävät?")),
 f("chronicle-witness","test","solutions/mariadb-wikipedia-time/README.md",
   "The bundled example is SYNTHETIC, not Wikipedia data.",
   q("5000-revision fixture limit","5000","What is the revision-count limit of the Chronicle fixture?","Mikä on Chronicle-testiaineiston revisioiden enimmäismäärä?"),
   q("database SYSTEM_TIME, which measures our later import/correction history.","later import/correction history","What does the database system time measure in the documented design?","Mitä tietokannan järjestelmäaika mittaa kuvatussa suunnitelmassa?")),
 f("stoa","development","solutions/stoa-blueprint-studio/README.md",
   "No real-data accuracy or physical-change qualification is implied by these new tools.",
   q("The local app now imports **DXF (6 MiB)**","6 MiB","What is the size limit stated for DXF import?","Mikä on DXF-tuonnille ilmoitettu kokoraja?"),
   q("DXF HATCH support is limited to **one explicitly closed, straight polyline boundary**","one explicitly closed, straight polyline boundary","What kind of boundary is supported for a DXF HATCH object?","Millainen rajaviiva DXF HATCH -objektille on tuettu?")),
 f("roundlens","test","solutions/cala-founder-opportunity-graph/README.md",
   "All runtime actions are local.",
   q("Reviews disappear on reload; download to preserve them.","reload","When do the local review records disappear unless exported?","Milloin paikalliset tarkastelumerkinnät häviävät, ellei niitä viedä tiedostoon?"),
   q("The file is read locally with a 256 KiB cap","256 KiB","What is the size cap for importing a saved local review?","Mikä on tallennetun paikallisen tarkastelun tuonnin kokoraja?")),
 f("lumo","development","solutions/s-pankki-economic-trainer/README.md",
   "The source file is internally consistent **fictional demonstration data** written for this prototype",
   q("Select **7, 14 or 30 days**","7, 14 or 30 days","Which time horizons are offered by the what-if exercise?","Mitä aikajaksoja entä jos -harjoitus tarjoaa?"),
   q("exports a maximum of 10,000 rows","10,000","How many rows at most does the local export include according to the prototype documentation?","Kuinka monta riviä paikallinen vienti prototyypin kuvauksen mukaan enintään sisältää?")),
 f("earned-trust","test","solutions/tieto-earned-trust/README.md",
   "The independently authored application is not a Tieto-endorsed product.",
   q("237 changed paths become 15 other files and 222\n   generated snapshots","237","How many changed paths are in the documented change-map example?","Kuinka monta muuttunutta polkua kuvatussa muutoskarttaesimerkissä on?"),
   q("Developer ID signing and notarization are not\npart of this reference delivery.","Developer ID signing and notarization","Which release-related steps are excluded from the reference delivery?","Mitkä julkaisuun liittyvät vaiheet eivät kuulu esimerkkitoimitukseen?")),
];
function require(ok,msg){if(!ok)throw Error(msg);}
function uniqueSpan(bytes,text,where){
 const part=Buffer.from(text),start=bytes.indexOf(part);
 require(start>=0&&bytes.indexOf(part,start+1)<0,"source excerpt missing or ambiguous: "+where+" "+text);
 return {start,end:start+part.length,sha256:sha(part),text,id:sha(part)};
}
export function buildEvidenceTwins(){
 const families=[],rows=[];
 for(const family of sourceFamilies){
  const bytes=getGit("show",revision+":"+family.path);
  const blobSha=getGit("rev-parse",revision+":"+family.path).toString().trim();
  families.push({id:family.id,split:family.split,path:family.path,blobSha,sha256:sha(bytes)});
  const spans=family.facts.map((x,i)=>uniqueSpan(bytes,x.span,family.id+":"+i));
  const foil=uniqueSpan(bytes,family.foil,family.id+":foil");
  for(const [i,fact] of family.facts.entries()){
   const target=spans[i],other=spans[1-i],pairId=family.id+"-"+(i+1);
   const hit=uniqueSpan(Buffer.from(target.text),fact.answer,pairId+":answer");
   const answer={candidateId:target.id,text:fact.answer,start:hit.start,end:hit.end};
   const candidates=(variant)=>(variant==="present"?[target,other]:[other,foil]).sort((a,b)=>a.id.localeCompare(b.id));
   require(!candidates("missing").some(x=>x.text.normalize("NFKC").toLowerCase().includes(fact.answer.normalize("NFKC").toLowerCase())),"negative contains literal "+pairId);
   for(const language of ["en","fi"])for(const variant of ["present","missing"]){
    rows.push({id:pairId+"-"+language+"-"+variant,pairId,familyId:family.id,split:family.split,language,variant,
     question:fact[language],candidates:candidates(variant),answer:variant==="present"?answer:null});
   }
  }
 }
 return {schema:"butler.multilingual-evidence-twins/v1",sourceRepository:"SalesSquad/junction-pets",sourceRevision:revision,
  rights:{scope:"owner_private_internal_evaluation_only",redistributionEligible:false,trainingEligible:false},
  labelProvenance:{questions:"agent_authored_EN_and_FI_translation_pairs",answer:"exact_source_literal_utf8_span",missing:"matched_synthetic_evidence_withdrawal",independentHumanLabels:false},
  families,rows};
}
const output=fileURLToPath(new URL("evidence-twins-v1.json",import.meta.url));
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const serialized=JSON.stringify(buildEvidenceTwins(),null,2)+"\n";
 if(process.argv[2]==="--write")writeFileSync(output,serialized);
 else if(readFileSync(output,"utf8")!==serialized)throw Error("frozen dataset differs from source replay");
}
