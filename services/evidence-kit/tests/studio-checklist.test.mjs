import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {prepareStudioChecklist,prepareStudioRevisionChecklist,verifyStudioEvidenceFile,planStudioChecklistTask,verifyStudioTaskReadback} from '../components/studio-checklist.mjs';
import {reviewCorpusRevision} from '../components/revision-review.mjs';
const engineCommit='a'.repeat(40),productId='professional-service-delivery',q={id:'payment',question:'Stated period?',label:'Payment',ruleRevision:'v1'},rules=[{questionId:'payment',ruleRevision:'v1',owner:null,dueDate:null,allowedValues:['30 days']}];
async function fixture(value='90 days',revision='r1',scopeId='synthetic-studio-sync'){
 const bytes=new TextEncoder().encode('Payment: '+value);
 const corpus=await prepareTextCorpus({scopeId,occurrences:[{id:'sample',revision,filename:'sample.txt',sourceRef:'synthetic/sample.txt',bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'fixture'}}]});
 return prepareStudioChecklist({productId,engineCommit,corpus,questions:[q],rules});
}
async function verified(d){return verifyStudioEvidenceFile(d,{...d.file,productId:d.productId},new TextEncoder().encode(d.file.contents));}
test('content-addressed evidence plus create-only CAS command, deterministic retry and exact readback',async()=>{
 const d=await fixture(),f=await verified(d),p=d.proposals[0];
 const a=await planStudioChecklistTask(d,f,p.taskId,null),b=await planStudioChecklistTask(d,f,p.taskId,null);
 assert.deepEqual(a,b);assert.equal(a.command.kind,'task.save');assert.equal(a.command.expectedRevision,0);assert.equal(a.command.record.id,p.taskId);
 assert.equal(verifyStudioTaskReadback(p,{id:p.taskId,revision:1,data:p.record}).revision,1);
 assert.throws(()=>verifyStudioTaskReadback(p,{id:p.taskId,revision:1,data:{...p.record,status:'done'}}),{code:'TASK_READBACK_MISMATCH'});
 const current={id:p.taskId,revision:2,data:{...p.record,status:'done',title:'Human reviewed'}};
 assert.deepEqual(await planStudioChecklistTask(d,f,p.taskId,current),{status:'unchanged',existingRevision:2,existingStatus:'done'});
 assert.equal((await fixture()).file.sha256,d.file.sha256);
});
test('source revision change cannot overwrite a completed task, legacy and uncertain reads held',async()=>{
 const first=await fixture(),d=await fixture('120 days','r2'),p=d.proposals[0],old=first.proposals[0];
 assert.equal(p.taskId,old.taskId);assert.notEqual(p.basisSha256,old.basisSha256);
 const f=await verified(d),current={id:p.taskId,revision:4,data:{...old.record,status:'done'}};
 assert.equal((await planStudioChecklistTask(d,f,p.taskId,current)).reason,'changed_basis_requires_review');
 assert.equal((await planStudioChecklistTask(d,f,p.taskId,undefined)).status,'held');
 assert.equal((await planStudioChecklistTask(d,f,p.taskId,{...current,data:{...current.data,notes:'human notes'}})).reason,'manual_or_unrecognized_task');
 const tampered=JSON.parse(p.record.notes);tampered.task.reason='forged';
 assert.equal((await planStudioChecklistTask(d,f,p.taskId,{id:p.taskId,revision:1,data:{...p.record,notes:JSON.stringify(tampered)}})).reason,'same_basis_payload_conflict');
});
test('evidence download required, scope separation and no task for within-policy value',async()=>{
 const d=await fixture(),p=d.proposals[0],f=await verified(d);
 await assert.rejects(verifyStudioEvidenceFile(d,{...d.file,productId},new Uint8Array(d.file.size)),{code:'EVIDENCE_NOT_PERSISTED'});
 await assert.rejects(verifyStudioEvidenceFile(d,{...d.file,productId:'another'},new TextEncoder().encode(d.file.contents)),{code:'EVIDENCE_NOT_PERSISTED'});
 await assert.rejects(planStudioChecklistTask(d,{...f,productId:'another'},p.taskId,null),{code:'EVIDENCE_NOT_PERSISTED'});
 assert.notEqual((await fixture('90 days','r1','different')).proposals[0].taskId,p.taskId);
 assert.equal((await fixture('30 days')).proposals.length,0);
});

