// Synthetic owner-pilot replay. No provider effects; the host saves and retrieves actual bytes.
import {createHash} from 'node:crypto';
import {prepareStudioReplay,replayStudioChecklist} from '../components/studio-replay.mjs';
import {readFile} from 'node:fs/promises';
const [action,engineCommit,filename]=process.argv.slice(2);
const productId='professional-service-delivery';
if(action==='prepare'){
 const bytes=new TextEncoder().encode('Payment: 90 days');
 const x=await prepareStudioReplay({productId,engineCommit,scopeId:'professional-studio-sync-pilot-20261202',occurrences:[{id:'pilot-payment',revision:'r1',filename:'pilot-payment.txt',sourceRef:'synthetic-pilot/pilot-payment.txt',bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'authored fixture'}}],questions:[{id:'payment',question:'Stated payment period?',label:'Payment',ruleRevision:'v1'}],rules:[{questionId:'payment',ruleRevision:'v1',owner:null,dueDate:null,allowedValues:['30 days']}]});
 const {contents,...metadata}=x.file;
 console.log(JSON.stringify({productId,file:{...metadata,base64:Buffer.from(contents).toString('base64')},taskId:x.delivery.proposals[0].taskId,basisSha256:x.delivery.proposals[0].basisSha256,pageDigest:x.delivery.page.digest},null,2));
}else if(action==='replay'){
 const {expectedSha256,metadata,base64}=JSON.parse(await readFile(filename,'utf8'));
 const r=await replayStudioChecklist({productId,engineCommit,expectedSha256,metadata,downloadBytes:new Uint8Array(Buffer.from(base64,'base64'))});
 console.log(JSON.stringify({verification:r.verification,taskId:r.delivery.proposals[0].taskId,basisSha256:r.delivery.proposals[0].basisSha256,pageDigest:r.delivery.page.digest},null,2));
}else throw Error('Use prepare EXACT_ENGINE_COMMIT or replay EXACT_ENGINE_COMMIT READBACK.json.');
