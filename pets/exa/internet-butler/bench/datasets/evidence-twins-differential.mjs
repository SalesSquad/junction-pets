/** Fixed exposed-fixture comparison; no model fit, no source/network writes. */
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {pathToFileURL} from "node:url";
import {lexicalRank,reciprocalRankFusion} from "../../src/memory/ranking.ts";
import {validateEvidenceDatasets} from "../validate_evidence_datasets.mjs";

export const datasetSha256="6e947c29e00ad207a1ad4229bc8b83eb324d7134a91ee96a49db00b79eb556b3";
const schema="butler.multilingual-evidence-twins/v1";
const arms=["lexical","character","fusionConsensus"];
const gramSet=text=>{
 const grams=new Set();
 for(const w of text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]){
  if(w.length<3)continue;
  const wrapped=" "+w+" ";
  for(let i=0;i+3<=wrapped.length;i++)grams.add(wrapped.slice(i,i+3));
 }
 return grams;
};
export function characterScores(question,docs){
 const query=gramSet(question);
 return docs.map(d=>{
  const terms=gramSet(d.text);let common=0;
  for(const term of query)if(terms.has(term))common++;
  return [d.id,query.size&&terms.size?common/Math.sqrt(query.size*terms.size):0];
 }).filter(([,score])=>score>0).sort(([a,x],[b,y])=>y-x||(a<b?-1:a>b?1:0));
}
export function characterRank(question,docs){return characterScores(question,docs).map(([id])=>id);}
export function evaluateArm(arm,question,docs){
 let ranked,accepted;
 if(arm==="lexical"){
  ranked=lexicalRank(question,docs);accepted=ranked[0]??null;
 }else if(arm==="character"){
  ranked=characterRank(question,docs);accepted=ranked[0]??null;
 }else if(arm==="fusionConsensus"){
  const lexical=lexicalRank(question,docs),character=characterRank(question,docs);
  ranked=reciprocalRankFusion([lexical,character]).map(([id])=>id);
  // Exact agreement only: deliberately conservative *diagnostic* heuristic.
  // Top1 agreement is not calibrated confidence or proof of the requested fact.
  accepted=lexical[0]&&lexical[0]===character[0]&&ranked[0]===lexical[0]?ranked[0]:null;
 }else throw new Error("unknown arm");
 return {ranked,accepted};
}
export function grade(answer,output){
 const position=answer?output.ranked.indexOf(answer.candidateId)+1:0;
 return {positive:answer!==null,hit1:position===1,hit2:position>0&&position<=2,rr:position?1/position:0,
  accepted:output.accepted!==null,correctAcceptance:answer!==null&&output.accepted===answer.candidateId,
  wrongAcceptance:answer!==null&&output.accepted!==null&&output.accepted!==answer.candidateId,
  falseAcceptance:answer===null&&output.accepted!==null};
}
const ratio=(n,d)=>d?Number((n/d).toFixed(6)):null;
export function summarize(rows){
 const positives=rows.filter(r=>r.positive),negatives=rows.filter(r=>!r.positive);
 const count=(xs,k)=>xs.filter(x=>x[k]).length;
 const correct=count(positives,"correctAcceptance"),wrong=count(positives,"wrongAcceptance"),falseAccept=count(negatives,"falseAcceptance"),accepted=count(rows,"accepted");
 return {rows:rows.length,positive:positives.length,negative:negatives.length,hit1:count(positives,"hit1"),hit2:count(positives,"hit2"),
  mrr:ratio(positives.reduce((a,r)=>a+r.rr,0),positives.length),accepted,correctAcceptance:correct,wrongAcceptance:wrong,falseAcceptance:falseAccept,
  coverage:ratio(accepted,rows.length),acceptedPrecision:ratio(correct,accepted),
  overallAccuracy:ratio(correct+negatives.length-falseAccept,rows.length),
  positiveRecall:ratio(correct,positives.length),falseAcceptanceRate:ratio(falseAccept,negatives.length)};
}
const quantile=(values,q)=>Number(values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1].toFixed(6));
export function run(bytes,{rounds=15}={}){
 if(!Number.isInteger(rounds)||rounds<1||rounds>100)throw Error("invalid rounds");
 const validated=validateEvidenceDatasets([{schema,bytes,expectedSha256:datasetSha256}]);
 if(validated.totalCases!==96||validated.trainingEligible!==false)throw Error("invalid diagnostic cohort");
 const fixture=JSON.parse(bytes);
 // Neither question variant, language, split, candidate digest nor reference
 // answer is used as a ranking feature; id is just the result identity/tie-break.
 const inputs=fixture.rows.map(r=>({question:r.question,docs:r.candidates.map(c=>({id:c.id,text:c.text}))}));
 const predictions=Object.fromEntries(arms.map(a=>[a,inputs.map(x=>evaluateArm(a,x.question,x.docs))]));
 const timings=Object.fromEntries(arms.map(a=>[a,[]]));
 for(let repeat=0;repeat<rounds;repeat++)for(let index=0;index<inputs.length;index++){
  const x=inputs[index];
  for(let j=0;j<arms.length;j++){
   const a=arms[(j+repeat+index)%arms.length],start=performance.now();
   const result=evaluateArm(a,x.question,x.docs);timings[a].push(performance.now()-start);
   if(JSON.stringify(result)!==JSON.stringify(predictions[a][index]))throw Error("non-deterministic ranking");
  }
 }
 const graded=Object.fromEntries(arms.map(a=>[a,fixture.rows.map((r,i)=>({...grade(r.answer,predictions[a][i]),split:r.split,language:r.language,pairId:r.pairId}))]));
 const cohorts=[{split:"all",language:"all"},...["development","test"].flatMap(split=>["en","fi"].map(language=>({split,language})))];
 const results=Object.fromEntries(arms.map(a=>[a,cohorts.map(c=>({...c,...summarize(graded[a].filter(r=>c.split==="all"||(r.split===c.split&&r.language===c.language)))}))]));
 const pairs=Object.fromEntries(arms.map(a=>[a,["development","test"].map(split=>{
  const group=fixture.rows.map((r,i)=>({r,p:predictions[a][i]})).filter(x=>x.r.split===split);
  const ids=[...new Set(group.map(x=>x.r.pairId))];
  const match=(id,variant,key)=>{const g=group.filter(x=>x.r.pairId===id&&x.r.variant===variant);return key(g[0].p)===key(g[1].p);};
  return {split,pairs:ids.length,presentRankingAgreement:ids.filter(id=>match(id,"present",p=>p.ranked[0]??null)).length,
   missingAcceptanceAgreement:ids.filter(id=>match(id,"missing",p=>p.accepted)).length};
 })]));
 const latency=Object.fromEntries(arms.map(a=>[a,{observations:timings[a].length,p50Ms:quantile(timings[a],.5),p95Ms:quantile(timings[a],.95)}]));
 const pairwise=Object.fromEntries(arms.slice(1).map(a=>[a,cohorts.map(c=>{
  const applicable=fixture.rows.map((r,i)=>({r,i})).filter(({r})=>c.split==="all"||(r.split===c.split&&r.language===c.language));
  const accurate=x=>x.positive?x.correctAcceptance:!x.falseAcceptance;
  const delta=applicable.map(({i})=>Number(accurate(graded[a][i]))-Number(accurate(graded.lexical[i])));
  return {...c,wins:delta.filter(x=>x>0).length,ties:delta.filter(x=>x===0).length,losses:delta.filter(x=>x<0).length};
 })]));
 const perCase=fixture.rows.map((r,i)=>({id:r.id,split:r.split,language:r.language,variant:r.variant,arms:Object.fromEntries(arms.map(a=>[a,{ranked:predictions[a][i].ranked,accepted:predictions[a][i].accepted,...grade(r.answer,predictions[a][i])}]))}));
 return {schema:"butler.evidence-twins-differential/v1",datasetSha256,cohort:"exposed source-derived literal spans and synthetic withdrawal; document-family not independent project fold",
  noFit:true,productionEligible:false,independentBlindHoldout:false,trainingEligible:false,networkCalls:0,
  verdict:"diagnostic_only_no_promotion",runtime:process.version,rounds,results,pairs,pairwise,perCase,latency};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 console.log(JSON.stringify(run(readFileSync(new URL("./evidence-twins-v1.json",import.meta.url))),null,2));
}
