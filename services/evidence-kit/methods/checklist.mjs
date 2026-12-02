import {exact, fail, freeze, hashJson, isHash, jsonCopy, text} from '../src/json.mjs';
import {reviewMatrix} from './matrix.mjs';
import {screenMatrixPage} from './playbook.mjs';
import {reviewCorpusRevision} from '../components/revision-review.mjs';

// Shared rule binding. No caller-supplied matrix page can enter task projection.
async function checklistContext(corpus,questions,rules){
  if(!corpus?.manifest||!isHash(corpus.corpusId)||await hashJson(corpus.manifest)!==corpus.corpusId||typeof corpus.resolveOccurrence!=='function')fail('INVALID_CORPUS','Use the current host-admitted corpus.');
  const qs=jsonCopy(questions),rs=jsonCopy(rules);
  if(!Array.isArray(qs)||!qs.length||qs.length>100||!Array.isArray(rs)||rs.length!==qs.length)fail('INVALID_RULES','Provide exactly one explicit rule per question.');
  const byRule=new Map();
  for(const r of rs){
    exact(r,['questionId','ruleRevision','owner','dueDate','allowedValues'],'checklist rule');
    text(r.questionId,'question ID',100);text(r.ruleRevision,'rule revision',160);
    if(r.owner!==null)text(r.owner,'suggested owner',160);
    if(r.dueDate!==null&&(!/^\d{4}-\d{2}-\d{2}$/.test(r.dueDate)||!Number.isFinite(Date.parse(r.dueDate))||new Date(r.dueDate).toISOString().slice(0,10)!==r.dueDate))fail('INVALID_DATE','Use a real YYYY-MM-DD date or null.');
    if(byRule.has(r.questionId))fail('INVALID_RULES','Duplicate question rule.');
    if(!Array.isArray(r.allowedValues)||!r.allowedValues.length||r.allowedValues.length>100)fail('INVALID_RULES','Explicit permitted values required.');
    r.allowedValues.forEach(v=>text(v,'allowed value',400));
    if(new Set(r.allowedValues).size!==r.allowedValues.length)fail('INVALID_RULES','Duplicate permitted value.');
    r.allowedValues.sort();byRule.set(r.questionId,r);
  }
  for(const q of qs)if(!byRule.has(q.id)||byRule.get(q.id).ruleRevision!==q.ruleRevision)fail('INVALID_RULES','Questions must bind matching rule revisions.');
  const checklistId=await hashJson({schema:'evidence-kit.checklist/v1',corpusId:corpus.corpusId,questions:qs,rules:rs.sort((a,b)=>a.questionId<b.questionId?-1:1),engineRevision:'labelled-field@1.0.0'});
  return {qs,rs,byRule,checklistId};
}

// Draft projection only. Existing task owner controls assignment, persistence and sign-off.
export async function projectChecklist({corpus,questions,rules,continuation=null,limit=100,concurrency=4}){
  const ctx=await checklistContext(corpus,questions,rules);
  const {qs,checklistId}=ctx;
  if(continuation!==null){
    exact(continuation,['checklistId','matrixId','offset'],'checklist continuation');
    if(continuation.checklistId!==checklistId||!isHash(continuation.matrixId)||!Number.isSafeInteger(continuation.offset)||continuation.offset<=0)fail('STALE_CHECKLIST','Restart after source or rule changes.');
  }
  // Re-run the trusted local method rather than accepting externally supplied claims.
  const page=await reviewMatrix({documents:corpus.documents,questions:qs,engineRevision:'labelled-field@1.0.0',offset:continuation?.offset??0,expectedMatrixId:continuation?.matrixId??null,limit,concurrency});
  return projectCurrentPage(corpus,ctx,page);
}

/** One bounded, trusted revision review supplies both impact and the existing draft
 * checklist. The prior pin has exactly the original revision-review trust boundary.
 * Only pages produced by that in-process review reach the private projection.
 * No external page import, approval, durable task mutation or new authority. */
export async function projectRevisionChecklist({corpus,questions,rules,engineCommit,subjectGroups=[],prior=null,reusePrior=true,limit=100,concurrency=4}){
  const ctx=await checklistContext(corpus,questions,rules);
  const review=await reviewCorpusRevision({corpus,questions:ctx.qs,engineCommit,subjectGroups,prior,reusePrior,pageSize:limit,concurrency});
  const pages=[];
  for(const page of review.snapshot.pages)pages.push(await projectCurrentPage(corpus,ctx,page));
  return freeze({review,pages});
}

async function projectCurrentPage(corpus,{qs,rs,byRule,checklistId},page){
  const occurrences=new Map(corpus.manifest.occurrences.map(o=>[o.id,o]));
  const screening=new Map();
  for(const rule of rs){
    const screened=await screenMatrixPage(page,{matrixId:page.matrixId,questionId:rule.questionId,ruleRevision:rule.ruleRevision,allowedValues:rule.allowedValues});
    for(const row of screened.rows)screening.set(row.index,row.status);
  }
  const tasks=[],counts={within:0,exceptions:0,unresolved:0};
  for(const cell of page.cells){
    const result=screening.get(cell.index);
    if(result==='within_declared_values'){counts.within++;continue;}
    const rule=byRule.get(cell.questionId),source=occurrences.get(cell.documentId);
    if(!source||source.revision!==cell.documentRevision||source.generation!==cell.generation)fail('STALE_CORPUS','Cell is outside the current occurrence revision.');
    const reason=result==='outside_declared_values'?'outside_declared_values':cell.reason;
    if(result==='outside_declared_values')counts.exceptions++;else counts.unresolved++;
    const citations=[];
    for(const claim of cell.claims)for(const ref of claim.refs){
      const resolved=corpus.resolveOccurrence(cell.documentId,ref);
      citations.push({claimSha256:claim.claimSha256,reference:ref,locator:resolved.record.locator});
    }
    const taskId=await hashJson({scopeId:corpus.manifest.scopeId,documentId:cell.documentId,questionId:cell.questionId});
    const basis={sourceRef:source.sourceRef,sourceRevision:source.revision,sourceSha256:source.sourceSha256,generation:source.generation,question:qs.find(q=>q.id===cell.questionId),rule,reason,claimSha256s:cell.claims.map(c=>c.claimSha256),citations};
    tasks.push({taskId,basisSha256:await hashJson(basis),documentId:cell.documentId,questionId:cell.questionId,suggestedOwner:rule.owner,dueDate:rule.dueDate,status:'proposed',reason,sourceRef:source.sourceRef,sourceRevision:source.revision,sourceSha256:source.sourceSha256,citations});
  }
  const output={schema:'evidence-kit.checklist-page/v1',checklistId,corpusId:corpus.corpusId,matrixId:page.matrixId,pageSha256:page.pageSha256,offset:page.offset,processedCells:page.processedOnPage,totalCells:page.totalCells,counts,tasks,continuation:page.nextOffset===null?null:{checklistId,matrixId:page.matrixId,offset:page.nextOffset},authority:'draft-task-projection-no-assignment-or-approval'};
  return freeze({...output,digest:await hashJson(output)});
}
