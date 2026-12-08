/** Read-only reporting over a captured, pinned Butler collection. Never infers
 * real-world completeness, authority or publication rights from selected fields.
 */
import {projectResearchTable} from "../../relay/research-table.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {restoreDataset} from "../../../../../services/evidence-kit/src/dataset.mjs";
const hash=v=>sha256Hex(canonicalJson(v));
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const require=ok=>{if(!ok)throw Error("invalid source-bound report");};
function publicUrl(value){
 if(typeof value!=="string"||value.length>4096)return false;
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port;}
 catch{return false;}
}
const count=()=>({captured:0,unknown:0,conflict:0});
const sorted=(a,b)=>a<b?-1:a>b?1:0;
export async function projectResearchReport(collection,plan){
 const table=await projectResearchTable(collection,plan);
 const members=new Map(),captures=[];
 for(const item of collection.items){
  const dataset=await restoreDataset(item.dataset);
  const records=dataset.entities();
  require(Number.isSafeInteger(item.snapshot.observedAt)&&item.snapshot.observedAt>=0&&
   ["local-relay-provider-path","injected-transport-unattested"].includes(item.snapshot.captureMode)&&
   hex(item.snapshot.evidenceDigest)&&records.length>=1&&records.length<=16);
  const bindings=new Set();
  for(const claim of records){
   require(claim.kind==="advisory_claim"&&claim.data.verdict==="supported"&&typeof claim.data.text==="string"&&
    publicUrl(claim.locator.url)&&hex(claim.locator.sourceSha256)&&hex(claim.locator.quoteSha256)&&hex(claim.locator.highlightSha256)&&
    Number.isSafeInteger(claim.locator.highlightIndex)&&claim.locator.highlightIndex>=0);
   bindings.add(canonicalJson({url:claim.locator.url,quoteSha256:claim.locator.quoteSha256,highlightSha256:claim.locator.highlightSha256}));
  }
  require(await hash([...bindings].sort())===item.snapshot.evidenceDigest);
  members.set(item.taskId,{item,dataset});
  captures.push({taskId:item.taskId,revision:item.revision,taskState:item.taskState,retention:item.retention,
   snapshotDigest:item.snapshot.snapshotDigest,resultDigest:item.snapshot.resultDigest,evidenceDigest:item.snapshot.evidenceDigest,
   observedAt:item.snapshot.observedAt,captureMode:item.snapshot.captureMode,availableClaims:records.length});
 }
 const citations=new Map(),usedClaims=new Set(),unresolved=[],counts=count();
 const columnCounts=new Map(table.columns.map(c=>[c.key,count()]));
 const rows=[];
 for(const row of table.rows){
  const cells=[];
  for(const cell of row.cells){
   counts[cell.status]++;columnCounts.get(cell.column)[cell.status]++;
   if(cell.status!=="captured")unresolved.push({rowKey:row.key,column:cell.column,status:cell.status});
   const choices=[];
   for(const choice of cell.choices){
    const evidence=[];
    for(const selection of choice.evidence){
     const member=members.get(selection.taskId);require(member&&member.item.snapshot.snapshotDigest===selection.snapshotDigest);
     const claim=member.dataset.resolve(selection.reference);
     require(claim.kind==="advisory_claim"&&claim.data.verdict==="supported"&&typeof claim.data.text==="string"&&
      publicUrl(claim.locator.url)&&hex(claim.locator.sourceSha256)&&hex(claim.locator.quoteSha256)&&hex(claim.locator.highlightSha256)&&
      Number.isSafeInteger(claim.locator.highlightIndex)&&claim.locator.highlightIndex>=0&&
      await sha256Hex(claim.data.text.slice(selection.start,selection.end))===selection.excerptSha256);
     const source={taskId:selection.taskId,snapshotDigest:selection.snapshotDigest,reference:selection.reference,
      url:claim.locator.url,sourceSha256:claim.locator.sourceSha256,quoteSha256:claim.locator.quoteSha256,
      highlightSha256:claim.locator.highlightSha256,highlightIndex:claim.locator.highlightIndex};
     const citationDigest=await hash(source);
     if(!citations.has(citationDigest))citations.set(citationDigest,{citationDigest,...source});
     usedClaims.add(selection.taskId+"\u0000"+claim.id);
     evidence.push({citationDigest,start:selection.start,end:selection.end,excerptSha256:selection.excerptSha256});
    }
    choices.push({value:choice.value,evidence});
   }
   cells.push({column:cell.column,status:cell.status,choices});
  }
  rows.push({key:row.key,cells});
 }
 const availableClaims=captures.reduce((n,c)=>n+c.availableClaims,0);
 const body={schema:"butler.research-report/v1",collectionDigest:table.collectionDigest,tableDigest:table.projectionDigest,
  authority:"advisory-only",humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,
  scope:"explicit_selected_captured_claims_only",realWorldCompletenessEstablished:false,rights:"unknown",
  coverage:{totalCells:counts.captured+counts.unknown+counts.conflict,...counts,availableClaims,selectedDistinctClaims:usedClaims.size,
   unselectedClaims:availableClaims-usedClaims.size,columns:table.columns.map(c=>({key:c.key,...columnCounts.get(c.key)}))},
  captures,columns:table.columns,rows,unresolved,citations:[...citations.values()].sort((a,b)=>sorted(a.citationDigest,b.citationDigest))};
 return {...body,reportDigest:await hash(body)};
}
