const EUR = new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' });

export const invoices = Object.freeze([
  Object.freeze({ name: 'AI Studio (demo)', cents: 1000 }),
  Object.freeze({ name: 'Neural Cloud (demo)', cents: 2400 }),
  Object.freeze({ name: 'Model Labs (demo)', cents: 750 })
]);

export function formatMoney(cents) {
  return EUR.format(cents / 100);
}

export function requestPayment({ recipient, amount, voice = false }, capabilities = {}) {
  const normalizedRecipient = String(recipient ?? '').trim();
  const numericAmount = Number(amount);
  if (!normalizedRecipient || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { status: 'invalid', message: 'Anna saaja ja nollaa suurempi summa.', dialog: false, speech: null };
  }
  return {
    status: 'awaiting_approval',
    message: '',
    dialog: true,
    summary: `${normalizedRecipient}: ${formatMoney(Math.round(numericAmount * 100))}. Tilin demosaldo on 0,00 €.`,
    speech: voice && capabilities.speechSynthesis
      ? { text: 'Bankerin demomaksu odottaa hyväksyntää.', lang: 'fi-FI' }
      : null
  };
}

export function decidePayment(decision) {
  if (decision === 'cancel') return { status: 'rejected', dialog: false, message: 'Demopyyntö hylätty.', effect: 'none' };
  if (decision === 'approve') return { status: 'simulated', dialog: false, message: 'Hyväksyntää kokeiltu. Maksua ei lähetetty, ja demosaldo on edelleen 0,00 €.', effect: 'none' };
  throw new TypeError('decision must be cancel or approve');
}
