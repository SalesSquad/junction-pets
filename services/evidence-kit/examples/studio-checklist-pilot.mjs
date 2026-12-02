// Synthetic private pilot preparation. No network or provider effects.
import {createHash} from 'node:crypto';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {prepareStudioChecklist,verifyStudioEvidenceFile,planStudioChecklistTask} from '../components/studio-checklist.mjs';
const engineCommit=process.argv[2];
const bytes=new TextEncoder().encode('Payment: 90 days');
const corpus=await prepareTextCorpus({scopeId:'professional-studio-sync-pilot-20261202',occurrences:[{id:'pilot-payment',revision:'r1',filename:'pilot-payment.txt',sourceRef:'synthetic-pilot/pilot-payment.txt',bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'authored fixture'}}]});
const delivery=await prepareStudioChecklist({productId:'professional-service-delivery',engineCommit,corpus,questions:[{id:'payment',question:'Stated payment period?',label:'Payment',ruleRevision:'v1'}],rules:[{questionId:'payment',ruleRevision:'v1',owner:null,dueDate:null,allowedValues:['30 days']}]});
const {contents,...metadata}=delivery.file;
// Print a proposal, not evidence that a provider file or task exists.
console.log(JSON.stringify({productId:delivery.productId,file:{...metadata,base64:Buffer.from(contents).toString('base64')},proposals:delivery.proposals},null,2));
