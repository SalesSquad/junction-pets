import {canonical, fail, freeze, hashJson, jsonCopy, text} from '../src/json.mjs';
import {restoreReview} from '../src/review.mjs';
import {verifyMatrixPage} from './matrix.mjs';

// Learn candidates from declared local human review, never automatic policy.
export async function derivePlaybookCandidates({question, revision, examples, minDocuments=2}) {
  text(question,'question',400);text(revision,'candidate revision',160);
  if(!Array.isArray(examples)||!examples.length||examples.length>200||!Number.isSafeInteger(minDocuments)||minDocuments<2||minDocuments>200)fail('INVALID_EXAMPLES','Use 1–200 examples and a minimum of 2–200 documents.');
  const groups=new Map(),ids=new Set(),sources=new Set();
  for(const example of examples){
    const {documentId,dataset,claim,review}=example;
    text(documentId,'document ID',100);
    const source=dataset.manifest().source.sha256;
    if(ids.has(documentId)||sources.has(source))fail('DUPLICATE_EXAMPLE','Do not count the same source twice.');
    ids.add(documentId);sources.add(source);
    if(claim.question!==question)fail('WRONG_QUESTION','Review example belongs to another question.');
    const current=(await restoreReview(dataset,claim,review)).snapshot();
    if(!current.current)fail('UNREVIEWED_EXAMPLE','Example needs a current human review.');
    const value=current.current.value;
    if(!groups.has(value))groups.set(value,[]);
    groups.get(value).push({documentId,sourceSha256:source,generation:claim.generation,claimSha256:claim.claimSha256,reviewHead:current.head});
  }
  const observations=[...groups].map(([value,evidence])=>({value,count:evidence.length,evidence:evidence.sort((a,b)=>a.documentId<b.documentId?-1:a.documentId>b.documentId?1:0)})).sort((a,b)=>b.count-a.count||(a.value<b.value?-1:a.value>b.value?1:0));
  const result={schema:'evidence-kit.playbook-candidates/v1',question,revision,minDocuments,reviewedDocuments:ids.size,observations,candidateValues:observations.filter(x=>x.count>=minDocuments).map(x=>x.value),authority:'locally-declared-review-not-policy'};
  return freeze({...result,digest:await hashJson(result)});
}

// Exact allowed values are explicitly supplied by the owning host, not inferred from examples.
// Within-policy is an exception-screening result, never permission to approve an agreement.
export async function screenMatrixPage(input,{matrixId,questionId,ruleRevision,allowedValues}){
  text(questionId,'question ID',100);text(ruleRevision,'declared policy revision',160);
  if(!Array.isArray(allowedValues)||!allowedValues.length||allowedValues.length>100)fail('INVALID_POLICY','Provide 1–100 explicit permitted values.');
  const allowed=new Set(allowedValues.map(v=>text(v,'allowed value',400)));
  if(allowed.size!==allowedValues.length)fail('INVALID_POLICY','Duplicate allowed value.');
  const page=await verifyMatrixPage(input,matrixId);
  const rows=page.cells.filter(c=>c.questionId===questionId).map(c=>{
    const values=[...new Set(c.claims.map(x=>x.value))].sort();
    const status=c.status!=='supported'||values.length!==1?'unresolved':allowed.has(values[0])?'within_declared_values':'outside_declared_values';
    return {index:c.index,documentId:c.documentId,status,values,claimSha256s:c.claims.map(x=>x.claimSha256)};
  });
  const result={schema:'evidence-kit.playbook-screen/v1',matrixId,pageSha256:page.pageSha256,questionId,ruleRevision,allowedValues:[...allowed].sort(),rows,authority:'screening-only'};
  return freeze({...result,digest:await hashJson(result)});
}
