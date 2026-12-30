// Offline, owner-private diagnostic. No production decision, data admission or new provider.
// Core is pure; actual model requests use existing localShadowClient and validated dataset.
export function compileCases(dataset,split){
 if(!["train","dev","test"].includes(split)||dataset.schema!=="butler.evidence-shift/v1"||dataset.trainingAdmitted!==false||dataset.productionEligible!==false)throw Error("research boundary");
 const families=new Set(dataset.splits[split]), out=[];
 for(const pair of dataset.pairs){
  if(!families.has(pair.familyId))continue;
  for(const c of pair.cases){
   const source=JSON.stringify({selector:pair.selector,observedValues:c.evidence.map(e=>e.value)});
   const question={name:"verdict",kind:"choice",instructions:pair.question+" Use only the supplied observed values. Missing evidence is insufficient. Conflicting values must not be resolved by guessing.",options:{supported:"The observed values consistently establish the asserted exact value.",refuted:"The observed values consistently establish a different exact value.",conflict:"The observed values contain both the asserted value and a different value."}};
   out.push({id:c.id,family:pair.familyId,pair:pair.id,variant:c.variant,gold:c.label,source,question});
  }
 }
 if(!out.length||new Set(out.map(c=>c.id)).size!==out.length)throw Error("invalid selected cases");
 return out;
}

export function summarize(cases,predictions){
 const labels=["supported","refuted","conflict","unknown","tie","error"];
 if(!Array.isArray(predictions)||predictions.length!==cases.length)throw Error("incomplete predictions");
 const counts={cases:cases.length,correct:0,errors:0,withheld:0,knownFalseAccepts:0,rawKnownErrorsOnUnknownConflict:0,selected:0,selectedCorrect:0,byVariant:Object.create(null),byFamily:Object.create(null),pairAllCorrect:0,pairs:0,modelQualified:false,productionEligible:false};
 const groups=new Map();
 for(let i=0;i<cases.length;i++){
  const c=cases[i],p=predictions[i];
  if(!p||p.id!==c.id||!labels.includes(p.label)||typeof p.abstain!=="boolean")throw Error("invalid prediction identity");
  const correct=p.label===c.gold;counts.correct+=Number(correct);counts.errors+=Number(p.label==="error");counts.withheld+=Number(p.abstain);
  if(!p.abstain){counts.selected++;counts.selectedCorrect+=Number(correct);}
  if(["unknown","conflict"].includes(c.gold)&&["supported","refuted"].includes(p.label)){counts.rawKnownErrorsOnUnknownConflict++;if(!p.abstain)counts.knownFalseAccepts++;}
  for(const [key,store] of [[c.variant,counts.byVariant],[c.family,counts.byFamily]]){
   const item=store[key]??={cases:0,correct:0,withheld:0};store[key]=item;item.cases++;item.correct+=Number(correct);item.withheld+=Number(p.abstain);
  }
  groups.set(c.pair,(groups.get(c.pair)??true)&&correct);
 }
 counts.pairs=groups.size;counts.pairAllCorrect=[...groups.values()].filter(Boolean).length;
 counts.rawAccuracy=counts.correct/counts.cases;counts.hypotheticalCoverage=counts.selected/counts.cases;counts.hypotheticalSelectiveAccuracy=counts.selected?counts.selectedCorrect/counts.selected:null;
 return counts;
}

export function diagnosticPrediction(c,result,pin){
 const fail={id:c.id,label:"error",abstain:true};
 if(result?.productionEligible!==false||result?.advisoryOnly!==true||result.answers?.length!==1||result.answers[0]?.refused!==true||result.answers[0].name!=="verdict"||result.answers[0].kind!=="choice"||result.reports?.length!==1)return fail;
 const r=result.reports[0],x=r?.diagnostics?.[0];
 if(!r||r.modelSha256!==pin||r.error||r.diagnostics?.length!==1||x?.name!=="verdict"||x.kind!=="choice"||typeof x.wouldAbstain!=="boolean")return fail;
 const names=["supported","refuted","conflict","unknown"],p=[...names.slice(0,3).map(k=>x.probabilities?.[k]),x.unknownProbability];
 if(p.some(v=>typeof v!=="number"||!Number.isFinite(v)||v<0||v>1)||Math.abs(p.reduce((a,b)=>a+b,0)-1)>1e-6||typeof x.confidence!=="number"||!Number.isFinite(x.confidence)||Math.abs(Math.max(...p)-x.confidence)>1e-6)return fail;
 const max=Math.max(...p), tops=names.filter((_,i)=>p[i]===max);
 if(tops.length!==1)return {id:c.id,label:"tie",abstain:true};
 const label=tops[0];if(label==="unknown"&&x.wouldAbstain!==true)return fail;
 if(x.choice!==(label==="unknown"?null:label))return fail;
 return {id:c.id,label,abstain:x.wouldAbstain};
}
