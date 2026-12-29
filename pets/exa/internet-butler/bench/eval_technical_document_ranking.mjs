/** Fixed exact anchor-location diagnostic; no semantic relevance or support. */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {lexicalRank,technicalDocumentRank} from "../src/memory/ranking.ts";
const fixtureSha256="814e4bcd91d39eb4efeb16cafc126474d6185b613f66b29028ff48f17720f1f7";
const bytes=readFileSync(process.argv[2]);if(createHash("sha256").update(bytes).digest("hex")!==fixtureSha256)throw Error("unrecognized frozen input");
const data=JSON.parse(bytes),docs=new Map(data.documents.map(x=>[x.id,{id:x.id,text:x.text}]));
if(data.rows.length!==204||data.anchorGroups!==51||data.trainingEligible!==false)throw Error("cohort mismatch");
const rows=data.rows.map(r=>{
 const pool=r.candidateIds.map(id=>docs.get(id));if(pool.some(x=>!x))throw Error("missing doc");
 const lexical=lexicalRank(r.query,pool),candidate=technicalDocumentRank(r.query,pool,"en");
 if(JSON.stringify(candidate.rankedIds.slice(0,lexical.length))!==JSON.stringify(lexical))throw Error("exact rank prefix changed");
 return {id:r.id,queryKind:r.queryKind,known:r.gold!==null,lexical,candidate,gold:r.gold};
});
const ratio=(n,d)=>d?Number((n/d).toFixed(6)):null;
const result={};
for(const group of ["all","literal","spaced"]){
 const list=rows.filter(x=>group==="all"||x.queryKind===group);
 const known=list.filter(x=>x.known),missing=list.filter(x=>!x.known);
 const baseline=known.filter(x=>x.lexical[0]===x.gold).length,ranked=known.filter(x=>x.candidate.rankedIds[0]===x.gold).length;
 const accepted=known.filter(x=>x.candidate.discovery.candidateId===x.gold).length,
 wrongKnown=known.filter(x=>x.candidate.discovery.candidateId!==null&&x.candidate.discovery.candidateId!==x.gold).length,
 falseUnknown=missing.filter(x=>x.candidate.discovery.candidateId!==null).length;
 result[group]={known:known.length,missing:missing.length,baseline:{hit1:baseline,hit3:known.filter(x=>x.lexical.slice(0,3).includes(x.gold)).length,
  missingNonempty:missing.filter(x=>x.lexical.length).length,wrongKnown:known.filter(x=>x.lexical.length&&x.lexical[0]!==x.gold).length},
  candidate:{hit1:ranked,hit3:known.filter(x=>x.candidate.rankedIds.slice(0,3).includes(x.gold)).length,missingNonempty:missing.filter(x=>x.candidate.rankedIds.length).length,
   correctDiscovery:accepted,wrongKnownDiscovery:wrongKnown,falseUnknownDiscovery:falseUnknown,unknownRecall:ratio(missing.length-falseUnknown,missing.length),
   knownRecall:ratio(accepted,known.length),coverage:ratio(accepted+wrongKnown+falseUnknown,list.length),precision:ratio(accepted,accepted+wrongKnown+falseUnknown),
   ambiguous:list.filter(x=>x.candidate.discovery.state==="ambiguous").length,unknown:list.filter(x=>x.candidate.discovery.state==="unknown").length}};
}
console.log(JSON.stringify({schema:"butler.technical-document-anchor-results/v1",fixtureSha256,sourceRevision:data.sourceRevision,anchorGroups:data.anchorGroups,scope:data.scope,
 noFit:true,productionEligible:false,blindReleaseHoldout:false,networkCalls:0,results:result,
 cases:rows.map(x=>({id:x.id,queryKind:x.queryKind,known:x.known,baselineHit:x.known&&x.lexical[0]===x.gold,baselineNonempty:x.lexical.length>0,
 candidateRankHit:x.known&&x.candidate.rankedIds[0]===x.gold,candidateDiscovery:x.candidate.discovery.state,candidateCorrect:x.known&&x.candidate.discovery.candidateId===x.gold,candidateNonempty:x.candidate.discovery.candidateId!==null}))},null,2));