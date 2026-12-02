import {canonical,exact,fail,freeze,hashJson,isHash,jsonCopy,text} from '../src/json.mjs';
import {extractLabeledField,reviewMatrix,verifyMatrixPage} from '../methods/matrix.mjs';
import {validateClaim} from '../src/claim.mjs';

const SCHEMA='evidence-kit.revision-review/v1',ENGINE='labelled-field@1.0.0',MAX_CELLS=2000;
const eq=(a,b)=>canonical(a)===canonical(b);
const order=(a,b)=>a<b?-1:a>b?1:0;
const key=(a,b)=>canonical([a,b]);
const vals=c=>[...new Set(c.claims.map(x=>x.value))].sort(order);
const signature=c=>canonical({status:c.status,reason:c.reason,values:vals(c)});
const contentKey=(generation,q)=>key(generation,q);
const sha40=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
function checkManifest(m){
  if(m?.schema!=='evidence-kit.corpus-occurrences/v1'||!Array.isArray(m.occurrences)||!m.occurrences.length||m.occurrences.length>1000)fail('INVALID_CORPUS','Expected the prepared corpus manifest.');
  text(m.scopeId,'matter scope',160);
  const seen=new Set();
  for(const d of m.occurrences){
    text(d.id,'document id',100);text(d.revision,'source revision',160);text(d.sourceRef,'source occurrence',1000);
    if(seen.has(d.id)||d.generation!==null&&!isHash(d.generation)||d.sourceSha256!==null&&!isHash(d.sourceSha256)||d.generation!==null&&!isHash(d.sourceSha256))fail('INVALID_CORPUS','Invalid occurrence pin or duplicate.');
    seen.add(d.id);
  }
  return seen;
}
function checkQuestions(qs,n){
  if(!Array.isArray(qs)||!qs.length||qs.length>100||n*qs.length>MAX_CELLS)fail('RESOURCE_EXHAUSTED','Use at most 2,000 cells per revision checkpoint.');
  const ids=new Set();
  for(const q of qs){exact(q,['id','question','label','ruleRevision'],'review question');text(q.id,'question id',100);text(q.question,'question',400);text(q.label,'exact field label',100);text(q.ruleRevision,'rule revision',160);if(q.label.includes(':')||ids.has(q.id))fail('INVALID_QUESTION','Duplicate question or invalid label.');ids.add(q.id);}
}
function checkGroups(groups,docIds){
  if(!Array.isArray(groups)||groups.length>docIds.size)fail('INVALID_GROUPS','Declare at most one explicit subject per occurrence.');
  const seen=new Set();
  for(const g of groups){exact(g,['documentId','subjectId'],'subject grouping');text(g.subjectId,'explicit subject id',160);if(!docIds.has(g.documentId)||seen.has(g.documentId))fail('INVALID_GROUPS','Unknown or repeated occurrence.');seen.add(g.documentId);}
  return groups.sort((a,b)=>order(a.documentId,b.documentId));
}
const matrixManifest=s=>({schema:'evidence-kit.matrix/v1',engineRevision:ENGINE,documents:s.manifest.occurrences.map(d=>({id:d.id,revision:d.revision,generation:d.generation})),questions:s.questions});
function checkCell(c,d,q,index){
  if(c.index!==index||c.documentId!==d.id||c.documentRevision!==d.revision||c.questionId!==q.id||c.generation!==d.generation)fail('INVALID_CHECKPOINT','Cell does not bind declared row and question.');
  const v=vals(c);
  if(c.status==='unknown'){
    if(c.claims.length||!(d.generation===null?c.reason==='source_unavailable':['no_supported_claim','method_or_validation_failed'].includes(c.reason)))fail('INVALID_CHECKPOINT','Invalid unknown cell.');
    return;
  }
  if(d.generation===null||c.claims.length>30||!v.length||(v.length===1?(c.status!=='supported'||c.reason!=='source_claims'):(c.status!=='contradicted'||c.reason!=='conflicting_values')))fail('INVALID_CHECKPOINT','Invalid answered cell.');
  for(const claim of c.claims){
    if(claim.generation!==d.generation||claim.question!==q.question||claim.status!=='supported'||claim.level!=='source_observed'||claim.method?.id!=='labelled-field'||claim.method?.version!=='1.0.0'||!eq(claim.method.parameters,{label:q.label,ruleRevision:q.ruleRevision})||!isHash(claim.claimSha256)||!claim.refs?.length||claim.refs.some(r=>r.generation!==d.generation||r.sourceSha256!==d.sourceSha256))fail('INVALID_CHECKPOINT','Claim is not bound to the exact deterministic method/source.');
  }
}
async function inspect(snapshot,expectedDigest){
  const s=jsonCopy(snapshot);
  if(!isHash(expectedDigest)||await hashJson(s)!==expectedDigest)fail('CHECKPOINT_PIN_MISMATCH','Supply the independently retained checkpoint digest.');
  exact(s,['schema','engineCommit','corpusId','manifest','questions','groups','matrixId','pages'],'revision checkpoint');
  if(s.schema!==SCHEMA||!sha40(s.engineCommit)||!isHash(s.corpusId)||await hashJson(s.manifest)!==s.corpusId)fail('INVALID_CHECKPOINT','Invalid checkpoint identity.');
  const ids=checkManifest(s.manifest);checkQuestions(s.questions,ids.size);
  if(!eq(checkGroups(jsonCopy(s.groups),ids),s.groups)||await hashJson(matrixManifest(s))!==s.matrixId)fail('INVALID_CHECKPOINT','Invalid group order or matrix identity.');
  const n=ids.size*s.questions.length,cells=[];
  if(!Array.isArray(s.pages)||!s.pages.length||s.pages.length>n)fail('INVALID_CHECKPOINT','Missing complete pages.');
  for(const p of s.pages){
    await verifyMatrixPage(p,s.matrixId);
    if(p.offset!==cells.length||p.totalCells!==n||cells.length+p.cells.length>n)fail('INVALID_CHECKPOINT','Missing, overlapping or out-of-order cells.');
    for(const c of p.cells){const i=cells.length;checkCell(c,s.manifest.occurrences[Math.floor(i/s.questions.length)],s.questions[i%s.questions.length],i);cells.push(c);}
  }
  if(cells.length!==n)fail('INVALID_CHECKPOINT','Checkpoint is not a complete declared matrix.');
  return {snapshot:s,cells};
}
const sourceBasis=d=>({revision:d.revision,filename:d.filename,sourceRef:d.sourceRef,sourceSha256:d.sourceSha256,rights:d.rights,generation:d.generation});
function indexed(s,cells){
  const ds=new Map(s.manifest.occurrences.map(d=>[d.id,d])),qs=new Map(s.questions.map(q=>[q.id,q]));
  return new Map(cells.map(c=>[key(c.documentId,c.questionId),{cell:c,source:sourceBasis(ds.get(c.documentId)),question:qs.get(c.questionId)}]));
}
// Explicit subject grouping is a caller-declared correspondence, never inferred event identity.
// Keep each occurrence, count distinct byte hashes only as distinct content, not independence.
function aggregate(s,cells){
  const byDoc=new Map(s.groups.map(g=>[g.documentId,g.subjectId])),bySubject=new Map(),docs=new Map(s.manifest.occurrences.map(d=>[d.id,d]));
  for(const c of cells){
    const subject=byDoc.get(c.documentId);if(subject===undefined)continue;
    const k=key(subject,c.questionId);
    if(!bySubject.has(k))bySubject.set(k,{subjectId:subject,questionId:c.questionId,occurrences:[],unknownOccurrences:[],values:new Map()});
    const a=bySubject.get(k);a.occurrences.push(c.documentId);
    if(c.status==='unknown')a.unknownOccurrences.push(c.documentId);
    for(const claim of c.claims){
      if(!a.values.has(claim.value))a.values.set(claim.value,{value:claim.value,occurrences:new Set(),sourceHashes:new Set()});
      const v=a.values.get(claim.value);v.occurrences.add(c.documentId);v.sourceHashes.add(docs.get(c.documentId).sourceSha256);
    }
  }
  return [...bySubject.values()].map(a=>({
    subjectId:a.subjectId,questionId:a.questionId,occurrences:a.occurrences.sort(order),unknownOccurrences:a.unknownOccurrences.sort(order),
    completeForDeclaredGroup:a.unknownOccurrences.length===0,
    status:a.values.size>1?'conflicting_values':a.values.size===1?'one_reported_value':'unknown',
    values:[...a.values.values()].sort((a,b)=>order(a.value,b.value)).map(v=>({value:v.value,occurrences:[...v.occurrences].sort(order),distinctSourceByteHashes:v.sourceHashes.size})),
    authority:'declared_subject_reported_values_not_event_identity_or_truth'
  })).sort((a,b)=>order(key(a.subjectId,a.questionId),key(b.subjectId,b.questionId)));
}
function delta(old,newer,previousCommit,currentCommit){
  const changes=[],counts={added:0,removed:0,finding_changed:0,evidence_changed:0,unchanged:0};
  for(const [k,v] of newer){
    const p=old.get(k);let kind='added';
    if(p)kind=signature(p.cell)!==signature(v.cell)?'finding_changed':previousCommit!==currentCommit||!eq(p.source,v.source)||!eq(p.question,v.question)||!eq(p.cell.claims,v.cell.claims)?'evidence_changed':'unchanged';
    counts[kind]++;
    if(kind!=='unchanged')changes.push({documentId:v.cell.documentId,questionId:v.cell.questionId,kind,previousStatus:p?.cell.status??null,currentStatus:v.cell.status});
  }
  for(const [k,v] of old)if(!newer.has(k)){counts.removed++;changes.push({documentId:v.cell.documentId,questionId:v.cell.questionId,kind:'removed',previousStatus:v.cell.status,currentStatus:null});}
  return {counts,changes};
}
function groupDelta(old,newer){
  const a=new Map(old.map(g=>[key(g.subjectId,g.questionId),g])),b=new Map(newer.map(g=>[key(g.subjectId,g.questionId),g])),changes=[];
  for(const [k,v] of b){const p=a.get(k);if(!p||!eq(p,v))changes.push({subjectId:v.subjectId,questionId:v.questionId,previousStatus:p?.status??null,currentStatus:v.status,previousCoverageComplete:p?.completeForDeclaredGroup??null,currentCoverageComplete:v.completeForDeclaredGroup});}
  for(const [k,v] of a)if(!b.has(k))changes.push({subjectId:v.subjectId,questionId:v.questionId,previousStatus:v.status,currentStatus:null,previousCoverageComplete:v.completeForDeclaredGroup,currentCoverageComplete:null});
  return changes;
}

