export function scoreSkills(requirements, evidence, asOf) {
  if (!Array.isArray(requirements) || !Array.isArray(evidence) || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw Error('invalid match input');
  const total = requirements.reduce((n, r) => n + r.weight, 0);
  if (!(total > 0)) throw Error('invalid weights');
  const rows = requirements.map(r => ({ id: r.id, weight: r.weight, matched: evidence.some(e => e.observedDate <= asOf && e.skills.includes(r.id)) }));
  return { score: rows.reduce((n, r) => n + (r.matched ? r.weight : 0), 0) / total, rows };
}
