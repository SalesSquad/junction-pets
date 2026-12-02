import {sha256} from '../src/json.mjs';
import {createReview} from '../src/review.mjs';
import {ingestReviewText,reviewMatrix} from '../methods/matrix.mjs';
import {screenMatrixPage,derivePlaybookCandidates} from '../methods/playbook.mjs';
import {openMatrixFile,proposeMatrixFileEdit} from '../components/matrix-file-adapter.mjs';
import '../components/review-element.mjs';
const $=id=>document.getElementById(id);
const el=(tag,content)=>{const e=document.createElement(tag);if(content!==undefined)e.textContent=content;return e;};
const sample=[
  ['Agreement A','Payment: 30 days\nJurisdiction: Finland\nSource: A'],
  ['Agreement B','Payment: 30 days\nJurisdiction: Sweden\nSource: B'],
  ['Agreement C','Payment: 90 days\nJurisdiction: Finland'],
  ['Agreement D','Payment: 30 days\nPayment: 60 days'],
  ['Agreement E','Jurisdiction: Norway']
];
let documents=[],questions=[],page=null,offset=0,pageSize=100,busy=false,selection=0;
let openedMatrix=null,selectedImportedCell=null,matrixSelection=0;
const reviews=new Map(),names=new Map(),exceptions=new Map();
const editor=document.querySelector('evidence-review');
function controls(){
  for(const id of ['run','documents','questions','allowed','screen','learn'])$(id).disabled=busy;
  $('previous').disabled=busy||!page||page.offset===0;
  $('next').disabled=busy||!page||page.nextOffset===null;
  $('export').disabled=busy||!page;
  $('screen').disabled=busy||!page;$('learn').disabled=busy||!page;
  $('open-matrix').disabled=busy;$('propose-matrix').disabled=busy||!openedMatrix||selectedImportedCell===null;
}
function download(name,contents,type='application/json'){
  const url=URL.createObjectURL(new Blob([contents],{type})),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function clearDetail(){
  selection++;editor.context=null;$('claims').replaceChildren();$('detail-title').textContent='Inspect source';$('detail-status').textContent='Select a cell.';
}
async function loadFiles(){
  const files=[...$('documents').files];
  if(files.length>100||files.reduce((n,f)=>n+f.size,0)>10*1024*1024)throw Error('Use at most 100 files and 10 MiB total in this local workbench.');
  const input=files.length?files.map(f=>[f.name,f]):sample;
  const results=[];
  for(let i=0;i<input.length;i++){
    const [name,data]=input[i],id='document-'+(i+1);
    names.set(id,name);
    try{
      if(files.length&&(data.size>1024*1024||!name.toLowerCase().endsWith('.txt')))throw Error('Unsupported or oversized file.');
      const bytes=typeof data==='string'?new TextEncoder().encode(data):new Uint8Array(await data.arrayBuffer());
      const digest=await sha256(bytes);
      const dataset=await ingestReviewText(bytes,{filename:name.slice(0,120),expectedSha256:digest,rights:{kind:files.length?'user_supplied':'synthetic',attribution:files.length?'Local user selection; digest computed from these bytes.':'Authored synthetic fixture'}});
      results.push({id,revision:digest,dataset});
    }catch{results.push({id,revision:'unavailable',dataset:null});}
  }
  return results;
}
async function run(){
  if(busy)return;
  if([...reviews.values()].some(x=>x.review.snapshot().events.length)&&!confirm('Starting a new review clears local review history. Export important evidence packets first. Continue?'))return;
  busy=true;controls();$('run-status').textContent='Preparing sources…';
  try{
    const labels=$('questions').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(!labels.length||labels.length>20||new Set(labels).size!==labels.length||labels.some(x=>x.length>100||x.includes(':')))throw Error('Provide 1–20 unique exact field labels without colons.');
    names.clear();const nextDocs=await loadFiles();
    questions=labels.map((label,i)=>({id:'q'+(i+1),question:'What is the stated '+label+'?',label,ruleRevision:'exact-label-v1'}));
    documents=nextDocs;reviews.clear();exceptions.clear();page=null;offset=0;clearDetail();
    pageSize=Math.floor(100/questions.length)*questions.length;
    await loadPage(0);
    $('run-status').textContent=documents.length+' declared sources · '+questions.length+' questions · '+documents.filter(d=>!d.dataset).length+' unavailable sources. Source extraction is exact-label only.';
    $('playbook-status').textContent='';
  }catch(e){$('run-status').textContent=e.message;}finally{busy=false;controls();}
}
async function loadPage(next){
  const nextPage=await reviewMatrix({documents,questions,engineRevision:'labelled-field@1.0.0',offset:next,limit:pageSize,expectedMatrixId:page?.matrixId??null});
  page=nextPage;offset=page.offset;exceptions.clear();clearDetail();render();
}
function render(){
  const table=$('matrix'),head=table.querySelector('thead'),body=table.querySelector('tbody');
  head.replaceChildren();body.replaceChildren();
  const header=el('tr');header.append(el('th','Document'));
  for(const q of questions){const h=el('th',q.label);h.scope='col';header.append(h);}head.append(header);
  for(let i=0;i<page.cells.length;i+=questions.length){
    const row=el('tr'),group=page.cells.slice(i,i+questions.length),h=el('th',names.get(group[0].documentId)??group[0].documentId);h.scope='row';row.append(h);
    for(const c of group){
      const td=el('td'),b=el('button');b.type='button';b.dataset.status=c.status;b.dataset.cellIndex=String(c.index);
      const vals=[...new Set(c.claims.map(x=>x.value))];
      b.append(el('span',c.status+(exceptions.has(c.index)?' · '+exceptions.get(c.index).replaceAll('_',' '):'')),el('strong',vals.join(' | ')||'Unknown'));
      b.firstChild.className='cell-status';b.addEventListener('click',()=>selectCell(c,b));td.append(b);row.append(td);
    }
    body.append(row);
  }
  $('page-status').textContent='Cells '+(page.offset+1)+'–'+(page.offset+page.processedOnPage)+' of '+page.totalCells+' · '+page.counts.supported+' supported · '+page.counts.contradicted+' conflicts · '+page.counts.unknown+' unknown';
  controls();
}
async function selectCell(cell,button){
  ++selection;
  document.querySelectorAll('#matrix button').forEach(b=>b.classList.toggle('selected',b===button));
  editor.context=null;$('claims').replaceChildren();
  $('detail-title').textContent=names.get(cell.documentId)+' · '+questions.find(q=>q.id===cell.questionId).label;
  $('detail-status').textContent=cell.status==='contradicted'?'Conflicting candidates. Inspect each independently; confirming a candidate does not approve the cell.':cell.reason.replaceAll('_',' ');
  const d=documents.find(d=>d.id===cell.documentId);
  async function inspect(claim){
    const token=++selection,key=JSON.stringify([d.id,claim.claimSha256]);
    let entry=reviews.get(key);
    if(!entry){entry={documentId:d.id,dataset:d.dataset,claim,review:await createReview(d.dataset,claim),cellStatus:cell.status};if(token!==selection)return;reviews.set(key,entry);}
    if(token===selection)editor.context={dataset:entry.dataset,claim:entry.claim,review:entry.review};
  }
  for(const claim of cell.claims){const b=el('button',claim.value);b.type='button';b.addEventListener('click',()=>inspect(claim));$('claims').append(b);}
  if(cell.claims.length===1)await inspect(cell.claims[0]);
}
$('run').addEventListener('click',run);
for(const [id,direction] of [['previous',-1],['next',1]])$(id).addEventListener('click',async()=>{
  if(busy)return;busy=true;controls();try{await loadPage(direction<0?Math.max(0,offset-pageSize):page.nextOffset);}catch(e){$('run-status').textContent=e.message;}finally{busy=false;controls();}
});
$('screen').addEventListener('click',async()=>{
  if(!page||busy)return;busy=true;controls();
  try{
    const allowedValues=$('allowed').value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);exceptions.clear();
    if(allowedValues.length){
      const result=await screenMatrixPage(page,{matrixId:page.matrixId,questionId:questions[0].id,ruleRevision:'manual-local-v1',allowedValues});
      result.rows.forEach(x=>exceptions.set(x.index,x.status));
      $('playbook-status').textContent=result.rows.filter(x=>x.status==='outside_declared_values').length+' outside declared values; '+result.rows.filter(x=>x.status==='unresolved').length+' unresolved. Screening only.';
    }else $('playbook-status').textContent='Screening disabled.';
    clearDetail();render();
  }catch(e){$('playbook-status').textContent=e.message;}finally{busy=false;controls();}
});
$('learn').addEventListener('click',async()=>{
  if(!page||busy)return;
  const examples=[...reviews.values()].filter(x=>x.cellStatus==='supported'&&x.claim.question===questions[0].question&&x.review.snapshot().current).map(x=>({...x,review:x.review.snapshot()}));
  if(!examples.length){$('playbook-status').textContent='Review and confirm at least two distinct source examples to propose candidates.';return;}
  busy=true;controls();
  try{
    const result=await derivePlaybookCandidates({question:questions[0].question,revision:'local-candidates-v1',examples});
    $('playbook-status').textContent='Candidate values from '+result.reviewedDocuments+' distinct reviewed sources: '+(result.candidateValues.join(', ')||'none meeting minimum of two')+'. Not an approved policy.';
  }catch(e){$('playbook-status').textContent=e.message;}finally{busy=false;controls();}
});
$('export').addEventListener('click',()=>{
  if(!page)return;const url=URL.createObjectURL(new Blob([JSON.stringify(page,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download='matrix-'+page.matrixId.slice(0,12)+'-'+page.offset+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
for(const id of ['matrix-file','matrix-sha'])$(id).addEventListener('input',()=>{
  matrixSelection++;openedMatrix=null;selectedImportedCell=null;
  $('matrix-file-status').textContent='Selection changed. Open and verify again.';controls();
});
$('open-matrix').addEventListener('click',async()=>{
  if(busy)return;const file=$('matrix-file').files[0],generation=++matrixSelection;
  openedMatrix=null;selectedImportedCell=null;busy=true;controls();
  try{
    const result=await openMatrixFile({file,expectedSha256:$('matrix-sha').value.trim().toLowerCase()});
    if(generation!==matrixSelection)return;
    openedMatrix=result;
    selectedImportedCell=openedMatrix.document.page.cells[0]?.index??null;
    const p=openedMatrix.preview;
    $('matrix-file-status').textContent=`Verified v2 revision ${p.revision}: ${p.cellCount} cells (${p.counts.supported} supported, ${p.counts.contradicted} conflicts, ${p.counts.unknown} unknown), ${p.proposalCount} proposals. Matrix ${p.matrixId.slice(0,12)}…; corpus ${p.corpusId.slice(0,12)}…; replay ${p.replaySha256.slice(0,12)}…. First page cell selected for an optional proposal.`;
  }catch(e){if(generation!==matrixSelection)return;openedMatrix=null;selectedImportedCell=null;$('matrix-file-status').textContent=`Rejected: ${e.code??'INVALID_FILE'} — ${e.message}`;}finally{busy=false;controls();}
});
$('propose-matrix').addEventListener('click',async()=>{
  if(!openedMatrix||selectedImportedCell===null||busy)return;
  const value=prompt('Proposed value for the selected first page cell (not an approval):');if(value===null)return;
  const reason=prompt('Reason for proposing source review:');if(reason===null)return;
  const generation=matrixSelection;busy=true;controls();
  try{
    const output=await proposeMatrixFileEdit(openedMatrix,{expectedRevision:openedMatrix.document.revision,id:`local-${Date.now()}`,cellIndex:selectedImportedCell,value,reason});
    if(generation!==matrixSelection)return;
    download(output.name,output.contents);$('matrix-file-status').textContent=`Downloaded revision ${output.document.revision} proposal bytes (${output.sha256}). The original file and evidence page were not changed.`;
  }catch(e){if(generation!==matrixSelection)return;$('matrix-file-status').textContent=`Proposal rejected: ${e.code??'INVALID_EDIT'} — ${e.message}`;}finally{busy=false;controls();}
});
run();
