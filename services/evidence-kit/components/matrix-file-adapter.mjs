import {canonical, decode, encode, exact, fail, freeze, isHash, jsonCopy, sha256, text} from '../src/json.mjs';
import {verifyMatrixPage} from '../methods/matrix.mjs';

const SCHEMA='evidence-kit.evidence-matrix-file/v2';
const MAX_FILE=1024*1024;
const TYPES=new Set(['application/json','text/plain','']);
function validName(name){text(name,'matrix filename',160);if(!name.toLowerCase().endsWith('.json'))fail('UNSUPPORTED_FILE','Evidence matrix files must use the .json extension.');}
function validateBinding(binding){
  exact(binding,['corpusId','matrixId','replaySha256','engineRevision'],'matrix file binding');
  for(const key of ['corpusId','matrixId','replaySha256'])if(!isHash(binding[key]))fail('INVALID_BINDING',`Invalid ${key}.`);
  text(binding.engineRevision,'engine revision',160);
}
async function validateDocument(document,expected={}){
  exact(document,['schema','revision','previousFileSha256','binding','page','proposals'],'matrix file');
  if(document.schema!==SCHEMA)fail('UNSUPPORTED_FILE_VERSION','Only evidence matrix file v2 is supported.');
  if(!Number.isSafeInteger(document.revision)||document.revision<1)fail('INVALID_REVISION','Expected a positive file revision.');
  if(document.revision===1?document.previousFileSha256!==null:!isHash(document.previousFileSha256))fail('INVALID_REVISION','Invalid revision ancestry.');
  validateBinding(document.binding);
  for(const key of ['corpusId','matrixId','replaySha256','engineRevision'])if(expected[key]!==undefined&&document.binding[key]!==expected[key])fail('STALE_FILE',`${key} differs.`);
  if(expected.revision!==undefined&&document.revision!==expected.revision)fail('STALE_FILE','File revision differs.');
  await verifyMatrixPage(document.page,document.binding.matrixId);
  if(!Array.isArray(document.proposals)||document.proposals.length>100)fail('RESOURCE_EXHAUSTED','Use at most 100 edit proposals.');
  const ids=new Set();
  for(const p of document.proposals){
    exact(p,['id','cellIndex','basisPageSha256','documentId','documentRevision','generation','questionId','kind','value','reason'],'matrix edit proposal');
    text(p.id,'proposal ID',100);text(p.value,'proposed value',400);text(p.reason,'proposal reason',1000);
    if(ids.has(p.id))fail('DUPLICATE_ID','Duplicate proposal ID.');ids.add(p.id);
    const cell=document.page.cells[p.cellIndex-document.page.offset];
    if(!cell||p.cellIndex!==cell.index||p.basisPageSha256!==document.page.pageSha256||p.documentId!==cell.documentId||p.documentRevision!==cell.documentRevision||p.generation!==cell.generation||p.questionId!==cell.questionId||p.kind!=='cell-value')fail('STALE_PROPOSAL','Proposal is outside or stale against this page.');
  }
  return document;
}
async function serialize(document){
  await validateDocument(document);const contents=canonical(document),bytes=encode(contents);
  if(bytes.length>MAX_FILE)fail('RESOURCE_EXHAUSTED','Evidence matrix file exceeds 1 MiB.');
  return {contents,bytes,sha256:await sha256(bytes)};
}
// Produces bytes for an authorized host to save. It performs no file, network, credential or permission operation.
export async function createMatrixFile({corpusId,replaySha256,engineRevision,page,name='evidence-matrix.json'}){
  validName(name);
  const document={schema:SCHEMA,revision:1,previousFileSha256:null,binding:{corpusId,matrixId:page?.matrixId,replaySha256,engineRevision},page:jsonCopy(page),proposals:[]};
  const output=await serialize(document);
  return freeze({name,contentType:'application/json',size:output.bytes.length,sha256:output.sha256,contents:output.contents,document});
}
// Opens a caller-selected File-like value only after an independently retained digest and workflow bindings match.
export async function openMatrixFile({file,expectedSha256,...expected}){
  if(!file||typeof file!=='object'||typeof file.arrayBuffer!=='function')fail('INVALID_FILE','Expected a caller-selected File-like object.');
  validName(file.name);
  if(!TYPES.has(file.type??'')||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_FILE||!isHash(expectedSha256))fail('INVALID_FILE','Expected a bounded JSON file and its trusted SHA-256.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes.length!==file.size||await sha256(bytes)!==expectedSha256)fail('FILE_MISMATCH','Selected file bytes differ from trusted metadata.');
  let raw,document;try{raw=decode(bytes);document=JSON.parse(raw);}catch{fail('INVALID_FILE','Evidence matrix file is not valid UTF-8 JSON.');}
  if(canonical(document)!==raw)fail('INVALID_FILE','Evidence matrix file must be canonical JSON.');
  if(Object.keys(expected).some(key=>!['corpusId','matrixId','replaySha256','engineRevision','revision'].includes(key)))fail('INVALID_BINDING','Unexpected file expectation.');
  await validateDocument(document,expected);
  return freeze({file:{name:file.name,type:file.type??'',size:file.size,sha256:expectedSha256},document,preview:{schema:document.schema,revision:document.revision,corpusId:document.binding.corpusId,matrixId:document.binding.matrixId,replaySha256:document.binding.replaySha256,pageOffset:document.page.offset,cellCount:document.page.processedOnPage,counts:document.page.counts,proposalCount:document.proposals.length}});
}
// Returns replacement bytes only; the authorized host decides whether and where to save them.
export async function proposeMatrixFileEdit(opened,{expectedRevision,id,cellIndex,value,reason,name=opened?.file?.name}){
  if(!opened?.document||opened.document.revision!==expectedRevision)fail('STALE_FILE','Edit expected a different opened revision.');
  validName(name);const current=jsonCopy(opened.document);
  const prior=await serialize(current);
  if(!opened.file||prior.sha256!==opened.file.sha256||prior.bytes.length!==opened.file.size)fail('FILE_MISMATCH','Opened revision differs from its retained file digest.');
  if(!Number.isSafeInteger(cellIndex))fail('STALE_PROPOSAL','Cell index must be an integer.');
  const cell=current.page.cells[cellIndex-current.page.offset];
  if(!cell)fail('STALE_PROPOSAL','Cell is outside this page.');
  const proposal={id,cellIndex,basisPageSha256:current.page.pageSha256,documentId:cell.documentId,documentRevision:cell.documentRevision,generation:cell.generation,questionId:cell.questionId,kind:'cell-value',value,reason};
  const document={...current,revision:current.revision+1,previousFileSha256:opened.file.sha256,proposals:[...current.proposals,proposal]};
  const next=await serialize(document);
  return freeze({name,contentType:'application/json',size:next.bytes.length,sha256:next.sha256,contents:next.contents,document,effect:'proposal_only'});
}
