// Experimental, source-bound clause-applicability head. No provider or authority changes.
import {prepare,features,chunks,lexical,dense,decode64,softmax} from "./ownEncoder.mjs";
export function pooledFeatures(text){
 const ss=chunks(text),out=new Float64Array(1036);
 for(const s of ss){const v=features(s);for(let i=0;i<out.length;i++)out[i]+=v[i]/ss.length;}
 return Array.from(out);
}
function decodeF32(s,n){const raw=decode64(s);if(raw.length!==4*n)throw Error("tensor length");const v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);const x=Array.from({length:n},(_,i)=>v.getFloat32(4*i,true));if(!x.every(Number.isFinite))throw Error("non-finite encoder");return x;}
function unit(x){const n=Math.max(1e-8,Math.hypot(...x));return Array.from(x,v=>v/n);}
export function createClauseScorer(backbone,model){
 if(model?.schema!=="butler.clause-encoder/v1"||model.sourceBlob!==backbone.source.blob||!["frozen","fine_tuned","random_e2"].includes(model.arm)||model.w?.length!==396||!model.w.every(Number.isFinite)||!Number.isFinite(model.temperature)||model.temperature<=0||!Number.isFinite(model.threshold)||model.threshold<0||model.threshold>1.01||model.productionEligible!==false)throw Error("invalid experimental clause model");
 const l=prepare(backbone),w2=decodeF32(model.e2Weight,96*128),b2=decodeF32(model.e2Bias,96);
 const embed=t=>{const h=dense(l.e1,Float32Array.from(pooledFeatures(t)));return unit(dense({output:96,w:w2,bias:b2},h));};
 return function score(situation,clauses){
  if(typeof situation!=="string"||!situation.trim()||!Array.isArray(clauses)||clauses.length<2||clauses.length>100)throw Error("invalid clauses");
  const u=embed(situation);
  return clauses.map(c=>{const v=embed(c),x=[...lexical(situation,c),...u.map(a=>4*a),...v.map(a=>4*a),...u.map((a,i)=>4*Math.abs(a-v[i])),...u.map((a,i)=>16*a*v[i])];return x.reduce((s,a,i)=>s+a*model.w[i],0);});
 };
}
export function ownClauseProvider(backbone,model){
 const score=createClauseScorer(backbone,model);
 return {id:"own-clause-encoder-experimental",async decide(state,questions,assets){
  const t=Date.now();
  if(!Array.isArray(questions)||questions.length<1||questions.length>100||new Set(questions.map(q=>q.name)).size!==questions.length)throw Error("invalid batch");
  const refuse=q=>({name:q.name,kind:q.kind,refused:true});
  const valid=state?.task==="clause-applicability/v1"&&Object.keys(state).sort().join(",")==="situation,task"&&typeof state.situation==="string"&&!assets;
  let pairs=0;
  const answers=questions.map(q=>{if(!valid||q.kind!=="choice"||q.instructions!=="Which clause applies to the situation?")return refuse(q);
   const options=Object.entries(q.options??{});pairs+=options.length;
   if(pairs>400||options.length<2||options.length>100||options.some(([k,v])=>!k||typeof v!=="string"||!v.trim()))return refuse(q);
   try{const p=softmax(score(state.situation,options.map(x=>x[1])),model.temperature);const max=Math.max(...p);if(max<model.threshold||p.filter(x=>x===max).length!==1)return refuse(q);return{name:q.name,kind:"choice",choice:options[p.indexOf(max)][0],probabilities:Object.fromEntries(options.map(([k],i)=>[k,p[i]])),confidence:max};}catch{return refuse(q);}
  });
  return {provider:"own-clause-encoder-experimental",model:"warpfield-v2-clause-transfer-v1",answers,usage:{inputTokens:0,cachedTokens:0},ms:Date.now()-t};
 }};
}
