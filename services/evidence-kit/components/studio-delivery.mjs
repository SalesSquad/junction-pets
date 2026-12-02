import {canonical,decode,encode,exact,fail,freeze,hashJson,isHash,jsonCopy,sha256,text} from '../src/json.mjs';
import {replayStudioChecklist} from './studio-replay.mjs';
import {verifyStudioEvidenceFile} from './studio-checklist.mjs';

const KIND='evidence-kit.client-delivery-draft/v1';
const reasons={outside_declared_values:'Outside declared review values',conflicting_values:'Conflicting source values',source_unavailable:'Source unavailable',no_supported_claim:'No supported answer',method_or_validation_failed:'Method or evidence validation failed'};
const clean=(v,label,max)=>{text(v,label,max);if(/[\p{C}\u2028\u2029]/u.test(v))fail('INVALID_PRESENTATION','Use single-line visible text.');return v;};
const md=v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/[\\\x60*_[\]()#+.!|~]/g,'\\$&');
const csv=v=>'"'+(/^[=+\-@＝＋－＠]/u.test(v.trimStart())?"'"+v:v).replaceAll('"','""')+'"';
async function artifact(kind,extension,contents){
  const bytes=encode(contents);
  if(bytes.length>64*1024)fail('RESOURCE_EXHAUSTED','Delivery exceeds the bounded file tool.');
  const digest=await sha256(bytes),id=kind+'-'+digest;
  return {id,name:id+'.'+extension,contentType:'text/plain',size:bytes.length,sha256:digest,operationId:'file-'+digest,contents};
}

/** Owner-side draft only. Explicit selection, actual replay and current task readback are
 * required. No credentials, permissions, external sharing or professional approval. */
export async function prepareClientDeliveryDraft({replay,evidence,records,selection,title}){
  const current=await replayStudioChecklist(replay);
  const {productId,page}=current.delivery;
  const {expectedSha256,engineCommit,metadata,downloadBytes}=evidence;
  if(!isHash(expectedSha256)||typeof engineCommit!=='string'||!/^[a-f0-9]{40}$/.test(engineCommit))fail('INVALID_BINDING','Original evidence and engine pins required.');
  // Earlier delivery engines may differ, but the original file must contain the exact
  // independently replayed page. Bind the original engine identity separately.
  const body={schema:'evidence-kit.studio-checklist-evidence/v1',productId,engineCommit,page};
  const contents=canonical(body);
  const expected={id:'evidence-'+expectedSha256,sha256:expectedSha256,size:encode(contents).length,contentType:'text/plain'};
  await verifyStudioEvidenceFile({productId,file:expected},metadata,downloadBytes);
  if(decode(downloadBytes)!==contents)fail('STALE_EVIDENCE','Stored evidence differs from the replayed page.');
  const titleText=clean(title,'draft title',160),choices=jsonCopy(selection),saved=jsonCopy(records);
  if(!Array.isArray(choices)||!choices.length||choices.length>100||!Array.isArray(saved)||saved.length!==choices.length)fail('INVALID_SELECTION','Supply 1–100 explicit selections and exactly their current records.');
  const selected=new Set(),byRecord=new Map(),rows=[],bindings=[];
  for(const record of saved){
    if(!record||typeof record.id!=='string'||byRecord.has(record.id))fail('INVALID_RECORD','Duplicate or malformed task readback.');
    byRecord.set(record.id,record);
  }
  for(const choice of choices){
    exact(choice,['taskId','expectedRevision','label','sourceAlias','summary','includeSourceLines'],'delivery selection');
    if(!isHash(choice.taskId)||selected.has(choice.taskId)||!Number.isSafeInteger(choice.expectedRevision)||choice.expectedRevision<1||typeof choice.includeSourceLines!=='boolean')fail('INVALID_SELECTION','Invalid selection or duplicate task.');
    selected.add(choice.taskId);
    const task=page.tasks.find(t=>t.taskId===choice.taskId),record=byRecord.get(choice.taskId);
    if(!task||!record||record.revision!==choice.expectedRevision||record.data?.id!==task.taskId||!['open','done'].includes(record.data.status))fail('STALE_TASK','Selected task is absent, foreign or has a changed revision/status.');
    let note;try{note=JSON.parse(record.data.notes);}catch{fail('STALE_TASK','Task has no bound evidence notes.');}
    const expectedNote={schema:'evidence-kit.studio-task/v1',productId,engineCommit,evidenceFileId:expected.id,evidenceSha256:expectedSha256,checklistDigest:page.digest,task};
    if(canonical(note)!==canonical(expectedNote))fail('STALE_TASK','Task is not bound to the exact selected evidence.');
    const reason=Object.hasOwn(reasons,task.reason)?reasons[task.reason]:null;
    if(!reason)fail('UNSUPPORTED_REASON','Unrecognized finding; review it separately.');
    const lines=choice.includeSourceLines?[...new Set(task.citations.map(c=>c.locator?.line))].sort((a,b)=>a-b):[];
    if(lines.some(n=>!Number.isSafeInteger(n)||n<1))fail('INVALID_LOCATOR','Only verified text line locations may be included.');
    rows.push({label:clean(choice.label,'finding label',120),summary:clean(choice.summary,'owner-drafted summary',800),source:clean(choice.sourceAlias,'explicit source alias',120),location:choice.includeSourceLines&&lines.length?'Line '+lines.join(', '):'Not included',finding:reason,taskStatus:record.data.status==='done'?'Marked done (not approval)':'Open'});
    bindings.push({taskId:task.taskId,taskRevision:record.revision,basisSha256:task.basisSha256,selectionSha256:await hashJson(choice),recordSha256:await hashJson(record.data)});
  }
  // These are allowlisted presentation fields, never a dump of internal task notes.
  const columns=['Finding','Owner-drafted summary','Source alias','Location','Review finding','Task status'];
  const values=rows.map(r=>[r.label,r.summary,r.source,r.location,r.finding,r.taskStatus]);
  const notice='DRAFT — selected findings only. Owner review required; no release or professional approval.';
  const report=['# '+md(titleText),'',notice,'', '| '+columns.join(' | ')+' |','| '+columns.map(()=> '---').join(' | ')+' |',...values.map(row=>'| '+row.map(md).join(' | ')+' |'),''].join('\n');
  const sheet=[['Draft notice',...columns],...values.map(row=>[notice,...row])].map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n';
  const files=[await artifact('delivery','md.txt',report),await artifact('delivery','csv.txt',sheet)];
  const manifest={schema:KIND,productId,authority:'owner-draft-not-shared',engineCommit,sourceEvidenceSha256:expectedSha256,replaySha256:current.verification.capsuleSha256,checklistDigest:page.digest,selected:bindings,unselectedFindings:page.tasks.length-rows.length,files:files.map(({contents,...f})=>f)};
  const ownerManifest=await artifact('delivery-manifest','json.txt',canonical(manifest));
  return freeze({authority:'owner-draft-not-shared',rows,files,ownerManifest});
}
