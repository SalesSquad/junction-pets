/** New external source-disjoint document cohort: compare unchanged rankers. */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {lexicalRank,finnishNominalRank} from "../src/memory/ranking.ts";
export const fixtureSha256="3e56dbac20cff8692181d7bb9c5f0d86c9fd8b17a918577203e6da9899c248a0";
const hash=b=>createHash("sha256").update(b).digest("hex");
const ratio=(n,d)=>d?Number((n/d).toFixed(6)):null;
const arms={lexical:(q,d)=>lexicalRank(q,d),finnish:(q,d)=>finnishNominalRank(q,d,"fi")};
export function grade(row,rank){
 const pos=row.gold===null?0:rank.indexOf(row.gold)+1;
 return {known:row.gold!==null,ranked:rank.length>0,correctTop1:pos===1,hit3:pos>0&&pos<=3,
  wrongKnownTop1:row.gold!==null&&rank.length>0&&pos!==1,unknownRanked:row.gold===null&&rank.length>0};
}
export function metrics(rows){
 const count=k=>rows.filter(x=>x[k]).length,known=count("known"),unknown=rows.length-known,ranked=count("ranked"),correct=count("correctTop1"),wrongKnown=count("wrongKnownTop1"),unknownRanked=count("unknownRanked");
 if(ranked!==correct+wrongKnown+unknownRanked)throw Error("grade accounting");
 return {rows:rows.length,known,unknown,ranked,correctTop1:correct,hit3:count("hit3"),wrongKnownTop1:wrongKnown,unknownRanked,
  precision:ratio(correct,ranked),knownRecall:ratio(correct,known),unknownRecall:ratio(unknown-unknownRanked,unknown),coverage:ratio(ranked,rows.length),
  wrongRankRate:ratio(wrongKnown+unknownRanked,ranked)};
}
export function runPud(bytes){
 if(hash(bytes)!==fixtureSha256)throw Error("unrecognized frozen fixture");
 const fixture=JSON.parse(bytes);
 if(fixture.rows.length!==512||fixture.trainingEligible!==false)throw Error("invalid cohort");
 const ids=new Set(),pairs=new Map();
 for(const row of fixture.rows){
  if(ids.has(row.id)||row.docs.length!==3||new Set(row.docs.map(x=>x.id)).size!==3)throw Error("invalid fixture identity");
  ids.add(row.id);const key=row.id.split(":")[0],members=pairs.get(key)??[];members.push(row);pairs.set(key,members);
 }
 for(const [key,members] of pairs){
  const p=members.find(r=>r.id===key+":present"),m=members.find(r=>r.id===key+":missing");
  if(members.length!==2||!p||!m||p.query!==m.query||p.genre!==m.genre||p.sourceGroup!==m.sourceGroup||m.gold!==null||p.gold!==p.sourceGroup||
     !p.docs.some(x=>x.id===p.gold)||m.docs.some(x=>x.id===p.gold)||m.docs.filter(x=>p.docs.some(y=>x.id===y.id)).length!==2)throw Error("invalid withdrawal pairing");
 }
 if(pairs.size!==256||new Set(fixture.rows.map(x=>x.query)).size!==256)throw Error("duplicate lemma group");
 const observations=fixture.rows.map(row=>{
  const docs=row.docs.map(({id,text})=>({id,text})),ranks=Object.fromEntries(Object.entries(arms).map(([k,f])=>[k,f(row.query,docs)]));
  if(ranks.lexical.length&&JSON.stringify(ranks.lexical)!==JSON.stringify(ranks.finnish))throw Error("incumbent exact rank changed");
  return {id:row.id,genre:row.genre,sourceGroup:row.sourceGroup,arms:Object.fromEntries(Object.entries(ranks).map(([k,r])=>[k,grade(row,r)]))};
 });
 const results=Object.fromEntries(["all","news","wikipedia"].map(genre=>{
  const rows=observations.filter(r=>genre==="all"||r.genre===genre);
  return [genre,Object.fromEntries(Object.keys(arms).map(arm=>[arm,metrics(rows.map(r=>r.arms[arm]))]))];
 }));
 const passed=["news","wikipedia"].every(genre=>{const a=results[genre].lexical,b=results[genre].finnish;
  return b.correctTop1>a.correctTop1&&b.unknownRanked-a.unknownRanked<=4&&b.wrongKnownTop1-a.wrongKnownTop1<=4;});
 return {schema:"butler.finnish-pud-document-results/v1",fixtureSha256,source:{revision:fixture.revision,sha256:fixture.sourceSha256,licenseSha256:fixture.licenseSha256,
  sourceDocuments:fixture.sourceDocuments,uniquePriorLemmaExclusions:fixture.uniquePriorLemmaExclusions,excludedExactTextOverlapDocuments:fixture.excludedExactTextOverlapDocuments,
  positiveDocumentFamilies:fixture.positiveDocumentFamilies},cohort:"new public project/2017 source distinct from prior 2014 FTB origin; no blind release holdout",
  labelKind:fixture.labelKind,metricScope:"nonempty top1 as a diagnostic lexical identity prediction only; not evidence support",thresholds:"unchanged FTB bounded gate; each genre improves hit1, <=4 new unknown ranks and <=4 new wrong known top1",
  noFit:true,trainingEligible:false,productionEligible:false,blindReleaseHoldout:false,networkCalls:0,boundedDiagnosticPassed:passed,results,observations};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(runPud(readFileSync(process.argv[2])),null,2));
