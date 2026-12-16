// Research-only Core transfer comparison. No provider, authority or training.
export const ARMS=["nano","scratch","transfer","nano-transfer","nano-scratch"];
export const LABELS=["supported","refuted","conflict","unknown"];
export function normalize(z){
 if(!Array.isArray(z)||z.length!==4||z.some(v=>!Number.isFinite(v)))throw Error("invalid scores");
 const m=z.reduce((a,b)=>a+b,0)/4, d=z.map(x=>x-m), s=Math.sqrt(d.reduce((a,b)=>a+b*b,0)/4);
 return s>1e-12?d.map(x=>x/s):[0,0,0,0];
}
export function armScores(arm,row){
 if(!ARMS.includes(arm))throw Error("unknown arm");
 if(!arm.startsWith("nano-"))return normalize(row[arm]);
 const a=normalize(row.nano),b=normalize(row[arm.slice(5)]);
 return a.map((v,i)=>(v+b[i])/2);
}
export function predict(arm,row){
 const z=armScores(arm,row),m=Math.max(...z),w=LABELS.filter((_,i)=>z[i]===m);
 return {id:row.id,label:w.length===1?w[0]:"tie",abstain:true};
}
export function compare(cases,rows,summarize,arms=ARMS){
 if(!Array.isArray(rows)||cases.length!==rows.length||cases.length===0||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("case count");
 for(let i=0;i<rows.length;i++)if(rows[i].id!==cases[i].id)throw Error("case identity");
 return Object.fromEntries(arms.map(arm=>[arm,summarize(cases,rows.map(r=>predict(arm,r)))]));
}
export function selectDev(scores){
 if(Object.keys(scores).length!==ARMS.length||ARMS.some(a=>!scores[a]))throw Error("incomplete dev arms");
 for(const a of ARMS){const s=scores[a];if(!Number.isSafeInteger(s.cases)||s.cases<1||s.cases!==scores.nano.cases||!Number.isSafeInteger(s.correct)||s.correct<0||s.correct>s.cases||s.withheld!==s.cases||s.productionEligible!==false)throw Error("invalid dev report");}
 const rank=(a,b)=>scores[b].correct-scores[a].correct||scores[b].pairAllCorrect-scores[a].pairAllCorrect||scores[a].rawKnownErrorsOnUnknownConflict-scores[b].rawKnownErrorsOnUnknownConflict||ARMS.indexOf(a)-ARMS.indexOf(b);
 const winner=[...ARMS].sort(rank)[0];
 return {winner,improvesNano:scores[winner].correct>scores.nano.correct,selection:"dev correct, complete groups, fewer raw known errors, fixed arm order",threshold:1.01,productionEligible:false};
}
