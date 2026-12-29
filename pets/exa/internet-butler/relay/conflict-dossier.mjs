/** Review-only evidence for an already held cross-source contradiction.
 * No new provider, permission, semantic judge or release authority. */
import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/lib/council.ts';
import { redact } from '../src/lib/redact.ts';
import { THRESHOLDS } from '../src/lib/judge.ts';
const sha = s => createHash('sha256').update(s, 'utf8').digest('hex');
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join(',') === keys;
const clean = (x, max) => typeof x === 'string' && x.trim().length > 0 && x.length <= max && redact(x).text === x;
function publicUrl(x) {
  if (!clean(x, 4096)) return false;
  try { const u = new URL(x); return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) && !/^\d+(?:\.\d+){3}$/.test(u.hostname) && !/\.(local|internal|localhost|test|invalid|onion|lan|home)$/i.test(u.hostname); }
  catch { return false; }
}
function side(source, index, quote) {
  const excerpt = source?.highlights?.[index];
  if (!source || source.provenance !== 'LIVE' || !publicUrl(source.url) || !clean(source.id,512) || !clean(excerpt,16000) || !clean(quote,16000) || !excerpt.includes(quote)) return null;
  return { sourceId:source.id, url:source.url, highlightIndex:index, excerpt, quote,
    excerptSha256:sha(excerpt), quoteSha256:sha(quote),
    publishedDate:clean(source.publishedDate,64)?source.publishedDate:null };
}
/** Rebind the terminal contradiction to the exact original retained capture.
 * Withhold rather than redact and silently change a hashed quote. */
export function buildConflictDossier(trace, claims, evidence) {
  if (trace?.status !== 'conflict') return null;
  const withheld = { schema:'butler.conflict-dossier/v1', status:'withheld', reason:'unavailable_or_sensitive_binding', authority:'review-only', humanReviewRequired:true };
  if (trace.schema !== 'butler.cross-source-review/v1' || trace.reason !== 'advisory_contradiction' || !Array.isArray(trace.checks) || !trace.checks.length || !Array.isArray(claims) || !Array.isArray(evidence)) return withheld;
  const check = trace.checks.at(-1), c = claims[check?.claimIndex];
  if (!Number.isSafeInteger(check?.claimIndex) || !Number.isSafeInteger(check?.highlightIndex) || check.verdict !== 'contradicts' || typeof check.probability !== 'number' || !Number.isFinite(check.probability) || check.probability < THRESHOLDS.citationAccept || check.probability > 1 || !c || !clean(c.text,16000) || c.verdict !== 'supported' || c.needsReview !== false || sha(c.text) !== check.claimSha256) return withheld;
  const unique = id => { const matches=evidence.filter(e=>e?.id===id); return matches.length===1?matches[0]:null; };
  const own=unique(c.sourceId), other=unique(check.sourceId);
  if (!own || !other || own.id===other.id || !Array.isArray(own.highlights) || !Array.isArray(other.highlights) || !clean(c.quote,16000)) return withheld;
  const i=own.highlights.findIndex(h=>typeof h==='string' && h.includes(c.quote));
  const left=side(own,i,c.quote), right=side(other,check.highlightIndex,other.highlights[check.highlightIndex]);
  if (!left || !right || right.excerptSha256!==check.highlightSha256 || sha(right.url)!==check.sourceUrlSha256) return withheld;
  const packet={ schema:'butler.conflict-dossier/v1', status:'review_required', authority:'review-only', humanReviewRequired:true,
    claim:c.text, claimSha256:check.claimSha256, original:left, alternate:right, advisoryProbability:check.probability,
    temporalStatus:'effective_dates_not_established', scopeStatus:'scope_not_established',
    publicationDatesDiffer:!!left.publishedDate&&!!right.publishedDate&&left.publishedDate!==right.publishedDate };
  return {...packet,dossierSha256:sha(canonicalJson(packet))};
}
// Calendar validation only; dates are explicitly reviewed applicability dates,
// never derived from publication metadata. Closed intervals, no open-ended guess.
function validDate(s) {
  if (typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.startsWith('0000')) return false;
  const d=new Date(s+'T00:00:00Z'); return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
/** Compare reviewer-supplied scope and closed applicability intervals. The
 * supplied labels are NOT authenticated or inferred from the source text. */
export function classifyReviewedConflict(dossier, review) {
  if (!dossier || dossier.schema!=='butler.conflict-dossier/v1'||dossier.status!=='review_required') throw Error('reviewable conflict dossier required');
  const {dossierSha256,...packet}=dossier;
  if (!clean(dossier.claim,16000)||sha(dossier.claim)!==dossier.claimSha256||dossier.authority!=='review-only'||dossier.humanReviewRequired!==true||dossier.original?.sourceId===dossier.alternate?.sourceId) throw Error('invalid conflict dossier');
  for(const s of [dossier.original,dossier.alternate]) {
    if(!s||!clean(s.sourceId,512)||!publicUrl(s.url)||!Number.isSafeInteger(s.highlightIndex)||s.highlightIndex<0||!clean(s.excerpt,16000)||!clean(s.quote,16000)||!s.excerpt.includes(s.quote)||sha(s.excerpt)!==s.excerptSha256||sha(s.quote)!==s.quoteSha256)throw Error('invalid conflict evidence');
  }
  if (typeof dossierSha256!=='string'||sha(canonicalJson(packet))!==dossierSha256 || !exact(review,'alternate,dossierSha256,original')||review.dossierSha256!==dossierSha256) throw Error('review binding mismatch');
  for(const [key,source] of [['original',dossier.original],['alternate',dossier.alternate]]) {
    const r=review[key];
    if(!exact(r,'effectiveFrom,effectiveThrough,excerptSha256,scopeKey')||r.excerptSha256!==source?.excerptSha256||!(r.scopeKey===null||clean(r.scopeKey,256))||!((r.effectiveFrom===null&&r.effectiveThrough===null)||(validDate(r.effectiveFrom)&&validDate(r.effectiveThrough)&&r.effectiveFrom<=r.effectiveThrough)))throw Error('invalid reviewed applicability');
  }
  const a=review.original,b=review.alternate;
  const scopeRelation=a.scopeKey===null||b.scopeKey===null?'unknown':a.scopeKey===b.scopeKey?'same_reviewed_key':'different_reviewed_keys';
  const intervalRelation=a.effectiveFrom===null||b.effectiveFrom===null?'unknown':a.effectiveThrough<b.effectiveFrom||b.effectiveThrough<a.effectiveFrom?'disjoint':'overlap';
  const classification=scopeRelation==='unknown'?'scope_unresolved':scopeRelation==='different_reviewed_keys'?'scope_difference_candidate':intervalRelation==='unknown'?'time_unresolved':intervalRelation==='disjoint'?'temporal_difference_candidate':'overlapping_scope_conflict';
  return {schema:'butler.conflict-classification/v1',dossierSha256,reviewSha256:sha(canonicalJson(review)),classification,scopeRelation,intervalRelation,authority:'review-only',reviewerLabelsAuthenticated:false,humanReviewRequired:true,claimPromotionAllowed:false};
}
