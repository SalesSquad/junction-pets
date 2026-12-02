import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonical} from '../src/json.mjs';
import {prepareStudioReplay,replayStudioChecklist} from '../components/studio-replay.mjs';
const productId='professional-service-delivery',engineCommit='a'.repeat(40);
const q={id:'payment',question:'Stated period?',label:'Payment',ruleRevision:'v1'},rules=[{questionId:'payment',ruleRevision:'v1',owner:null,dueDate:null,allowedValues:['30 days']}];
function occurrence(id,value){
 const bytes=value===null?null:new TextEncoder().encode(value);
 return {id,revision:'r1',filename:id+'.txt',sourceRef:'fixture/'+id+'.txt',bytes,expectedSha256:bytes&&createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'test'}};
}
const input={productId,engineCommit,scopeId:'fixture-matter',occurrences:[occurrence('a','Payment: 90 days\r\n'),occurrence('b',null),occurrence('c','Payment: 30 days')],questions:[q],rules};
const readback=f=>({productId,engineCommit,expectedSha256:f.sha256,metadata:{...f,productId},downloadBytes:new TextEncoder().encode(f.contents)});
test('replay exact original bytes and complete workflow including missing sources',async()=>{
 const x=await prepareStudioReplay(input),r=await replayStudioChecklist(readback(x.file));
 assert.equal(r.verification.status,'replayed');assert.equal(r.verification.authenticationEstablished,false);
 assert.deepEqual(r.delivery,x.delivery);
 assert.deepEqual(r.delivery.page.counts,{within:1,exceptions:1,unresolved:1});
 assert.equal(r.delivery.proposals.length,2);
 assert.equal(JSON.parse(x.file.contents).occurrences[0].base64,Buffer.from('Payment: 90 days\r\n').toString('base64'));
});
test('replay exact page continuation and refuse changed external pin or scope',async()=>{
 const first=await prepareStudioReplay({...input,limit:1});
 const tail=await prepareStudioReplay({...input,continuation:first.delivery.page.continuation,limit:1});
 const r=await replayStudioChecklist(readback(tail.file));assert.equal(r.delivery.page.offset,1);
 await assert.rejects(replayStudioChecklist({...readback(first.file),productId:'other'}),{code:'REPLAY_SOURCE_MISMATCH'});
 await assert.rejects(replayStudioChecklist({...readback(first.file),engineCommit:'b'.repeat(40)}),{code:'REPLAY_BINDING_MISMATCH'});
 await assert.rejects(replayStudioChecklist({...readback(first.file),expectedSha256:'0'.repeat(64)}),{code:'REPLAY_SOURCE_MISMATCH'});
});
test('wrong source bytes and internally changed expected result fail even with recomputed outer hash',async()=>{
 const x=await prepareStudioReplay(input);
 const p=JSON.parse(x.file.contents);
 p.expected.pageDigest='0'.repeat(64);
 const contents=canonical(p),bytes=new TextEncoder().encode(contents),digest=createHash('sha256').update(bytes).digest('hex');
 await assert.rejects(replayStudioChecklist({productId,engineCommit,expectedSha256:digest,metadata:{productId,id:'replay-'+digest,sha256:digest,size:bytes.length,contentType:'text/plain'},downloadBytes:bytes}),{code:'REPLAY_RESULT_MISMATCH'});
 const bad=occurrence('bad','Payment: 90 days');bad.expectedSha256='0'.repeat(64);
 await assert.rejects(prepareStudioReplay({...input,occurrences:[bad]}),{code:'TRUSTED_PIN_MISMATCH'});
 await assert.rejects(prepareStudioReplay({...input,occurrences:[occurrence('big','x'.repeat(49*1024))]}),{code:'RESOURCE_EXHAUSTED'});
});
