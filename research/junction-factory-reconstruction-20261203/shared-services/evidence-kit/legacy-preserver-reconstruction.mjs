import {createHash} from 'node:crypto';
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
const digest = value => createHash('sha256').update(canonical(value), 'utf8').digest('hex');
export async function preserveStoaV1Reconstructed(input) {
  const packet = JSON.parse(canonical(input));
  if (packet?.payload?.schema !== 'stoa.evidence-packet/v1' || packet.integrity?.algorithm !== 'sha256' || packet.integrity.signed !== false || digest(packet.payload) !== packet.integrity.sha256) {
    const error = new Error('Stoa v1 packet integrity mismatch.'); error.code = 'INVALID_LEGACY_PACKET'; throw error;
  }
  return Object.freeze({schema:'evidence-kit.historical/v1', originalSchema:packet.payload.schema,
    originalPacketSha256:packet.integrity.sha256, sourceSha256:packet.payload.source.sha256,
    original:packet, status:'historical_requires_revalidation', independentVerification:false});
}
