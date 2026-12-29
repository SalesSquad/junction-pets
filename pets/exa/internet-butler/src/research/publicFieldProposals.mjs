/** Explicit typed proposals from already reviewed provider captures.
 * No semantic/entity matching, acquisition, model inference, or action authority.
 * Offsets are UTF-16 against exact retained selected brief excerpts. */
import {reviewPublicCaptures} from "./publicCaptureBrief.mjs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";

const cmp=(a,b)=>a<b?-1:a>b?1:0;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const need=ok=>{if(!ok)throw Error("invalid public field proposal");};
const types=new Set(["text","integer","boolean"]);
const adjacent=/[\p{L}\p{N}\p{M}_.+,-]/u;

function parseLiteral(raw,type,text,start,end){
 need(raw.isWellFormed()&&raw.trim().length>0);
 if(type==="text")return raw;
 const before=Array.from(text.slice(0,start)).at(-1)??"",after=Array.from(text.slice(end))[0]??"";
 need(!adjacent.test(before)&&!adjacent.test(after));
 if(type==="integer"){
  need(/^(?:0|-?[1-9][0-9]*)$/.test(raw)&&Number.isSafeInteger(Number(raw)));
  return Number(raw);
 }
 need(raw==="true"||raw==="false");
 return raw==="true";
}

export async function reviewPublicFieldProposals(input){
 return reviewSelectedPublicFields(input,null);
}
async function reviewSelectedPublicFields(input,witnessBudget){
 need(exact(input,"captureInput,fields")&&Array.isArray(input.fields)&&input.fields.length>=1&&input.fields.length<=16);
 const seen=new Set();
 for(const f of input.fields){
  need(exact(f,"key,type,selections")&&typeof f.key==="string"&&/^[a-z][a-z0-9_]{0,63}$/.test(f.key)&&!seen.has(f.key)&&types.has(f.type)&&Array.isArray(f.selections)&&f.selections.length<=8);
  seen.add(f.key);
  for(const s of f.selections)need(exact(s,"url,excerptSha256,start,end")&&typeof s.url==="string"&&hash(s.excerptSha256)&&Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=0&&s.end>s.start);
 }
 const brief=await reviewPublicCaptures(input.captureInput);
 const rows=new Map(brief.rows.map(r=>[r.url,r]));
 const publicSources=input.captureInput.publicSources??[];
 const captures=new Map([...input.captureInput.searchCaptures,...input.captureInput.fetchCaptures,...publicSources].map(c=>[c.captureDigest,c]));
 const fields=[],counts={captured:0,unknown:0,conflict:0};
 for(const field of [...input.fields].sort((a,b)=>cmp(a.key,b.key))){
  const choices=new Map();
  for(const s of field.selections){
   const row=rows.get(s.url);
   need(row&&row.excerptSha256===s.excerptSha256&&s.end<=row.exactProviderExcerpt.length);
   const literal=row.exactProviderExcerpt.slice(s.start,s.end), value=parseLiteral(literal,field.type,row.exactProviderExcerpt,s.start,s.end);
   const literalSha256=await sha256Hex(literal),key=canonicalJson(value);
   if(!choices.has(key))choices.set(key,{value,evidence:new Map()});
   for(const pin of row.pins){
    const capture=captures.get(pin.captureDigest);need(capture);
    let original;
    if(pin.sourceType==="provider-search-highlight"){
     const source=capture.sources?.[pin.sourceIndex];need(source?.url===row.url);
     original=source.highlights[pin.highlightIndex];
    }else if(pin.sourceType==="public-source-excerpt"){
     need(capture.schema==="butler.public-source-excerpt/v1"&&capture.scope==="public"&&capture.url===row.url&&pin.sourceIndex===0&&pin.highlightIndex===null);
     original=capture.excerpt;
    }else{
     need(pin.sourceType==="provider-fetch-excerpt"&&capture.requestedUrls?.length===1&&capture.requestedUrls[0]===row.url);
     original=capture.excerpt;
    }
    need(typeof original==="string"&&original.slice(pin.start,pin.end)===row.exactProviderExcerpt&&pin.excerptSha256===s.excerptSha256);
    const start=pin.start+s.start,end=pin.start+s.end;
    need(end<=pin.end&&original.slice(start,end)===literal);
    const witness={url:row.url,captureDigest:pin.captureDigest,sourceType:pin.sourceType,sourceIndex:pin.sourceIndex,
     highlightIndex:pin.highlightIndex,sourceExcerptSha256:row.excerptSha256,sourceExcerptStart:pin.start,sourceExcerptEnd:pin.end,
     start,end,exactProviderLiteral:literal,literalSha256};
    const evidence=choices.get(key).evidence,witnessKey=canonicalJson(witness);
    // Duplicate selections are intentionally deduplicated. Charge only a
    // newly retained canonical witness, before storing it in this cell.
    if(witnessBudget&&!evidence.has(witnessKey)){
     const bytes=Buffer.byteLength(witnessKey,"utf8");
     if(bytes>witnessBudget.remaining)throw Error("owned public dataset exceeds export budget");
     witnessBudget.remaining-=bytes;
    }
    evidence.set(witnessKey,witness);
   }
   need(choices.get(key).evidence.size>0);
  }
  const sorted=[...choices.entries()].sort(([a],[b])=>cmp(a,b)).map(([,v])=>({value:v.value,evidence:[...v.evidence.entries()].sort(([a],[b])=>cmp(a,b)).map(([,w])=>w)}));
  const status=sorted.length===0?"unknown":sorted.length===1?"captured":"conflict";
  counts[status]++;fields.push({key:field.key,type:field.type,status,choices:sorted});
 }
 const body={schema:"butler.public-field-proposals/v1",scope:publicSources.length?"explicit_selected_public_literals_only":"explicit_selected_provider_literals_only",authority:"discovery-only",
  ...(publicSources.length?{providerIndependent:brief.providerIndependent===true}:{}),
  query:brief.query,briefDigest:brief.briefDigest,captureIntegrityChecked:true,publisherBytesAuthenticated:false,
  semanticSupportEstablished:false,entityMatchEstablished:false,realWorldCompletenessEstablished:false,humanReviewRequired:true,
  trainingEligible:false,publicationEligible:false,externalActionExecuted:false,providerCalls:0,modelCalls:0,counts,fields};
 return {...body,proposalDigest:await sha256Hex(canonicalJson(body))};
}


