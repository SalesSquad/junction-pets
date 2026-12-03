import { createHash } from 'node:crypto';

const fail = (code, message) => ({ status: 'abstained', code, message, match: null, evidence: [] });
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const finite3 = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

/** Independent, provider-free candidate for the unimplemented product scaffold. */
export function findAndVerify({ sightings, query, candidate, maxAgeMs = 30 * 86_400_000, maxDistanceM = 0.75, nowMs }) {
  if (!Array.isArray(sightings) || sightings.length > 10_000) return fail('INVALID_SIGHTINGS', 'Sightings must be a bounded array.');
  if (!query || typeof query.label !== 'string' || query.label.trim().length < 2) return fail('INVALID_QUERY', 'An exact object label is required.');
  if (!Number.isFinite(nowMs) || maxAgeMs <= 0 || maxDistanceM <= 0) return fail('INVALID_POLICY', 'Finite time and positive policy limits are required.');
  const label = query.label.normalize('NFKC').trim().toLowerCase();
  const eligible = sightings.filter(s => s && s.consent === true && s.label?.normalize('NFKC').trim().toLowerCase() === label &&
    Number.isFinite(s.observedAtMs) && s.observedAtMs <= nowMs && nowMs - s.observedAtMs <= maxAgeMs && finite3(s.positionM) &&
    typeof s.sourceId === 'string' && typeof s.frameDigest === 'string');
  if (!eligible.length) return fail('NO_ELIGIBLE_SIGHTING', 'No consented, fresh, source-bound sighting matches the exact label.');
  eligible.sort((a, b) => b.observedAtMs - a.observedAtMs || a.sourceId.localeCompare(b.sourceId));
  const prior = eligible[0];
  if (!candidate) return { status: 'found', code: 'FRESH_CANDIDATE_REQUIRED', match: prior, evidence: [prior.sourceId], verification: null };
  if (candidate.consent !== true || !finite3(candidate.positionM) || typeof candidate.sourceId !== 'string' || typeof candidate.frameDigest !== 'string')
    return fail('CANDIDATE_UNBOUND', 'Candidate needs consent, metric position, source ID and frame digest.');
  if (candidate.sourceId === prior.sourceId || candidate.frameDigest === prior.frameDigest)
    return fail('NON_INDEPENDENT_CANDIDATE', 'Fresh verification cannot reuse the prior source or frame.');
  const distanceM = Math.hypot(...prior.positionM.map((v, i) => v - candidate.positionM[i]));
  if (distanceM > maxDistanceM) return fail('SPATIAL_MISMATCH', 'Candidate is outside the declared metric tolerance.');
  const receipt = { priorSourceId: prior.sourceId, candidateSourceId: candidate.sourceId, label: query.label, distanceM, maxDistanceM };
  return { status: 'verified', code: 'MATCH_WITHIN_TOLERANCE', match: prior, evidence: [prior.sourceId, candidate.sourceId], verification: { ...receipt, receiptSha256: digest(receipt) } };
}
