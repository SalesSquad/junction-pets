/** Offline comparison of public, operator-paired captures. No retrieval or decision authority. */
import { createHash } from 'node:crypto';
import { candidateUrl, importOpenAISearchCapture, MAX_CAPTURE_BYTES } from './openai-discovery.mjs';
const sha = x => createHash('sha256').update(x).digest('hex');
const json = JSON.stringify;
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
function parse(bytes) {
 if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_CAPTURE_BYTES) throw Error('bounded capture required');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
function exaDiscovery(bytes) {
 const body=parse(bytes);
 if (!obj(body)||body.error!=null||!Array.isArray(body.results)||body.results.length>256) throw Error('invalid Exa capture');
 const rows=new Map();let excluded=0, repeated=0;
 for(const row of body.results){
  if(!obj(row)||typeof row.url!=='string')throw Error('invalid Exa result');
  const url=candidateUrl(row.url);if(!url){excluded++;continue;}
  let r=rows.get(url);if(r)repeated++;else{r={url,rank:rows.size+1,digests:new Set(),missing:0};rows.set(url,r);}
  if(row.highlights===undefined||row.highlights===null||Array.isArray(row.highlights)&&!row.highlights.length){r.missing++;continue;}
  if(!Array.isArray(row.highlights)||row.highlights.length>32||row.highlights.some(h=>typeof h!=='string'||!h.trim()||h.length>32768))throw Error('invalid Exa highlights');
  r.digests.add(sha(json(row.highlights)));
 }
 return {captureSha256:sha(bytes),excluded,repeated,rows:[...rows.values()].map(r=>({url:r.url,rank:r.rank,highlightDigests:[...r.digests].sort(),missingHighlights:r.missing}))};
}
/** Optional ranking is an externally supplied, unattested permutation/subset
 * of this exact candidate union; it is not evidence that an encoder ran. */
function encoderRanking(bytes,binding,union) {
 if(bytes===undefined)return null;
 const r=parse(bytes);
 if(!obj(r)||Object.keys(r).sort().join(',')!=='candidateSetSha256,exaCaptureSha256,modelSha256,openaiCaptureSha256,rankedUrls,schema'||r.schema!=='butler.discovery-ranking/v1'||!hex(r.modelSha256)||r.candidateSetSha256!==binding.candidateSetSha256||r.openaiCaptureSha256!==binding.openaiCaptureSha256||r.exaCaptureSha256!==binding.exaCaptureSha256||!Array.isArray(r.rankedUrls)||r.rankedUrls.length>union.size||new Set(r.rankedUrls).size!==r.rankedUrls.length||r.rankedUrls.some(u=>typeof u!=='string'||!union.has(u)))throw Error('encoder ranking does not bind to candidate captures');
 return {captureSha256:sha(bytes),modelSha256:r.modelSha256,rankedUrls:r.rankedUrls,complete:r.rankedUrls.length===union.size,executionAttested:false};
}
export function compareSearchCaptures(openaiBytes,exaBytes,{dataScope,encoderBytes}={}) {
 if(dataScope!=='public')throw Error('explicit public scope required');
 const openai=importOpenAISearchCapture(openaiBytes,{dataScope}),exa=exaDiscovery(exaBytes);
 const a=new Map(openai.candidates.map(c=>[c.url,c])),b=new Map(exa.rows.map(c=>[c.url,c]));
 const urls=[...new Set([...a.keys(),...b.keys()])].sort(cmp),union=new Set(urls);
 const binding={openaiCaptureSha256:openai.captureSha256,exaCaptureSha256:exa.captureSha256,candidateSetSha256:sha(json(urls))};
 const encoder=encoderRanking(encoderBytes,binding,union);
 const er=new Map((encoder?.rankedUrls??[]).map((u,i)=>[u,i+1]));
 const candidates=urls.map(url=>({url,openai:a.has(url)?{cited:a.get(url).cited,consulted:a.get(url).consulted}:null,exa:b.get(url)??null,encoderRank:er.get(url)??null}));
 const overlap=candidates.filter(c=>c.openai&&c.exa).length;
 const drift=exa.rows.filter(r=>r.highlightDigests.length>1).map(r=>({url:r.url,highlightDigests:r.highlightDigests}));
 const status=!a.size||!b.size||!overlap||drift.length?'review_required':'comparison_ready';
 return {schema:'butler.search-comparison/v1',authority:'discovery-only',dataScope:'public',status,binding,
  pairing:'operator_asserted_not_verified',providerCalls:0,externalActionExecuted:false,providerExecutionAttested:false,eligibleForEvidenceCover:false,
  metrics:{openai:a.size,exa:b.size,union:urls.length,overlap,openaiOnly:a.size-overlap,exaOnly:b.size-overlap,jaccard:urls.length?overlap/urls.length:null,openaiExcluded:openai.counts.excluded,exaExcluded:exa.excluded,exaRepeated:exa.repeated},
  encoder:encoder?{captureSha256:encoder.captureSha256,modelSha256:encoder.modelSha256,ranked:encoder.rankedUrls.length,complete:encoder.complete,executionAttested:false}:null,
  differences:{exaCaptureDrift:drift,semanticContradictions:'not_assessed_no_independent_source_text',openaiRank:'not_available'},candidates};
}
