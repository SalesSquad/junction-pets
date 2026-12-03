export const TRIALS = Object.freeze(['grip','pinch','fragile','slip','cup']);
export function selectTrial(id, sampleCount, currentSecond = 0) {
  if (!TRIALS.includes(id) || !Number.isInteger(sampleCount) || sampleCount < 1) throw Error('unknown trial');
  const index = Math.max(0, Math.min(sampleCount - 1, Math.round(currentSecond * 20)));
  return { id, index, media: `${id}.mp4`, playbackRate: 1, authority: 'visualization-only' };
}
