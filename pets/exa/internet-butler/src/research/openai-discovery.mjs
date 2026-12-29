/** Offline Responses API capture adapter. Discovery candidates are never source evidence. */
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
export const MAX_CAPTURE_BYTES = 2 * 1024 * 1024;
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const boundedArray = (x, max) => Array.isArray(x) && x.length <= max;
const fail = () => { throw Error('invalid or incomplete public search capture'); };

// Deliberately do not retain credentials, query strings, fragments, IP literals,
// local names or model-provided titles. A domain-shaped URL is not proof of public DNS.
export function candidateUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2048 || !raw.startsWith('https://') || /[\s\x00-\x1f\x7f?#\\]/.test(raw)) return null;
  try {
    const u = new URL(raw), h = u.hostname;
    if (u.username || u.password || u.port || isIP(h.replace(/^\[|\]$/g, '')) || !h.includes('.') || h.endsWith('.') || /(?:^|\.)(?:localhost|local|internal|onion|lan|home|invalid)$/.test(h)) return null;
    return u.href;
  } catch { return null; }
}

export function importOpenAISearchCapture(bytes, { dataScope } = {}) {
  if (dataScope !== 'public' || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_CAPTURE_BYTES) fail();
  let response;
  try { response = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { fail(); }
  if (!obj(response) || response.object !== 'response' || response.status !== 'completed' || response.error != null || response.incomplete_details != null || !boundedArray(response.output, 128)) fail();
  const urls = new Map();
  let searches = 0, calls = 0, annotations = 0, excluded = 0, observedSourceLists = 0;
  const add = (raw, kind) => {
    const url = candidateUrl(raw);
    if (url === null) { excluded++; return; }
    const entry = urls.get(url) ?? { url, consulted: false, cited: false };
    entry[kind] = true; urls.set(url, entry);
    if (urls.size > 256) fail();
  };
  for (const item of response.output) {
    if (!obj(item)) fail();
    if (item.type === 'web_search_call') {
      if (item.status !== 'completed' || item.error != null || !obj(item.action) || !['search', 'open_page', 'find_in_page'].includes(item.action.type)) fail();
      calls++;
      if (item.action.type === 'search') {
        searches++;
        if (!boundedArray(item.action.sources, 256)) fail();
        observedSourceLists++;
        for (const source of item.action.sources) {
          if (!obj(source) || typeof source.url !== 'string') fail();
          add(source.url, 'consulted');
        }
      }
    } else if (item.type === 'message') {
      if (item.role !== 'assistant' || item.status !== 'completed' || !boundedArray(item.content, 32)) fail();
      for (const part of item.content) {
        if (!obj(part) || part.type !== 'output_text' || typeof part.text !== 'string' || !boundedArray(part.annotations, 256)) fail();
        for (const a of part.annotations) {
          if (!obj(a)) fail();
          if (a.type !== 'url_citation') fail();
          if (typeof a.url !== 'string' || !Number.isSafeInteger(a.start_index) || !Number.isSafeInteger(a.end_index) || a.start_index < 0 || a.end_index <= a.start_index || a.end_index > part.text.length) fail();
          annotations++; add(a.url, 'cited');
        }
      }
    } else if (item.type !== 'reasoning') fail();
  }
  if (!searches || searches !== observedSourceLists) fail();
  const candidates = [...urls.values()].sort((a, b) => Number(b.cited) - Number(a.cited) || Number(b.consulted) - Number(a.consulted) || (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  return { schema: 'butler.search-discovery/v1', provider: 'openai-responses', dataScope: 'public',
    captureSha256: createHash('sha256').update(bytes).digest('hex'),
    captureMode: 'offline-import-unattested', status: candidates.length ? 'candidates_ready' : 'review_required',
    authority: 'discovery-only', providerExecutionAttested: false, eligibleForEvidenceCover: false,
    providerCalls: 0, externalActionExecuted: false,
    counts: { calls, searches, annotations, excluded, candidates: candidates.length }, candidates };
}
