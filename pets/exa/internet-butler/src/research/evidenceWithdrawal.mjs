/** Sensitivity of explicitly selected captured literals to evidence withdrawal.
 * This is a local projection, not an actual source retraction, causal model,
 * or an assessment of which real-world claim is true.
 */
import {projectResearchReport} from "../memory/researchReport.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";

const compare=(a,b)=>a<b?-1:a>b?1:0;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys;
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const task=x=>typeof x==="string"&&x.trim().length>0&&x.length<=100;
const list=(values,limit,predicate)=>Array.isArray(values)&&values.length<=limit&&
 values.every(predicate)&&new Set(values).size===values.length;
const pair=(taskId,claimId)=>canonicalJson([taskId,claimId]);
const countEvidence=cell=>cell.choices.reduce((n,c)=>n+c.evidence.length,0);

export async function withdrawResearchEvidence(collection,plan,withdrawal){
 if(!exact(withdrawal,"citationDigests,taskIds")||
  !list(withdrawal.citationDigests,96,hex)||!list(withdrawal.taskIds,6,task)||
  withdrawal.citationDigests.length+withdrawal.taskIds.length===0)throw Error("invalid evidence withdrawal");
 const requested={citationDigests:[...withdrawal.citationDigests].sort(compare),taskIds:[...withdrawal.taskIds].sort(compare)};
 // Both report projections consume the same immutable local capture/plan inputs.
 const pinned=structuredClone(collection),selected=structuredClone(plan);
 const before=await projectResearchReport(pinned,selected);
 const citations=new Map(before.citations.map(c=>[c.citationDigest,c]));
 const captures=new Set(before.captures.map(c=>c.taskId));
 if(requested.citationDigests.some(id=>!citations.has(id))||requested.taskIds.some(id=>!captures.has(id)))
  throw Error("unknown captured withdrawal reference");
 const explicit=new Set(requested.citationDigests),families=new Set(requested.taskIds);
 const removed=before.citations.filter(c=>explicit.has(c.citationDigest)||families.has(c.taskId));
 const excludedPairs=new Set(removed.map(c=>pair(c.taskId,c.reference.id)));
 // Exclude only selections of these exact captured claims, across all cells.
 // Keep the original captured collection, its rights, and source clocks intact.
 const reduced={columns:selected.columns,rows:selected.rows.map(row=>({
  key:row.key,cells:row.cells.map(cell=>({column:cell.column,selections:cell.selections.filter(s=>!excludedPairs.has(pair(s.taskId,s.claimId)))}))
 }))};
 const after=await projectResearchReport(pinned,reduced);
 const counts={unchanged:0,evidence_reduced:0,conflict_narrowed:0,became_unknown:0};
 let removedEvidenceCount=0,removedValueCount=0;
 const rows=before.rows.map((row,i)=>({rowKey:row.key,fields:row.cells.map((old,j)=>{
  const next=after.rows[i].cells[j];
  const evidenceRemoved=countEvidence(old)-countEvidence(next),valuesRemoved=old.choices.length-next.choices.length;
  let effect="unchanged";
  if(evidenceRemoved>0){
   effect=next.status==="unknown"?"became_unknown":valuesRemoved>0?"conflict_narrowed":"evidence_reduced";
  }
  counts[effect]++;removedEvidenceCount+=evidenceRemoved;removedValueCount+=valuesRemoved;
  return {column:old.column,effect,evidenceRemoved,valuesRemoved,before:old,after:next};
 })}));
 const body={schema:"butler.evidence-withdrawal/v1",scope:"explicit_selected_captured_literals_only",authority:"advisory-only",
  humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,
  realWorldChangeEstablished:false,causalityEstablished:false,actualSourceRetractionEstablished:false,rights:"unknown",
  collectionDigest:before.collectionDigest,requested,removedCitationDigests:removed.map(c=>c.citationDigest).sort(compare),
  removedEvidenceCount,removedValueCount,counts,beforeReportDigest:before.reportDigest,afterReportDigest:after.reportDigest,
  captures:before.captures,beforeCoverage:before.coverage,afterCoverage:after.coverage,beforeCitations:before.citations,afterCitations:after.citations,rows};
 return {...body,withdrawalDigest:await sha256Hex(canonicalJson(body))};
}
