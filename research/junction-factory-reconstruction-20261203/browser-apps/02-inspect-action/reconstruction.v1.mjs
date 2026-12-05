export function anomalyGate({ score, uncertainty, confidence, cameras = {} }, ageMs = 0) {
  if (![score, uncertainty, confidence, ageMs].every(Number.isFinite)) throw Error('invalid evidence');
  if (!cameras.top || !cameras.inspection) return { phase: 'stopped', reason: 'Missing camera evidence' };
  if (ageMs > 30000) return { phase: 'stopped', reason: 'Stale capture' };
  if (confidence < .9) return { phase: 'stopped', reason: 'Low confidence' };
  const low = Math.max(0, score - uncertainty), high = Math.min(1, score + uncertainty);
  return high < .5 ? { phase: 'gated', candidate: 'good' } : low > .5 ? { phase: 'gated', candidate: 'defect' } : { phase: 'uncertain', candidate: null };
}
