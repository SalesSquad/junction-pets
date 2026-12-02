import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {prepareStudioChecklist,verifyStudioEvidenceFile,planStudioChecklistTask,verifyStudioTaskReadback} from '../components/studio-checklist.mjs';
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
