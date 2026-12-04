#!/usr/bin/env node
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pooledFeatures} from "../src/decide/clauseEncoder.mjs";
import {lexical} from "../src/decide/ownEncoder.mjs";
const path=new URL("./situations/pilot.jsonl",import.meta.url),raw=readFileSync(path,"utf8");
const out=process.argv[2];if(!out)throw Error("output path required");
const rows=raw.trim().split("\n").map(JSON.parse).map((r,i)=>({...r,index:i})).filter(r=>r.generatorRecovers===true);
const vectors=[],seen=new Map();
const key=text=>{if(!seen.has(text)){seen.set(text,vectors.length);vectors.push(pooledFeatures(text));}return seen.get(text)};
const records=rows.map(r=>({index:r.index,gid:r.gid,lang:r.lang,jurisdiction:r.jurisdiction,family:r.gid.replace(/-\d{4}-\d{2}-\d{2}$/,""),clauseDigests:r.clauses.map(c=>createHash("sha256").update(c.toLowerCase().replace(/\s+/gu," ").trim()).digest("hex")),gold:r.clauses.flatMap((c,i)=>c===r.clauses[r.target]?[i]:[]),u:key(r.question),v:r.clauses.map(key),lex:r.clauses.map(c=>lexical(r.question,c))}));
// Optional retrieval pretraining. Only externally supplied TRAIN indices are admitted.
// Source-clause origin is a known label, not a claim that the pseudo-query is a real legal situation.
const augment=[];
if(process.argv[3]){
 const admitted=new Set(JSON.parse(readFileSync(process.argv[3],"utf8")));
 const sets=new Set();
 for(const r of rows.filter(x=>admitted.has(x.index))){
  const sig=r.clauses.join("\u0000");if(sets.has(sig))continue;sets.add(sig);
  for(let i=0;i<r.clauses.length;i++){
   const words=r.clauses[i].split(/\s+/gu).filter(Boolean);
   if(words.length<6)continue;
   for(let variant=0;variant<4;variant++){
    const seed=Number.parseInt(createHash("sha256").update(r.gid+":"+i+":"+variant).digest("hex").slice(0,8),16);let s=seed;
    const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
    const kept=words.filter((w,j)=>j===0||rnd()>(variant===3?.5:.2+variant*.08));
    if(kept.length<5)continue;
    const text=kept.join(" ");
    const gold=r.clauses.flatMap((x,k)=>x===r.clauses[i]?[k]:[]);
    augment.push({index:r.index,gid:r.gid,family:r.gid.replace(/-\d{4}-\d{2}-\d{2}$/,""),kind:"retrieval_augmentation",gold,u:key(text),v:r.clauses.map(key),lex:r.clauses.map(cl=>lexical(text,cl))});
   }
  }
 }
}
writeFileSync(out,JSON.stringify({schema:"butler.clause-inputs/v1",sourceSha256:createHash("sha256").update(raw).digest("hex"),rows:records,augment,vectors}));
