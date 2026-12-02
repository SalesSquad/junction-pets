import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareStudioReplay} from '../components/studio-replay.mjs';
import {prepareClientDeliveryDraft} from '../components/studio-delivery.mjs';
const productId='professional-service-delivery',engineCommit='a'.repeat(40);
const occurrence=(id,value)=>{const bytes=new TextEncoder().encode(value);return {id,revision:'r1',filename:id+'.txt',sourceRef:'PRIVATE/path/'+id,bytes,expectedSha256:createHash('sha256').update(bytes).digest('hex'),rights:{kind:'synthetic',attribution:'test'}};};
async function fixture(){
 const prepared=await prepareStudioReplay({productId,engineCommit,scopeId:'PRIVATE-MATTER',occurrences:[occurrence('a','Payment: 90 days'),occurrence('b','Payment: 60 days')],questions:[{id:'payment',question:'Stated period?',label:'Payment',ruleRevision:'v1'}],rules:[{questionId:'payment',ruleRevision:'v1',owner:null,dueDate:null,allowedValues:['30 days']}]});
 const {delivery,file}=prepared,p=delivery.proposals[0],download=f=>({expectedSha256:f.sha256,engineCommit,metadata:{...f,productId},downloadBytes:new TextEncoder().encode(f.contents)});
 return {replay:{productId,...download(file)},evidence:download(delivery.file),records:[{id:p.taskId,revision:1,data:p.record}],selection:[{taskId:p.taskId,expectedRevision:1,label:'Finding A',sourceAlias:'Agreement A',summary:'Check payment terms',includeSourceLines:true}],title:'Review draft'};
}
test('selected editable output and separate owner manifest, no private paths, raw inputs or internal task identifiers',async()=>{
 const x=await fixture(),a=await prepareClientDeliveryDraft(x),b=await prepareClientDeliveryDraft(x);
 assert.deepEqual(a,b);assert.equal(a.files.length,2);assert.equal(a.rows.length,1);assert.equal(a.rows[0].location,'Line 1');
 for(const f of a.files){assert.ok(f.contents.includes('Agreement A'));for(const privateValue of ['PRIVATE','90 days',x.records[0].id,'checklistDigest'])assert.ok(!f.contents.includes(privateValue));}
 const m=JSON.parse(a.ownerManifest.contents);assert.equal(m.unselectedFindings,1);assert.equal(m.selected[0].taskId,x.records[0].id);
 assert.equal(a.authority,'owner-draft-not-shared');
});
test('stale or foreign task, changed notes, wrong evidence and replay pins held',async()=>{
 const x=await fixture();
 await assert.rejects(prepareClientDeliveryDraft({...x,records:[{...x.records[0],revision:2}]}),{code:'STALE_TASK'});
 await assert.rejects(prepareClientDeliveryDraft({...x,records:[{...x.records[0],data:{...x.records[0].data,notes:'unrelated'}}]}),{code:'STALE_TASK'});
 await assert.rejects(prepareClientDeliveryDraft({...x,evidence:{...x.evidence,expectedSha256:'0'.repeat(64)}}),{code:'EVIDENCE_NOT_PERSISTED'});
 await assert.rejects(prepareClientDeliveryDraft({...x,replay:{...x.replay,expectedSha256:'0'.repeat(64)}}),{code:'REPLAY_SOURCE_MISMATCH'});
 await assert.rejects(prepareClientDeliveryDraft({...x,selection:[...x.selection,...x.selection],records:[...x.records,...x.records]}));
});
test('presentation is bounded, formula/markup escaped, completion not approval, omitted source lines not disclosed',async()=>{
 const x=await fixture();x.selection[0]={...x.selection[0],label:'=1+1',summary:'<script> | text',includeSourceLines:false};
 x.records[0].data={...x.records[0].data,status:'done'};
 const a=await prepareClientDeliveryDraft(x);
 assert.equal(a.rows[0].location,'Not included');assert.equal(a.rows[0].taskStatus,'Marked done (not approval)');
 assert.ok(a.files[0].contents.includes('&lt;script&gt;'));assert.ok(a.files[1].contents.includes("\"'=1+1\""));
 x.selection[0].summary='bad\nline';await assert.rejects(prepareClientDeliveryDraft(x),{code:'INVALID_PRESENTATION'});
});
