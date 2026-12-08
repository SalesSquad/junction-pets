// Read-only navigation over original Design OS and NativeDesignLab reference metadata.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const FILE=new URL('../docs/design-reference-projection-20261208.json',import.meta.url);
const EXPECTED={designOs:14,ndlIos:25,ndlFinalist:45};
const normalize=s=>String(s).normalize('NFKC').toLocaleLowerCase('fi-FI').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const equivalents=Object.freeze({saavutettavuus:'accessibility',oppiminen:'learning',animaatio:'motion',liike:'motion',asettelu:'layout',navigaatio:'navigation',aloitus:'onboarding',tuottavuus:'productivity',tutkimus:'research',sovellus:'app',käyttöliittymä:'ui',kuvakkeet:'icons'});
export function validateProjection(d){
 if(d?.schema!=='butler.design-reference-projection/v1'||!Array.isArray(d.rows)||d.rows.length!==84)throw Error('Unexpected dated design metadata projection');
 const ids=new Set(),counts={};
 for(const row of d.rows){
  if(!Object.hasOwn(EXPECTED,row.source)||typeof row.id!=='string'||!row.id||typeof row.title!=='string'||!row.title||
    !Array.isArray(row.urls)||row.urls.some(u=>typeof u!=='string'||!u.startsWith('https://'))||!Array.isArray(row.tags)||!Array.isArray(row.derivedTags)||
    !['link-only','hold','metadata-only','original-link-only'].includes(row.policy))throw Error('Invalid metadata row');
  const key=row.source+':'+row.id;if(ids.has(key))throw Error('Duplicate owner record');ids.add(key);
  counts[row.source]=(counts[row.source]||0)+1;
  const source=d.sources?.[row.source];if(!source||!/^SalesSquad\/(design-os|NativeDesignLab)$/.test(source.repo)||!/^[a-f0-9]{40}$/.test(source.revision)||!/^[a-f0-9]{40}$/.test(source.blob))throw Error('Missing exact owner pin');
 }
 for(const [k,v] of Object.entries(EXPECTED))if(counts[k]!==v)throw Error('Unexpected group size');
 if(d.counts?.records!==d.rows.length||d.counts.distinctLinks!==new Set(d.rows.flatMap(r=>r.urls)).size)throw Error('Catalog count mismatch');
}
export function findOwnerReferences(d,query){
 validateProjection(d);
 if(typeof query!=='string'||!query.trim()||query.length>160)throw Error('Expected design reference query');
 const tokens=[...new Set(normalize(query).split(' ').filter(Boolean).map(t=>equivalents[t]??t))];
 const ranked=[];
 for(const row of d.rows){
  const title=normalize(row.title),fields=normalize([row.category,...row.tags].join(' '));
  const tags=new Set(fields.split(' ')),words=new Set(title.split(' ')),derived=new Set(row.derivedTags.map(normalize));
  const score=tokens.reduce((sum,t)=>sum+(words.has(t)?3:0)+(tags.has(t)?2:0)+(derived.has(t)?1:0),0);
  if(score>0)ranked.push({...row,score,ownerSource:d.sources[row.source],assetUseApproved:false});
 }
 ranked.sort((a,b)=>b.score-a.score||a.source.localeCompare(b.source)||a.id.localeCompare(b.id));
 return {schema:'butler.design-reference-navigation/v1',query,scope:d.scope,records:ranked,matched:ranked.length,
   limitation:'Dated source metadata only. Existing hold policies remain; no asset use, live app, source semantic relevance or visual approval.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const q=process.argv.slice(2).join(' ');console.log(JSON.stringify(findOwnerReferences(JSON.parse(readFileSync(FILE,'utf8')),q),null,2));
}
