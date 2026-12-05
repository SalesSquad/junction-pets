import {createHash} from 'node:crypto';

export const CATALOG = Object.freeze([
  {sku:'DEMO-LF-1', family:'dairy-milk', lactoseFree:true, unitsAvailable:780, priceCents:174, version:1},
  {sku:'DEMO-LF-2', family:'dairy-milk', lactoseFree:true, unitsAvailable:900, priceCents:189, version:1},
  {sku:'DEMO-LF-3', family:'dairy-milk', lactoseFree:true, unitsAvailable:140, priceCents:217, version:1},
]);
export class CandidateTradeError extends Error { constructor(code, message) { super(message); this.code = code; } }
const fail = (code, message) => { throw new CandidateTradeError(code, message); };

export function parseIntent(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) fail('INVALID_REQUEST', 'Enter one short request.');
  const match = text.trim().replace(/\s+/g, ' ').match(/^(?:(?:(?:i|we)\s+need|need|order|buy|please\s+(?:order|buy))\s+)?(\d{1,3}(?:,\d{3})+|\d+)\s*(?:litres?|liters?|l)\s+(?:of\s+)?lactose[ -]+free\s+(?:dairy\s+)?milk(?:\s+by\s+monday)?[.!]?$/i);
  if (!match) fail('UNSUPPORTED_REQUEST', 'Only positive whole-litre lactose-free milk is supported.');
  const quantityLitres = Number(match[1].replaceAll(',', ''));
  if (!Number.isSafeInteger(quantityLitres) || quantityLitres < 1 || quantityLitres > 10000) fail('INVALID_REQUEST', 'Quantity outside 1..10000.');
  return {quantityLitres, family:'dairy-milk', lactoseFree:true, deliverBy:'2026-11-16'};
}

export function createCandidateTrade({clock = () => Date.now()} = {}) {
  const stock = new Map(CATALOG.map(item => [item.sku, {...item}]));
  const quotes = new Map(); const orders = new Map(); let serial = 0;
  const quote = ({buyerId, requestText, budgetCents = 250000}) => {
    if (buyerId !== 'helsinki-hotel-demo') fail('BUYER_NOT_FOUND', 'Unknown buyer.');
    if (!Number.isSafeInteger(budgetCents) || budgetCents < 1 || budgetCents > 250000) fail('INVALID_REQUEST', 'Invalid budget.');
    const requested = parseIntent(requestText); let remaining = requested.quantityLitres; const lines = [];
    for (const item of [...stock.values()].filter(x => x.lactoseFree).sort((a,b) => a.priceCents-b.priceCents)) {
      const quantityLitres = Math.min(remaining, item.unitsAvailable);
      if (quantityLitres) lines.push({sku:item.sku, quantityLitres, unitPriceCents:item.priceCents, stockVersion:item.version});
      remaining -= quantityLitres; if (!remaining) break;
    }
    if (remaining) fail('INSUFFICIENT_AVAILABILITY', 'Insufficient fixture stock.');
    const totalCents = lines.reduce((sum, x) => sum + x.quantityLitres * x.unitPriceCents, 0);
    if (totalCents > budgetCents) fail('BUDGET_EXCEEDED', 'Quote exceeds budget.');
    const id = `Q-DEMO-${String(++serial).padStart(4,'0')}`;
    const value = {id, buyerId, requested, lines, totalCents, createdAtMs:clock(), expiresAtMs:clock()+120000,
      status: totalCents > 75000 ? 'AWAITING_HUMAN_APPROVAL' : 'AUTO_ELIGIBLE', approval:null, provider:'INVENTED_LOCAL_CATALOG'};
    quotes.set(id, value); return structuredClone(value);
  };
  const approve = ({quoteId, buyerId, decision}) => {
    const q = quotes.get(quoteId); if (!q) fail('QUOTE_NOT_FOUND', 'Missing quote.');
    if (q.buyerId !== buyerId) fail('BUYER_MISMATCH', 'Wrong buyer.');
    if (clock() >= q.expiresAtMs) fail('QUOTE_EXPIRED', 'Expired.');
    if (q.approval) fail('ALREADY_DECIDED', 'Already decided.');
    if (!['approve','reject'].includes(decision)) fail('INVALID_DECISION', 'Invalid decision.');
    q.approval = decision; q.status = decision === 'approve' ? 'APPROVED' : 'REJECTED'; return structuredClone(q);
  };
  const commit = ({quoteId, buyerId, idempotencyKey}) => {
    const q = quotes.get(quoteId); if (!q) fail('QUOTE_NOT_FOUND', 'Missing quote.');
    if (q.buyerId !== buyerId) fail('BUYER_MISMATCH', 'Wrong buyer.');
    if (orders.has(idempotencyKey)) return {...structuredClone(orders.get(idempotencyKey)), idempotentReplay:true};
    if (clock() >= q.expiresAtMs) fail('QUOTE_EXPIRED', 'Expired.');
    if (q.status === 'AWAITING_HUMAN_APPROVAL') fail('APPROVAL_REQUIRED', 'Approval required.');
    if (q.status === 'REJECTED') fail('APPROVAL_REJECTED', 'Rejected.');
    for (const line of q.lines) { const item=stock.get(line.sku); if (item.version !== line.stockVersion || item.priceCents !== line.unitPriceCents || item.unitsAvailable < line.quantityLitres) fail('QUOTE_STALE','Stock changed.'); }
    for (const line of q.lines) stock.get(line.sku).unitsAvailable -= line.quantityLitres;
    const id = `O-DEMO-${String(++serial).padStart(4,'0')}`;
    const order = {id, quoteId, buyerId, lines:structuredClone(q.lines), totalCents:q.totalCents, status:'SIMULATED_COMMITTED', commitment:'SIMULATION_ONLY_NO_REAL_PURCHASE', receiptDigest:createHash('sha256').update(JSON.stringify(q)).digest('hex')};
    orders.set(idempotencyKey, order); q.status='SIMULATED_COMMITTED'; return structuredClone(order);
  };
  return {quote, approve, commit, catalog:()=>structuredClone([...stock.values()])};
}
