/** Deterministic, owner-local export of exact report evidence. No network or writes. */
import { projectResearchReport } from "./researchReport.mjs";
import { canonicalJson, sha256Hex } from "../lib/council.ts";

// All text cells are formula-inert in common spreadsheets. Machine readers use report.json.
const field=value=>{
 const raw=String(value);
 const safe=/^[\s\u0000-\u001f\u007f]*[=+@-]/u.test(raw)||/^[\t\r\n]/u.test(raw)?"'"+raw:raw;
 return '"'+safe.replaceAll('"','""')+'"';
};
export async function projectResearchBundle(collection,plan){
 const report=await projectResearchReport(collection,plan);
 const data=[["row","column","status","value_json","citation_digests","excerpt_digests"]];
 for(const row of report.rows)for(const cell of row.cells){
  if(!cell.choices.length)data.push([row.key,cell.column,cell.status,"","",""]);
  for(const choice of cell.choices)data.push([row.key,cell.column,cell.status,canonicalJson(choice.value),
   canonicalJson(choice.evidence.map(e=>e.citationDigest)),canonicalJson(choice.evidence.map(e=>e.excerptSha256))]);
 }
 const csv=data.map(row=>row.map(field).join(",")).join("\r\n")+"\r\n";
 const contents=[["report.json","application/json",canonicalJson(report)+"\n"],["evidence.csv","text/csv",csv]];
 const files=await Promise.all(contents.map(async ([name,mediaType,content])=>({name,mediaType,byteLength:Buffer.byteLength(content,"utf8"),sha256:await sha256Hex(content),content})));
 const body={schema:"butler.research-bundle/v1",reportDigest:report.reportDigest,collectionDigest:report.collectionDigest,
  authority:"advisory-only",humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,
  scope:"explicit_selected_captured_claims_only",files};
 return {...body,bundleDigest:await sha256Hex(canonicalJson(body))};
}
