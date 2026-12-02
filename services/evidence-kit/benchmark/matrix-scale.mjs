import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {ingestReviewText,reviewMatrix,verifyMatrixPage} from '../methods/matrix.mjs';
const started=performance.now(), documents=[], labels=['Payment','Jurisdiction','Renewal'];
const questions=labels.map(label=>({id:label,question:'Stated '+label+'?',label,ruleRevision:'scale-v1'}));
const expected=[];
for(let i=0;i<1000;i++){
 const fields=labels.map((label,j)=>({label,value:'V'+((i+j)%11),mode:(i+2*j)%5}));
 const source=fields.flatMap(({label,value,mode})=>mode===0?[]:mode===1?[label+': '+value,label+': conflict']: [label+': '+value]).join('\n');
 const bytes=new TextEncoder().encode(source), id='doc-'+i;
 const dataset=await ingestReviewText(bytes,{filename:id+'.txt',expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'independent fixture oracle'}});
 documents.push({id,revision:'r1',dataset});
 expected.push(...fields.map(({mode,value})=>({status:mode===0?'unknown':mode===1?'contradicted':'supported',values:mode===0?[]:mode===1?[value,'conflict'].sort():[value]})));
}
const ingestMs=performance.now()-started, runStart=performance.now();
let offset=0,matrixId=null,pages=0,checked=0;const counts={supported:0,contradicted:0,unknown:0};
do{
 const p=await reviewMatrix({documents,questions,engineRevision:'labelled-field@1.0.0',offset,limit:200,concurrency:16,expectedMatrixId:matrixId});
 matrixId=p.matrixId;await verifyMatrixPage(p,matrixId);
 for(const c of p.cells){assert.equal(c.index,checked);assert.equal(c.status,expected[checked].status);assert.deepEqual([...new Set(c.claims.map(x=>x.value))].sort(),expected[checked].values);counts[c.status]++;checked++;}
 offset=p.nextOffset;pages++;
}while(offset!==null);
assert.equal(checked,3000);
console.log(JSON.stringify({fixture:'synthetic-exact-labels',documents:documents.length,questions:questions.length,pages,checked,errors:0,counts,ingestMs:Math.round(ingestMs),reviewMs:Math.round(performance.now()-runStart),matrixId},null,2));
