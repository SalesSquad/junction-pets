import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {technicalDocumentRank} from './ranking.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=readFileSync('fresh-input.json');
if(sha(raw)!=='8f783faa576acbce84e6ca4888e0a0fccc5a7cf487f1bf352914ccd1591f17e8')throw Error('fresh input');
const src=readFileSync('ranking.ts');
if(createHash('sha1').update(Buffer.from('blob '+src.length+'\0')).update(src).digest('hex')!=='eb953797563514f5b34250e1fe3033c3d113dd99')throw Error('rank source');
const p=JSON.parse(raw),families=[...new Set(p.documents.map(x=>x.family))].sort(),out=[];
for(const q of p.queries)for(const locale of ['en','fi'])for(const withdrawn of [null,...families]){
 const docs=p.documents.filter(d=>d.locale===locale&&(withdrawn===null||d.family!==withdrawn)).map(({id,text})=>({id,text}));if(!docs.length)continue;
 const r=technicalDocumentRank(q.question,docs,q.locale);
 out.push({queryId:q.id,queryLocale:q.locale,documentLocale:locale,withdrawFamily:withdrawn,rankIds:r.rankedIds,discovery:r.discovery.state,semanticSupportEstablished:r.semanticSupportEstablished});
}
writeFileSync('fresh-lexical.json',JSON.stringify({sourceBlob:'eb953797563514f5b34250e1fe3033c3d113dd99',sourceRevision:'277eee79ed38a8f3b25555327677fb0c79e20994',node:process.version,rows:out})+'\n');
