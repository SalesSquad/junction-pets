import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { compareSearchCaptures } from '../src/research/search-comparison.mjs';
const bytes=x=>Buffer.from(JSON.stringify(x));
const openai=urls=>bytes({object:'response',status:'completed',output:[{type:'web_search_call',status:'completed',action:{type:'search',sources:urls.map(url=>({url}))}}]});
const exa=rows=>bytes({results:rows.map(x=>typeof x==='string'?{url:x}:x)});
const url=i=>'https://example.org/doc/'+i;
const run=(a,b,extra={})=>compareSearchCaptures(a,b,{dataScope:'public',...extra});
const hash=x=>createHash('sha256').update(x).digest('hex');
test('compares provider sets, not invented OpenAI rankings',()=>{
 const a=openai([url(1),url(2)]),b=exa([url(3),url(2)]),r=run(a,b);
 assert.equal(r.status,'comparison_ready');assert.equal(r.metrics.overlap,1);assert.equal(r.metrics.jaccard,1/3);assert.equal(r.metrics.openaiOnly,1);assert.equal(r.metrics.exaOnly,1);
 assert.equal(r.candidates.find(x=>x.url===url(3)).exa.rank,1);assert.equal(r.differences.openaiRank,'not_available');assert.equal(r.eligibleForEvidenceCover,false);assert.equal(r.providerCalls,0);assert.equal(r.binding.openaiCaptureSha256,hash(a));assert.equal(r.binding.exaCaptureSha256,hash(b));
});
test('retains content drift as review, never semantic contradiction',()=>{
 const a=openai([url(1)]),b=exa([{url:url(1),highlights:['PRIVATE FIRST']},{url:url(1),highlights:['PRIVATE SECOND']},{url:url(1),highlights:['PRIVATE FIRST']}]);const r=run(a,b);
 assert.equal(r.status,'review_required');assert.equal(r.metrics.exaRepeated,2);assert.equal(r.differences.exaCaptureDrift.length,1);assert.equal(r.differences.exaCaptureDrift[0].highlightDigests.length,2);assert.equal(r.differences.semanticContradictions,'not_assessed_no_independent_source_text');assert.doesNotMatch(JSON.stringify(r),/PRIVATE/);
});
test('empty, disjoint and invalid URLs remain distinguishable',()=>{
 for(const a of [[],[url(2)],['https://example.org/?token=PRIVATE']])assert.equal(run(openai(a),exa([url(1)])).status,'review_required');
 const r=run(openai([url(1)]),exa([url(1),'https://127.0.0.1/x','https://example.org/?key=PRIVATE']));assert.equal(r.metrics.exaExcluded,2);assert.doesNotMatch(JSON.stringify(r),/PRIVATE/);
});
test('optional encoder ranking must bind exact captures and union',()=>{
 const a=openai([url(1),url(2)]),b=exa([url(2),url(3)]),r=run(a,b);const e={schema:'butler.discovery-ranking/v1',...r.binding,modelSha256:'a'.repeat(64),rankedUrls:[url(2),url(3),url(1)]};
 const v=run(a,b,{encoderBytes:bytes(e)});assert.equal(v.encoder.complete,true);assert.equal(v.encoder.executionAttested,false);assert.equal(v.candidates[1].encoderRank,1);
 const partial=run(a,b,{encoderBytes:bytes({...e,rankedUrls:[url(2)]})});assert.equal(partial.encoder.complete,false);assert.equal(partial.candidates[0].encoderRank,null);
 for(const patch of [{modelSha256:'bad'},{candidateSetSha256:'0'.repeat(64)},{exaCaptureSha256:'0'.repeat(64)},{rankedUrls:[url(1),url(1)]},{rankedUrls:[url(9)]},{extra:true}])assert.throws(()=>run(a,b,{encoderBytes:bytes({...e,...patch})}));
 assert.throws(()=>run(a,exa([url(3),url(2)]),{encoderBytes:bytes(e)}));
});
test('strict capture limits and malformed input',()=>{
 const a=openai([url(1)]);for(const b of [Buffer.alloc(0),Buffer.from([255]),bytes({error:'denied',results:[]}),bytes({results:[null]}),bytes({results:[{url:url(1),highlights:[3]}]}),bytes({results:Array.from({length:257},()=>({url:url(1)}))})])assert.throws(()=>run(a,b));
 assert.throws(()=>compareSearchCaptures(a,exa([]),{dataScope:'private'}));
});
// Independent set oracle: 1024 exhaustively enumerated pairs of subsets.
for(let shard=0;shard<4;shard++)test('exhaustive set oracle shard '+shard,()=>{
 for(let left=shard*8;left<(shard+1)*8;left++)for(let right=0;right<32;right++){
  const a=[],b=[];let intersection=0,union=0;for(let i=0;i<5;i++){const x=Boolean(left&(1<<i)),y=Boolean(right&(1<<i));if(x)a.push(url(i));if(y)b.push(url(i));if(x&&y)intersection++;if(x||y)union++;}
  const r=run(openai(a),exa(b.reverse()));assert.equal(r.metrics.overlap,intersection);assert.equal(r.metrics.union,union);assert.equal(r.metrics.jaccard,union?intersection/union:null);assert.equal(r.status,intersection?'comparison_ready':'review_required');assert.equal(r.eligibleForEvidenceCover,false);
 }
});
