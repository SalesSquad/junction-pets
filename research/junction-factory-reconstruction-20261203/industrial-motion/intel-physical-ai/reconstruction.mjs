// Independent executable reconstruction of the offline anomaly gate.
export const VERSION='reconstruction/1.0.0';
export const POLICY=Object.freeze({threshold:.5,minConfidence:.9,maxAgeMs:30000});
const DATA={
  'clear-01':{score:.12,uncertainty:.04,confidence:.98,cameras:{top:true,inspection:true}},
  'scratch-02':{score:.86,uncertainty:.06,confidence:.97,cameras:{top:true,inspection:true}},
  'ambiguous-03':{score:.49,uncertainty:.08,confidence:.95,cameras:{top:true,inspection:true}},
  'threshold-touch-06':{score:.5,uncertainty:0,confidence:.99,cameras:{top:true,inspection:true}},
  'low-confidence-04':{score:.1,uncertainty:.02,confidence:.64,cameras:{top:true,inspection:true}},
  'missing-camera-05':{score:.1,uncertainty:.02,confidence:.98,cameras:{top:true,inspection:false}}};
export function createSession(id){if(!DATA[id])throw Error('Unknown fixture');return {fixture:id,commands:[],state:{phase:'loaded',now:0,candidate:null,bowl:null,reason:'Awaiting operator anomaly gate',reinspections:0}}}
export function apply(input,c){
  if(!c||Object.keys(c).sort().join(',')!=='at,id,type'||typeof c.id!=='string'||!Number.isSafeInteger(c.at)||c.at<0)throw Error('Invalid command');
  const old=input.commands.find(x=>x.id===c.id);if(old){if(JSON.stringify(old)!==JSON.stringify(c))throw Error('Idempotency key conflict');return input}
  const n=structuredClone(input),s=n.state,f=DATA[n.fixture];if(c.at<s.now)throw Error('Clock cannot move backwards');if(['stopped','routed'].includes(s.phase))throw Error('Terminal episode');s.now=c.at;
  const stop=r=>Object.assign(s,{phase:'stopped',candidate:null,bowl:null,reason:r});
  if(c.type==='stop')stop('Manual stop');else if(!f.cameras.top||!f.cameras.inspection)stop('Missing camera evidence');else if(c.at>POLICY.maxAgeMs)stop('Stale capture');else if(f.confidence<POLICY.minConfidence)stop('Low confidence');
  else if(c.type==='gate'){if(s.phase!=='loaded')throw Error('Gate requires loaded');const lo=Math.max(0,f.score-f.uncertainty),hi=Math.min(1,f.score+f.uncertainty);s.candidate=hi<POLICY.threshold?'good':lo>POLICY.threshold?'defect':null;s.phase=s.candidate?'gated':'uncertain';s.reason=s.candidate?'Conservative synthetic interval clears gate':'Interval touches threshold: reinspection or manual review required'}
  else if(c.type==='reinspect'){if(s.phase!=='uncertain'||s.reinspections)throw Error('Reinspection denied');s.reinspections=1;s.phase='review';s.reason='Same synthetic capture replayed; uncertainty unchanged. Manual review required'}
  else if(c.type==='review'){if(!['uncertain','review'].includes(s.phase))throw Error('Review denied');s.phase='gated';s.candidate='hold';s.reason='Operator acknowledged uncertainty: hold only'}
  else if(c.type==='route'){if(s.phase!=='gated'||!s.candidate)throw Error('Gate required');s.phase='routed';s.bowl=s.candidate;s.reason='Non-actuating bowl simulation complete'}
  else if(c.type!=='tick')throw Error('Invalid command');n.commands.push(structuredClone(c));return n;
}
