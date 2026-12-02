import {canonical, fail, freeze, hashJson, isHash, jsonCopy, sha256, text} from '../src/json.mjs';
import {ingestReviewText} from './matrix.mjs';

// Each invocation is a single host-authorized matter. Never share a cache across invocations.
// A scope ID is a provenance label, not a credential or authorization decision.
export async function prepareTextCorpus({scopeId, occurrences}) {
  text(scopeId,'host-provided matter ID',160);
  if(!Array.isArray(occurrences)||!occurrences.length||occurrences.length>1000)fail('RESOURCE_EXHAUSTED','Use 1–1,000 occurrences.');
  const ids=new Set(),inputs=[];let totalBytes=0;
  for(const entry of occurrences){
    const {id,revision,filename,sourceRef,bytes,expectedSha256,rights}=entry;
    text(id,'occurrence ID',100);text(revision,'source revision',160);text(filename,'original filename',120);text(sourceRef,'original source reference',1000);
    if(ids.has(id))fail('DUPLICATE_ID','Duplicate occurrence ID.');ids.add(id);
    const r=jsonCopy(rights);
    if(!r||!['synthetic','user_supplied','licensed','unknown'].includes(r.kind)||typeof r.attribution!=='string'||r.attribution.length>1000||Object.keys(r).length!==2)fail('INVALID_RIGHTS','Explicit source rights required.');
    if(bytes===null){
      if(expectedSha256!==null&&!isHash(expectedSha256))fail('INVALID_SOURCE','Invalid unavailable source pin.');
      inputs.push({id,revision,filename,sourceRef,rights:r,sourceSha256:expectedSha256,bytes:null});continue;
    }
    if(!(bytes instanceof Uint8Array)||bytes.byteLength>16*1024*1024||(totalBytes+=bytes.byteLength)>32*1024*1024)fail('RESOURCE_EXHAUSTED','Use at most 16 MiB per file and 32 MiB total occurrence bytes.');
    if(!isHash(expectedSha256))fail('PIN_REQUIRED','Every available occurrence needs a separately supplied source digest.');
    // Own the bytes before awaiting; a repeated copy cannot bypass its own source check.
    const owned=new Uint8Array(bytes);
    if(await sha256(owned)!==expectedSha256)fail('TRUSTED_PIN_MISMATCH','Occurrence differs from its supplied digest.');
    inputs.push({id,revision,filename,sourceRef,rights:r,sourceSha256:expectedSha256,bytes:owned});
  }
  const groups=new Map(),records=[],documents=[];let parsed=0,reused=0,unavailable=0;
  for(const {bytes,...entry} of inputs){
    let dataset=null,reason='source_unavailable',groupId=null;
    if(bytes!==null){
      // Byte identity and rights both matter. Source occurrence metadata stays separate.
      const key=canonical({sourceSha256:entry.sourceSha256,rights:entry.rights});
      if(!groups.has(key)){
        groupId=await hashJson({scopeId,key,adapter:'review-lines@1.0.0'});
        try{
          dataset=await ingestReviewText(bytes,{filename:entry.sourceSha256+'.txt',expectedSha256:entry.sourceSha256,rights:entry.rights});
          parsed++;reason='parsed';
        }catch{reason='extraction_failed';}
        groups.set(key,{groupId,dataset,reason});
      }else{
        ({groupId,dataset,reason}=groups.get(key));if(dataset){reused++;reason='reused_content';}
      }
    }
    if(!dataset)unavailable++;
    const generation=dataset?.manifest().generation??null;
    records.push({...entry,groupId,generation,reason});
    documents.push(Object.freeze({id:entry.id,revision:entry.revision,dataset}));
  }
  const manifest={schema:'evidence-kit.corpus-occurrences/v1',scopeId,occurrences:records,counts:{declared:records.length,parsedContent:parsed,reusedOccurrences:reused,unavailableOccurrences:unavailable}};
  const corpusId=await hashJson(manifest),byId=new Map(documents.map((d,i)=>[d.id,i]));
  return Object.freeze({corpusId,manifest:freeze(manifest),documents:Object.freeze(documents),resolveOccurrence(id,ref){
    const i=byId.get(id);
    if(i===undefined||!documents[i].dataset)fail('SOURCE_UNAVAILABLE','Occurrence unavailable in this corpus.');
    const occurrence=manifest.occurrences[i],record=documents[i].dataset.resolve(ref);
    return freeze({corpusId,occurrence,record,independentCorroboration:false});
  }});
}
