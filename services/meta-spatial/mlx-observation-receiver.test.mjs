import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, writeFile, rm, symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import http from 'node:http';
import {PNG} from 'pngjs';
import {SAM31_MLX,validateObservation,createObservationGate} from './observation-contract.mjs';
import {admitMlxSam31Observation} from './mlx-observation-receiver.mjs';
import {runTaskObservation,runLocalMlxSam31TaskObservation} from '../nemotron-vl/task-observation.mjs';
import {syntheticObservationTransport} from './observation-demo.mjs';
import {FIXTURE} from '../../apps/meta-resume-web/fixture.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const json=b=>Buffer.from(JSON.stringify(b)+'\n');
const task={taskId:FIXTURE.taskId,revision:4,status:'active',nextStep:{...FIXTURE.steps[2]}}
// The test scene contains shapes, not packing gear; target an actually visible class.
task.nextStep={stepId:task.nextStep.stepId,label:'red circle'};
const W=24,H=16;
const prompts=['red circle','blue rectangle','green triangle'];
const boxes=[[2,3,7,9],[13,7,20,12]];
function pixels(box,shift=0) {
  const img=new PNG({width:W,height:H});
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const i=4*(y*W+x),on=box&&x>=box[0]+shift&&x<box[2]+shift&&y>=box[1]&&y<box[3];
    img.data[i]=img.data[i+1]=img.data[i+2]=on?255:0;img.data[i+3]=255;
  }
  return PNG.sync.write(img,{colorType:0,inputColorType:6,bitDepth:8});
}
// Independently retained fixture inputs are generated before the receiving call.
// All bytes and labels are synthetic. MODEL is used only in negative controls.
async function fixture(t,{mode='image-text',old=false,pretendModel=false,mutate}={}) {
  const root=await mkdtemp(join(tmpdir(),'lens-mlx-receiver-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const indexes=mode==='image-text'?[22]:[20,21],used=mode==='image-text'?prompts:prompts.slice(0,2);
  const frames=[],obs=[],now=old?Date.now()-60000:Date.now()-2000;
  for(const [index,n] of indexes.entries()) {
    const frame=new PNG({width:W,height:H});
    for(let i=0;i<frame.data.length;i+=4)frame.data.set([40,65,90,255],i);
    frame.data[0]=index;
    const raw=PNG.sync.write(frame,{colorType:2,inputColorType:6}),path='frame-'+n+'.png';
    await writeFile(join(root,path),raw);
    const f={frameIndex:n,path,sha256:sha(raw),width:W,height:H,capturedAt:new Date(now+index*100).toISOString()};
    frames.push(f);
    for(const [i,p] of used.entries()) {
      const box=boxes[i],data=pixels(box,index),maskPath='mask-'+n+'-'+i+'.png';
      await writeFile(join(root,maskPath),data);
      const nPixels=box?(box[2]-box[0])*(box[3]-box[1]):0;
      obs.push({frameIndex:n,frameSha256:f.sha256,prompt:p,objectId:mode==='image-text'?null:i+1,
        maskSha256:sha(data),maskPath,width:W,height:H,pixelCount:nPixels,iou:nPixels?1:null,
        passed:true,tp:nPixels,fp:0,fn:0});
    }
  }
  const f=frames.at(-1),prefix={schemaVersion:1,kind:'meta.sam31.frame-prefix',
    episodeId:'synthetic-mlx-episode',sessionId:'synthetic-mlx-session',captureGeneration:1,
    runId:'synthetic-mlx-run',trackGeneration:1,sourceThroughFrameIndex:f.frameIndex,prompts:used,frames};
  const prefixBytes=json(prefix);
  await writeFile(join(root,'frame-prefix.json'),prefixBytes);
  const receipt={schemaVersion:1,kind:'meta.sam31.mlx-benchmark',execution:'COMPLETED',syntheticOnly:true,
    evidenceMode:pretendModel?'MODEL':'SYNTHETIC',mode,candidate:{...SAM31_MLX},fixtureSource:'synthetic-test',
    framePrefixSha256:sha(prefixBytes),frames,observations:obs,passed:true,
    thresholds:{positiveIou:mode==='image-text'?.95:.90,absentRequiresEmptyMask:true},metrics:{},limitations:['fixture only']};
  if(mutate)mutate(receipt);
  const raw=json(receipt);await writeFile(join(root,'receipt.json'),raw);
  const admission={receiptSha256:sha(raw),framePrefixSha256:sha(prefixBytes),fixtureSource:'synthetic-test',
    evidenceMode:receipt.evidenceMode,taskId:task.taskId,revision:task.revision,frameIndex:f.frameIndex,
    frameSha256:f.sha256,episodeId:prefix.episodeId,sessionId:prefix.sessionId,captureGeneration:1,
    runId:prefix.runId,trackGeneration:1,capturedAt:f.capturedAt,syntheticOnly:true,captureEnabled:true};
  const authorize=()=>({...admission,nowMs:Date.now()});
  return {root,receipt,admission,options:{task,runDirectory:root,frameIndex:f.frameIndex,authorize}};
}

test('actual owner-local synthetic artifact -> same advisory runner via loopback HTTP, no false identity',async t=>{
  const {options,receipt}=await fixture(t);
  const admitted=await admitMlxSam31Observation(options);
  assert.equal(admitted.observation.kind,'meta.sam31.mlx.observation');
  assert.deepEqual(admitted.observation.model,SAM31_MLX);
  assert.equal(admitted.observation.evidenceMode,'SYNTHETIC');
  assert.equal(admitted.absentMaskCount,1);
  assert.deepEqual(admitted.observation.tracks.map(o=>o.bbox),boxes.map(b=>[b[0]/W,b[1]/H,b[2]/W,b[3]/H]));
  assert.deepEqual(admitted.observation.tracks.map(t=>t.maskSha256),receipt.observations.slice(0,2).map(o=>o.maskSha256));
  assert.throws(()=>validateObservation(admitted.observation),/invalid-observation/);
  const old=await runTaskObservation({schemaVersion:1,task,observation:admitted.observation,image:admitted.image},
    {fetchImpl:()=>assert.fail('Public contract must reject alternate model')});
  assert.equal(old.status,'failed');
  let calls=0;
  const server=http.createServer(async(req,res)=>{
    const chunks=[];for await(const b of req)chunks.push(b);
    const body=Buffer.concat(chunks).toString('utf8');
    const data=JSON.parse(body),meta=JSON.parse(data.messages[1].content[0].text);
    assert.deepEqual(meta.tracks.map(o=>o.label),prompts.slice(0,2));
    assert.equal(meta.identity,'unverified');assert.equal(meta.evidenceMode,'SYNTHETIC');
    assert.equal(sha(Buffer.from(data.messages[1].content[1].image_url.url.split(',')[1],'base64')),receipt.frames[0].sha256);
    calls++;
    const response=await syntheticObservationTransport('',{body});
    res.writeHead(200,{'Content-Type':'application/json'});res.end(await response.text());
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const fetchImpl=async(url,init)=>{
    assert.equal(url,'http://127.0.0.1:18765/v1/chat/completions');
    assert.equal(init.headers.Authorization,undefined);
    // The injected test transport terminates at the ephemeral loopback fixture;
    // do not represent its fixture URL as the actual pinned product endpoint.
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/synthetic-local',init);
    return new Response(response.body,{status:response.status,headers:response.headers});
  };
  const gate=createObservationGate();
  const result=await runLocalMlxSam31TaskObservation(options,{fetchImpl,gate});
  assert.equal(result.status,'proposed',JSON.stringify(result));assert.equal(result.proposal.physicalIdentityVerified,false);
  assert.equal(result.proposal.taskCompletionAuthorized,false);assert.equal(result.binding.frameSha256,receipt.frames[0].sha256);
  assert.equal(result.receipt.localMlx.maskConfidence,'not-provided');
  assert.equal(result.receipt.localMlx.evidenceMode,'SYNTHETIC');
  assert.equal(calls,1);
  const again=await runLocalMlxSam31TaskObservation(options,{fetchImpl,gate});
  assert.equal(again.status,'skipped');assert.equal(calls,1);
});

test('video prefix accepts last frame only and preserves local ephemeral track IDs',async t=>{
  const {options}=await fixture(t,{mode:'video-box'});
  await assert.rejects(admitMlxSam31Observation({...options,frameIndex:20}),/mlx-noncausal-frame/);
  const got=await admitMlxSam31Observation(options);
  assert.deepEqual(got.observation.tracks.map(t=>t.trackId),['v1','v2']);
  assert.deepEqual(got.observation.tracks.map(t=>t.bbox),boxes.map(b=>[(b[0]+1)/W,b[1]/H,(b[2]+1)/W,b[3]/H]));
});

test('foreign scope, historical benchmark, unauthorized transport, bad model, mask bytes and symlink fail closed',async t=>{
  const noCall=()=>assert.fail('No admitted model invocation');
  const {options,root,receipt,admission}=await fixture(t);
  for(const authorize of [
    ()=>({...admission,sessionId:'foreign',nowMs:Date.now()}),
    ()=>({...admission,receiptSha256:'a'.repeat(64),nowMs:Date.now()}),
    ()=>({...admission,captureEnabled:false,nowMs:Date.now()}),
    ()=>({...admission,syntheticOnly:false,nowMs:Date.now()})
  ]) {
    const result=await runLocalMlxSam31TaskObservation({...options,authorize},{fetchImpl:noCall});
    assert.equal(result.error.code,'mlx-unadmitted-capture');
    assert.equal(result.receipt.providerCalls.length,0);
  }
  assert.equal((await runLocalMlxSam31TaskObservation(options)).error.code,'mlx-local-transport-required');
  const stale=await fixture(t,{old:true,pretendModel:true});
  assert.equal((await runLocalMlxSam31TaskObservation(stale.options,{fetchImpl:noCall})).error.code,'mlx-stale-capture');
  const bad=await fixture(t,{mutate:r=>{r.candidate.checkpointSha256='a'.repeat(64)}});
  assert.equal((await runLocalMlxSam31TaskObservation(bad.options,{fetchImpl:noCall})).error.code,'unqualified-mlx-benchmark');
  const path=join(root,receipt.observations[0].maskPath);
  await writeFile(path,pixels(boxes[1]));
  assert.equal((await runLocalMlxSam31TaskObservation(options,{fetchImpl:noCall})).error.code,'mlx-mask-digest-mismatch');
  await rm(path);await symlink(receipt.observations[1].maskPath,path);
  assert.equal((await runLocalMlxSam31TaskObservation(options,{fetchImpl:noCall})).status,'failed');
});

test('revoke during advisory work discards proposal and exact newly admitted fixture recovers',async t=>{
  const {options}=await fixture(t);
  let enabled=true;
  const revoked=await runLocalMlxSam31TaskObservation({...options,authorize:()=>({...options.authorize(),captureEnabled:enabled})},
    {fetchImpl:async(url,init)=>{enabled=false;return syntheticObservationTransport(url,init);}});
  assert.equal(revoked.status,'failed'); assert.equal(revoked.proposal,null);
  assert.equal(revoked.error.code,'mlx-unadmitted-capture');
  const fresh=await fixture(t);
  const recovered=await runLocalMlxSam31TaskObservation(fresh.options,{fetchImpl:syntheticObservationTransport});
  assert.equal(recovered.status,'proposed');assert.equal(recovered.proposal.taskCompletionAuthorized,false);
});
