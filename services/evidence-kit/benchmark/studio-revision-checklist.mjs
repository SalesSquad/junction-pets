import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {reviewCorpusRevision} from '../components/revision-review.mjs';
import {prepareStudioChecklist,prepareStudioRevisionChecklist} from '../components/studio-checklist.mjs';

// Matched complete review-to-task output, not merely extractor throughput.
const engineCommit='a'.repeat(40),productId='synthetic-revision-delivery';
const questions=['Payment','Jurisdiction','Renewal'].map(label=>({id:label,question:'Stated '+label+'?',label,ruleRevision:'v1'}));
const rules=questions.map((q,i)=>({questionId:q.id,ruleRevision:q.ruleRevision,owner:null,dueDate:null,allowedValues:[['30','FI','annual'][i]]}));
const make=(i,changed=false)=>{
 const text=['Identifier: '+i,'Payment: '+(changed?'90':'30'),'Jurisdiction: FI','Renewal: annual',...Array.from({length:16},(_,j)=>'Context '+j+': fixture '+i)].join('\n');
 const bytes=new TextEncoder().encode(text);
 return {id:'doc-'+i,revision:changed?'r2':'r1',filename:'doc-'+i+'.txt',sourceRef:'fixture/doc-'+i,bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'authored benchmark'}};
};
const a=await prepareTextCorpus({scopeId:'benchmark-delivery',occurrences:Array.from({length:300},(_,i)=>make(i))});
const b=await prepareTextCorpus({scopeId:'benchmark-delivery',occurrences:Array.from({length:300},(_,i)=>make(i,i<10))});
const base={productId,engineCommit,questions,rules,subjectGroups:b.documents.map(d=>({documentId:d.id,subjectId:'group-'+Math.floor(Number(d.id.slice(4))/10)})),limit:20,concurrency:4};
const old=await reviewCorpusRevision({corpus:a,questions,engineCommit,subjectGroups:base.subjectGroups,pageSize:base.limit,concurrency:4});
const prior={snapshot:old.snapshot,expectedDigest:old.digest};
async function incumbent(){
 const review=await reviewCorpusRevision({corpus:b,questions,engineCommit,subjectGroups:base.subjectGroups,prior,pageSize:base.limit,concurrency:4});
 const deliveries=[];let continuation=null;
 do{const d=await prepareStudioChecklist({...base,corpus:b,continuation});deliveries.push(d);continuation=d.page.continuation;}while(continuation!==null);
 return {review,deliveries};
}
const candidate=()=>prepareStudioRevisionChecklist({...base,corpus:b,prior});
const times={separate:[],combined:[]};let last;
for(const order of [['separate','combined'],['combined','separate']]){
 const results={};
 for(const arm of order){const start=performance.now();results[arm]=await (arm==='separate'?incumbent():candidate());times[arm].push(Math.round(performance.now()-start));}
 assert.deepEqual(results.combined,results.separate);last=results.combined;
}
const current=last.review.report;
const separateExtractions=current.execution.methodCalls+current.coverage.processedCells-current.coverage.unavailableCells;
assert.equal(current.coverage.processedCells,900);
assert.equal(current.execution.methodCalls,30);
assert.equal(current.execution.priorHits,870);
assert.equal(last.deliveries.flatMap(d=>d.proposals).length,10);
const result={fixture:'300 distinct synthetic documents, 3 questions, ten changed revisions',exactCells:900,exactDeliveries:last.deliveries.length,exactTaskProposals:10,separateMethodInvocations:separateExtractions,combinedMethodInvocations:current.execution.methodCalls,priorHits:current.execution.priorHits,timesMs:times,snapshotDigest:last.review.digest,note:'Separate checklist method calls follow from the actual default reviewMatrix path (one call per available cell); both arms use the same validated revision review and current projection. Two alternating runs on one host, not a general performance or model-cost claim.'};
console.log(JSON.stringify(result,null,2));
