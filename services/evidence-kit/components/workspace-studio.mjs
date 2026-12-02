import {createReview} from '../src/review.mjs';
import {fail} from '../src/json.mjs';
import {verifyMatrixPage} from '../methods/matrix.mjs';
/** A host must call this after Studio captures a form; UI actions never establish review themselves. */
export async function applyStudioReview({dataset, claim, review}, input) {
  if (input.sourceGeneration !== dataset.manifest().generation || input.claimSha256 !== claim.claimSha256) fail('STALE_SOURCE', 'Studio form belongs to another source or answer.');
  const ids = typeof input.entityIds === 'string' ? input.entityIds.split(',').map(s => s.trim()).filter(Boolean) : [];
  return review.apply({id: input.operationId, expectedHead: input.expectedHead, kind: input.kind,
    reviewer: input.reviewer, note: input.note ?? '', value: input.kind === 'correct' ? input.value : null,
    refs: input.kind === 'correct' ? ids.map(id => dataset.ref(id)) : []});
}
export function studioData(dataset, claim, review) {
  return {filename: dataset.manifest().source.filename, sourceGeneration: dataset.manifest().generation,
    claimSha256: claim.claimSha256, expectedHead: review.snapshot().head, engineValue: claim.value ?? 'Abstained',
    evidenceLevel: claim.level, status: 'Host adapter required; this Studio widget alone does not record an evidence review.'};
}

/** Projection for a host-held page. No browser widget or hash establishes authorization. */
const displayBound=(value,overflow)=>value.length>6000?overflow:value;
export async function studioMatrixData(page, expectedMatrixId) {
  const p=await verifyMatrixPage(page,expectedMatrixId);
  if(p.cells.length>100)fail('RESOURCE_EXHAUSTED','Use matrix pages of at most 100 cells for Studio Table.');
  return {title:'Corpus evidence review',rows:p.cells.map(c=>({
    document:c.documentId,question:c.questionId,status:c.status,
    answer:displayBound(c.claims.map(x=>x.value).join(' | '),'Multiple values exceed display limit; inspect original page')||'Unknown',
    evidence:displayBound(c.claims.map(x=>x.refs.map(r=>r.id).join(', ')).join(' | '),'References exceed display limit; inspect original page')||c.reason
  })),status:`Cells ${p.offset+1}–${p.offset+p.processedOnPage} of ${p.totalCells}; supported ${p.counts.supported}, conflicts ${p.counts.contradicted}, unknown ${p.counts.unknown}. Host review and method replay required.`,
    matrixId:p.matrixId,pageSha256:p.pageSha256,nextOffset:p.nextOffset};
}
