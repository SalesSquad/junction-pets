import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { exact, reject, SAM31_MLX, validateLocalMlxObservation } from './observation-contract.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) && !/^0+$/.test(value);
const boundedInt = (n, min=0, max=2147483647) => Number.isSafeInteger(n) && n>=min && n<=max;
const label = v => typeof v==='string' && v.trim().length>0 && v.length<=80;
const pinMatches = candidate => exact(candidate,Object.keys(SAM31_MLX)) &&
  Object.entries(SAM31_MLX).every(([k,v])=>candidate[k]===v);
const frameKeys = ['frameIndex','path','sha256','width','height','capturedAt'];
const rowKeys = ['frameIndex','frameSha256','prompt','objectId','maskSha256','maskPath',
  'width','height','pixelCount','iou','passed','tp','fp','fn'];
const validFrame = f => exact(f,frameKeys) && boundedInt(f.frameIndex) && hash(f.sha256) &&
  boundedInt(f.width,1,640) && boundedInt(f.height,1,640) && typeof f.capturedAt==='string' && Number.isFinite(Date.parse(f.capturedAt));

// Only the caller-owned directory and its plain regular files. No receipt path,
// URL, absolute filename, network read or symlink is ever passed to an executor.
async function boundedFile(root,name,extension,max) {
  if(typeof name!=='string' || name.length>128 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) ||
    !name.endsWith(extension))reject('invalid-mlx-artifact-path');
  const fd=await open(join(root,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const stat=await fd.stat();
    if(!stat.isFile() || stat.size<1 || stat.size>max)reject('invalid-mlx-artifact-file');
    // Read exactly the bounded size; do not allow a growing file to exhaust memory.
    const bytes=Buffer.alloc(stat.size+1);
    let read=0;
    while(read<bytes.length) {
      const row=await fd.read(bytes,read,bytes.length-read,null);
      if(!row.bytesRead)break;
      read+=row.bytesRead;
    }
    if(read!==stat.size)reject('changed-mlx-artifact-size');
    return bytes.subarray(0,read);
  } finally { await fd.close(); }
}

