/** Compare exact, explicitly selected captured research fields; not real-world fact adjudication. */
import {projectResearchReport} from "../memory/researchReport.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
const compare=(a,b)=>a<b?-1:a>b?1:0;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
export async function compareResearchReports(before,after){
 if(!exact(before,"collection,plan")||!exact(after,"collection,plan"))throw Error("invalid captured report comparison");
 const [a,b]=await Promise.all([projectResearchReport(before.collection,before.plan),projectResearchReport(after.collection,after.plan)]);
 const schema=r=>r.columns.map(x=>[x.key,x.type]).sort((x,y)=>compare(x[0],y[0]));
 const rowIds=r=>r.rows.map(x=>x.key).sort(compare);
 if(canonicalJson(schema(a))!==canonicalJson(schema(b))||canonicalJson(rowIds(a))!==canonicalJson(rowIds(b)))throw Error("incompatible comparison field identities");
 const members=r=>r.captures.map(x=>x.taskId).sort(compare);
 if(canonicalJson(members(a))!==canonicalJson(members(b)))throw Error("incompatible comparison task identities");
 const ct=new Map(a.captures.map(x=>[x.taskId,x]));
 for(const c of b.captures)if(c.observedAt<ct.get(c.taskId).observedAt||c.revision<ct.get(c.taskId).revision)throw Error("comparison does not advance source clock");
 const counts={unchanged:0,changed:0,selection_changed:0,unknown:0,conflict:0},rows=[];
 const nextCaptures=new Map(b.captures.map(x=>[x.taskId,x]));
 const citationMaps=[a,b].map(r=>new Map(r.citations.map(c=>[c.citationDigest,c])));
 const taskIds=(cell,index)=>[...new Set(cell.choices.flatMap(v=>v.evidence.map(e=>citationMaps[index].get(e.citationDigest).taskId)))].sort(compare);
 const advanced=(id)=>{const old=ct.get(id),next=nextCaptures.get(id);return old.snapshotDigest!==next.snapshotDigest&&(next.observedAt>old.observedAt||next.revision>old.revision);};
 const bindings=(cell,index)=>[...new Set(cell.choices.flatMap(v=>v.evidence.map(e=>{const c=citationMaps[index].get(e.citationDigest);return canonicalJson([c.url,c.sourceSha256,c.quoteSha256,c.highlightSha256,e.excerptSha256]);})))].sort(compare);
 for(const rowKey of rowIds(a)){
  const x=a.rows.find(r=>r.key===rowKey),y=b.rows.find(r=>r.key===rowKey),fields=[];
  for(const [key,type] of schema(a)){
   const old=x.cells.find(c=>c.column===key),next=y.cells.find(c=>c.column===key);
   let status;
   if(old.status==="conflict"||next.status==="conflict")status="conflict";
   else if(old.status==="unknown"||next.status==="unknown")status="unknown";
   else if(canonicalJson(old.choices[0].value)===canonicalJson(next.choices[0].value))status="unchanged";
   else{const beforeTasks=taskIds(old,0),afterTasks=taskIds(next,1);
    status=canonicalJson(beforeTasks)===canonicalJson(afterTasks)&&beforeTasks.length>0&&beforeTasks.every(advanced)?"changed":"selection_changed";
   }
   counts[status]++;
   const oldBindings=bindings(old,0),newBindings=bindings(next,1);
   const evidenceChange=oldBindings.length===0||newBindings.length===0?"not_observed":canonicalJson(oldBindings)===canonicalJson(newBindings)?"same":"changed";
   fields.push({key,type,status,evidenceChange,before:old,after:next});
  }
  rows.push({rowKey,fields});
 }
 const body={schema:"butler.captured-comparison/v1",scope:"exact_selected_captured_literals_only",authority:"advisory-only",humanReviewRequired:true,
  realWorldChangeEstablished:false,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,
  beforeReportDigest:a.reportDigest,afterReportDigest:b.reportDigest,beforeCaptures:a.captures,afterCaptures:b.captures,
  beforeCitations:a.citations,afterCitations:b.citations,counts,rows};
 return {...body,comparisonDigest:await sha256Hex(canonicalJson(body))};
}