/** Complete bounded revision review. Reuse only independently pinned prior deterministic
 * results, same matter + engine, identical generation/question. Revalidate claims against
 * current admitted datasets. The host owns authentication, source permissions and prior pin.
 * No global cache, model/provider, automatic decision, task mutation or new registry. */
export async function reviewCorpusRevision({corpus,questions,engineCommit,subjectGroups=[],prior=null,reusePrior=true,pageSize=100,concurrency=4}){
  if(!sha40(engineCommit)||!corpus?.manifest||!isHash(corpus.corpusId)||await hashJson(corpus.manifest)!==corpus.corpusId||!Array.isArray(corpus.documents))fail('INVALID_CORPUS','Use the current prepared corpus and exact engine commit.');
  const manifest=jsonCopy(corpus.manifest),ids=checkManifest(manifest),qs=jsonCopy(questions);checkQuestions(qs,ids.size);
  const groups=checkGroups(jsonCopy(subjectGroups),ids);
  if(corpus.documents.length!==ids.size||corpus.documents.some((d,i)=>d.id!==manifest.occurrences[i].id||d.revision!==manifest.occurrences[i].revision||(d.dataset?.manifest().generation??null)!==manifest.occurrences[i].generation||(d.dataset&&d.dataset.manifest().source.sha256!==manifest.occurrences[i].sourceSha256)))fail('INVALID_CORPUS','Current admitted documents differ from manifest.');
  if(typeof reusePrior!=='boolean')fail('INVALID_REUSE_POLICY','Use a boolean reuse policy.');
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>200||!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>16)fail('INVALID_PAGE','Invalid page/concurrency bounds.');
  let previous=null;
  if(prior!==null){
    previous=await inspect(prior.snapshot,prior.expectedDigest);
    if(previous.snapshot.manifest.scopeId!==manifest.scopeId)fail('FOREIGN_SCOPE','Prior checkpoint belongs to a different declared matter.');
  }
  const eligible=new Map(),inflight=new Map(),stats={methodCalls:0,priorHits:0,currentHits:0};
  if(reusePrior&&previous?.snapshot.engineCommit===engineCommit){
    const p=previous.snapshot;
    for(const c of previous.cells){
      if(!c.generation||c.reason==='method_or_validation_failed')continue;
      const k=contentKey(c.generation,p.questions[c.index%p.questions.length]);
      if(eligible.has(k)&&!eq(eligible.get(k),c.claims))fail('INVALID_CHECKPOINT','Conflicting cached results for identical source/question.');
      eligible.set(k,c.claims);
    }
  }
  const run=async(dataset,q)=>{
    const k=contentKey(dataset.manifest().generation,q);
    if(inflight.has(k)){stats.currentHits++;return inflight.get(k);}
    const work=(async()=>{
      if(eligible.has(k)){
        try{
          const checked=[];for(const c of eligible.get(k))checked.push(await validateClaim(dataset,c));
          stats.priorHits++;return checked;
        }catch{/* Do not promote a damaged cached claim. Recompute the deterministic method. */}
      }
      stats.methodCalls++;return extractLabeledField(dataset,q);
    })();
    inflight.set(k,work);return work;
  };
  const pages=[],cells=[];let offset=0,matrixId=null;
  do{
    const p=await reviewMatrix({documents:corpus.documents,questions:qs,engineRevision:ENGINE,offset,limit:pageSize,concurrency,expectedMatrixId:matrixId,run});
    matrixId=p.matrixId;pages.push(p);cells.push(...p.cells);offset=p.nextOffset;
  }while(offset!==null);
  const snapshot={schema:SCHEMA,engineCommit,corpusId:corpus.corpusId,manifest,questions:qs,groups,matrixId,pages};
  const digest=await hashJson(snapshot);
  // Current output passes the same complete-coverage check used at recovery.
  await inspect(snapshot,digest);
  const priorIndex=previous?indexed(previous.snapshot,previous.cells):new Map();
  const priorGroups=previous?aggregate(previous.snapshot,previous.cells):[];
  const currentGroups=aggregate(snapshot,cells),impact=delta(priorIndex,indexed(snapshot,cells),previous?.snapshot.engineCommit??null,engineCommit);
  const report={schema:'evidence-kit.revision-impact/v1',previousDigest:previous?prior.expectedDigest:null,currentDigest:digest,coverage:{declaredCells:ids.size*qs.length,processedCells:cells.length,unknownCells:cells.filter(c=>c.status==='unknown').length,unavailableCells:cells.filter(c=>c.reason==='source_unavailable').length},execution:stats,...impact,groups:currentGroups,groupChanges:groupDelta(priorGroups,currentGroups),authority:'review-impact-not-approval-or-automatic-task-closure'};
  return freeze({snapshot,digest,report,reportSha256:await hashJson(report)});
}
