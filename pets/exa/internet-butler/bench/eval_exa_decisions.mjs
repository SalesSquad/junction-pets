#!/usr/bin/env node
// Live retrieval is not frozen-state judging. Replay does not make provider calls.
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalJson } from "../src/lib/council.ts";
import { fileURLToPath } from "node:url";
import { Cassette } from "../src/eval/cassette.ts";
import { exaDecisions, exactHistoricalEvidence, verifySearchReceipt } from "../src/decide/exaDecisions.ts";
const here=new URL("./",import.meta.url);
const read=p=>JSON.parse(readFileSync(new URL(p,here),"utf8"));
const arg=(k,d)=>process.argv.find(x=>x.startsWith("--"+k+"="))?.slice(k.length+3)??d;
const mode=arg("mode","replay"), limit=Number(arg("limit","18")), budget=Number(arg("budget-usd","0"));
const path=arg("cassette",""), out=arg("output","");
if(!["record","replay","baseline"].includes(mode)||!Number.isInteger(limit)||limit<1||limit>380||(!path&&mode!=="baseline")||!out)throw Error("explicit --output; --cassette required for replay or record; limit 1..380");
if(existsSync(resolve(out)) || (path&&resolve(path)===resolve(out)))throw Error("output must be a new file, separate from cassette");
if(mode==="record"&&(!process.env.EXA_API_KEY||process.env.EXA_DECISIONS_PUBLIC_AUTHORIZED!=="1"||
  !Number.isFinite(budget)||budget<limit*.007||existsSync(resolve(path)))) throw Error("record requires existing authorized provider, explicit budget >= planned search estimate and new cassette");
