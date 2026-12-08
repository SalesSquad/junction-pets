// Dated bibliography lookup for design/accessibility only. No network or model calls.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const CATALOG = new URL('../docs/product-design-public-reference-catalog.json', import.meta.url);
const fold = s => s.normalize('NFKC').toLocaleLowerCase('fi-FI').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function findDesignReferences(catalog, query) {
  if(catalog.schema !== 'butler.product-design-reference-catalog/v1' || catalog.scope !== 'design-accessibility-only' || !Array.isArray(catalog.rows) || catalog.rows.length !== 8) throw Error('Expected fixed design reference catalog');
  if(typeof query !== 'string' || !query.trim() || query.length>200) throw Error('Expected bounded reference question');
  const q=fold(query);
  const ids=new Set();
  const candidates=[];
  for(const row of catalog.rows){
    if(ids.has(row.id) || !/^https:\/\/(www\.w3\.org|developer\.apple\.com|www\.designtokens\.org|playwright\.dev)\//.test(row.url) || row.observedAt!=='2026-12-08' || row.fullTextVerified!==false || !Array.isArray(row.topics)) throw Error('Invalid reference metadata');
    ids.add(row.id);
    const matches=row.topics.map(fold).filter(t=>t&&(' '+q+' ').includes(' '+t+' '));
    if(matches.length) candidates.push({...row,matchedTopics:matches,matchScore:matches.reduce((n,t)=>n+(t.includes(' ')?3:1),0)});
  }
  candidates.sort((a,b)=>b.matchScore-a.matchScore||a.id.localeCompare(b.id,'en'));
  return {schema:'butler.product-design-reference-results/v1',query,scope:catalog.scope,results:candidates,
    outcome:candidates.length?'metadata_matches':'no_catalog_match',
    limitation:'This is a dated eight-source metadata bibliography, not new web retrieval, semantic evidence or a complete source corpus.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const q=process.argv.slice(2).join(' ');
  const r=findDesignReferences(JSON.parse(readFileSync(CATALOG,'utf8')),q);
  console.log(JSON.stringify(r,null,2));
}
