import {canonical, encode, exact, fail, freeze, hashJson, isHash, jsonCopy, sha256, text} from '../src/json.mjs';
import {projectChecklist,projectRevisionChecklist} from '../methods/checklist.mjs';

const id=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(v);
const equal=(a,b)=>canonical(a)===canonical(b);
const FORMAT='evidence-kit.studio-task/v1';

// The host admits the corpus, independently pins the engine, and owns the product connection.
// This creates a content-addressed evidence file and exact create-only task records.
export async function prepareStudioChecklist({productId,engineCommit,corpus,questions,rules,continuation=null,limit=20}){
  checkBinding(productId,engineCommit);
  const page=await projectChecklist({corpus,questions,rules,continuation,limit});
  return studioDelivery(productId,engineCommit,page);
}

function checkBinding(productId,engineCommit){
  if(!id(productId)||typeof engineCommit!=='string'||!/^[a-f0-9]{40}$/.test(engineCommit))fail('INVALID_BINDING','Supply the owning product and exact engine Git commit.');
}

/** Complete synthetic/host-admitted review-to-task preparation. Reuses all
 * current revision-review pages; produces exactly the existing per-page
 * evidence files and create-only proposals. Persist through the original
 * verified-file/plan/readback APIs. Removed or newly within-policy findings
 * never authorize closing a previously persisted task. */
export async function prepareStudioRevisionChecklist({productId,engineCommit,corpus,questions,rules,subjectGroups=[],prior=null,reusePrior=true,limit=20,concurrency=4}){
  checkBinding(productId,engineCommit);
  const {review,pages}=await projectRevisionChecklist({corpus,questions,rules,engineCommit,subjectGroups,prior,reusePrior,limit,concurrency});
  const deliveries=[];
  for(const page of pages)deliveries.push(await studioDelivery(productId,engineCommit,page));
  return freeze({review,deliveries});
}

async function studioDelivery(productId,engineCommit,page){
  const evidence={schema:'evidence-kit.studio-checklist-evidence/v1',productId,engineCommit,page};
  const contents=canonical(evidence),bytes=encode(contents);
  if(bytes.length>64*1024)fail('RESOURCE_EXHAUSTED','Reduce page size for the Studio file tool (64 KiB).');
  const digest=await sha256(bytes),fileId='evidence-'+digest;
  const file={id:fileId,name:fileId+'.json.txt',contentType:'text/plain',size:bytes.length,sha256:digest,contents,operationId:'file-'+digest};
  const proposals=[];
  for(const task of page.tasks){
    const notes=canonical({schema:FORMAT,productId,engineCommit,evidenceFileId:fileId,evidenceSha256:digest,checklistDigest:page.digest,task});
    if(encode(notes).length>6000)fail('RESOURCE_EXHAUSTED','Task evidence exceeds bounded Studio notes; reduce citation count or use a separately reviewed host projection.');
    const record={id:task.taskId,title:('Review '+task.documentId+' / '+task.questionId+' — '+task.reason.replaceAll('_',' ')).slice(0,200),notes,status:'open'};
    proposals.push({taskId:task.taskId,basisSha256:task.basisSha256,record,operationId:'task-'+await hashJson({productId,record,expectedRevision:0})});
  }
  return freeze({productId,engineCommit,page,file,proposals});
}

// A file-list entry is not enough: the host must download, decode and hash the actual bytes.
// Metadata and supplied download bytes must both match; no credentials or provider calls here.
export async function verifyStudioEvidenceFile(delivery,metadata,downloadBytes){
  const f=delivery.file;
  if(metadata?.id!==f.id||metadata?.productId!==delivery.productId||metadata?.size!==f.size||metadata?.sha256!==f.sha256||metadata?.contentType!==f.contentType||!(downloadBytes instanceof Uint8Array)||downloadBytes.byteLength!==f.size||await sha256(downloadBytes)!==f.sha256)fail('EVIDENCE_NOT_PERSISTED','Expected exact evidence file download and matching metadata.');
  return freeze({productId:delivery.productId,fileId:f.id,sha256:f.sha256,size:f.size});
}

// No mutation after an uncertain lookup, and no replacement of manual or previously reviewed work.
// An explicit null means the authenticated host confirmed absence, not that a read failed.
export async function planStudioChecklistTask(delivery,verifiedFile,taskId,current){
  if(!verifiedFile||verifiedFile.productId!==delivery.productId||verifiedFile.fileId!==delivery.file.id||verifiedFile.sha256!==delivery.file.sha256||verifiedFile.size!==delivery.file.size)fail('EVIDENCE_NOT_PERSISTED','Verify the evidence file first.');
  const p=delivery.proposals.find(x=>x.taskId===taskId);
  if(!p)fail('UNKNOWN_TASK','Task is outside this exact checklist page.');
  if(current===null)return freeze({status:'create',command:{kind:'task.save',operationId:p.operationId,expectedRevision:0,record:jsonCopy(p.record)}});
  if(!current||current.id!==taskId||!Number.isSafeInteger(current.revision)||current.revision<1||current.data?.id!==taskId||typeof current.data.notes!=='string')return freeze({status:'held',reason:'unconfirmed_or_foreign_task'});
  let notes;
  try{notes=JSON.parse(current.data.notes);}catch{return freeze({status:'held',reason:'manual_or_unrecognized_task'});}
  const expected=JSON.parse(p.record.notes);
  // Same evidence basis: retain existing title, human completion and original evidence file.
  // Never silently overwrite existing records; even a real source change is a review proposal.
  if(notes?.schema!==FORMAT||notes.productId!==delivery.productId||notes.task?.taskId!==taskId)return freeze({status:'held',reason:'manual_or_legacy_task'});
  if(notes.task.basisSha256!==p.basisSha256)return freeze({status:'held',reason:'changed_basis_requires_review',existingRevision:current.revision,previousBasisSha256:notes.task.basisSha256,newBasisSha256:p.basisSha256});
  if(!equal(notes.task,expected.task))return freeze({status:'held',reason:'same_basis_payload_conflict'});
  return freeze({status:'unchanged',existingRevision:current.revision,existingStatus:current.data.status??null});
}

// After a create, independently read the actual task; a provider acknowledgement alone is not success.
export function verifyStudioTaskReadback(proposal,record){
  if(!record||record.id!==proposal.taskId||!Number.isSafeInteger(record.revision)||record.revision<1||!equal(record.data,proposal.record))fail('TASK_READBACK_MISMATCH','Readback differs from the submitted task record.');
  return freeze({taskId:record.id,revision:record.revision,basisSha256:proposal.basisSha256});
}
