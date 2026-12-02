import {canonical, fail, freeze, hashJson, jsonCopy, text} from '../src/json.mjs';
import {admitSource, createDataset} from '../src/dataset.mjs';
import {createClaim, validateClaim} from '../src/claim.mjs';

// Deliberately narrow original-text adapter. Offsets are 1-based line numbers.
export async function ingestReviewText(bytes, {filename, expectedSha256, rights}) {
  if (!expectedSha256) fail('PIN_REQUIRED', 'Supply a separately trusted source digest.');
  if (!(bytes instanceof Uint8Array) || bytes.byteLength>16*1024*1024) fail('INVALID_BYTES','Use at most 16 MiB of bytes.');
  const owned = new Uint8Array(bytes);
  const source = await admitSource(owned, {filename, mediaType:'text/plain', adapter:{id:'review-lines',version:'1.0.0'}, units:null, frame:null, rights}, {expectedSha256});
  const lines = new TextDecoder('utf-8',{fatal:true}).decode(owned).split(/\r\n|\n|\r/);
  return createDataset(source, lines.map((line,i)=>({id:`line-${i+1}`,kind:'text-line',locator:{line:i+1},data:{text:line}})));
}

// A deterministic baseline for explicitly labelled fields; never interprets arbitrary prose.
export async function extractLabeledField(dataset, question) {
  if (dataset.manifest().source.adapter.id !== 'review-lines') fail('INVALID_ADAPTER','Expected review-lines dataset.');
  const label = text(question.label,'field label',100);
  if (label.includes(':')) fail('INVALID_LABEL','Labels may not contain colons.');
  const groups = new Map();
  for (const row of dataset.entities()) {
    const line = row.data.text, colon = line.indexOf(':');
    if (colon < 0 || line.slice(0,colon).trim() !== label) continue;
    const value = line.slice(colon+1).trim();
    if (!value) continue;
    text(value,'field value',400);
    if (!groups.has(value)) groups.set(value,[]);
    groups.get(value).push(dataset.ref(row.id));
  }
  return Promise.all([...groups].map(([value,refs])=>createClaim(dataset,{
    method:{id:'labelled-field',version:'1.0.0',parameters:{label,ruleRevision:question.ruleRevision}},
    question:question.question,status:'supported',level:'source_observed',value,refs,checks:[],reason:'Exact labelled field; semantic interpretation not established.'
  })));
}

