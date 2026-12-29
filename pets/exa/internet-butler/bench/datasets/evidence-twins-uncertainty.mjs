/** Fixed margin diagnostics. Scores are NOT calibrated probabilities or evidence. */
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {bm25} from "../../src/memory/ranking.ts";
import {validateEvidenceDatasets} from "../validate_evidence_datasets.mjs";
import {datasetSha256,evaluateArm,characterScores,grade,summarize} from "./evidence-twins-differential.mjs";
const schema="butler.multilingual-evidence-twins/v1";
const arms=["lexical","character","fusionConsensus"];
// Fixed before execution; no selection, retuning, or deployment threshold.
export const thresholds=Object.freeze([0,0.25,0.5,0.75,1,"always_abstain"]);
const rank=(scores)=>[...scores].filter(([,v])=>v>0).sort(([a,x],[b,y])=>y-x||(a<b?-1:a>b?1:0));
export function relativeMargin(scores){
 if(!scores.length)return 0;
 const top=scores[0][1],second=scores[1]?.[1]??0;
 if(!Number.isFinite(top)||!Number.isFinite(second)||top<=0||second<0||second>top)throw Error("invalid ordered scores");
 return (top-second)/top;
}
export function observation(arm,question,docs){
 const original=evaluateArm(arm,question,docs);
 const lexical=rank(bm25(question,docs)),character=characterScores(question,docs);
 const l=relativeMargin(lexical),c=relativeMargin(character);
 const margin=arm==="lexical"?l:arm==="character"?c:Math.min(l,c);
 // An arm already abstaining cannot regain acceptance from a score threshold.
 return {ranked:original.ranked,baseAccepted:original.accepted,margin};
}
export function thresholded(observed,threshold){
 if(!thresholds.includes(threshold))throw Error("undefined threshold");
 if(!Number.isFinite(observed.margin)||observed.margin<0||observed.margin>1)throw Error("invalid relative margin");
 return {ranked:observed.ranked,accepted:threshold==="always_abstain"||observed.margin<threshold?null:observed.baseAccepted};
}
const ratio=(n,d)=>d?Number((n/d).toFixed(6)):null;
export function evaluateCoverage(rows){
 const s=summarize(rows);
 return {...s,unknownRecall:ratio(s.negative-s.falseAcceptance,s.negative),
  wrongSupport:s.wrongAcceptance+s.falseAcceptance,wrongSupportRate:ratio(s.wrongAcceptance+s.falseAcceptance,s.accepted),
  failedKnownRecall:ratio(s.positive-s.correctAcceptance,s.positive)};
}
export function runUncertainty(bytes){
 const validated=validateEvidenceDatasets([{schema,bytes,expectedSha256:datasetSha256}]);
 if(validated.totalCases!==96||validated.trainingEligible!==false)throw Error("invalid exposed cohort");
 const data=JSON.parse(bytes),cohorts=[{split:"all",language:"all"},...["development","test"].flatMap(split=>["all","en","fi"].map(language=>({split,language})))];
 const report={};
 for(const arm of arms){
  const observations=data.rows.map(row=>observation(arm,row.question,row.candidates.map(c=>({id:c.id,text:c.text}))));
  const cells=thresholds.map(threshold=>{
   const graded=data.rows.map((r,i)=>({...grade(r.answer,thresholded(observations[i],threshold)),split:r.split,language:r.language}));
   const metrics=cohorts.map(cohort=>({...cohort,...evaluateCoverage(graded.filter(r=>(cohort.split==="all"||r.split===cohort.split)&&(cohort.language==="all"||r.language===cohort.language)))}));
   return {threshold,metrics};
  });
  const perCase=data.rows.map((r,i)=>({id:r.id,split:r.split,language:r.language,variant:r.variant,margin:observations[i].margin,
   baselineAccepted:observations[i].baseAccepted!==null,thresholds:thresholds.map(t=>{const g=grade(r.answer,thresholded(observations[i],t));return {threshold:t,accepted:g.accepted,correctAcceptance:g.correctAcceptance,wrongAcceptance:g.wrongAcceptance,falseAcceptance:g.falseAcceptance};})}));
  const diagnosticWarnings={singlePositiveLaneMayHaveMarginOne:true,positiveScoreDoesNotImplySupport:true,
   maxMarginMissingAccepted:cells.find(c=>c.threshold===1).metrics[0].falseAcceptance};
  report[arm]={cells,perCase,diagnosticWarnings};
 }
 return {schema:"butler.evidence-twins-uncertainty/v1",datasetSha256,cohort:"source-derived literal spans and synthetic withdrawal; previously exposed document families",
  thresholdPolicy:"predeclared fixed sweep, no threshold selected, no fitting",thresholds:[...thresholds],
  development:"historical exposed development; not new probability calibration",test:"historical exposed test; not blind or reserved for release",
  calibrationAdmitted:false,independentBlindHoldout:false,scoreMeaning:"relative ranking separation, not evidence support probability",noFit:true,
  trainingEligible:false,productionEligible:false,networkCalls:0,verdict:"diagnostic_only_no_promotion",arms:report};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(runUncertainty(readFileSync(new URL("./evidence-twins-v1.json",import.meta.url))),null,2));
