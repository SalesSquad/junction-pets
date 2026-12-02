import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {reviewMatrix} from '../methods/matrix.mjs';
import {reviewCorpusRevision} from '../components/revision-review.mjs';
import {hashJson} from '../src/json.mjs';
const engineCommit='a'.repeat(40),questions=[{id:'payment',question:'Stated period?',label:'Payment',ruleRevision:'v1'}];
const occurrence=(id,value,revision='r1',sourceRef='matter/'+id)=>{const bytes=value===null?null:new TextEncoder().encode(value);return {id,revision,filename:id+'.txt',sourceRef,bytes,expectedSha256:bytes&&createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'test'}};};
const corpus=(occurrences,scopeId='matter-a')=>prepareTextCorpus({scopeId,occurrences});
const input=(c,extra={})=>({corpus:c,questions,engineCommit,pageSize:2,...extra});
const previous=x=>({snapshot:x.snapshot,expectedDigest:x.digest});
test('late contradiction, removed occurrence, and evidence-only changes; same pages as full matrix',async()=>{
 const a=await corpus([occurrence('a','Payment: 30'),occurrence('copy','Payment: 30'),occurrence('missing',null),occurrence('remove','Payment: 30')]);
 const groups=a.documents.map(d=>({documentId:d.id,subjectId:'contract-A'}));
 const old=await reviewCorpusRevision(input(a,{subjectGroups:groups}));
 assert.deepEqual(old.report.execution,{methodCalls:1,priorHits:0,currentHits:2});
 assert.equal(old.report.groups[0].status,'one_reported_value');
 assert.equal(old.report.groups[0].completeForDeclaredGroup,false);
 assert.equal(old.report.groups[0].values[0].distinctSourceByteHashes,1);
 const b=await corpus([occurrence('a','Payment: 30','r1','moved/a'),occurrence('copy','Payment: 30'),occurrence('missing',null),occurrence('late','Payment: 90')]);
 const fresh=await reviewCorpusRevision(input(b,{subjectGroups:b.documents.map(d=>({documentId:d.id,subjectId:'contract-A'})),prior:previous(old)}));
 assert.deepEqual(fresh.report.execution,{methodCalls:1,priorHits:1,currentHits:1});
 assert.deepEqual(fresh.report.counts,{added:1,removed:1,finding_changed:0,evidence_changed:1,unchanged:2});
 const cold=await reviewCorpusRevision(input(b,{subjectGroups:b.documents.map(d=>({documentId:d.id,subjectId:'contract-A'})),prior:previous(old),reusePrior:false}));
 assert.equal(cold.digest,fresh.digest);assert.deepEqual(cold.report.counts,fresh.report.counts);assert.deepEqual(cold.report.groupChanges,fresh.report.groupChanges);assert.equal(cold.report.execution.methodCalls,2);
 assert.equal(fresh.report.groups[0].status,'conflicting_values');assert.deepEqual(fresh.report.groupChanges.map(x=>[x.previousStatus,x.currentStatus]),[['one_reported_value','conflicting_values']]);
 let offset=0,matrixId=null;
 for(const p of fresh.snapshot.pages){const full=await reviewMatrix({documents:b.documents,questions,engineRevision:'labelled-field@1.0.0',offset,limit:2,expectedMatrixId:matrixId});assert.deepEqual(p,full);offset=p.nextOffset;matrixId=p.matrixId;}
});
test('changed sources, engine and questions invalidate old cache; missing and failed results stay explicit',async()=>{
 const a=await corpus([occurrence('a','Payment: 30'),occurrence('b','Other: no'),occurrence('c',null)]);
 const old=await reviewCorpusRevision(input(a));
 const b=await corpus([occurrence('a','Payment: 90','r2'),occurrence('b','Other: no'),occurrence('c','Payment: 30','r2')]);
 const cur=await reviewCorpusRevision(input(b,{prior:previous(old)}));
 // Newly available c is byte-identical to old a, so current authorization permits reuse.
 assert.equal(cur.report.execution.methodCalls,1);assert.equal(cur.report.execution.priorHits,2);
 assert.equal(cur.report.counts.finding_changed,2);
 const changed=await reviewCorpusRevision(input(b,{prior:previous(cur),questions:[{...questions[0],ruleRevision:'v2'}]}));
 assert.equal(changed.report.execution.priorHits,0);assert.equal(changed.report.counts.evidence_changed,3);
 const newEngine=await reviewCorpusRevision(input(b,{prior:previous(cur),engineCommit:'b'.repeat(40)}));
 assert.equal(newEngine.report.execution.priorHits,0);assert.equal(newEngine.report.counts.evidence_changed,3);
});
test('checkpoint pin, complete coverage, and declared scope enforced; no cross-matter reuse',async()=>{
 const a=await corpus([occurrence('a','Payment: 30'),occurrence('b','Payment: 60'),occurrence('c','Payment: 90')]);
 const old=await reviewCorpusRevision(input(a));
 await assert.rejects(reviewCorpusRevision(input(a,{prior:{snapshot:old.snapshot,expectedDigest:'0'.repeat(64)}})),{code:'CHECKPOINT_PIN_MISMATCH'});
 const incomplete=JSON.parse(JSON.stringify(old.snapshot));incomplete.pages.pop();
 await assert.rejects(reviewCorpusRevision(input(a,{prior:{snapshot:incomplete,expectedDigest:await hashJson(incomplete)}})),{code:'INVALID_CHECKPOINT'});
 const b=await corpus([occurrence('a','Payment: 30')],'matter-b');
 await assert.rejects(reviewCorpusRevision(input(b,{prior:previous(old)})),{code:'FOREIGN_SCOPE'});
 await assert.rejects(reviewCorpusRevision(input(a,{subjectGroups:[{documentId:'foreign',subjectId:'x'}]})),{code:'INVALID_GROUPS'});
});
test('failed extraction methods are retried, question groups do not imply identity or corroboration',async()=>{
 const a=await corpus([occurrence('a','Payment: '+ 'x'.repeat(401)),occurrence('b','Payment: 30')]);
 const old=await reviewCorpusRevision(input(a));
 assert.equal(old.snapshot.pages[0].cells[0].reason,'method_or_validation_failed');
 const next=await reviewCorpusRevision(input(a,{prior:previous(old)}));
 assert.equal(next.report.execution.methodCalls,1);assert.equal(next.report.execution.priorHits,1);
 assert.equal(next.report.coverage.unknownCells,1);
 assert.deepEqual(next.report.groups,[]);
});