/** Explicit caller-labeled rows over already selected public excerpts.
 * Cell typing and exact source witnesses remain the single-row review's job.
 * The owned receiver independently binds the corpus/search/fetch pins.
 */
export async function projectPublicFieldDataset(input,{witnessByteLimit}={}){
 // The optional internal transport bound is shared by all rows/cells.
 // Standalone projection and single-row review retain their old contract.
 need(witnessByteLimit===undefined||(Number.isSafeInteger(witnessByteLimit)&&witnessByteLimit>=0));
 const witnessBudget=witnessByteLimit===undefined?null:{remaining:witnessByteLimit};
 need(exact(input,"captureInput,plan,sourceBinding")&&
  exact(input.captureInput,"query,searchCaptures,fetchCaptures,publicSources,limit")&&
  Array.isArray(input.captureInput.searchCaptures)&&input.captureInput.searchCaptures.length===0&&
  Array.isArray(input.captureInput.fetchCaptures)&&input.captureInput.fetchCaptures.length===0&&
  Array.isArray(input.captureInput.publicSources)&&input.captureInput.publicSources.length>=1&&input.captureInput.publicSources.length<=3&&
  Number.isInteger(input.captureInput.limit)&&input.captureInput.limit>=1&&input.captureInput.limit<=3&&
  exact(input.sourceBinding,"corpusDigest,briefDigest,searchCaptureDigest,fetchCaptureDigest")&&Object.values(input.sourceBinding).every(hash));
 const {plan,sourceBinding,captureInput}=input;
 need(exact(plan,"columns,rows")&&Array.isArray(plan.columns)&&plan.columns.length>=1&&plan.columns.length<=10&&
  Array.isArray(plan.rows)&&plan.rows.length>=1&&plan.rows.length<=12);
 const columns=new Map(),rowKeys=new Set();
 for(const c of plan.columns){
  need(exact(c,"key,type")&&typeof c.key==="string"&&/^[a-z][a-z0-9_]{0,63}$/.test(c.key)&&types.has(c.type)&&!columns.has(c.key));
  columns.set(c.key,c.type);
 }
 // Validate every row and cell before reviewing any selected literal.
 const prepared=[];
 for(const row of plan.rows){
  need(exact(row,"key,cells")&&typeof row.key==="string"&&row.key.isWellFormed()&&row.key.trim()&&row.key.length<=120&&!/[\u0000-\u001f\u007f]/u.test(row.key)&&
   !rowKeys.has(row.key)&&Array.isArray(row.cells)&&row.cells.length<=columns.size);
  rowKeys.add(row.key);
  const cells=new Map();
  for(const cell of row.cells){
   need(exact(cell,"column,selections")&&columns.has(cell.column)&&!cells.has(cell.column)&&
    Array.isArray(cell.selections)&&cell.selections.length<=8);
   cells.set(cell.column,cell.selections);
  }
  prepared.push({key:row.key,fields:[...columns].map(([key,type])=>({key,type,selections:cells.get(key)??[]}))});
 }
 const rows=[],counts={captured:0,unknown:0,conflict:0};
 for(const row of prepared.sort((a,b)=>cmp(a.key,b.key))){
  const result=await reviewSelectedPublicFields({captureInput,fields:row.fields},witnessBudget);
  need(result.providerIndependent===true&&result.briefDigest===sourceBinding.briefDigest);
  for(const status of Object.keys(counts))counts[status]+=result.counts[status];
  rows.push({key:row.key,cells:result.fields.map(({key,...cell})=>({column:key,...cell}))});
 }
 const body={schema:"butler.public-field-dataset/v1",scope:"explicit_selected_public_literals_only",authority:"discovery-only",providerIndependent:true,
  sourceBinding:{...sourceBinding},query:captureInput.query,
  columns:[...columns].sort(([a],[b])=>cmp(a,b)).map(([key,type])=>({key,type})),rows,counts,
  sourceCaptureDigests:captureInput.publicSources.map(x=>x.captureDigest).sort(cmp),
  captureIntegrityChecked:true,publisherBytesAuthenticated:false,semanticSupportEstablished:false,entityMatchEstablished:false,
  rowIdentityEstablished:false,realWorldCompletenessEstablished:false,humanReviewRequired:true,trainingEligible:false,
  publicationEligible:false,externalActionExecuted:false,networkCalls:0,providerCalls:0,modelCalls:0};
 return {...body,datasetDigest:await sha256Hex(canonicalJson(body))};
}
