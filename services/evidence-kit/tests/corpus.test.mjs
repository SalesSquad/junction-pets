import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {reviewMatrix} from '../methods/matrix.mjs';
const rights={kind:'synthetic',attribution:'authored fixture'};
function occurrence(id,source,extra={}){
  const bytes=new TextEncoder().encode(source);
  return {id,revision:'r1',filename:id+'.txt',sourceRef:'folder/'+id+'.txt',bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights,...extra};
}
test('deduplicate extraction, retain every occurrence and resolve citations to its actual source',async()=>{
  const a=occurrence('a','Payment: 30'),b=occurrence('b','Payment: 30'),c=occurrence('c','Payment: 90'),d=occurrence('d','',{bytes:null,expectedSha256:null});
  const corpus=await prepareTextCorpus({scopeId:'matter-A',occurrences:[a,b,c,d]});
  assert.deepEqual(corpus.manifest.counts,{declared:4,parsedContent:2,reusedOccurrences:1,unavailableOccurrences:1});
  assert.equal(corpus.documents[0].dataset,corpus.documents[1].dataset);
  const p=await reviewMatrix({documents:corpus.documents,questions:[{id:'p',label:'Payment',question:'Payment?',ruleRevision:'v1'}],engineRevision:'fixture'});
  assert.deepEqual(p.cells.map(c=>c.status),['supported','supported','supported','unknown']);
  const ref=p.cells[1].claims[0].refs[0];
  const resolved=corpus.resolveOccurrence('b',ref);
  assert.equal(resolved.occurrence.sourceRef,'folder/b.txt');
  assert.equal(resolved.record.data.text,'Payment: 30');
  assert.equal(resolved.independentCorroboration,false);
  assert.throws(()=>corpus.resolveOccurrence('c',ref),{code:'STALE_SOURCE'});
  assert.throws(()=>corpus.resolveOccurrence('d',ref),{code:'SOURCE_UNAVAILABLE'});
});
test('every duplicate checks its own digest; distinct rights cannot share extraction',async()=>{
  const a=occurrence('a','Payment: 30'),b=occurrence('b','Payment: 30',{rights:{kind:'licensed',attribution:'different'}});
  const corpus=await prepareTextCorpus({scopeId:'matter-A',occurrences:[a,b]});
  assert.equal(corpus.manifest.counts.parsedContent,2);
  assert.notEqual(corpus.documents[0].dataset,corpus.documents[1].dataset);
  await assert.rejects(prepareTextCorpus({scopeId:'matter-A',occurrences:[a,{...b,expectedSha256:'0'.repeat(64)}]}),{code:'TRUSTED_PIN_MISMATCH'});
  await assert.rejects(prepareTextCorpus({scopeId:'matter-A',occurrences:[a,a]}),{code:'DUPLICATE_ID'});
});
test('source occurrences and scope are identity-bound; no global cache or hidden unavailable rows',async()=>{
  const a=occurrence('a','Payment: 30');
  const first=await prepareTextCorpus({scopeId:'matter-A',occurrences:[a]});
  const second=await prepareTextCorpus({scopeId:'matter-B',occurrences:[a]});
  assert.notEqual(first.corpusId,second.corpusId);
  assert.notEqual(first.documents[0].dataset,second.documents[0].dataset);
  const changed=await prepareTextCorpus({scopeId:'matter-A',occurrences:[{...a,sourceRef:'other/path'}]});
  assert.notEqual(first.corpusId,changed.corpusId);
  const bad=new Uint8Array([0xff]);
  const invalid=occurrence('invalid','',{bytes:bad,expectedSha256:createHash('sha256').update(bad).digest('hex')});
  const corpus=await prepareTextCorpus({scopeId:'matter-A',occurrences:[invalid]});
  assert.equal(corpus.documents[0].dataset,null);
  assert.equal(corpus.manifest.occurrences[0].reason,'extraction_failed');
});
