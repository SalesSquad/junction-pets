import {canonical, decode, encode, exact, fail, freeze, isHash, jsonCopy, sha256} from '../src/json.mjs';
import {prepareTextCorpus} from '../methods/corpus.mjs';
import {prepareStudioChecklist} from './studio-checklist.mjs';

const MAX_FILE=64*1024;
const MAX_SOURCE=48*1024;
const SCHEMA='evidence-kit.studio-checklist-replay/v1';
function toBase64(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(binary);
}
function fromBase64(value){
  if(typeof value!=='string'||value.length>MAX_FILE||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))fail('INVALID_SOURCE_ENCODING','Expected bounded canonical base64.');
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  if(toBase64(bytes)!==value)fail('INVALID_SOURCE_ENCODING','Noncanonical source encoding.');
  return bytes;
}

// One small replay capsule carries exact original bytes, occurrence metadata and workflow inputs.
// Only call within the authorized host's matter and retention policy; no provider effects here.
export async function prepareStudioReplay({productId,engineCommit,scopeId,occurrences,questions,rules,continuation=null,limit=20}){
  if(!Array.isArray(occurrences)||!occurrences.length||occurrences.length>100)fail('RESOURCE_EXHAUSTED','Use 1–100 occurrences in one small replay capsule.');
  let total=0;
  const inputs=occurrences.map(o=>{
    const {id,revision,filename,sourceRef,bytes,expectedSha256,rights}=o;
    if(bytes!==null&&(!(bytes instanceof Uint8Array)||((total+=bytes.length)>MAX_SOURCE)))fail('RESOURCE_EXHAUSTED','Use at most 48 KiB of original occurrence bytes; larger inputs require separately authorized host storage.');
    return {id,revision,filename,sourceRef,expectedSha256,rights:jsonCopy(rights),bytes:bytes===null?null:new Uint8Array(bytes)};
  });
  const qs=jsonCopy(questions),rs=jsonCopy(rules),cursor=jsonCopy(continuation);
  const corpus=await prepareTextCorpus({scopeId,occurrences:inputs});
  const delivery=await prepareStudioChecklist({productId,engineCommit,corpus,questions:qs,rules:rs,continuation:cursor,limit});
  const payload={schema:SCHEMA,productId,engineCommit,scopeId,occurrences:inputs.map(({bytes,...o})=>({...o,base64:bytes===null?null:toBase64(bytes)})),questions:qs,rules:rs,continuation:cursor,limit,expected:{corpusId:corpus.corpusId,pageDigest:delivery.page.digest,evidenceSha256:delivery.file.sha256}};
  const contents=canonical(payload),bytes=encode(contents);
  if(bytes.length>MAX_FILE)fail('RESOURCE_EXHAUSTED','Replay capsule exceeds the 64 KiB Studio file-tool limit.');
  const digest=await sha256(bytes),id='replay-'+digest;
  return freeze({delivery,file:{id,name:id+'.json.txt',contentType:'text/plain',size:bytes.length,sha256:digest,operationId:'file-'+digest,contents}});
}

// The expected SHA and engine commit are independently held by the original owner.
// Same-scope input and exact method replay are required; a digest alone is not authority.
export async function replayStudioChecklist({productId,engineCommit,expectedSha256,metadata,downloadBytes}){
  if(!isHash(expectedSha256)||!(downloadBytes instanceof Uint8Array)||downloadBytes.length>MAX_FILE||metadata?.productId!==productId||metadata?.id!=='replay-'+expectedSha256||metadata?.sha256!==expectedSha256||metadata?.size!==downloadBytes.length||metadata?.contentType!=='text/plain'||await sha256(downloadBytes)!==expectedSha256)fail('REPLAY_SOURCE_MISMATCH','Expected exact pinned replay file download and metadata.');
  const raw=decode(downloadBytes);let p;
  try{p=JSON.parse(raw);}catch{fail('INVALID_REPLAY','Replay file is not valid JSON.');}
  if(canonical(p)!==raw)fail('INVALID_REPLAY','Replay file is not canonical JSON.');
  exact(p,['schema','productId','engineCommit','scopeId','occurrences','questions','rules','continuation','limit','expected'],'replay capsule');
  if(p.schema!==SCHEMA||p.productId!==productId||p.engineCommit!==engineCommit)fail('REPLAY_BINDING_MISMATCH','Wrong product, engine revision or replay schema.');
  if(!Array.isArray(p.occurrences)||!p.occurrences.length||p.occurrences.length>100)fail('RESOURCE_EXHAUSTED','Invalid occurrence count.');
  const occurrences=p.occurrences.map(o=>{
    exact(o,['id','revision','filename','sourceRef','expectedSha256','rights','base64'],'replay occurrence');
    const {base64,...rest}=o;
    return {...rest,bytes:base64===null?null:fromBase64(base64)};
  });
  const rebuilt=await prepareStudioReplay({productId,engineCommit,scopeId:p.scopeId,occurrences,questions:p.questions,rules:p.rules,continuation:p.continuation,limit:p.limit});
  if(rebuilt.file.sha256!==expectedSha256||rebuilt.file.contents!==raw)fail('REPLAY_RESULT_MISMATCH','Re-extraction or workflow result differs from the original capsule.');
  return freeze({delivery:rebuilt.delivery,verification:{status:'replayed',originalBytesMatched:true,workflowResultMatched:true,authenticationEstablished:false,capsuleSha256:expectedSha256,corpusId:rebuilt.delivery.page.corpusId,pageDigest:rebuilt.delivery.page.digest}});
}
