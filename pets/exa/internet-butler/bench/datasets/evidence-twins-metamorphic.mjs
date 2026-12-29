/** Metamorphic diagnostic on exposed pinned document retrieval, never evidence admission. */
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {datasetSha256,evaluateArm,grade} from "./evidence-twins-differential.mjs";
import {validateEvidenceDatasets} from "../validate_evidence_datasets.mjs";
const schema="butler.multilingual-evidence-twins/v1";
const arms=["lexical","character","fusionConsensus"];
const plain=row=>({question:row.question,docs:row.candidates.map(c=>({id:c.id,text:c.text}))});
const map=(input,fn)=>({question:fn(input.question),docs:input.docs.map(d=>({id:d.id,text:fn(d.text)}))});
export const transformations={
 candidateOrder:x=>({question:x.question,docs:x.docs.slice().reverse()}),
 unicodeNFC:x=>map(x,s=>s.normalize("NFC")),
 unicodeNFD:x=>map(x,s=>s.normalize("NFD")),
 // Case folding is a declared contract of these case-insensitive lexical
 // comparators, not a semantic guarantee for arbitrary identifiers or code.
 lowerCase:x=>map(x,s=>s.toLowerCase()),
 querySpacing:x=>({question:"  "+x.question.replace(/\s+/gu,"  ")+"  ",docs:x.docs}),
 combined:x=>map({question:" "+x.question.replace(/\s+/gu,"  ")+" ",docs:x.docs.slice().reverse()},s=>s.toLowerCase().normalize("NFD")),
};
const sameRank=(a,b)=>JSON.stringify(a.ranked)===JSON.stringify(b.ranked);
const ok=(a,b)=>sameRank(a,b)&&a.accepted===b.accepted;
const groupKey=(row)=>row.pairId+"\0"+row.language;
const pct=(n,d)=>d?Number((n/d).toFixed(6)):null;
export function runMetamorphic(bytes){
 const validation=validateEvidenceDatasets([{schema,bytes,expectedSha256:datasetSha256}]);
 if(validation.totalCases!==96||validation.trainingEligible!==false)throw Error("invalid exposed cohort");
 const data=JSON.parse(bytes);
 const byPair=new Map();
 for(const row of data.rows){
  const key=groupKey(row);
  if(!byPair.has(key))byPair.set(key,{});
  byPair.get(key)[row.variant]=row;
 }
 const report={};
 for(const arm of arms){
  const originals=new Map(data.rows.map(row=>{const x=plain(row);return [row.id,evaluateArm(arm,x.question,x.docs)];}));
  const metamorphic=Object.fromEntries(Object.entries(transformations).map(([name,transform])=>{
   let rankings=0,acceptances=0,transformedInputs=0;const changedRows=[];
   for(const row of data.rows){
    const original=plain(row),x=transform(original),before=originals.get(row.id),after=evaluateArm(arm,x.question,x.docs);
    if(JSON.stringify(original)!==JSON.stringify(x))transformedInputs++;
    if(!sameRank(before,after))rankings++;
    if(before.accepted!==after.accepted)acceptances++;
    if(!ok(before,after))changedRows.push({id:row.id,split:row.split,language:row.language,variant:row.variant,rankChanged:!sameRank(before,after),acceptanceChanged:before.accepted!==after.accepted});
   }
   return [name,{observations:data.rows.length,transformedInputs,rankingChanges:rankings,acceptanceChanges:acceptances,changedRows}];
  }));
  const withdrawal=[];
  for(const {present,missing} of byPair.values()){
   if(!present||!missing||present.question!==missing.question)throw Error("invalid paired withdrawal");
   const a=grade(present.answer,originals.get(present.id)),b=grade(null,originals.get(missing.id));
   // An empty synthetic candidate set is a separate closed-pool control.
   const empty=evaluateArm(arm,present.question,[]);
   withdrawal.push({presentId:present.id,missingId:missing.id,split:present.split,language:present.language,
    presentCorrectAccepted:a.correctAcceptance,missingFalseAccepted:b.falseAcceptance,
    correctThenAbstained:a.correctAcceptance&&!b.falseAcceptance,
    correctThenFalseAccepted:a.correctAcceptance&&b.falseAcceptance,
    emptyRanked:empty.ranked.length>0,emptyAccepted:empty.accepted!==null});
  }
  const cohorts=[{split:"all",language:"all"},...["development","test"].flatMap(split=>["en","fi"].map(language=>({split,language})))];
  const withdrawalSummary=cohorts.map(c=>{
   const rows=withdrawal.filter(r=>c.split==="all"||(r.split===c.split&&r.language===c.language));const count=k=>rows.filter(r=>r[k]).length;
   return {...c,pairs:rows.length,presentCorrectAccepted:count("presentCorrectAccepted"),missingFalseAccepted:count("missingFalseAccepted"),
    missingFalseAcceptanceRate:pct(count("missingFalseAccepted"),rows.length),correctThenAbstained:count("correctThenAbstained"),
    correctThenFalseAccepted:count("correctThenFalseAccepted"),emptyRanked:count("emptyRanked"),emptyAccepted:count("emptyAccepted")};
  });
  // Translation pairs are distinct observed questions, NOT a required
  // metamorphic equality. Report both agreement and disagreement.
  const translations=[];
  for(const split of ["development","test"])for(const variant of ["present","missing"]){
   const rows=data.rows.filter(r=>r.split===split&&r.variant===variant),groups=new Map();
   for(const row of rows){if(!groups.has(row.pairId))groups.set(row.pairId,{});groups.get(row.pairId)[row.language]=originals.get(row.id);}
   const pairs=[...groups.values()];
   translations.push({split,variant,pairs:pairs.length,top1Agreement:pairs.filter(p=>(p.en.ranked[0]??null)===(p.fi.ranked[0]??null)).length,
    acceptanceAgreement:pairs.filter(p=>p.en.accepted===p.fi.accepted).length});
  }
  report[arm]={metamorphic,withdrawalSummary,withdrawal,translations};
 }
 return {schema:"butler.evidence-twins-metamorphic/v1",datasetSha256,cohort:"exposed fixed source-derived retrieval and synthetic transformations/withdrawal",
  rows:data.rows.length,translationInvariantRequired:false,sourcePinsUnchanged:true,transformedTextsAreSynthetic:true,
  noFit:true,trainingEligible:false,productionEligible:false,networkCalls:0,verdict:"diagnostic_only_no_promotion",arms:report};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(runMetamorphic(readFileSync(new URL("./evidence-twins-v1.json",import.meta.url))),null,2));
