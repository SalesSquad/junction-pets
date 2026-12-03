import {createHash} from 'node:crypto';
export const MODE='SYNTHETIC_REPLAY';
const urls={north:'https://north.example.invalid/stock/desk-lamp',coast:'https://coast.example.invalid/stock/desk-lamp'};
const policy={quantity:40,budgetCents:60000,maxLeadDays:5,minConfidence:90,ttlMs:300000};
export const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canonical).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const exact=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k));
const instant=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&new Date(v).toISOString()===v?Date.parse(v):NaN;
const safe=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const fields=['mode','id','url','httpStatus','jsonSuccess','partial','observedAt','cacheOriginAt','currency','priceCents','inventory','leadDays','confidence','text'];
const view=s=>({id:s.id,url:s.url,priceCents:s.priceCents,inventory:s.inventory,leadDays:s.leadDays,confidence:s.confidence,currency:s.currency});
export const change=(a,b)=>canonical(view(a))!==canonical(view(b))?'material':a.text!==b.text?'cosmetic':'unchanged';
export async function decide(raw){
 const refuse=reason=>({mode:MODE,status:'REFUSE',reason,winner:null,actionAuthorized:false,candidates:[]});
 if(typeof raw!=='string'||Buffer.byteLength(raw)>32768)return refuse('bounded-json-required');
 let doc;try{doc=JSON.parse(raw)}catch{return refuse('invalid-json')}
 if(!exact(doc,['mode','asOf','snapshots'])||doc.mode!==MODE||!Number.isFinite(instant(doc.asOf))||!Array.isArray(doc.snapshots)||doc.snapshots.length<2||doc.snapshots.length>8)return refuse('invalid-envelope');
 const distinct=new Map();
 for(const s of doc.snapshots){
  if(!exact(s,fields)||s.mode!==MODE||!Object.hasOwn(urls,s.id)||s.url!==urls[s.id])return refuse('source-not-allowlisted');
  if(s.httpStatus!==200||s.jsonSuccess!==true||s.partial!==false)return refuse('failed-or-partial-output');
  const observed=instant(s.observedAt),cached=instant(s.cacheOriginAt),now=instant(doc.asOf);
  if(!Number.isFinite(observed)||!Number.isFinite(cached)||cached>observed||observed>now)return refuse('invalid-time');
  if(now-observed>policy.ttlMs||now-cached>policy.ttlMs)return refuse('stale-evidence');
  if(s.currency!=='EUR'||!safe(s.priceCents,1,Number.MAX_SAFE_INTEGER)||!safe(s.inventory,0,1e6)||!safe(s.leadDays,0,365)||!safe(s.confidence,0,100)||typeof s.text!=='string'||s.text.length>4096)return refuse('unknown-or-invalid-field');
  if(!Number.isSafeInteger(s.priceCents*40))return refuse('spend-overflow');
  if(distinct.has(s.id)&&canonical(distinct.get(s.id))!==canonical(s))return refuse('conflicting-duplicate');
  distinct.set(s.id,s);
 }
 if(distinct.size!==2)return refuse('missing-source');
 const candidates=[...distinct.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(s=>{const totalCents=s.priceCents*40;const constraints=[];if(totalCents>60000)constraints.push('over-budget');if(s.inventory<40)constraints.push('insufficient-stock');if(s.leadDays>5)constraints.push('late-delivery');if(s.confidence<90)constraints.push('low-confidence');return {...view(s),observedAt:s.observedAt,totalCents,constraints,evidenceHash:hash(s)}});
 const eligible=candidates.filter(c=>!c.constraints.length).sort((a,b)=>a.totalCents-b.totalCents||a.leadDays-b.leadDays||a.id.localeCompare(b.id));
 return {mode:MODE,status:eligible.length?'REVIEW':'REFUSE',reason:eligible.length?'human-review-required':'no-eligible-source',winner:eligible[0]?.id??null,actionAuthorized:false,candidates,inputHash:hash(doc),policyHash:hash(policy),asOf:doc.asOf};
}
