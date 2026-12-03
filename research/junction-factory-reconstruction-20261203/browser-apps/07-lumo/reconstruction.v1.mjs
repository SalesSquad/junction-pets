export function eurosToCents(value) {
  const text = String(value).trim();
  if (!/^-?\d+(?:[.,]\d{1,2})?$/.test(text)) throw Error('Invalid euro amount');
  const negative = text.startsWith('-'), [whole, fraction = ''] = text.replace('-', '').replace(',', '.').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw Error('Unsafe euro amount');
  return negative ? -cents : cents;
}
export function summarize(rows) {
  if (!Array.isArray(rows) || rows.some(r => !Number.isSafeInteger(r.amountCents))) throw Error('Invalid transactions');
  return rows.reduce((out, r) => (out[r.basket] = (out[r.basket] || 0) + r.amountCents, out), {});
}
