/** Read-only, no-fit lexical retrieval baseline. A positive ranking is not an
 * answer or calibrated confidence; missing-case ranking is false acceptance
 * only under this diagnostic's deliberately naive score>0 rule. */
import {readFileSync} from "node:fs";
import {lexicalRank} from "../../src/memory/ranking.ts";
import {createHash} from "node:crypto";
const bytes=readFileSync(new URL("./evidence-twins-v1.json",import.meta.url));
const data=JSON.parse(bytes);
const result=[];
for(const split of ["development","test"]){
 const ranks=new Map();
 for(const language of ["en","fi"]){
  let positive=0,hitAt1=0,hitAt2=0,positiveNoRank=0,negative=0,negativeRanked=0,rr=0;
  for(const row of data.rows.filter(r=>r.split===split&&r.language===language)){
   const ranked=lexicalRank(row.question,row.candidates);
   ranks.set(row.pairId+":"+language+":"+row.variant,ranked[0]??null);
   if(row.answer){
    positive++;const rank=ranked.indexOf(row.answer.candidateId)+1;
    if(rank===1)hitAt1++;
    if(rank>0){hitAt2++;rr+=1/rank;}
    if(!ranked.length)positiveNoRank++;
   }else{negative++;if(ranked.length)negativeRanked++;}
  }
  result.push({split,language,positive,hitAt1,hitAt2,mrr:Number((rr/positive).toFixed(6)),positiveNoRank,negative,negativeRanked});
 }
 const pairs=[...new Set(data.rows.filter(r=>r.split===split).map(r=>r.pairId))];
 const agreement=variant=>pairs.filter(id=>ranks.get(id+":en:"+variant)===ranks.get(id+":fi:"+variant)).length;
 result.push({split,pairs:pairs.length,presentTop1Agreement:agreement("present"),missingTop1Agreement:agreement("missing")});
}
console.log(JSON.stringify({schema:"butler.evidence-twins-lexical-diagnostic/v1",datasetSha256:createHash("sha256").update(bytes).digest("hex"),noFit:true,productionEligible:false,results:result},null,2));