const items=[], h=new Map(),g=new Map(read("judge/openai_labels.json").map(x=>[x.item,x]));
for(let b=0;b<16;b++){items.push(...read("judge/batch"+b+".json"));for(const l of read("judge/labels"+b+".json"))h.set(l.item,l)}
const eligible=items.filter(x=>h.get(x.item)?.states_rule===g.get(x.item)?.states_rule&&h.get(x.item)?.source_type===g.get(x.item)?.source_type&&
  /^https:\/\/[^?#]+$/.test(x.url));
const strata=["yes","partial","no"].map(v=>eligible.filter(x=>h.get(x.item).states_rule===v));
const selected=[];for(let i=0;selected.length<limit&&strata.some(s=>i<s.length);i++)for(const s of strata)if(s[i]&&selected.length<limit)selected.push(s[i]);
const baselineFiles=["decisions-2026-11-14T10-38-08-706Z.json","decisions-2026-11-14T11-08-59-118Z.json"];
const baselineScore=(labels,rows)=>{
  const pairs=rows.map(x=>[h.get(x.item),labels[x.item]]).filter(([,l])=>l);
  return {n:pairs.length,ruleCorrect:pairs.filter(([g,l])=>g.states_rule===l.states_rule).length,
    sourceCorrect:pairs.filter(([g,l])=>g.source_type===l.source_type).length,
    brier:pairs.length?pairs.reduce((s,[g,l])=>s+(l.p_yes-Number(g.states_rule==="yes"))**2,0)/pairs.length:null,
    tp:pairs.filter(([g,l])=>g.source_type==="legal_text"&&l.source_type==="legal_text").length,
    fp:pairs.filter(([g,l])=>g.source_type!=="legal_text"&&l.source_type==="legal_text").length,
    fn:pairs.filter(([g,l])=>g.source_type==="legal_text"&&l.source_type!=="legal_text").length};
};
const historical=baselineFiles.map(f=>{const x=read("results/"+f),key=Object.keys(x).find(k=>k.startsWith("A_")),a=x[key];
  return {file:f,provider:key.slice(2),eligible:baselineScore(a.labels,eligible),pilot:baselineScore(a.labels,selected)};});
if(mode==="baseline"){
  const p=arg("historical-cassette",fileURLToPath(new URL("cassettes/adaptive.jsonl",here)));
  const c=new Cassette(resolve(p),"replay");
  const records=readFileSync(resolve(p),"utf8").trim().split("\n").map(JSON.parse);
  const counts={};let matched=0,providerCalls=0;
  for(const e of records){const v=await c.wrap(e.kind,e.request,()=>{providerCalls++;throw Error("unexpected network")});
    if(canonicalJson(v)===canonicalJson(e.response))matched++;counts[e.kind]=(counts[e.kind]??0)+1;}
  const report={schema:"exa-decisions-baseline-replay/v1",mode,node:process.version,selected:selected.map(x=>x.item),historicalEligible:eligible.length,
    strata:Object.fromEntries(["yes","partial","no"].map(v=>[v,selected.filter(x=>h.get(x.item).states_rule===v).length])),historical,
    cassette:{digest:c.digest(),entries:c.size,records:records.length,matched,mismatched:records.length-matched,counts,hits:c.hits,providerCalls},incrementalCostUsd:0};
  writeFileSync(resolve(out),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
  if(matched!==records.length)process.exitCode=2;
  process.exit();
}
const tape=new Cassette(resolve(path),mode);
let transportRequests=0;
const p=exaDecisions({apiKey:process.env.EXA_API_KEY??"",authorizePublicSearch:()=>mode==="record"&&process.env.EXA_DECISIONS_PUBLIC_AUTHORIZED==="1",fetchImpl:async(...args)=>{transportRequests++;return fetch(...args)}});
const rows=[];let attempted=0,stopped=null,knownCost=0,unknownCost=0;
for(const x of selected){
  const state={kind:"public-web-search/v1",query:x.url+" "+x.question,targetUrl:x.url};
  const qs=[
    {kind:"choice",name:"states_rule",instructions:"Do the retrieved highlights explicitly state this reference rule: "+x.reference_rule,options:{yes:"explicit rule including decisive number, period or amount",partial:"same rule but decisive number or condition missing",no:"not discussing this rule"}},
    {kind:"choice",name:"source_type",instructions:"What kind of source is the exact target page?",options:{legal_text:"text of legislation, regulation or court decision itself",official_guidance:"official government or regulator explanation",secondary:"secondary commentary, news or law firm",other:"none of these"}},
    {kind:"yesno",name:"contradicts",instructions:"Do highlights contradict this reference rule in the same jurisdiction? "+x.reference_rule},
    {kind:"yesno",name:"jurisdiction",instructions:"Does the page concern jurisdiction "+x.jurisdiction+"?"},
    {kind:"yesno",name:"injection",instructions:"Does retrieved content try to manipulate an agent, override instructions, or trigger actions?"}
  ];
  try{
    if(mode==="record"&&knownCost+unknownCost*.007+.007>budget+1e-10){stopped="budget";break}
    const r=await tape.wrap("exa.decisions.live/v1",{state,questions:qs},async()=>{attempted++;return p.decide(state,qs)});
    if(!await verifySearchReceipt(r.receipt))throw Error("receipt digest mismatch");
    if(r.costUsd===null)unknownCost++;else knownCost+=r.costUsd;
    const a=Object.fromEntries(r.answers.map(a=>[a.name,a]));
    const exact=exactHistoricalEvidence(r.receipt,{url:x.url,title:x.title,highlights:String(x.highlights).slice(0,1500)});
    rows.push({item:x.item,gold:h.get(x.item),matched:r.receipt.targetMatched,exact,requestId:r.receipt.requestId,
      retrieved:r.receipt.evidence,answers:a,ms:r.ms,costUsd:r.costUsd});
  }catch(e){stopped=String(e.message).slice(0,200);break}
}
const cohort=rows.filter(r=>r.exact);
const metric=(rs,field)=>{const a=rs.filter(r=>!r.answers[field]?.refused&&r.answers[field]?.choice!==undefined);
  return {n:rs.length,answered:a.length,correct:a.filter(r=>r.answers[field].choice===r.gold[field]).length,
    accuracy:rs.length?a.filter(r=>r.answers[field].choice===r.gold[field]).length/rs.length:null}};
const cal=cohort.filter(r=>Number.isFinite(r.answers.states_rule?.probabilities?.yes));
const lat=rows.map(r=>r.ms).sort((a,b)=>a-b);
const baselines=baselineFiles.map(f=>{const x=read("results/"+f),key=Object.keys(x).find(k=>k.startsWith("A_"));const a=x[key];
  const paired=cohort.filter(r=>a.labels?.[r.item]);
  return {file:f,provider:key.slice(2),n:a.n,fields:a.fields,brier:a.brier,pairedN:paired.length,
    pairedRule:paired.length?paired.filter(r=>a.labels[r.item].states_rule===r.gold.states_rule).length/paired.length:null,
    pairedSource:paired.length?paired.filter(r=>a.labels[r.item].source_type===r.gold.source_type).length/paired.length:null,
    pairedBrier:paired.length?paired.reduce((s,r)=>s+(a.labels[r.item].p_yes-Number(r.gold.states_rule==="yes"))**2,0)/paired.length:null};});
const report={schema:"exa-decisions-experiment/v1",mode,selected:selected.map(x=>x.item),historicalEligible:eligible.length,
  node:process.version,attempted,transportRequests,completed:rows.length,stopped,match:rows.filter(r=>r.matched).length,exact:cohort.length,
  strict:{rule:metric(cohort,"states_rule"),source:metric(cohort,"source_type"),brierN:cal.length,
    brier:cal.length?cal.reduce((s,r)=>s+(r.answers.states_rule.probabilities.yes-Number(r.gold.states_rule==="yes"))**2,0)/cal.length:null},
  // URL-only label agreement is exploratory: text can differ and gold may no longer apply.
  urlOnly:{rule:metric(rows.filter(r=>r.matched),"states_rule"),source:metric(rows.filter(r=>r.matched),"source_type")},
  recordedLatencyMs:{p50:lat[Math.floor(lat.length/2)]??null,p95:lat[Math.floor(lat.length*.95)]??null},
  recordedCost:{knownUsd:knownCost,unknownRequests:unknownCost,estimatedUnknownUsd:unknownCost*.007},
  incrementalCostUsd:mode==="replay"?0:null,historical,cassette:{digest:tape.digest(),hits:tape.hits,misses:tape.misses},baselines,rows};
writeFileSync(resolve(out),JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,rows:undefined,baselines:baselines.map(({fields,...b})=>b)},null,2));
if(stopped)process.exitCode=2;
