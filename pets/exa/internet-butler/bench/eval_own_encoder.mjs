#!/usr/bin/env node
// Replay only. This never trains on the historical judge labels, nor makes provider calls.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { makeFeaturizer, logits, softmax, grade, corpus, fitHead, calibrate, ownEncoderProvider } from "../src/decide/ownEncoder.mjs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sha=s=>createHash("sha256").update(s).digest("hex");
const backboneRaw=read("./models/warpfield-v2-encoder.json"),headsRaw=read("./models/own-evidence-heads-v1.json");
const backbone=JSON.parse(backboneRaw),heads=JSON.parse(headsRaw);
const refs=[];
let rows=[],a=[],b=JSON.parse(read("./judge/openai_labels.json"));
for(let i=0;i<16;i++){
 const raw=read("./judge/batch"+i+".json"),lab=read("./judge/labels"+i+".json");
 refs.push({batch:i,sourceSha256:sha(raw),labelSha256:sha(lab)});
 rows.push(...JSON.parse(raw));a.push(...JSON.parse(lab));
}
const hmap=new Map(a.map(x=>[x.item,x])),gmap=new Map(b.map(x=>[x.item,x]));
if(rows.length!==380||new Set(rows.map(x=>x.item)).size!==380)throw Error("unexpected historical dataset");
const selected=rows.flatMap(r=>{
 const h=hmap.get(r.item),g=gmap.get(r.item);
 if(!h||!g||h.states_rule!==g.states_rule||h.contradicts!==g.contradicts)return [];
 return [{id:r.item,claim:r.reference_rule,evidence:String(r.highlights).slice(0,1500),label:h.contradicts?1:h.states_rule==="yes"?0:2}];
});
const f=makeFeaturizer(backbone);
const report={schema:"butler.encoder-external-replay/v1",at:new Date().toISOString(),node:process.version,source:backbone.source,modelSha256:sha(backboneRaw),headSha256:sha(headsRaw),dataset:{n:rows.length,agreed:selected.length,excluded:rows.length-selected.length,refs,openaiLabelsSha256:sha(read("./judge/openai_labels.json")),rubric:"supports = unanimous states_rule yes unless both contradict; contradicts = unanimous contradicts; all other unanimous = unknown; first 1500 characters like historical benchmark",qualification:"historical dual-model agreement, not human truth; fixed external transfer test; not used in training or calibration"},arms:{},externalRequests:0,providerCostsUsd:0};
for(const [mode,head] of Object.entries(heads)){
 const ms=[];const ps=selected.map(r=>{const t=performance.now();const p=softmax(logits(f(r.claim,r.evidence,mode),head),head.temperature);ms.push(performance.now()-t);return p;});
 const q=p=>ms.slice().sort((a,b)=>a-b)[Math.ceil(ms.length*p)-1];
 report.arms[mode]={...grade(ps,selected.map(r=>r.label),head.threshold),threshold:head.threshold,amortizedFeatureCache:true,ms:{p50:q(.5),p95:q(.95)},supportVsOther:{n:selected.length,brier:ps.reduce((s,p,i)=>s+(p[0]-Number(selected[i].label===0))**2,0)/ps.length,accuracy:ps.filter((p,i)=>(p[0]>=.5)===(selected[i].label===0)).length/ps.length}};
}
report.uniform=grade(selected.map(()=>[1/3,1/3,1/3]),selected.map(r=>r.label));
console.log(JSON.stringify(report,null,2));
