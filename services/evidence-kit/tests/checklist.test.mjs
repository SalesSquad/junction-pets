import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {projectChecklist} from '../methods/checklist.mjs';
const q={id:'payment',question:'Stated payment period?',label:'Payment',ruleRevision:'v1'};
const rule={questionId:'payment',ruleRevision:'v1',owner:'contract-review',dueDate:'2026-12-10',allowedValues:['30 days']};
function doc(id,value,revision='r1'){
 const bytes=value===null?null:new TextEncoder().encode(value);
 return {id,revision,filename:id+'.txt',sourceRef:'folder/'+id+'.txt',bytes,expectedSha256:bytes&&createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'test'}};
}
const corpus=occurrences=>prepareTextCorpus({scopeId:'matter-A',occurrences});
test('propose only exceptions and unresolved items with original source and explicit owner/deadline',async()=>{
 const c=await corpus([doc('a','Payment: 30 days'),doc('b','Payment: 90 days'),doc('c','Payment: 30 days\nPayment: 60 days'),doc('d',null),doc('e','Other: 1')]);
 const x=await projectChecklist({corpus:c,questions:[q],rules:[rule]});
 assert.deepEqual(x.counts,{within:1,exceptions:1,unresolved:3});
 assert.deepEqual(x.tasks.map(t=>t.reason),['outside_declared_values','conflicting_values','source_unavailable','no_supported_claim']);
 assert.equal(x.tasks[0].sourceRef,'folder/b.txt');assert.equal(x.tasks[0].citations[0].locator.line,1);
 assert.equal(x.tasks[1].citations.length,2);assert.equal(x.tasks[2].citations.length,0);
 assert.ok(x.tasks.every(t=>t.status==='proposed'&&t.suggestedOwner==='contract-review'&&t.dueDate==='2026-12-10'));
 assert.equal(x.authority,'draft-task-projection-no-assignment-or-approval');
 assert.equal(x.digest,(await projectChecklist({corpus:c,questions:[q],rules:[rule],concurrency:1})).digest);
});
test('page continuation binds corpus and policy, stable logical IDs but changing evidence basis',async()=>{
 const c=await corpus([doc('a','Payment: 90 days'),doc('b','Payment: 60 days')]);
 const p=await projectChecklist({corpus:c,questions:[q],rules:[rule],limit:1});
 const tail=await projectChecklist({corpus:c,questions:[q],rules:[rule],continuation:p.continuation});
 assert.equal(tail.offset,1);assert.equal(tail.continuation,null);
 await assert.rejects(projectChecklist({corpus:c,questions:[q],rules:[{...rule,owner:'changed'}],continuation:p.continuation}),{code:'STALE_CHECKLIST'});
 const changed=await corpus([doc('a','Payment: 120 days','r2'),doc('b','Payment: 60 days')]);
 await assert.rejects(projectChecklist({corpus:changed,questions:[q],rules:[rule],continuation:p.continuation}),{code:'STALE_CHECKLIST'});
 const r=await projectChecklist({corpus:changed,questions:[q],rules:[rule]});
 assert.equal(r.tasks[0].taskId,p.tasks[0].taskId);assert.notEqual(r.tasks[0].basisSha256,p.tasks[0].basisSha256);
});
test('invalid policy, invalid calendar date, unassigned values and foreign scope',async()=>{
 const c=await corpus([doc('a','Payment: 90 days')]);
 for(const r of [{...rule,dueDate:'2026-02-30'},{...rule,ruleRevision:'v2'},{...rule,allowedValues:[]}]){
  await assert.rejects(projectChecklist({corpus:c,questions:[q],rules:[r]}));
 }
 const x=await projectChecklist({corpus:c,questions:[q],rules:[{...rule,owner:null,dueDate:null}]});
 assert.equal(x.tasks[0].suggestedOwner,null);assert.equal(x.tasks[0].dueDate,null);
 const other=await prepareTextCorpus({scopeId:'matter-B',occurrences:[doc('a','Payment: 90 days')]});
 assert.notEqual(x.tasks[0].taskId,(await projectChecklist({corpus:other,questions:[q],rules:[rule]})).tasks[0].taskId);
});