const secondQuestion={id:'notice',question:'Stated notice?',label:'Notice',ruleRevision:'v1'};
const revisionQuestions=[q,secondQuestion];
const revisionRules=[...rules,{questionId:'notice',ruleRevision:'v1',owner:null,dueDate:null,allowedValues:['7 days']}];
function occurrence(id,body,revision='r1',sourceRef='synthetic/'+id+'.txt'){
 const bytes=body===null?null:new TextEncoder().encode(body);
 return {id,revision,filename:id+'.txt',sourceRef,bytes,expectedSha256:bytes&&createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'revision fixture'}};
}
const prepared=(occurrences,scopeId='revision-delivery')=>prepareTextCorpus({scopeId,occurrences});
async function conventional(corpus,prior=null,questions=revisionQuestions,selectedRules=revisionRules,limit=3){
 const subjectGroups=corpus.documents.map(d=>({documentId:d.id,subjectId:'contract-A'}));
 const review=await reviewCorpusRevision({corpus,questions,engineCommit,subjectGroups,prior,pageSize:limit});
 const deliveries=[];let continuation=null;
 do{const d=await prepareStudioChecklist({productId,engineCommit,corpus,questions,rules:selectedRules,continuation,limit});deliveries.push(d);continuation=d.page.continuation;}while(continuation!==null);
 return {review,deliveries};
}
const combined=(corpus,extra={})=>prepareStudioRevisionChecklist({productId,engineCommit,corpus,questions:revisionQuestions,rules:revisionRules,subjectGroups:corpus.documents.map(d=>({documentId:d.id,subjectId:'contract-A'})),limit:3,...extra});
const previous=x=>({snapshot:x.review.snapshot,expectedDigest:x.review.digest});
const proposals=x=>x.deliveries.flatMap(d=>d.proposals.map(p=>({p,d})));
test('one trusted revision pipeline exactly matches separate incumbent; changed and removed task bases never close human work',async()=>{
 const original=await prepared([occurrence('a','Payment: 90 days\nNotice: 7 days'),occurrence('copy','Payment: 90 days\nNotice: 7 days'),occurrence('gone','Payment: 60 days'),occurrence('missing',null)]);
 const first=await combined(original);
 assert.deepEqual(first,await conventional(original));
 assert.equal(first.review.report.coverage.processedCells,8);
 assert.deepEqual(first.review.report.execution,{methodCalls:4,priorHits:0,currentHits:2});
 const current=await prepared([occurrence('a','Payment: 120 days\nNotice: 7 days','r2'),occurrence('copy','Payment: 90 days\nNotice: 7 days'),occurrence('late','Payment: 30 days\nNotice: 7 days'),occurrence('missing',null)]);
 const next=await combined(current,{prior:previous(first)});
 assert.deepEqual(next,await conventional(current,previous(first)));
 assert.equal(next.review.report.groups.find(x=>x.questionId==='payment').status,'conflicting_values');
 assert.equal(next.review.report.counts.removed,2);
 const prev=proposals(first),now=proposals(next);
 const oldA=prev.find(x=>x.p.record.title.startsWith('Review a / payment'));
 const newA=now.find(x=>x.p.taskId===oldA.p.taskId);
 assert.ok(newA);assert.notEqual(newA.p.basisSha256,oldA.p.basisSha256);
 const oldRecord={id:oldA.p.taskId,revision:7,data:{...oldA.p.record,title:'Human title',status:'done'}};
 const evidence=await verified(newA.d);
 assert.equal((await planStudioChecklistTask(newA.d,evidence,newA.p.taskId,oldRecord)).reason,'changed_basis_requires_review');
 const oldCopy=prev.find(x=>x.p.record.title.startsWith('Review copy / payment'));
 const newCopy=now.find(x=>x.p.taskId===oldCopy.p.taskId);
 assert.deepEqual(await planStudioChecklistTask(newCopy.d,await verified(newCopy.d),newCopy.p.taskId,{id:oldCopy.p.taskId,revision:2,data:{...oldCopy.p.record,status:'done'}}),{status:'unchanged',existingRevision:2,existingStatus:'done'});
 assert.ok(!now.some(x=>x.p.record.title.startsWith('Review gone /')));
 assert.equal(oldRecord.data.status,'done');
 assert.ok(next.deliveries.every(d=>d.page.authority==='draft-task-projection-no-assignment-or-approval'));
 assert.equal(new Set(now.map(x=>x.p.taskId)).size,now.length);
});
test('policy-only changes reuse extraction but invalidate task basis; rejected prior never supplies proposals',async()=>{
 const c=await prepared([occurrence('a','Payment: 90 days\nNotice: 14 days')]);
 const first=await combined(c);
 const changedRules=revisionRules.map(r=>r.questionId==='payment'?{...r,owner:'new-reviewer'}:r);
 const next=await combined(c,{rules:changedRules,prior:previous(first)});
 assert.equal(next.review.report.execution.methodCalls,0);
 assert.deepEqual(next,await conventional(c,previous(first),revisionQuestions,changedRules));
 const old=proposals(first)[0],p=proposals(next)[0];
 assert.equal(p.p.taskId,old.p.taskId);assert.notEqual(p.p.basisSha256,old.p.basisSha256);
 await assert.rejects(combined(c,{prior:{...previous(first),expectedDigest:'0'.repeat(64)}}),{code:'CHECKPOINT_PIN_MISMATCH'});
 await assert.rejects(combined(c,{rules:changedRules.map(r=>({...r,allowedValues:[]}))}),{code:'INVALID_RULES'});
 const other=await prepared([occurrence('a','Payment: 90 days\nNotice: 14 days')],'foreign');
 await assert.rejects(combined(other,{prior:previous(first)}),{code:'FOREIGN_SCOPE'});
});
test('matched pipeline across changed, duplicate, unavailable, conflicting, revised rule and removed document cases',async()=>{
 let checked=0;
 for(let seed=0;seed<12;seed++){
  const docs=Array.from({length:6},(_,i)=>occurrence('d'+i,i===5?null:'Payment: '+(i%3===0?'30 days':i%3===1?'90 days':'60 days')+'\nNotice: 7 days'+(i===4?'\nPayment: 120 days':'')));
  const old=await combined(await prepared(docs,'matrix-'+seed),{limit:2+seed%5});
  const newDocs=docs.filter((_,i)=>i!==seed%5).map((d,i)=>i===0?occurrence(d.id,'Payment: 45 days\nNotice: 14 days','r2'):d);
  newDocs.push(occurrence('late','Payment: '+(seed%2?'30 days':'90 days')));
  const corpus=await prepared(newDocs,'matrix-'+seed),limit=2+seed%5;
  const qs=seed%3===0?revisionQuestions.map(q=>({...q,ruleRevision:'v2'})):revisionQuestions;
  const rs=seed%3===0?revisionRules.map(r=>({...r,ruleRevision:'v2'})):revisionRules;
  const candidate=await combined(corpus,{questions:qs,rules:rs,prior:previous(old),limit,concurrency:1+seed%4});
  const baseline=await conventional(corpus,previous(old),qs,rs,limit);
  assert.deepEqual(candidate,baseline);checked+=candidate.review.report.coverage.processedCells;
 }
 assert.equal(checked,144);
});