// Host supplies authorized datasets and a method. Output is a bounded, ordered page,
// not a completed corpus until every page has been consumed and checked.
export async function reviewMatrix({documents,questions,engineRevision,offset=0,limit=100,concurrency=4,expectedMatrixId=null,run=extractLabeledField}) {
  if (!Array.isArray(documents)||!documents.length||documents.length>5000||!Array.isArray(questions)||!questions.length||questions.length>100) fail('RESOURCE_EXHAUSTED','Use 1–5000 documents and 1–100 questions.');
  if (![offset,limit,concurrency].every(Number.isSafeInteger)||offset<0||limit<1||limit>200||concurrency<1||concurrency>16||typeof run!=='function') fail('INVALID_PAGE','Invalid page or concurrency.');
  text(engineRevision,'engine revision',160);
  const docs = documents.map(d=>({id:text(d.id,'document ID',100),revision:text(d.revision,'document revision',160),dataset:d.dataset??null}));
  const qs = jsonCopy(questions);
  for(const q of qs){text(q.id,'question ID',100);text(q.question,'question',400);text(q.ruleRevision,'rule revision',160);}
  if(new Set(docs.map(d=>d.id)).size!==docs.length||new Set(qs.map(q=>q.id)).size!==qs.length) fail('DUPLICATE_ID','Duplicate row or column ID.');
  const manifest={schema:'evidence-kit.matrix/v1',engineRevision,documents:docs.map(d=>({id:d.id,revision:d.revision,generation:d.dataset?.manifest().generation??null})),questions:qs};
  const matrixId=await hashJson(manifest),totalCells=docs.length*qs.length;
  if((offset>0&&!expectedMatrixId)||(expectedMatrixId!==null&&expectedMatrixId!==matrixId)) fail('STALE_MATRIX','Resume requires the same source and question revisions.');
  if(offset>=totalCells) fail('INVALID_PAGE','Offset outside matrix.');
  const end=Math.min(offset+limit,totalCells),cells=new Array(end-offset);
  let cursor=offset;
  async function worker(){
    for(;;){
      const index=cursor++; if(index>=end)return;
      const d=docs[Math.floor(index/qs.length)],q=qs[index%qs.length];
      const base={index,documentId:d.id,documentRevision:d.revision,questionId:q.id,generation:d.dataset?.manifest().generation??null};
      const finish=(status,reason,claims=[])=>({ ...base,status,reason,claims});
      if(!d.dataset){cells[index-offset]=finish('unknown','source_unavailable');continue;}
      try{
        const raw=await run(d.dataset,freeze(jsonCopy(q)));
        if(!Array.isArray(raw)||raw.length>30)fail('INVALID_CANDIDATES','Expected at most 30 claims.');
        const claims=[];
        for(const candidate of raw){const c=await validateClaim(d.dataset,candidate);if(c.question!==q.question)fail('WRONG_QUESTION','Claim question differs.');if(c.status==='supported')claims.push(c);}
        claims.sort((a,b)=>a.claimSha256<b.claimSha256?-1:a.claimSha256>b.claimSha256?1:0);
        const unique=[...new Map(claims.map(c=>[c.claimSha256,c])).values()];
        const values=new Set(unique.map(c=>c.value));
        cells[index-offset]=values.size>1?finish('contradicted','conflicting_values',unique):values.size===1?finish('supported','source_claims',unique):finish('unknown','no_supported_claim');
      }catch{cells[index-offset]=finish('unknown','method_or_validation_failed');}
    }
  }
  await Promise.all(Array.from({length:Math.min(concurrency,cells.length)},worker));
  const counts={supported:0,contradicted:0,unknown:0};for(const c of cells)counts[c.status]++;
  const page={matrixId,offset,nextOffset:end<totalCells?end:null,totalCells,processedOnPage:cells.length,counts,cells};
  // Enforce existing canonical JSON limits before returning; do not silently truncate.
  canonical(page);
  return freeze({...page,pageSha256:await hashJson(page)});
}

/** Consistency only. A digest is not a signature, nor does it replace method replay. */
export async function verifyMatrixPage(input, expectedMatrixId) {
  const page=jsonCopy(input),{pageSha256,...body}=page;
  if (!expectedMatrixId || body.matrixId!==expectedMatrixId || pageSha256!==await hashJson(body)) fail('STALE_OR_INVALID_PAGE','Matrix identity or page digest differs.');
  const {offset,totalCells,processedOnPage,nextOffset,cells,counts}=body;
  if (![offset,totalCells,processedOnPage].every(Number.isSafeInteger)||offset<0||totalCells<1||processedOnPage<1||processedOnPage>200||offset+processedOnPage>totalCells||!Array.isArray(cells)||cells.length!==processedOnPage||nextOffset!==(offset+processedOnPage<totalCells?offset+processedOnPage:null)) fail('INVALID_PAGE','Invalid page coverage.');
  const expected={supported:0,contradicted:0,unknown:0};
  for(let i=0;i<cells.length;i++){
    const c=cells[i];
    if(c.index!==offset+i||!Object.hasOwn(expected,c.status)||!Array.isArray(c.claims))fail('INVALID_PAGE','Invalid cell index or status.');
    if(c.status==='unknown'&&c.claims.length)fail('INVALID_PAGE','Unknown cell contains claims.');
    if(c.status!=='unknown'&&!c.claims.length)fail('INVALID_PAGE','Answered cell has no claims.');
    expected[c.status]++;
  }
  if(canonical(expected)!==canonical(counts))fail('INVALID_PAGE','Status counts differ.');
  return freeze(page);
}
