// Independent reconstruction of the proposal-only safety state machine.
const L={quality:.8,gap:120,speed:1.6,tolerance:.03,grip:.08};
const fail=m=>{throw new Error(`REFUSED: ${m}`)};
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const inside=(p,b)=>['x','y','z'].every(k=>finite(p[k])&&p[k]>=b[k][0]&&p[k]<=b[k][1]);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export function evaluate(e){
  if(!e||e.schema!=='motionbridge.episode.v1')fail('unknown episode schema');
  if(typeof e.id!=='string'||!/^[a-z0-9][a-z0-9-]{1,70}$/.test(e.id))fail('invalid episode id');
  if(!['SYNTHETIC_FIXTURE','UNVERIFIED_REPLAY'].includes(e.source_label))fail('unverified source label');
  const b=e.calibration?.bounds;
  if(e.calibration?.frame_id!=='tabletop-v1'||e.calibration?.units!=='m'||!b)fail('calibration/frame or units unknown');
  if(!Array.isArray(e.steps)||e.steps.length<3||e.steps.length>2000)fail('episode frame count');
  let previous=-1,prev=null,held=false,healthy=0,accepted=0,maxSpeed=0,path=0,last=null;const events=[],trace=[];
  for(let i=0;i<e.steps.length;i++){
    const f=e.steps[i];if(!Number.isSafeInteger(f.at_ms)||f.at_ms<=previous)fail('frame timestamp not strictly increasing');
    if(!f.hand||!finite(f.hand.grip)||!finite(f.tracking_quality)||typeof f.deadman!=='boolean')fail('invalid frame');
    const hazards=[];let speed=0;
    if(prev){const dt=f.at_ms-prev.at_ms,d=dist(f.hand,prev.hand);speed=d/(dt/1000);path+=d;maxSpeed=Math.max(maxSpeed,speed);if(dt>L.gap)hazards.push('STALE_TRACKING');if(speed>L.speed)hazards.push('MOTION_RATE_LIMIT');}
    if(f.tracking_quality<L.quality)hazards.push('LOW_TRACKING_CONFIDENCE');if(!f.deadman)hazards.push('DEADMAN_RELEASED');if(!inside(f.hand,b))hazards.push('WORKSPACE_LIMIT');
    let status='PROPOSAL_ONLY',proposal=null;
    if(hazards.length){if(!held)events.push({at_ms:f.at_ms,code:'SAFETY_HOLD',reasons:hazards});held=true;healthy=0;status='HELD';}
    else if(held){healthy++;if(healthy>=2&&f.reset_ack===true){held=false;status='REARMED_PROPOSAL_ONLY';events.push({at_ms:f.at_ms,code:'REARMED_AFTER_ACK',reasons:[]});}else status='HELD';}
    if(!held){accepted++;last=f.hand;proposal={frame_id:'tabletop-v1',units:'m',target:{...f.hand},actuation_authorized:false};}
    trace.push({at_ms:f.at_ms,status,speed_mps:Number(speed.toFixed(4)),tracking_quality:f.tracking_quality,hazards,proposal});previous=f.at_ms;prev=f;
  }
  const reached=!!last&&dist(last,e.goal)<=L.tolerance&&Math.abs(last.grip-e.goal.grip)<=L.grip;
  const elapsed=e.steps.at(-1).at_ms-e.steps[0].at_ms;
  const goalError=last?dist(last,e.goal):null,gripError=last?Math.abs(last.grip-e.goal.grip):null,holds=events.filter(x=>x.code==='SAFETY_HOLD').length;
  return {schema:'motionbridge.episode-receipt.v1',episode_id:e.id,source_label:e.source_label,environment:'OFFLINE_DETERMINISTIC',hardware_connected:false,physical_success_measured:false,command_dispatch_enabled:false,calibration:'tabletop-v1',limits:{minQuality:.8,maxGapMs:120,maxSpeedMps:1.6,goalToleranceM:.03,gripTolerance:.08},observed_frames:e.steps.length,accepted_proposals:accepted,safety_holds:holds,rearm_events:events.filter(x=>x.code==='REARMED_AFTER_ACK').length,final_state:held?'HELD':(reached?'TARGET_REACHED_IN_SIMULATION':'INCOMPLETE'),simulated_target_reached:reached,synthetic_training_candidate:e.source_label==='SYNTHETIC_FIXTURE'&&reached&&holds===0,duration_ms:elapsed,synthetic_reference_ms:e.baseline_ms,reference_delta_percent:Number(((e.baseline_ms-elapsed)/e.baseline_ms*100).toFixed(1)),total_path_m:Number(path.toFixed(4)),max_speed_mps:Number(maxSpeed.toFixed(4)),target_error_m:goalError===null?null:Number(goalError.toFixed(4)),grip_error:gripError===null?null:Number(gripError.toFixed(4)),events,trace,next_dependency:'licensed Rokoko SDK source + calibrated robot/simulator adapter + measured live baseline'};
}
