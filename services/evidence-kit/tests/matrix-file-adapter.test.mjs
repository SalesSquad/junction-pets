import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ingestReviewText,reviewMatrix} from '../methods/matrix.mjs';
import {createMatrixFile,openMatrixFile,proposeMatrixFileEdit} from '../components/matrix-file-adapter.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
async function fixture(){
  const bytes=new TextEncoder().encode('Payment: 30 days');
  const dataset=await ingestReviewText(bytes,{filename:'agreement.txt',expectedSha256:hash(bytes),rights:{kind:'synthetic',attribution:'test'}});
  const page=await reviewMatrix({documents:[{id:'agreement',revision:'r1',dataset}],questions:[{id:'payment',question:'Payment?',label:'Payment',ruleRevision:'v1'}],engineRevision:'labelled-field@1.0.0'});
  return createMatrixFile({corpusId:'1'.repeat(64),replaySha256:'2'.repeat(64),engineRevision:'labelled-field@1.0.0',page});
}
const fileLike=output=>{const bytes=new TextEncoder().encode(output.contents);return {name:output.name,type:output.contentType,size:output.size,arrayBuffer:async()=>bytes.slice().buffer};};
test('opens a pinned v2 matrix file and returns a bounded preview',async()=>{
  const output=await fixture();const opened=await openMatrixFile({file:fileLike(output),expectedSha256:output.sha256,corpusId:'1'.repeat(64),matrixId:output.document.binding.matrixId,replaySha256:'2'.repeat(64),engineRevision:'labelled-field@1.0.0',revision:1});
  assert.deepEqual(opened.preview.counts,{supported:1,contradicted:0,unknown:0});assert.equal(opened.preview.cellCount,1);assert.equal(opened.preview.proposalCount,0);
});
test('proposes an edit as a new file without mutating opened evidence',async()=>{
  const output=await fixture(),opened=await openMatrixFile({file:fileLike(output),expectedSha256:output.sha256});
  const next=await proposeMatrixFileEdit(opened,{expectedRevision:1,id:'proposal-1',cellIndex:0,value:'45 days',reason:'Owner requests source review'});
  assert.equal(next.effect,'proposal_only');assert.equal(next.document.revision,2);assert.equal(next.document.previousFileSha256,output.sha256);assert.equal(opened.document.proposals.length,0);
  assert.equal((await openMatrixFile({file:fileLike(next),expectedSha256:next.sha256,revision:2})).preview.proposalCount,1);
});
test('rejects malformed, tampered, unsupported and stale files',async()=>{
  const output=await fixture();
  await assert.rejects(openMatrixFile({file:fileLike(output),expectedSha256:'0'.repeat(64)}),{code:'FILE_MISMATCH'});
  await assert.rejects(openMatrixFile({file:fileLike(output),expectedSha256:output.sha256,corpusId:'3'.repeat(64)}),{code:'STALE_FILE'});
  const opened=await openMatrixFile({file:fileLike(output),expectedSha256:output.sha256});
  await assert.rejects(proposeMatrixFileEdit(opened,{expectedRevision:2,id:'p',cellIndex:0,value:'x',reason:'y'}),{code:'STALE_FILE'});
  const malformed=new TextEncoder().encode('{"schema":"unknown"}');
  await assert.rejects(openMatrixFile({file:{name:'matrix.json',type:'application/json',size:malformed.length,arrayBuffer:async()=>malformed.buffer},expectedSha256:hash(malformed)}),{code:'INVALID_SCHEMA'});
  await assert.rejects(openMatrixFile({file:{...fileLike(output),name:'matrix.txt'},expectedSha256:output.sha256}),{code:'UNSUPPORTED_FILE'});
});
test('rejects stale or out-of-page proposal records',async()=>{
  const output=await fixture(),opened=await openMatrixFile({file:fileLike(output),expectedSha256:output.sha256});
  await assert.rejects(proposeMatrixFileEdit(opened,{expectedRevision:1,id:'p',cellIndex:99,value:'45 days',reason:'test'}),{code:'STALE_PROPOSAL'});
});

test('rejects altered opened snapshots, string indices and unknown expectations',async()=>{
  const output=await fixture(),opened=await openMatrixFile({file:fileLike(output),expectedSha256:output.sha256});
  await assert.rejects(openMatrixFile({file:fileLike(output),expectedSha256:output.sha256,unknownPin:'x'}),{code:'INVALID_BINDING'});
  const args={expectedRevision:1,id:'p',cellIndex:0,value:'x',reason:'review'};
  await assert.rejects(proposeMatrixFileEdit({...opened,file:{...opened.file,sha256:'3'.repeat(64)}},args),{code:'FILE_MISMATCH'});
  await assert.rejects(proposeMatrixFileEdit(opened,{...args,cellIndex:'0'}),{code:'STALE_PROPOSAL'});
});
