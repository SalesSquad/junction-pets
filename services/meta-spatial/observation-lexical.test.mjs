import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { FIXTURE } from '../../apps/meta-resume-web/fixture.mjs';
import { demoObservation, syntheticObservationTransport } from './observation-demo.mjs';
import { runTaskObservation } from '../nemotron-vl/task-observation.mjs';
import { selectSyntheticLexicalTrack } from './observation-lexical.mjs';

const bytes=readFileSync(new URL('./observation-lexical-fixture.json',import.meta.url));
const fixture=JSON.parse(bytes);
const sha=value=>createHash('sha256').update(value).digest('hex');
const sourceHash='1d8823838ec04ae13ffc62e87e0ebc03d24611439e361333d1c4649a9a33393b';
function request(phrase,visible=['camera-1','microphone-1','charger-1']){
  const sample=demoObservation(),original=sample.observation.tracks;
  sample.observation.tracks=visible.map(id=>({...original.find(t=>t.trackId===id.replace(/-2$/,'-1')),trackId:id}));
  const task={taskId:FIXTURE.taskId,revision:4,status:'active',nextStep:{stepId:FIXTURE.steps[0].stepId,label:phrase}};
  return {schemaVersion:1,task,...sample};
}
function context(input){
  return {taskId:input.task.taskId,revision:input.task.revision,sessionId:input.observation.sessionId,
    captureGeneration:input.observation.captureGeneration,captureEnabled:true,nowMs:Date.now()};
}
const opts=(input,mode)=>({profile:'nemotron-local-nvfp4',
  fetchImpl:(url,init)=>syntheticObservationTransport(url,init,{lexicalMode:mode}),context:()=>context(input)});
function metric(){return {total:0,correct:0,positiveCorrect:0,negativeCorrect:0,wrong:0,negativeWrong:0,abstainPositive:0};}

test('source-frozen multilingual natural-language fixtures use actual incumbent receiver, preserve ambiguity abstention',async()=>{
  assert.equal(sha(bytes),sourceHash);
  assert.equal(fixture.rows.length,60);
  assert.equal(new Set(fixture.rows.map(r=>r.id)).size,60);
  assert.equal(new Set(fixture.rows.map(r=>r.family)).size,60);
  const dev=new Set(fixture.rows.filter(r=>r.split==='development').map(r=>r.phrase.normalize('NFC').toLowerCase()));
  assert.ok(fixture.rows.filter(r=>r.split==='holdout').every(r=>!dev.has(r.phrase.normalize('NFC').toLowerCase())));
  const metrics={};
  for(const mode of ['literal','residual'])for(const row of fixture.rows){
    const input=request(row.phrase,row.visible),result=await runTaskObservation(input,opts(input,mode));
    assert.notEqual(result.status,'failed',row.id+': '+JSON.stringify(result.error));
    assert.equal(result.proposal.physicalIdentityVerified,false);
    assert.equal(result.proposal.taskCompletionAuthorized,false);
    assert.equal(result.binding.sessionId,input.observation.sessionId);
    assert.equal(result.binding.frameSha256,input.observation.frame.sha256);
    assert.equal(result.receipt.execution,'injected-transport');
    const actualTrackId=result.proposal.observations[0]?.trackId??null;
    const correct=actualTrackId===row.expectedTrackId;
    const key=mode+'/'+row.split+'/'+row.language,m=metrics[key]??=metric();
    m.total++;m.correct+=+correct;
    m.positiveCorrect+=+(correct&&actualTrackId!==null);
    m.negativeCorrect+=+(correct&&actualTrackId===null);
    m.wrong+=+(actualTrackId!==null&&!correct);
    m.negativeWrong+=+(actualTrackId!==null&&row.expectedTrackId===null);
    m.abstainPositive+=+(actualTrackId===null&&row.expectedTrackId!==null);
    if(actualTrackId===null)assert.equal(result.status,'abstained');
  }
  for(const lang of ['en','fi','sv']){
    const direct=metrics['literal/holdout/'+lang],residual=metrics['residual/holdout/'+lang];
    assert.equal(residual.wrong,0);assert.equal(residual.negativeWrong,0);
    assert.ok(residual.positiveCorrect>=direct.positiveCorrect);
    if(lang!=='en')assert.ok(residual.positiveCorrect>direct.positiveCorrect);
  }
  console.log('LEXICAL_RECEIVER_EVIDENCE '+JSON.stringify({fixtureSha256:sourceHash,metrics,realModelInvocations:0}));
});

