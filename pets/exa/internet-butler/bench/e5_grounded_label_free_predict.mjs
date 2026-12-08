/** Label-free candidate evaluation: no labels loaded before predictions. */
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {sourceGroundedShortlist} from "./e5_source_grounded_shortlist.mjs";
import {technicalDocumentRank} from "../src/memory/ranking.ts";
const sha=b=>createHash("sha256").update(b).digest("hex");
const [inputPath,inputPin,e5Path,outPath]=process.argv.slice(2);
const raw=readFileSync(inputPath);if(sha(raw)!==inputPin)throw Error("input digest");
const packet=JSON.parse(raw),e5=JSON.parse(readFileSync(e5Path));
if(e5.inputSha256!==inputPin||e5.rows.length!==packet.rows.length)throw Error("rank input binding");
const rows=[];const byId=new Map(packet.documents.map(d=>[d.id,d]));const rankById=new Map(e5.rows.map(r=>[r.id,r]));
if(byId.size!==packet.documents.length||rankById.size!==packet.rows.length)throw Error("duplicate ID");
for(const row of packet.rows){
 if(Object.keys(row).sort().join(",")!=="candidateIds,id,locale,query,selector")throw Error("unexpected row fields");
 const docs=row.candidateIds.map(id=>byId.get(id));
 const lexical=technicalDocumentRank(row.query,docs.map(({id,text})=>({id,text})),row.locale);
 const model=rankById.get(row.id);
 const arms={};
 for(const [name,rankedIds,mode,rankingInvalid] of [
   ["lexical",lexical.rankedIds,"shortlist",false],
   ["e5",model.rankedIds,"shortlist",model.rankingInvalid],
   ["fullSelector",[],"full-selector",false],
   ["evidenceBlind",[],"evidence-blind",false]
 ]){
  try{
   arms[name]=await sourceGroundedShortlist({row,documents:docs,rankedIds,mode,rankingInvalid});
  }catch(e){arms[name]={rowId:row.id,state:"refused",errorType:e?.constructor?.name??"Error"};}
 }
 rows.push({id:row.id,locale:row.locale,lexicalRawRank:lexical.rankedIds,e5RawRank:model.rankedIds,e5RankingInvalid:model.rankingInvalid,arms});
}
writeFileSync(outPath,JSON.stringify({schema:"butler.e5-grounded-label-free-predictions/v1",inputSha256:inputPin,
 modelRankSha256:sha(readFileSync(e5Path)),candidateFreeze:"37b0e9cc590c44e727472815e27a1d9071f5e3c3",
 labelsOpened:false,fit:false,defaultActivated:false,rows},null,2)+"\n");