function decodePng(bytes,width,height,{mask=false}={}) {
  if(bytes.length<33 || bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' ||
    bytes.readUInt32BE(8)!==13 || bytes.toString('ascii',12,16)!=='IHDR' ||
    bytes.readUInt32BE(16)!==width || bytes.readUInt32BE(20)!==height ||
    mask && (bytes[24]!==8 || bytes[25]!==0))reject('mlx-png-format-mismatch');
  const png=PNG.sync.read(bytes,{checkCRC:true});
  if(png.width!==width || png.height!==height || png.data.length!==width*height*4)reject('mlx-png-decode-mismatch');
  return png;
}
function maskGeometry(png) {
  let count=0,x0=png.width,y0=png.height,x1=0,y1=0;
  for(let y=0;y<png.height;y++)for(let x=0;x<png.width;x++) {
    const i=4*(y*png.width+x),v=png.data[i];
    if((v!==0 && v!==255) || png.data[i+1]!==v || png.data[i+2]!==v || png.data[i+3]!==255)
      reject('nonbinary-mlx-mask');
    if(v===255){count++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+1);y1=Math.max(y1,y+1);}
  }
  return count ? {count,box:[x0,y0,x1,y1]} : {count,box:null};
}
function cropDescriptor(frame,[x0,y0,x1,y1]) {
  const width=x1-x0,height=y1-y0,crop=new PNG({width,height});
  for(let y=0;y<height;y++) {
    const start=((y+y0)*frame.width+x0)*4;
    frame.data.copy(crop.data,y*width*4,start,start+width*4);
  }
  return {sha256:sha(PNG.sync.write(crop)),width,height,mimeType:'image/png'};
}
function validateReceipt(r) {
  if(!r || r.kind!=='meta.sam31.mlx-benchmark' || r.schemaVersion!==1 ||
    r.execution!=='COMPLETED' || r.syntheticOnly!==true || !['MODEL','SYNTHETIC'].includes(r.evidenceMode) ||
    r.passed!==true || !pinMatches(r.candidate) || !['image-text','video-box'].includes(r.mode) ||
    !hash(r.framePrefixSha256) || typeof r.fixtureSource!=='string' || !r.fixtureSource || r.fixtureSource.length>512 ||
    !Array.isArray(r.frames) || r.frames.length!==(r.mode==='image-text'?1:2) ||
    !Array.isArray(r.observations) || r.observations.length!==(r.mode==='image-text'?3:4) ||
    !exact(r.thresholds,['positiveIou','absentRequiresEmptyMask']) ||
    r.thresholds.positiveIou!==(r.mode==='image-text'?.95:.90) || r.thresholds.absentRequiresEmptyMask!==true)
    reject('unqualified-mlx-benchmark');
  const frames=new Map();
  for(const [index,f] of r.frames.entries()) {
    if(!validFrame(f)||frames.has(f.frameIndex) || (index>0 && (f.frameIndex<=r.frames[index-1].frameIndex || Date.parse(f.capturedAt)<=Date.parse(r.frames[index-1].capturedAt))))reject('invalid-mlx-frame-list');
    frames.set(f.frameIndex,f);
  }
  const keys=new Set();
  for(const row of r.observations) {
    const frame=frames.get(row?.frameIndex);
    if(!frame || !exact(row,rowKeys) || row.frameSha256!==frame.sha256 ||
      row.width!==frame.width || row.height!==frame.height || !hash(row.maskSha256) ||
      !label(row.prompt) || !boundedInt(row.pixelCount,0,frame.width*frame.height) ||
      !(row.iou===null || (Number.isFinite(row.iou)&&row.iou>=0&&row.iou<=1)) ||
      row.passed!==true || (r.mode==='image-text'?row.objectId!==null:!boundedInt(row.objectId,1)))
      reject('invalid-mlx-mask-row');
    if((row.prompt==='green triangle')!==(row.pixelCount===0))reject('mlx-fixture-presence-mismatch');
    const union=row.tp+row.fp+row.fn;
    if(![row.tp,row.fp,row.fn].every(n=>boundedInt(n,0,frame.width*frame.height)) ||
      union>frame.width*frame.height || row.tp+row.fp!==row.pixelCount ||
      (union===0 ? row.iou!==null : row.iou===null||Math.abs(row.iou-row.tp/union)>1e-12||row.iou<r.thresholds.positiveIou))
      reject('mlx-presence-metric-mismatch');
    const key=JSON.stringify([row.frameIndex,r.mode==='image-text'?row.prompt:row.objectId]);
    if(keys.has(key))reject('duplicate-mlx-mask-row');
    keys.add(key);
  }
  const prompts=r.mode==='image-text'?['red circle','blue rectangle','green triangle']:['red circle','blue rectangle'];
  for(const frame of frames.values()) {
    const rows=r.observations.filter(o=>o.frameIndex===frame.frameIndex);
    if(rows.length!==prompts.length||!prompts.every((p,i)=>rows.some(o=>o.prompt===p &&
      o.objectId===(r.mode==='image-text'?null:i+1))))reject('mlx-incomplete-prompt-set');
  }
  return frames;
}

const bindingKeys=['receiptSha256','evidenceMode','taskId','revision','frameIndex','frameSha256',
  'episodeId','sessionId','captureGeneration','runId','trackGeneration','capturedAt'];
function validateAdmission(a,q,first) {
  if(!a || a.syntheticOnly!==true || a.captureEnabled!==true || !Number.isFinite(a.nowMs) ||
    Object.keys(q).some(k=>a[k]!==q[k]))reject('mlx-unadmitted-capture');
  // The host independently owns capture generation and time, not the benchmark.
  const age=a.nowMs-Date.parse(a.capturedAt);
  const wallAge=Date.now()-Date.parse(a.capturedAt);
  if(!Number.isFinite(age)||age<0||age>30000 || (q.evidenceMode==='MODEL' && (wallAge<0 || wallAge>30000)))reject('mlx-stale-capture');
  if(first && bindingKeys.some(k=>a[k]!==first[k]))reject('mlx-capture-changed');
  return a;
}

/**
 * Owner-local, synthetic-scene-only artifact adapter. The benchmark receipt
 * asserts qualification, not permission or fresh capture. authorize() is a
 * trusted host lookup of an independently retained exact digest and current
 * capture binding. It must not echo caller input or relabel historical frames.
 * A fixture may have evidenceMode SYNTHETIC, never MODEL unless actual
 * admitted MLX execution produced the receipt. IoU is an oracle comparison,
 * not confidence or physical identity. Missing/occluded rows make no track.
 */
