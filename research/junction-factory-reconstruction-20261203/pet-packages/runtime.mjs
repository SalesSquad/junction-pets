import {createHash} from 'node:crypto';

const sha256 = value => createHash('sha256').update(value).digest('hex');

function canonical(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  throw new TypeError('input must be bounded plain JSON data');
}

/** Independent, effect-free executor for an intermediate Agent IR candidate. */
export function executeCandidate(ir, request) {
  if (!ir || ir.schemaVersion !== 'junction.factory.agent-ir-candidate/1.0.0') throw new TypeError('unsupported Agent IR');
  if (!request || Object.getPrototypeOf(request) !== Object.prototype) throw new TypeError('request must be a plain record');
  if (!ir.operations.some(operation => operation.id === request.operation)) throw new TypeError('unknown operation');
  const serialized = canonical(request.input);
  if (Buffer.byteLength(serialized, 'utf8') > ir.behaviorPreconditions.maxInputBytes) throw new RangeError('input exceeds candidate boundary');
  return {
    schemaVersion: 1,
    petId: ir.unit.id,
    operation: request.operation,
    status: 'assessed-offline',
    inputDigest: `sha256:${sha256(serialized)}`,
    authority: {effectsAuthorized: false, providerCallsMade: false, companyEndorsed: false},
    outputBoundary: ir.outputs,
  };
}

export function roundTrip(ir) {
  return JSON.parse(JSON.stringify(ir));
}
