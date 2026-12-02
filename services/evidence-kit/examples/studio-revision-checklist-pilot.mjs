// Continuation of the original synthetic Studio source/revision pilot.
// No network or provider effects: the host supplies independently pinned downloads.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {reviewCorpusRevision} from '../components/revision-review.mjs';
import {replayStudioChecklist} from '../components/studio-replay.mjs';
import {prepareStudioChecklist,prepareStudioRevisionChecklist,verifyStudioEvidenceFile,verifyStudioTaskReadback} from '../components/studio-checklist.mjs';

const input=JSON.parse(await readFile(process.argv[2],'utf8')),engineCommit=process.argv[3];
const {replay,impact,originalEvidence,originalTask,pins}=input;
const bytes=(download,pin)=>{
 assert.equal(download.sha256,pin);assert.equal(download.productId,'professional-service-delivery');
 const b=Buffer.from(download.base64,'base64');assert.equal(b.length,download.size);
 assert.equal(createHash('sha256').update(b).digest('hex'),pin);return b;
};
const replayBytes=bytes(replay,pins.replay),impactBytes=bytes(impact,pins.impact);
const p=JSON.parse(replayBytes),historical=JSON.parse(impactBytes);
assert.equal(p.scopeId,'professional-studio-sync-pilot-20261202');
assert.equal(p.productId,'professional-service-delivery');assert.equal(p.occurrences.length,1);
assert.equal(p.occurrences[0].id,'pilot-payment');assert.equal(p.occurrences[0].rights.kind,'synthetic');
assert.equal(historical.originalReplaySha256,pins.replay);
assert.equal(historical.schema,'evidence-kit.synthetic-revision-pilot/v1');
const original=await replayStudioChecklist({productId:p.productId,engineCommit:p.engineCommit,expectedSha256:pins.replay,metadata:replay,downloadBytes:new Uint8Array(replayBytes)});
assert.equal(historical.originalChecklistDigest,original.delivery.page.digest);
assert.equal(original.delivery.proposals.length,1);
const source=p.occurrences.map(({base64,...o})=>({...o,bytes:base64===null?null:new Uint8Array(Buffer.from(base64,'base64'))}));
assert.equal(new TextDecoder().decode(source[0].bytes),'Payment: 90 days');
const lateBytes=new Uint8Array(Buffer.from(historical.lateSourceBase64,'base64'));
assert.equal(new TextDecoder().decode(lateBytes),'Payment: 30 days');
const late={id:'pilot-payment-late-account',revision:'r1',filename:'late-account.txt',sourceRef:'synthetic-pilot/late-account.txt',bytes:lateBytes,expectedSha256:createHash('sha256').update(lateBytes).digest('hex'),rights:{kind:'synthetic',attribution:'authored fixture'}};
const corpus=occurrences=>prepareTextCorpus({scopeId:p.scopeId,occurrences});
const groups=c=>c.documents.map(d=>({documentId:d.id,subjectId:'synthetic-contract-A'}));
const historicalFirst=await corpus(source),historicalCurrent=await corpus([...source,late]);
// A later replay capsule can reproduce the same task basis under a different
// engine pin. Rebuild the exact original persisted evidence instead of
// weakening the create/readback check or rewriting the existing task.
const originalNotes=JSON.parse(originalTask.data.notes);
assert.equal(originalNotes.checklistDigest,original.delivery.page.digest);
assert.equal(originalNotes.evidenceSha256,pins.originalEvidence);
const originalDelivery=await prepareStudioChecklist({productId:p.productId,engineCommit:originalNotes.engineCommit,corpus:historicalFirst,questions:p.questions,rules:p.rules,continuation:p.continuation,limit:p.limit});
assert.equal(originalDelivery.file.sha256,pins.originalEvidence);
await verifyStudioEvidenceFile(originalDelivery,originalEvidence,new Uint8Array(bytes(originalEvidence,pins.originalEvidence)));
const oldTask=verifyStudioTaskReadback(originalDelivery.proposals[0],originalTask);
const old=await reviewCorpusRevision({corpus:historicalFirst,questions:p.questions,engineCommit:historical.engineCommit,subjectGroups:groups(historicalFirst)});
assert.deepEqual(old.snapshot,historical.previous);assert.equal(old.digest,historical.previousDigest);
const prior=await reviewCorpusRevision({corpus:historicalCurrent,questions:p.questions,engineCommit:historical.engineCommit,subjectGroups:groups(historicalCurrent),prior:{snapshot:old.snapshot,expectedDigest:old.digest}});
assert.deepEqual(prior.snapshot,historical.current);assert.equal(prior.digest,historical.currentDigest);
assert.deepEqual(prior.report,historical.report);assert.equal(prior.reportSha256,historical.reportSha256);
// Rebuild the old revision at the actual new engine pin before testing warm reuse.
const run=(c,extra={})=>prepareStudioRevisionChecklist({productId:p.productId,engineCommit,corpus:c,questions:p.questions,rules:p.rules,subjectGroups:groups(c),limit:20,...extra});
const rebuilt=await run(historicalCurrent);
const correction=new TextEncoder().encode('Payment: 60 days');
const current=await corpus([...source,{...late,revision:'r2',bytes:correction,expectedSha256:createHash('sha256').update(correction).digest('hex')}]);
const next=await run(current,{prior:{snapshot:rebuilt.review.snapshot,expectedDigest:rebuilt.review.digest}});
assert.equal(next.review.report.execution.methodCalls,1);assert.equal(next.review.report.execution.priorHits,1);
assert.equal(next.review.report.groups[0].status,'conflicting_values');
assert.equal(next.deliveries.length,1);
const delivery=next.deliveries[0];
assert.equal(delivery.proposals.length,2);
const retained=delivery.proposals.find(x=>x.taskId===oldTask.taskId),added=delivery.proposals.find(x=>x.taskId!==oldTask.taskId);
assert.equal(retained.basisSha256,oldTask.basisSha256);
assert.ok(added.record.title.includes('pilot-payment-late-account'));
const {contents,...file}=delivery.file;
console.log(JSON.stringify({productId:p.productId,engineCommit,originalReplayVerified:true,priorImpactReplayed:true,originalTaskId:oldTask.taskId,originalTaskRevision:oldTask.revision,review:next.review.report,reviewDigest:next.review.digest,file:{...file,base64:Buffer.from(contents).toString('base64')},retained,added},null,2));
