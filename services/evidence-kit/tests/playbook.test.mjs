import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ingestReviewText,extractLabeledField,reviewMatrix,verifyMatrixPage} from '../methods/matrix.mjs';
import {derivePlaybookCandidates,screenMatrixPage} from '../methods/playbook.mjs';
import {createReview} from '../src/review.mjs';
import {studioMatrixData} from '../components/workspace-studio.mjs';
const q={id:'payment',question:'What is the stated payment period?',label:'Payment',ruleRevision:'v1'};
async function doc(id,source){
  const bytes=new TextEncoder().encode(source);
  return {id,revision:'r1',dataset:await ingestReviewText(bytes,{filename:id+'.txt',expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'test'}})};
}
async function example(d,confirmed=true){
  const [claim]=await extractLabeledField(d.dataset,q);
  const review=await createReview(d.dataset,claim);
  if(confirmed)await review.apply({id:'confirm',expectedHead:review.snapshot().head,kind:'confirm',reviewer:'test',note:'synthetic',value:null,refs:[]});
  return {documentId:d.id,dataset:d.dataset,claim,review:review.snapshot()};
}
test('candidate learning replays distinct local reviews and never promotes policy',async()=>{
  const a=await example(await doc('a','Payment: 30 days\nSource: A'));
  const b=await example(await doc('b','Payment: 30 days\nSource: B'));
  const c=await example(await doc('c','Payment: 90 days'));
  const x=await derivePlaybookCandidates({question:q.question,revision:'v1',examples:[c,b,a]});
  assert.deepEqual(x.candidateValues,['30 days']);
  assert.equal(x.authority,'locally-declared-review-not-policy');
  assert.equal(x.observations[0].count,2);
  assert.equal(x.digest,(await derivePlaybookCandidates({question:q.question,revision:'v1',examples:[a,b,c]})).digest);
  await assert.rejects(derivePlaybookCandidates({question:q.question,revision:'v1',examples:[a,{...a,documentId:'copy'}]}),{code:'DUPLICATE_EXAMPLE'});
  const unreviewed=await example(await doc('d','Payment: 7 days'),false);
  await assert.rejects(derivePlaybookCandidates({question:q.question,revision:'v1',examples:[unreviewed]}),{code:'UNREVIEWED_EXAMPLE'});
  await assert.rejects(derivePlaybookCandidates({question:q.question,revision:'v1',examples:[{...a,review:{...a.review,head:'forged'}}]}),{code:'INVALID_REVIEW'});
});
test('policy screening distinguishes compliant, exception and unresolved without approval',async()=>{
  const docs=[await doc('a','Payment: 30 days'),await doc('b','Payment: 90 days'),await doc('c','Payment: 30 days\nPayment: 90 days'),{id:'d',revision:'r1',dataset:null}];
  const p=await reviewMatrix({documents:docs,questions:[q],engineRevision:'fixture-v1'});
  const s=await screenMatrixPage(p,{matrixId:p.matrixId,questionId:q.id,ruleRevision:'policy-1',allowedValues:['30 days']});
  assert.deepEqual(s.rows.map(x=>x.status),['within_declared_values','outside_declared_values','unresolved','unresolved']);
  assert.equal(s.authority,'screening-only');
  assert.equal(s.rows[1].claimSha256s[0],p.cells[1].claims[0].claimSha256);
});
test('Studio page projection binds expected identity and rejects tampering',async()=>{
  const p=await reviewMatrix({documents:[await doc('a','Payment: 30 days')],questions:[q],engineRevision:'fixture-v1'});
  const x=await studioMatrixData(p,p.matrixId);
  assert.equal(x.rows[0].answer,'30 days');
  assert.equal(x.rows[0].evidence,'line-1');
  assert.equal(x.pageSha256,p.pageSha256);
  await assert.rejects(verifyMatrixPage({...p,totalCells:2},p.matrixId),{code:'STALE_OR_INVALID_PAGE'});
  await assert.rejects(studioMatrixData(p,'wrong'),{code:'STALE_OR_INVALID_PAGE'});
});