test('same conservative receipt refuses foreign/revoked capture before publishing a lexical proposal',async()=>{
  const input=request('Laita laturisi laukkuun');
  let calls=0;
  const fetchImpl=async(url,init)=>{calls++;return syntheticObservationTransport(url,init);};
  const foreign=await runTaskObservation(input,{...opts(input,'residual'),fetchImpl,
    context:()=>({...context(input),sessionId:'foreign-session'})});
  assert.equal(foreign.error.code,'stale-or-unadmitted-context');assert.equal(calls,0);
  let live=true;
  const revoked=await runTaskObservation(input,{...opts(input,'residual'),
    context:()=>({...context(input),captureEnabled:live}),
    fetchImpl:async(url,init)=>{calls++;live=false;return syntheticObservationTransport(url,init);}});
  assert.equal(revoked.proposal,null);assert.equal(revoked.error.code,'stale-or-unadmitted-context');assert.equal(calls,1);
});

test('actual crop bytes constrain visible focus; no default first-track or cross-crop proposal',async()=>{
  const input=request('Your charger'),camera=input.observation.tracks.find(t=>t.trackId==='camera-1');
  const src=PNG.sync.read(Buffer.from(input.image.dataUrl.split(',')[1],'base64'));
  const crop=new PNG({width:8,height:8});
  PNG.bitblt(src,crop,0,0,8,8,0,0);
  const raw=PNG.sync.write(crop),digest=sha(raw);
  camera.crop={sha256:digest,width:8,height:8,mimeType:'image/png'};
  input.image={kind:'crop',dataUrl:'data:image/png;base64,'+raw.toString('base64'),sha256:digest,trackId:'camera-1'};
  const wrong=await runTaskObservation(input,opts(input,'residual'));
  assert.equal(wrong.status,'abstained');assert.equal(wrong.proposal.observations.length,0);
  input.task.nextStep.label='Ota kamerasi mukaan';
  const right=await runTaskObservation(input,opts(input,'residual'));
  assert.equal(right.status,'proposed');assert.equal(right.proposal.observations[0].trackId,'camera-1');
  assert.equal(right.proposal.physicalIdentityVerified,false);assert.equal(right.proposal.taskCompletionAuthorized,false);
});

test('independent exact-token controls, false substring, multi-target, ownership and unknown per-track labels',()=>{
  const tracks=[{trackId:'cam',label:'camera'},{trackId:'mic',label:'microphone'},{trackId:'c',label:'charger'}];
  const choose=(label,focusTrackId=null,ts=tracks)=>selectSyntheticLexicalTrack({task:{nextStep:{label}},tracks:ts,focusTrackId})?.trackId??null;
  assert.equal(choose('kamerani'),'cam');
  assert.equal(choose('kameralaukku'),null);
  assert.equal(choose('camera-phone'),null);
  assert.equal(choose('camera charger'),null);
  assert.equal(choose('camera', 'missing'),null);
  assert.equal(choose('camera',null,[...tracks,{trackId:'cam',label:'camera'}]),null);
  assert.equal(choose('camera camera'),null);
  assert.equal(choose('camera 123'),null);
  assert.equal(choose('My charger'),'c'); // lexical class only; cannot verify ownership.
  assert.equal(choose('red circle',null,[{trackId:'r',label:'red circle'}]),'r');
});