export async function admitMlxSam31Observation({runDirectory,receiptName='receipt.json',
  task,frameIndex,authorize}={}) {
  if(typeof runDirectory!=='string'||typeof authorize!=='function'||!boundedInt(frameIndex)||
      !task||typeof task.taskId!=='string'||!boundedInt(task.revision))reject('mlx-owner-admission-required');
  const taskId=task.taskId,revision=task.revision;
  const root=await realpath(runDirectory);
  const bytes=await boundedFile(root,receiptName,'.json',262144);
  const receipt=JSON.parse(bytes.toString('utf8')),frames=validateReceipt(receipt);
  const f=frames.get(frameIndex);
  // A later frame could affect an earlier track; accept only the causal prefix end.
  if(!f || frameIndex!==Math.max(...frames.keys()))reject('mlx-noncausal-frame');
  const query=Object.freeze({receiptSha256:sha(bytes),evidenceMode:receipt.evidenceMode,
    taskId,revision,frameIndex,frameSha256:f.sha256});
  const prefixBytes=await boundedFile(root,'frame-prefix.json','.json',262144);
  if(sha(prefixBytes)!==receipt.framePrefixSha256)reject('mlx-prefix-digest-mismatch');
  const prefix=JSON.parse(prefixBytes.toString('utf8'));
  if(!exact(prefix,['schemaVersion','kind','episodeId','sessionId','captureGeneration','runId','trackGeneration',
      'sourceThroughFrameIndex','prompts','frames']) || prefix.schemaVersion!==1 || prefix.kind!=='meta.sam31.frame-prefix' ||
      prefix.sourceThroughFrameIndex!==f.frameIndex || !Array.isArray(prefix.frames) ||
      prefix.frames.length!==receipt.frames.length || !Array.isArray(prefix.prompts) ||
      prefix.prompts.length!==receipt.observations.filter(o=>o.frameIndex===f.frameIndex).length ||
      !prefix.prompts.every((p,i)=>prefix.prompts.indexOf(p)===i && receipt.observations.some(o=>o.prompt===p)) ||
      !prefix.frames.every((p,i)=>validFrame(p)&&frameKeys.every(k=>p[k]===receipt.frames[i][k])))
    reject('mlx-prefix-binding-mismatch');
  const fullQuery=Object.freeze({...query,framePrefixSha256:receipt.framePrefixSha256,fixtureSource:receipt.fixtureSource,
    episodeId:prefix.episodeId,sessionId:prefix.sessionId,captureGeneration:prefix.captureGeneration,
    runId:prefix.runId,trackGeneration:prefix.trackGeneration,capturedAt:f.capturedAt});
  const first=Object.freeze({...validateAdmission(await authorize(fullQuery),fullQuery)});
  let frameBytes,frame;
  for(const source of receipt.frames) {
    const buffer=await boundedFile(root,source.path,'.png',524288);
    if(sha(buffer)!==source.sha256)reject('mlx-frame-digest-mismatch');
    const decoded=decodePng(buffer,source.width,source.height);
    if(source.frameIndex===frameIndex){frameBytes=buffer;frame=decoded;}
  }
  const rows=receipt.observations.filter(row=>row.frameIndex===frameIndex);
  if(!rows.length || rows.length>8)reject('mlx-frame-track-count');
  const tracks=[];
  for(const row of receipt.observations) {
    const maskBytes=await boundedFile(root,row.maskPath,'.png',1048576);
    if(sha(maskBytes)!==row.maskSha256)reject('mlx-mask-digest-mismatch');
    const geom=maskGeometry(decodePng(maskBytes,row.width,row.height,{mask:true}));
    if(geom.count!==row.pixelCount)reject('mlx-mask-count-mismatch');
    if(row.frameIndex!==frameIndex || !geom.count)continue; // Absence or occlusion is unknown, not missing.
    const index=rows.indexOf(row);
    const [x0,y0,x1,y1]=geom.box;
    tracks.push({trackId:receipt.mode==='image-text'?'p'+index:'v'+row.objectId,
      label:row.prompt,bbox:[x0/f.width,y0/f.height,x1/f.width,y1/f.height],
      maskSha256:row.maskSha256,crop:cropDescriptor(frame,geom.box),visibility:'visible'});
  }
  const verifyContext=async()=>validateAdmission(await authorize(fullQuery),fullQuery,first);
  await verifyContext();
  const observation=validateLocalMlxObservation({
    schemaVersion:1,kind:'meta.sam31.mlx.observation',evidenceMode:receipt.evidenceMode,
    episodeId:first.episodeId,sessionId:first.sessionId,captureGeneration:first.captureGeneration,
    runId:first.runId,trackGeneration:first.trackGeneration,sourceThroughFrameIndex:f.frameIndex,
    frame:{frameIndex:f.frameIndex,sha256:f.sha256,capturedAt:first.capturedAt,width:f.width,height:f.height},
    model:{...SAM31_MLX},tracks});
  const image={kind:'frame',dataUrl:'data:image/png;base64,'+frameBytes.toString('base64'),
    sha256:f.sha256,trackId:null};
  return {observation,image,verifyContext,benchmarkReceiptSha256:query.receiptSha256,
    absentMaskCount:rows.length-tracks.length};
}
