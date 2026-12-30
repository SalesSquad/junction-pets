// Native-only research replay for the existing AXIOM Butler binary. No new model runtime.
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,lstatSync,chmodSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {performance} from "node:perf_hooks";
import {validateEvidenceDatasets} from "./validate_evidence_datasets.mjs";
import {compileCases,summarize} from "./evidence_shift_shadow_core.mjs";
const hash=b=>createHash("sha256").update(b).digest("hex");
const pin=(path,sha,max)=>{if(!/^[a-f0-9]{64}$/.test(sha)||!lstatSync(path).isFile()||lstatSync(path).size>max)throw Error("artifact bounds");const b=readFileSync(path);if(b.length>max||hash(b)!==sha)throw Error("artifact identity");return b;};
const u=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const str=s=>{const b=Buffer.from(s,"utf8");return Buffer.concat([u(b.length),b]);};
const UNKNOWN="Insufficient evidence to decide";
function tensors(model){
 if(model.schema!=="butler.typed-encoder/v2"||model.productionEligible!==false||JSON.stringify(model.dimensions)!=="[4096,32,4,48]")throw Error("model contract");
 const arrays=model.arrays, shapes={E:[4096,32],W:[140,48],b:[48],v:[48]};
 if(Object.keys(arrays).sort().join()!=="E,W,b,v")throw Error("tensor keys");
 const out={};
 for(const [k,shape] of Object.entries(shapes)){
  const a=arrays[k],n=shape.reduce((x,y)=>x*y,1);
  if(JSON.stringify(a.shape)!==JSON.stringify(shape)||typeof a.f32le!=="string")throw Error("tensor shape");
  const raw=Buffer.from(a.f32le,"base64"),be=Buffer.alloc(n*4);
  if(raw.length!==n*4||raw.toString("base64")!==a.f32le)throw Error("tensor bytes");
  for(let i=0;i<n;i++){const f=raw.readFloatLE(i*4);if(!Number.isFinite(f)||Math.abs(f)>1e8)throw Error("tensor finite");be.writeFloatBE(f,i*4);}
  out[k]=be;
 }
 return [Buffer.concat([Buffer.from("AXBUTL01"),out.E]),Buffer.concat([Buffer.from("AXDENSE1"),Buffer.from([4,1]),u(140),u(48),u(1),out.W,out.b,out.v,Buffer.alloc(4)])];
}
function wire(cases,reverse=false){
 const parts=[Buffer.from("AXBTXT01"),u(cases.length)];
 for(const c of cases){const options=Object.values(c.question.options);if(reverse)options.reverse();options.push(UNKNOWN);parts.push(str(c.source),str(c.question.instructions),u(options.length),...options.map(str));}
 return Buffer.concat(parts);
}
function decode(raw,cases,cal){
 if(raw.length!==cases.length*16||!Number.isFinite(cal.temperature)||cal.temperature<=0||!Number.isFinite(cal.threshold)||cal.threshold<0||cal.threshold>1.01)throw Error("score contract");
 const labels=["supported","refuted","conflict","unknown"];
 return cases.map((c,i)=>{
  const z=labels.map((_,j)=>raw.readFloatBE((i*4+j)*4));
  if(z.some(v=>!Number.isFinite(v)))throw Error("nonfinite score");
  const max=Math.max(...z),e=z.map(v=>Math.exp((v-max)/cal.temperature)),sum=e.reduce((a,b)=>a+b,0),p=e.map(v=>v/sum),tops=labels.filter((_,j)=>p[j]===Math.max(...p));
  const label=tops.length===1?tops[0]:"tie";
  return {id:c.id,label,abstain:label==="tie"||label==="unknown"||Math.max(...p)<cal.threshold};
 });
}
const quantile=(xs,q)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*q)-1];
const [binary,binarySha,modelPath,modelSha,datasetPath,datasetSha,...extra]=process.argv.slice(2);
if((extra.length!==0&&!(extra.length===1&&extra[0]==="--cross-task-raw"))||!datasetSha)throw Error("usage: binary binarySha model modelSha dataset datasetSha [--cross-task-raw]");
const crossTaskRaw=extra.length===1;
const bin=pin(binary,binarySha,16*1024*1024),model=JSON.parse(pin(modelPath,modelSha,4*1024*1024)),bytes=pin(datasetPath,datasetSha,2*1024*1024);
const validation=validateEvidenceDatasets([{schema:"butler.evidence-shift/v1",bytes,expectedSha256:datasetSha}]);
if(validation.structuralValidation!=="passed"||validation.trainingAdmitted!==false||validation.productionEligible!==false)throw Error("dataset validation");
const cal=crossTaskRaw?{temperature:1,threshold:1.01}:model.calibration?.choice;
if(!cal||!crossTaskRaw&&!model.trainedKinds?.includes("choice"))throw Error("explicit cross-task diagnostic required");
const data=JSON.parse(bytes),[embedding,head]=tensors(model),root=mkdtempSync(join(tmpdir(),"butler-native-replay-"));
try {
 const exe=join(root,"runner"),emb=join(root,"embedding"),headPath=join(root,"head");
 writeFileSync(exe,bin,{mode:0o700,flag:"wx"});chmodSync(exe,0o700);
 writeFileSync(emb,embedding,{flag:"wx"});writeFileSync(headPath,head,{flag:"wx"});
 let n=0;
 function run(cases,reverse=false){
  const input=join(root,"input-"+n),output=join(root,"output-"+n++);
  writeFileSync(input,wire(cases,reverse),{flag:"wx"});
  const t=performance.now();execFileSync(exe,["--text",emb,headPath,input,output],{cwd:root,env:{LANG:"C"},timeout:15000,stdio:"ignore"});
  const ms=performance.now()-t,raw=readFileSync(output);
  if(raw.length!==cases.length*16)throw Error("native score shape");
  return {raw,ms};
 }
 const result={schema:"butler.evidence-shift-native-replay/v1",modelSha256:modelSha,datasetSha256:datasetSha,binarySha256:binarySha,trainingAdmitted:false,productionEligible:false,independentGoldCount:0,activation:false,crossTaskRaw,trainedKinds:model.trainedKinds,results:{}};
 for(const split of ["dev","test"]){
  const cases=compileCases(data,split),original=run(cases),reverse=run(cases,true);
  let permutationMaxDelta=0;
  for(let i=0;i<cases.length;i++)for(let j=0;j<4;j++)permutationMaxDelta=Math.max(permutationMaxDelta,Math.abs(original.raw.readFloatBE((i*4+j)*4)-reverse.raw.readFloatBE((i*4+(j===3?3:2-j))*4)));
  const timing=[];
  for(let i=0;i<20;i++){const r=run(cases);if(!r.raw.equals(original.raw))throw Error("batch repeat drift");timing.push(r.ms);}
  const seq=[];let seqMs=0;for(const c of cases){const r=run([c]);seq.push(r.raw);seqMs+=r.ms;}
  if(!Buffer.concat(seq).equals(original.raw))throw Error("single vs batch drift");
  if(permutationMaxDelta!==0)throw Error("option permutation drift");
  result.results[split]={...summarize(cases,decode(original.raw,cases,cal)),scoreSha256:hash(original.raw),batchRepeats:20,exactBatchSingleParity:true,permutationMaxDelta,batchP50Ms:quantile(timing,.5),batchP95Ms:quantile(timing,.95),sequentialProcessMs:seqMs,notes:"Process wall time includes binary startup; no original Python parity claim."};
 }
 process.stdout.write(JSON.stringify(result,null,2)+"\n");
}finally{rmSync(root,{recursive:true,force:true});}
