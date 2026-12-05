// Independent behavior reconstruction from the IR; deliberately imports no product code.
export function gate(sample, prior = { streak: 0 }) {
  if (!sample || !Number.isFinite(sample.at) || !Number.isFinite(sample.temperature) || !Number.isFinite(sample.co2)) throw Error('invalid sample');
  if (sample.ageMs > 30000) return { action: 'hold', reason: 'stale', streak: 0 };
  const need = sample.temperature >= 24 || sample.co2 >= 1000;
  const streak = need ? prior.streak + 1 : 0;
  return { action: streak >= 2 ? 'ventilate' : 'hold', reason: streak >= 2 ? 'debounced-demand' : 'debouncing', streak };
}
