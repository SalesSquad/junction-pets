export const MIN_N=30;
const finite = x => typeof x === 'number' && Number.isFinite(x);
export function compare(d,{indicatorId,focusId,peerId}) {
  if (!d || d.schemaVersion!=='equity-fixture-v1' || !['SYNTHETIC_DEMONSTRATION','CLEARED_AGGREGATE_INPUT'].includes(d.dataClass)) return {status:'REFUSED',reason:'UNKNOWN_DATA_PROVENANCE'};
  if (d.dataClass==='CLEARED_AGGREGATE_INPUT' && d.source?.isObservedPublicDataset!==true) return {status:'REFUSED',reason:'SOURCE_NOT_ATTESTED'};
  const i=d.indicators?.find(x=>x.id===indicatorId), f=d.regions?.find(x=>x.id===focusId), p=d.regions?.find(x=>x.id===peerId);
  if (!i||!f||!p||focusId===peerId) return {status:'REFUSED',reason:'UNKNOWN_COMPARISON'};
  if (f.period!==p.period||f.period!==d.period) return {status:'NOT_COMPARABLE',reason:'MISMATCHED_PERIOD'};
  const a=f.measures?.[i.id], b=p.measures?.[i.id];
  for (const r of [a,b]) if (!r||r.sourceRef!==d.source?.id||r.standardization!==i.standardization||![r.value,r.low,r.high,r.n].every(finite)||!Number.isInteger(r.n)||r.n<0||r.low>r.value||r.value>r.high) return {status:'NOT_COMPARABLE',reason:'INVALID_MEASUREMENT'};
  if(a.n<MIN_N||b.n<MIN_N)return {status:'SUPPRESSED',reason:'SMALL_COHORT'};
  if(a.low<=b.high&&b.low<=a.high)return {status:'INSUFFICIENT_EVIDENCE',reason:'UNCERTAINTY_INTERVALS_OVERLAP'};
  const worse=i.better==='higher'?a.value<b.value:a.value>b.value;
  return worse?{status:'ACTION_REVIEW',reason:'NONOVERLAPPING_SYNTHETIC_INTERVALS',gap:Math.round((a.value-b.value)*100)/100}:{status:'NO_ACTION_GAP',reason:'FOCUS_NOT_WORSE_THAN_PEER'};
}
