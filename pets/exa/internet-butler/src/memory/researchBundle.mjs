/** Deterministic, owner-local export of exact report evidence. No network or writes. */
import { projectResearchReport } from "./researchReport.mjs";
import {projectPublicFieldDataset} from "../research/publicFieldProposals.mjs";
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


/** Same spreadsheet safety and immutable file envelope for the owned public
 * literal dataset. The JSON is authoritative; CSV is advisory display.
 */
const PUBLIC_DATASET_EXPORT_MAX_BYTES=2*1024*1024;
export async function projectPublicFieldDatasetBundle(input){
 // Every unique retained witness appears in canonical dataset.json AND
 // the CSV evidence_json cell. CSV quoting and outer JSON escaping cannot
 // reduce those UTF-8 bytes. Exceeding half the existing bundle cap by
 // witnesses alone guarantees refusal, before retaining any more of them.
 // The complete escaped-size check below remains decisive for smaller totals.
 const dataset=await projectPublicFieldDataset(input,{witnessByteLimit:Math.floor(PUBLIC_DATASET_EXPORT_MAX_BYTES/2)});
 const data=[["row","column","status","value_json","capture_digests","source_excerpt_digests","literal_digests","evidence_json"]];
 for(const row of dataset.rows)for(const cell of row.cells){
  if(!cell.choices.length)data.push([row.key,cell.column,cell.status,"","","","",""]);
  for(const choice of cell.choices)data.push([row.key,cell.column,cell.status,canonicalJson(choice.value),
   canonicalJson(choice.evidence.map(e=>e.captureDigest)),canonicalJson(choice.evidence.map(e=>e.sourceExcerptSha256)),canonicalJson(choice.evidence.map(e=>e.literalSha256)),
   canonicalJson(choice.evidence)]);
 }
 const csv=data.map(row=>row.map(field).join(",")).join("\r\n")+"\r\n";
 const contents=[["dataset.json","application/json",canonicalJson(dataset)+"\n"],["evidence.csv","text/csv",csv]];
 const files=await Promise.all(contents.map(async ([name,mediaType,content])=>({name,mediaType,byteLength:Buffer.byteLength(content,"utf8"),sha256:await sha256Hex(content),content})));
 const body={schema:"butler.public-field-dataset-bundle/v1",...dataset.sourceBinding,datasetDigest:dataset.datasetDigest,
  scope:dataset.scope,authority:dataset.authority,providerIndependent:true,coverage:"admitted_snapshot_only",captureIntegrityChecked:true,publisherBytesAuthenticated:false,
  semanticSupportEstablished:false,entityMatchEstablished:false,rowIdentityEstablished:false,realWorldCompletenessEstablished:false,
  humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,
  ...(dataset.requiredEvidenceReceipt?{requiredEvidenceStatus:dataset.requiredEvidenceReceipt.status}:{}),
  networkCalls:0,providerCalls:0,modelCalls:0,files};
 // Bound the complete escaped JSON before returning to stdio (which has its own cap).
 if(Buffer.byteLength(canonicalJson(body),"utf8")>PUBLIC_DATASET_EXPORT_MAX_BYTES)throw Error("owned public dataset exceeds export budget");
 return {...body,bundleDigest:await sha256Hex(canonicalJson(body))};
}
