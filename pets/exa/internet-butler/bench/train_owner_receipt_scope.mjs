// Small, research-only receipt scope diagnostic with the existing CONFER sparse scorer.
// No new model architecture, provider, persistence, admission, incumbent change or release.
export const TRAINER_SHA256="58a0a41acad801cc407726d672e32ed6902f44157bb90bb02b2eed7b94467f99";
export const DATASET_SHA256="be1bfaaf736efb5a99e2c666663b2679950a5495b57fcd77ea65dca7ec7b11fd";
const require=(x,m)=>{if(!x)throw Error(m)};
const ids=["E","C","N"];
export function prepareOwnerReceipts(datasetText, sourceTexts, digest) {
 require(typeof datasetText==="string"&&digest(datasetText)===DATASET_SHA256,"frozen pointer dataset drift");
 const d=JSON.parse(datasetText);
 require(d.schema==="butler.owner-receipt-scope-diagnostic/v1"&&!d.activation&&!d.trainingAdmitted&&!d.productionEligible,"invalid scope");
 const rows={train:[],dev:[],test:[]},seen=new Map(),repoSplit=new Map();
 require(d.sourceRows.length===8&&Object.keys(sourceTexts).length===8,"source closure");
 for(const [i,r]of d.sourceRows.entries()){
  const body=sourceTexts[i];require(typeof body==="string"&&digest(body)===r.sourceSha256,"source bytes drift");
  require(Number.isInteger(r.start)&&Number.isInteger(r.end)&&0<=r.start&&r.start<r.end&&r.end<=body.length,"span bounds");
  const p=body.slice(r.start,r.end);require(digest(p)===r.excerptSha256,"excerpt drift");
  require(Object.hasOwn(rows,r.split)&&(!seen.has(r.family)||seen.get(r.family)===r.split)&&(!repoSplit.has(r.repo)||repoSplit.get(r.repo)===r.split),"family/repo overlap");
  seen.set(r.family,r.split);repoSplit.set(r.repo,r.split);
  for(const [label,h] of r.claims){
   require(ids.includes(label)&&typeof h==="string"&&h.length>0,"label");
   rows[r.split].push({p,h,y:ids.indexOf(label),type:r.family});
  }
 }
 require(rows.train.length===24&&rows.dev.length===12&&rows.test.length===16&&new Set(rows.test.map(x=>x.type)).size===1,"frozen split changed");
 return rows;
}
export function runOwnerReceiptDiagnostic(datasetText,sourceTexts,trainerSource,digest){
 require(digest(trainerSource)===TRAINER_SHA256,"existing trainer drift");
 const rows=prepareOwnerReceipts(datasetText,sourceTexts,digest);
 // Evaluate only the original pinned pure scorer body. No external data or code execution.
 const start=trainerSource.indexOf(" const norm="),end=trainerSource.indexOf(" const configs=",start);
 require(start>=0&&end>start,"pinned source boundary");
 const rawStart=trainerSource.indexOf(" const raw=",start),tokensStart=trainerSource.indexOf(" const toks=",rawStart);
 require(rawStart>start&&tokensStart>rawStart&&tokensStart<end,"pinned dataset boundary");
 const reuse=trainerSource.slice(start,rawStart)+trainerSource.slice(tokensStart,end);
 const run=new Function("inputRows",`const D=8192,epochs=8,seeds=[731,947];let rows=inputRows;
 `+reuse+`
 const configs=[["hypothesis",false],["pair",false],["relation",false],["relation",true]],cache={},trials=[];
 for(const [mode,factor] of configs){if(!cache[mode])cache[mode]=Object.fromEntries(Object.entries(rows).map(([k,rs])=>[k,rs.map(r=>features(r,mode))]));for(const seed of seeds)trials.push(train(mode,factor,seed,cache[mode]));}
 const chosen=configs.map(([mode,factor])=>trials.filter(t=>t.mode===mode&&t.factor===factor).sort((a,b)=>a.dev.nll-b.dev.nll||a.seed-b.seed)[0]);
 const winner=[...chosen].sort((a,b)=>a.dev.nll-b.dev.nll||a.seed-b.seed)[0];
 const report=t=>({mode:t.mode,factorized:t.factor,seed:t.seed,epoch:t.epoch,dev:t.dev,test:metrics(cache[t.mode].test.map(f=>predict(t.w,f,t.factor)),rows.test)});
 const normal=chosen.map(report),selected=report(winner);
 // Predeclared negative control: rotate balanced training labels within each
 // source family, keeping dev/test labels unchanged. Never select on test.
 const original=rows;rows={...original,train:original.train.map((r,i)=>({...r,y:original.train[Math.floor(i/6)*6+((i+1)%6)].y}))};
 const permuted=train("pair",false,731,cache.pair);rows=original;
 const negativeControl=report(permuted);
 return {selected,normal,negativeControl,updates:trials.reduce((n,t)=>n+t.updates,0)+permuted.updates,epochs,seeds,featureDimensions:D};
 `);
 const measured=run(rows);
 return {schema:"butler.owner-receipt-scope-diagnostic-result/v1",datasetSha256:DATASET_SHA256,trainerSha256:TRAINER_SHA256,
   counts:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.length])),families:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,new Set(v.map(r=>r.type)).size])),
   ...measured,baselineAllUnknown:{correct:rows.test.filter(r=>r.y===2).length,n:rows.test.length,decisiveAnswers:0},
   calibration:{status:"insufficient independent groups",threshold:1.01},activation:false,productionEligible:false,trainingAdmitted:false,
   externalModelCalls:0,limitations:["Exact owner-reported receipts, not independent human gold or host attestation.","Only 1 jointly held-out Factory/Native/Conductor dependency family; no independent statistical estimate or chronological out-of-sample claim.","Questions/negative alternatives are researcher-authored from historical sources; model may learn wording/label cues.","V8 source-body execution of existing scorer, no native Node CLI/weights export or Jev comparison."]};
}
