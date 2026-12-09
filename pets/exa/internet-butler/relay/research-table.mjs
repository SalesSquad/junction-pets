/** Explicit, read-only table projection for an already captured Butler collection.
 * Offsets designate literal excerpts, not inferred facts or external authorization.
 */
import { canonicalJson, sha256Hex } from "../src/lib/council.ts";
import { restoreDataset } from "../../../../services/evidence-kit/src/dataset.mjs";
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>plain(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const text=(s,n)=>typeof s==="string"&&s.trim().length>0&&s.length<=n;
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const fail=m=>{throw new Error(m)};
const types=new Set(["text","integer","boolean"]);
// Examine only the adjacent Unicode scalars (at most two UTF-16 units
// per side). Integer and boolean grammar remains intentionally ASCII.
// A nearby letter, number, combining mark, connector, or select sign/
// grouping/decimal punctuation can make a seemingly typed substring
// only part of a larger token; refuse rather than invent a value.
const typedNeighbor=/[\p{L}\p{N}\p{M}\p{Pc}.+,\-\u2212\uFF0B\uFF0D\uFE62\uFE63\u066B\u066C\uFF0E\uFF0C]/u;
function adjacentScalars(text,start,end){
 const before=Array.from(text.slice(Math.max(0,start-2),start)).at(-1)??"";
 const after=Array.from(text.slice(end,end+2))[0]??"";
 return before+after;
}
function parse(raw,type){
 if(type==="text"&&text(raw,4000))return raw;
 if(type==="integer"&&/^(?:0|-?[1-9][0-9]*)$/.test(raw)&&Number.isSafeInteger(Number(raw)))return Number(raw);
 if(type==="boolean"&&(raw==="true"||raw==="false"))return raw==="true";
 return fail("excerpt is not the declared type");
}
export async function projectResearchTable(collection,plan){
 if(!exact(collection,"schema,authority,humanReviewRequired,trainingEligible,publicationEligible,externalActionExecuted,items,collectionDigest")||
 collection.schema!=="butler.research-collection/v1"||collection.authority!=="advisory-only"||collection.humanReviewRequired!==true||
 collection.trainingEligible!==false||collection.publicationEligible!==false||collection.externalActionExecuted!==false||
 !Array.isArray(collection.items)||collection.items.length<2||collection.items.length>6||!hash(collection.collectionDigest))fail("invalid collection");
 const {collectionDigest,...unsigned}=collection;
 if(await sha256Hex(canonicalJson(unsigned))!==collectionDigest)fail("collection digest mismatch");
 if(!exact(plan,"columns,rows")||!Array.isArray(plan.columns)||plan.columns.length<1||plan.columns.length>10||
 !Array.isArray(plan.rows)||plan.rows.length<1||plan.rows.length>50)fail("invalid table plan");
 const columns=new Map();
 for(const c of plan.columns){
  if(!exact(c,"key,type")||!text(c.key,64)||!types.has(c.type)||columns.has(c.key))fail("invalid column");
  columns.set(c.key,c.type);
 }
 const available=new Map();
 let last="";
 for(const item of collection.items){
  if(!exact(item,"taskId,revision,taskState,retention,snapshot,dataset")||!text(item.taskId,100)||item.taskId<=last||
   !Number.isSafeInteger(item.revision)||item.revision<1||!hash(item.snapshot?.snapshotDigest)||!hash(item.snapshot?.resultDigest)||
   !["legacy_prefix_unavailable","retained_since_creation"].includes(item.retention))fail("invalid collection member");
  last=item.taskId;
  const dataset=await restoreDataset(item.dataset);
  const manifest=dataset.manifest();
  if(manifest.source.sha256!==item.snapshot.resultDigest||manifest.source.adapter.id!=="butler.research-task"||manifest.source.rights.kind!=="unknown")
   fail("invalid Butler dataset binding");
  available.set(item.taskId,{dataset,snapshotDigest:item.snapshot.snapshotDigest});
 }
 const result=[],seenRows=new Set();
 for(const row of plan.rows){
  if(!exact(row,"key,cells")||!text(row.key,120)||seenRows.has(row.key)||!Array.isArray(row.cells)||row.cells.length>columns.size)fail("invalid row");
  seenRows.add(row.key);
  const selected=new Map();
  for(const cell of row.cells){
   if(!exact(cell,"column,selections")||!columns.has(cell.column)||selected.has(cell.column)||!Array.isArray(cell.selections)||cell.selections.length>8)fail("invalid cell");
   const values=new Map();
   for(const sel of cell.selections){
    if(!exact(sel,"taskId,claimId,start,end")||!text(sel.taskId,100)||!text(sel.claimId,100)||!Number.isSafeInteger(sel.start)||!Number.isSafeInteger(sel.end)||
     sel.start<0||sel.end<=sel.start)fail("invalid excerpt selection");
    const member=available.get(sel.taskId);if(!member)fail("unknown collection member");
    const ref=member.dataset.ref(sel.claimId),claim=member.dataset.resolve(ref);
    if(claim.kind!=="advisory_claim"||claim.data.verdict!=="supported"||typeof claim.data.text!=="string"||sel.end>claim.data.text.length||
     !hash(claim.locator.sourceSha256)||!hash(claim.locator.quoteSha256)||!hash(claim.locator.highlightSha256))fail("invalid claim evidence");
    const raw=claim.data.text.slice(sel.start,sel.end);
    if(!raw.isWellFormed())fail("excerpt splits a Unicode scalar");
    const type=columns.get(cell.column);
    if(type!=="text"&&typedNeighbor.test(adjacentScalars(claim.data.text,sel.start,sel.end)))fail("excerpt must be an entire typed token");
    const value=parse(raw,columns.get(cell.column)),key=canonicalJson(value);
    if(!values.has(key))values.set(key,{value,evidence:[]});
    const evidence={taskId:sel.taskId,snapshotDigest:member.snapshotDigest,reference:ref,start:sel.start,end:sel.end,excerptSha256:await sha256Hex(raw)};
    if(!values.get(key).evidence.some(e=>canonicalJson(e)===canonicalJson(evidence)))values.get(key).evidence.push(evidence);
   }
   const choices=[...values.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>({...v,evidence:v.evidence.sort((a,b)=>canonicalJson(a)<canonicalJson(b)?-1:1)}));
   selected.set(cell.column,choices.length===0?{status:"unknown",choices:[]}:choices.length===1?{status:"captured",choices}:{status:"conflict",choices});
  }
  result.push({key:row.key,cells:[...columns].map(([column])=>({column,...(selected.get(column)??{status:"unknown",choices:[]})}))});
 }
 const body={schema:"butler.research-table/v1",collectionDigest,authority:"advisory-only",humanReviewRequired:true,trainingEligible:false,publicationEligible:false,
 externalActionExecuted:false,columns:plan.columns,rows:result};
 return {...body,projectionDigest:await sha256Hex(canonicalJson(body))};
}
