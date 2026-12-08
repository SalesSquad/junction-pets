// User-invoked, bounded scholarly bibliographic lookup for original design work.
// No arbitrary URLs, browser actions, article text, credentials or recurring fetch.
import { pathToFileURL } from 'node:url';
export const DESIGN_TOPICS=Object.freeze({
 'accessibility': {en:'user interface accessibility design',fi:'käyttöliittymä saavutettavuus'},
 'design-tokens': {en:'design tokens design systems',fi:'designjärjestelmä'},
 'motion': {en:'user interface animation reduced motion',fi:'käyttöliittymä animaatio'}
});
const LIMIT=8, MAX_BYTES=1024*1024;
export function sourceUrls(topic){
 if(!Object.hasOwn(DESIGN_TOPICS,topic))throw Error('Choose accessibility, design-tokens or motion');
 const {en,fi}=DESIGN_TOPICS[topic];
 let crossref=new URL('https://api.crossref.org/works');
 crossref.searchParams.set('query.bibliographic',en);crossref.searchParams.set('rows',String(LIMIT));
 crossref.searchParams.set('select','DOI,title,published,container-title,type');
 let finna=new URL('https://api.finna.fi/v1/search');
 finna.searchParams.set('lookfor',fi);finna.searchParams.set('limit',String(LIMIT));
 for(const k of ['id','title','year'])finna.searchParams.append('field[]',k);
 return {crossref,finna};
}
const bounded=(v,n=500)=>typeof v==='string'&&v.trim()&&v.length<=n?v.trim():null;
export function normalizeCrossref(data){
 if(!Array.isArray(data?.message?.items)||data.message.items.length>LIMIT)throw Error('Invalid Crossref response');
 let seen=new Set(),rows=[];
 for(const v of data.message.items){
  let doi=bounded(v.DOI,256),title=bounded(v.title?.[0]);
  if(!doi||!title||!/^10\.\d{4,9}\/\S+$/.test(doi)||seen.has(doi.toLowerCase()))continue;
  seen.add(doi.toLowerCase());let y=v.published?.['date-parts']?.[0]?.[0];
  rows.push({provider:'crossref',id:doi,title,year:Number.isInteger(y)?y:null,venue:bounded(v['container-title']?.[0]),type:bounded(v.type,60),
    sourceUrl:'https://doi.org/'+encodeURI(doi),recordScope:'bibliographic_metadata_only'});
 }
 return rows;
}
export function normalizeFinna(data){
 if(data?.status!=='OK'||!Array.isArray(data.records)||data.records.length>LIMIT)throw Error('Invalid Finna response');
 let seen=new Set(),rows=[];
 for(const v of data.records){
  let id=bounded(v.id,256),title=bounded(v.title),year=typeof v.year==='number'?String(v.year):bounded(v.year,30);
  if(!id||!title||seen.has(id))continue;
  seen.add(id);
  rows.push({provider:'finna',id,title,year:year??null,sourceUrl:'https://finna.fi/Record/'+encodeURIComponent(id),recordScope:'bibliographic_metadata_only'});
 }
 return rows;
}
async function readMetadata(url,fetcher){
 const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{accept:'application/json','user-agent':'ButlerDesignBibliography/0.1'}});
 if(!res.ok)throw Error('provider_http_'+res.status);
 if(!res.body)throw Error('provider_empty_body');
 const reader=res.body.getReader();let chunks=[],size=0;
 try{
  for(;;){let {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>MAX_BYTES)throw Error('metadata_response_too_large');chunks.push(value);}
 }finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function researchBibliography(topic,fetcher=fetch){
 const urls=sourceUrls(topic),sources=[];
 for(const [name,url] of Object.entries(urls)){
  const observedAt=new Date().toISOString();
  try{let data=await readMetadata(url,fetcher);
   const records=name==='crossref'?normalizeCrossref(data):normalizeFinna(data);
   sources.push({provider:name,observedAt,status:records.length?'metadata_returned':'no_records',records});
  }catch(e){sources.push({provider:name,observedAt,status:'unavailable',records:[],reason:String(e?.message||'fetch_failed').slice(0,100)});}
 }
 return {schema:'butler.design-scholarly-bibliography/v1',topic,sources,scope:'design-only; fixed public metadata queries; no article text or images',fullTextVerified:false,claimSupportVerified:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3)throw Error('Usage: design-scholarly-bibliography.mjs [accessibility|design-tokens|motion]');
 const r=await researchBibliography(process.argv[2]);console.log(JSON.stringify(r,null,2));
 if(r.sources.every(s=>s.status==='unavailable'))process.exitCode=2;
}
