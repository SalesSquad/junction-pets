#!/usr/bin/env node
// Retrospective, fixed-candidate source retrieval. No API calls or learning.
// "citation" and "keywords" use answer-bearing hand-written queries: oracle only.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { canonicalJson } from "../src/lib/council.ts";
import { lexicalRank, reciprocalRankFusion } from "../src/memory/ranking.ts";
import { isLegalTextUrl } from "../src/warrant/sources.ts";
const here=new URL("./",import.meta.url), sha=s=>createHash("sha256").update(s).digest("hex");
const inputs={};
function read(path){const b=readFileSync(new URL(path,here));inputs[path]=sha(b);return JSON.parse(b);}
const items=[], h=new Map(),g=new Map(read("judge/openai_labels.json").map(x=>[x.item,x]));
for(let i=0;i<16;i++){items.push(...read("judge/batch"+i+".json"));for(const l of read("judge/labels"+i+".json"))h.set(l.item,l);}
const map=read("judge/keymap.json"), spec=read("errands.json");
if(items.length!==380||h.size!==380||g.size!==380||map.keys.length!==380||new Set(items.map(x=>x.item)).size!==380)throw Error("unexpected original corpus");
const arms=["question","auto_en","keywords","citation"];
const groups=new Map();
for(const x of items){
 const [id,arm,rankText]=map.keys[x.item].split("|"), rank=Number(rankText);
 const e=spec.errands.find(z=>z.id===id);
 if(!e||!arms.includes(arm)||!Number.isInteger(rank)||rank<0||rank>4||x.question!==e.question)throw Error("bad original join");
 let q=groups.get(id);if(!q)groups.set(id,q={id,question:e.question,jurisdiction:x.jurisdiction,docs:new Map(),lanes:Object.fromEntries(arms.map(a=>[a,[]]))});
 const key=sha(canonicalJson({url:x.url,title:x.title,highlights:x.highlights}));
 const labels=[h.get(x.item),g.get(x.item)];if(labels.some(l=>!l))throw Error("missing labels");
 const d=q.docs.get(key)??{id:key,url:x.url,title:x.title,highlights:x.highlights,labels:[]};
 // Exact duplicate excerpts are a single candidate; disagreement across
 // annotations stays unconfirmed. No label is used in ranking.
 d.labels.push(...labels);q.docs.set(key,d);q.lanes[arm].push({id:key,rank});
}
if(groups.size!==19)throw Error("expected 19 errands");
const distinct=xs=>[...new Set(xs)];
const rr=lanes=>reciprocalRankFusion(lanes).map(([id])=>id);
const perErrand=[];let totalRankingMs=0;
for(const q of groups.values()){
 const t=performance.now();
 const lane=Object.fromEntries(arms.map(a=>[a,q.lanes[a].sort((x,y)=>x.rank-y.rank).map(x=>x.id)]));
 if(arms.some(a=>lane[a].length!==5))throw Error("incomplete search arm");
 const union=distinct([...lane.question,...lane.auto_en]);
 const textDocs=ids=>ids.map(id=>({id,text:q.docs.get(id).title+" "+q.docs.get(id).highlights}));
 const lex=lexicalRank(q.question,textDocs(union));
 const questionLex=lexicalRank(q.question,textDocs(lane.question));
 // A legal-looking URL is a retrieval hint, not a legal-text acceptance rule.
 const legalLane=rr([lane.question,lane.auto_en]).filter(id=>isLegalTextUrl(q.docs.get(id).url));
 const candidates={
  question:distinct(lane.question),
  autoRewrite:distinct(lane.auto_en),
  questionLexical:distinct([...questionLex,...lane.question]).slice(0,5),
  twoQueryUnion:union,
  twoQueryRrf:rr([lane.question,lane.auto_en]).slice(0,5),
  twoQueryRrfLexical:rr([lane.question,lane.auto_en,lex]).slice(0,5),
  twoQueryRrfAuthorityHint:rr([lane.question,lane.auto_en,lex,legalLane]).slice(0,5),
  oracleCitation:distinct(lane.citation),
  oracleFourQueryRrf:rr(arms.map(a=>lane[a])).slice(0,5),
 };
 totalRankingMs+=performance.now()-t;
 const score=(ids)=>{
  const docs=ids.map(id=>q.docs.get(id));
  const yes=d=>d.labels.every(l=>l.states_rule==="yes"&&l.contradicts===false&&l.jurisdiction_match===true);
  const legal=d=>yes(d)&&d.labels.every(l=>l.source_type==="legal_text");
  const adverse=d=>d.labels.some(l=>l.contradicts===true);
  return {candidates:docs.length,ruleTop1:docs.length&&yes(docs[0])?1:0,ruleHit:Number(docs.some(yes)),legalHit:Number(docs.some(legal)),ruleCount:docs.filter(yes).length,legalCount:docs.filter(legal).length,contradictionCount:docs.filter(adverse).length};
 };
 perErrand.push({id:q.id,jurisdiction:q.jurisdiction,uniqueQuestionRewrite:union.length,results:Object.fromEntries(Object.entries(candidates).map(([k,v])=>[k,score(v)]))});
}
const modes=Object.keys(perErrand[0].results);
const totals=Object.fromEntries(modes.map(mode=>[mode,Object.fromEntries(Object.keys(perErrand[0].results[mode]).map(field=>[field,perErrand.reduce((s,x)=>s+x.results[mode][field],0)]))]));
const contrasts={};
for(const mode of ["twoQueryRrf","twoQueryRrfLexical","twoQueryRrfAuthorityHint"]){
 const x=perErrand.map(r=>r.results[mode].legalHit-r.results.question.legalHit);
 contrasts[mode]={wins:x.filter(n=>n>0).length,ties:x.filter(n=>n===0).length,losses:x.filter(n=>n<0).length};
}
const report={schema:"butler-source-retrieval-replay/v1",corpus:{rows:380,errands:19,sourceRun:map.run,labels:"strict two-model consensus on exact captured excerpt and jurisdiction; disagreements are not confirmed, no human gold"},inputs,method:"fixed RRF k=60, lexical BM25, legal URL hint only; no reference rule used by deployable arms; no tuning",limits:"all 19 historical questions are English; closed 2-query candidate pool, not independent provision discovery, not new live search; oracle arms answer-bearing; no promotion",totals,contrasts,rankingTimeMs:totalRankingMs,networkCalls:0,providerCostUsd:0,perErrand};
const output=process.argv.find(s=>s.startsWith("--output="))?.slice(9);
if(!output||existsSync(output))throw Error("explicit new --output=... required");
writeFileSync(output,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({...report,inputs:undefined,perErrand:undefined},null,2));
