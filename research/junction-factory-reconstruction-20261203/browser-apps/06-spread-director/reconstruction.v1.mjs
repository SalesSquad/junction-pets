export function loadAudit(value, filter = 'all') {
  if (!value || value.mode !== 'SYNTHETIC_OFFLINE') throw Error('Only labeled offline audit files accepted');
  const rows = value.rows || value.runs;
  if (!Array.isArray(rows) || rows.length > 2000) throw Error('Invalid bounded ledger');
  const visible = filter === 'all' ? rows : rows.filter(r => r.decision === filter);
  return { entries: rows.length, quoted: rows.filter(r => r.decision === 'QUOTE').length, visible, downloadable: true, signed: false };
}
