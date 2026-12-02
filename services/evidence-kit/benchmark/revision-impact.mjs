import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {reviewMatrix} from '../methods/matrix.mjs';
import {reviewCorpusRevision} from '../components/revision-review.mjs';
const engineCommit='a'.repeat(40),questions=['Payment','Jurisdiction','Renewal'].map(label=>({id:label,question:'Stated '+label+'?',label,ruleRevision:'v1'}));
const make=(i,changed=false)=>{
 const bytes=new TextEncoder().encode(['Identifier: '+i,'Payment: '+(changed?'90':'30'),'Jurisdiction: FI','Renewal: annual',...Array.from({length:32},(_,j)=>'Context '+j+': fixture '+i)].join('\n'));
 return {id:'doc-'+i,revision:changed?'r2':'r1',filename:'doc-'+i+'.txt',sourceRef:'fixture/doc-'+i,bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'authored benchmark'}};
};
const a=await prepareTextCorpus({scopeId:'benchmark',occurrences:Array.from({length:300},(_,i)=>make(i))});
const b=await prepareTextCorpus({scopeId:'benchmark',occurrences:Array.from({length:300},(_,i)=>make(i,i<10))});
const groups=b.documents.map(d=>({documentId:d.id,subjectId:'group-'+Math.floor(Number(d.id.slice(4))/10)}));
const base={questions,engineCommit,subjectGroups:groups,pageSize:100,concurrency:8};
const old=await reviewCorpusRevision({...base,corpus:a});
const t=performance.now(),next=await reviewCorpusRevision({...base,corpus:b,prior:{snapshot:old.snapshot,expectedDigest:old.digest}}),incrementalMs=performance.now()-t;
const coldStart=performance.now(),cold=await reviewCorpusRevision({...base,corpus:b,prior:{snapshot:old.snapshot,expectedDigest:old.digest},reusePrior:false}),matchedFullMs=performance.now()-coldStart;
assert.equal(cold.digest,next.digest);assert.deepEqual(cold.report.counts,next.report.counts);assert.deepEqual(cold.report.groupChanges,next.report.groupChanges);assert.equal(cold.report.execution.methodCalls,900);
let offset=0,matrixId=null,fullCalls=0;const start=performance.now();
for(const p of next.snapshot.pages){const full=await reviewMatrix({documents:b.documents,questions,engineRevision:'labelled-field@1.0.0',offset,limit:100,concurrency:8,expectedMatrixId:matrixId});assert.deepEqual(p,full);offset=full.nextOffset;matrixId=full.matrixId;fullCalls+=full.processedOnPage;}
assert.equal(next.report.coverage.processedCells,900);assert.equal(next.report.execution.methodCalls,30);assert.equal(next.report.execution.priorHits,870);assert.equal(next.report.counts.finding_changed,10);assert.equal(next.report.counts.evidence_changed,20);
console.log(JSON.stringify({fixture:'300 synthetic distinct documents, 3 questions, ten source revisions changed',exactCells:fullCalls,fullMethodCalls:fullCalls,incrementalMethodCalls:next.report.execution.methodCalls,priorHits:next.report.execution.priorHits,changes:next.report.counts,incrementalMs:Math.round(incrementalMs),matchedFullMs:Math.round(matchedFullMs),fullMatrixMs:Math.round(performance.now()-start),note:'Matched full and incremental both verify prior checkpoint and compute impact; bare matrix is a separate lower-assurance reference. One ordered run, no general speedup claim.',matrixId},null,2));
