#!/usr/bin/env node
// Recompute historical ContractNLI results through the strict runtime.
// No providers, training, data export or production calibration.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { compileDecisionProgram,evaluateProbabilities,decisionAt } from "../src/decide/program.ts";
const here=new URL("./grounding/",import.meta.url), sha=b=>createHash("sha256").update(b).digest("hex");
const inputs={};
function read(p){const b=readFileSync(new URL(p,here));inputs[p]=sha(b);return JSON.parse(b);}
const program=new Map(read("cnli_programs.json").programs.map(x=>[x.task,compileDecisionProgram(x)]));
const records=read("results/cnli-compiled.json"), base=read("results/legalbench-contractnli.json");
const baselines=new Map(base.map(x=>[x.id,x]));
if(program.size!==14||records.length!==1927||new Set(records.map(x=>x.id)).size!==1927)throw Error("unexpected original corpus");
const rows=records.map(r=>{
 const p=program.get(r.dataset);if(!p||![0,1].includes(r.label))throw Error("invalid corpus row");
 const j=evaluateProbabilities(p,r.jev_elements),l=evaluateProbabilities(p,r.luna_elements);
 if(j===null||l===null)throw Error("missing historical element probabilities");
 return {id:r.id,task:r.dataset,label:r.label,j,l,jold:r.jev_compiled,lold:r.luna_compiled,jbase:baselines.get(r.id)?.jev?.supported,lbase:baselines.get(r.id)?.luna?.supported,nElements:p.questions.length};
});
const valid=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
if(rows.some(r=>!valid(r.jbase)||!valid(r.lbase)||Math.abs(r.j-r.jold)>1e-12||Math.abs(r.l-r.lold)>1e-12))throw Error("historical runtime parity failure");
const label=(s,t)=>decisionAt(s,t)==="yes"?1:decisionAt(s,t)==="no"?0:null;
const metrics=(rs,predict)=>{
 const outcomes=rs.map(r=>({r,...predict(r)})), answered=outcomes.filter(x=>x.pred!==null);
 const pos=answered.filter(x=>x.r.label===1),neg=answered.filter(x=>x.r.label===0),correct=answered.filter(x=>x.r.label===x.pred).length;
 return {n:rs.length,answered:answered.length,coverage:answered.length/rs.length,correct,
  accuracy:answered.length?correct/answered.length:null,
  balancedAccuracy:pos.length&&neg.length?(pos.filter(x=>x.pred===1).length/pos.length+neg.filter(x=>x.pred===0).length/neg.length)/2:null,
  falseAccepts:neg.filter(x=>x.pred===1).length,falseRejects:pos.filter(x=>x.pred===0).length,
  assumedJudgeRequests:outcomes.reduce((s,x)=>s+x.calls,0),assumedElementQuestions:outcomes.reduce((s,x)=>s+x.elements,0)};
};
const baseline=(key)=>r=>({pred:r[key]>.5?1:0,calls:1,elements:1});
const compiled=(key)=>r=>({pred:r[key]>.5?1:0,calls:1,elements:r.nElements});
const selective=(key,t)=>r=>({pred:label(r[key],t),calls:1,elements:r.nElements});
const mean=r=>({pred:(r.j+r.l)/2>.5?1:0,calls:2,elements:2*r.nElements});
const cascade=(fast,confirm)=>r=>{
 const p=label(r.l,fast);
 if(p!==null)return {pred:p,calls:1,elements:r.nElements};
 const a=label(r.j,confirm),b=label(r.l,.500001);
 return {pred:a!==null&&a===b?a:null,calls:2,elements:2*r.nElements};
};
const policies={jevSingle:baseline("jbase"),lunaSingle:baseline("lbase"),jevCompiled:compiled("j"),lunaCompiled:compiled("l"),fullPanelMean:mean,lunaSelective70:selective("l",.7)};
const totals=Object.fromEntries(Object.entries(policies).map(([k,f])=>[k,metrics(rows,f)]));
const folds=[], chosenByTask=new Map();
for(const task of [...program.keys()].sort()){
 const train=rows.filter(r=>r.task!==task),test=rows.filter(r=>r.task===task);
 const options=[];
 for(const a of [.65,.7,.75,.8,.85,.9,.95,1])for(const b of [.7,.8,.9,.95,1]){
  const m=metrics(train,cascade(a,b));options.push({a,b,m});
 }
 const qualified=options.filter(x=>x.m.balancedAccuracy!==null&&x.m.balancedAccuracy>=.95&&x.m.coverage>=.2)
  .sort((x,y)=>y.m.coverage-x.m.coverage||x.m.assumedJudgeRequests-y.m.assumedJudgeRequests||y.a-x.a||y.b-x.b);
 const best=qualified[0]??null;
 chosenByTask.set(task,best?cascade(best.a,best.b):r=>({pred:null,calls:0,elements:0}));
 folds.push({task,selected:best?{fast:best.a,confirm:best.b}:null,training:best?.m??null,holdout:metrics(test,chosenByTask.get(task))});
}
totals.groupHeldOutCascade=metrics(rows,r=>chosenByTask.get(r.task)(r));
const report={schema:"butler-compiled-runtime-replay/v1",inputs,rows:rows.length,programs:program.size,exactProgramScoreMatches:rows.length*2,networkCalls:0,providerCostUsd:0,
 method:"Fixed typed parser and fuzzy scores; retrospectively choose policy thresholds on other clause types only, test each held-out type. Target 95% training selective balanced accuracy and 20% min coverage. No model weight changes, no provider-output training. Estimates count one judge request per program, not live speed.",limits:"Same historical corpus, no newly sealed tasks or independent labels; threshold policy is an exploratory evaluation, not a production safety guarantee. Fuzzy min/max scores are not calibrated probabilities.",totals,folds};
const out=process.argv.find(s=>s.startsWith("--output="))?.slice(9);if(!out||existsSync(out))throw Error("new --output required");
writeFileSync(out,JSON.stringify(report,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify({...report,inputs:undefined,folds:undefined},null,2));
