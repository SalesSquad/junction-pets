/** Bounded advisory cross-citation review. Callers must use the existing Council
 * and strict citation judge. No provider, permission or truth authority here. */
import { createHash } from 'node:crypto';
import { THRESHOLDS } from '../src/lib/judge.ts';
const sha = value => createHash('sha256').update(value, 'utf8').digest('hex');
const text = (x, max) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const probability = p => typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 1;
export const MAX_CROSS_REVIEW_PAIRS = 32;
const MIN_CONFIDENCE = THRESHOLDS.citationAccept; // Not a calibrated risk bound.
export function validCrossReviewBudget(n) {
  return Number.isInteger(n) && n >= 1 && n <= MAX_CROSS_REVIEW_PAIRS;
}

/** Review every other retained capture's individual excerpts, or hold the entire
 * packet. Count all pairs before requesting any judgment; no budget truncation.
 * Source qualification happens upstream. The callback receives exactly one
 * original claim and one exact alternate excerpt; no joined or synthetic quote. */
export async function reviewCrossSources(claims, evidence, budget, judgeOne) {
  if (!validCrossReviewBudget(budget) || typeof judgeOne !== 'function') throw Error('explicit bounded cross-review budget required');
  const trace = { schema: 'butler.cross-source-review/v1', authority: 'advisory-only',
    status: 'review_required', reason: 'initial_review_required', budget,
    plannedPairs: 0, evaluatedPairs: 0, confidentPairs: 0, checks: [] };
  if (!Array.isArray(claims) || claims.length < 1 || claims.length > 5 || !Array.isArray(evidence) || evidence.length < 1 || evidence.length > 8) return trace;
  const sources = new Map();
  for (const e of evidence) {
    if (!e || !text(e.id, 512) || sources.has(e.id) || !text(e.url, 4096) || e.provenance !== 'LIVE' ||
        !Array.isArray(e.highlights) || e.highlights.length < 1 || e.highlights.length > 1001 ||
        e.highlights.some(h => !text(h, 16000)) || e.highlights.join('\n').length > 16000) return trace;
    sources.set(e.id, e);
  }
  for (const c of claims) {
    const source = sources.get(c?.sourceId);
    if (!source || c.verdict !== 'supported' || c.needsReview !== false || !probability(c.probability) || c.probability < MIN_CONFIDENCE ||
        !text(c.text, 16000) || !text(c.quote, 16000) || c.quote.trim().length < 8 || !source.highlights.some(h => h.includes(c.quote))) return trace;
  }
  for (const c of claims) {
    const own = sources.get(c.sourceId);
    if (!evidence.some(e => e.id !== own.id && e.url !== own.url)) {
      trace.reason = 'no_other_source_url'; return trace;
    }
    trace.plannedPairs += evidence.reduce((n, e) => n + (e.id === own.id ? 0 : e.highlights.length), 0);
  }
  if (trace.plannedPairs > budget) { trace.reason = 'budget_exceeded'; return trace; }
  // Sequential, so a failed, uncertain or contradictory judgment cannot dispatch
  // further paid requests. No retry or alternate-provider route.
  for (const [claimIndex, c] of claims.entries()) {
    for (const source of evidence) {
      if (source.id === c.sourceId) continue;
      for (const [highlightIndex, quote] of source.highlights.entries()) {
        const check = { claimIndex, claimSha256: sha(c.text), sourceId: source.id,
          sourceUrlSha256: sha(source.url), highlightIndex, highlightSha256: sha(quote),
          verdict: 'unchecked', probability: null };
        let answer;
        trace.evaluatedPairs++;
        try { answer = await judgeOne({ text: c.text, sourceId: source.id, quote }); } catch { answer = null; }
        if (answer && answer.text === c.text && answer.sourceId === source.id && answer.quote === quote &&
            ['supported', 'contradicts', 'says_nothing'].includes(answer.verdict) && probability(answer.probability)) {
          check.verdict = answer.verdict; check.probability = answer.probability;
        }
        trace.checks.push(check);
        if (check.probability === null || check.probability < MIN_CONFIDENCE) { trace.reason = 'uncertain_judgment'; return trace; }
        trace.confidentPairs++;
        if (check.verdict === 'contradicts') { trace.status = 'conflict'; trace.reason = 'advisory_contradiction'; return trace; }
      }
    }
  }
  trace.status = 'no_conflict_detected'; trace.reason = 'examined_retained_excerpts_only';
  return trace;
}
