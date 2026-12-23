// Opt-in, fail-open Council Hub client. Zero dependencies; uses built-in fetch.
// Disabled, unset, or unreachable hubs return { ok: false, skipped: true }.
// Hub results never grant authority and never replace local validation.

export const DEFAULT_COUNCIL_HUB_URL = 'https://apps.taimiai.com';
export const NEMOTRON_HUB_NODES = Object.freeze(['ci01', 'ci02', 'ci03', 'ci04', 'ci05', 'ci06']);

const MCP_TIMEOUT_MS = 8_000;
const EVENTS_TIMEOUT_MS = 2_000;
const MAX_MCP_BYTES = 256 * 1024;
const MAX_EVENT_BYTES = 64 * 1024;
const MAX_EVENTS = 50;
const TOKEN_MAX = 4096;

const skipped = (reason) => Object.freeze({ ok: false, skipped: true, reason });

function trimUrl(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\/+$/, '');
}

function allowedHubUrl(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash || url.search) return false;
    if (url.protocol === 'https:') return !!url.hostname;
    if (url.protocol === 'http:') return url.hostname === '127.0.0.1' || url.hostname === 'localhost';
    return false;
  } catch {
    return false;
  }
}

function validToken(token) {
  return typeof token === 'string' && token.length > 0 && token.length <= TOKEN_MAX &&
    !/[\r\n\u0000-\u0020]/.test(token);
}

/** Resolve hub gate from env. Token values are never returned to callers of skip helpers. */
export function readHubConfig(env = process.env) {
  const enabled = env?.JUNCTION_COUNCIL_HUB_ENABLED === '1';
  const url = trimUrl(env?.COUNCIL_HUB_URL || DEFAULT_COUNCIL_HUB_URL) || DEFAULT_COUNCIL_HUB_URL;
  const token = typeof env?.COUNCIL_HUB_TOKEN === 'string' ? env.COUNCIL_HUB_TOKEN : '';
  if (!enabled) return { ok: false, skipped: true, reason: 'disabled', url, token: '' };
  if (!validToken(token)) return { ok: false, skipped: true, reason: 'unset', url, token: '' };
  if (!allowedHubUrl(url)) return { ok: false, skipped: true, reason: 'invalid-url', url, token: '' };
  return { ok: true, skipped: false, url, token };
}

export function hubConfigured(env = process.env) {
  return readHubConfig(env).ok === true;
}

function jsonRpcId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function readBounded(response, maxBytes) {
  const declared = response.headers?.get?.('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    throw new Error('response-too-large');
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text) > maxBytes) throw new Error('response-too-large');
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new Error('response-too-large');
      }
      chunks.push(Buffer.from(part.value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseToolResult(rpc) {
  if (!rpc || typeof rpc !== 'object') return { ok: false, skipped: true, reason: 'invalid-rpc' };
  if (rpc.error) return { ok: false, skipped: false, reason: 'rpc-error', error: rpc.error };
  const result = rpc.result;
  if (!result || typeof result !== 'object') return { ok: false, skipped: true, reason: 'invalid-rpc' };
  const structured = result.structuredContent && typeof result.structuredContent === 'object'
    ? result.structuredContent
    : null;
  if (result.isError === true) {
    return { ok: false, skipped: false, reason: 'tool-error', result: structured ?? result };
  }
  return { ok: true, skipped: false, result: structured ?? result, raw: result };
}

/**
 * Call one Council Hub MCP tool. Fails open when the hub is disabled, unset, or unreachable.
 * @param {string} name
 * @param {object} [args]
 * @param {{ env?: object, fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 */
export async function callHubTool(name, args = {}, options = {}) {
  const env = options.env ?? process.env;
  const config = readHubConfig(env);
  if (!config.ok) return skipped(config.reason);
  if (typeof name !== 'string' || !/^hub_[a-z0-9_]{1,64}$/.test(name)) {
    return { ok: false, skipped: false, reason: 'invalid-tool' };
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') return skipped('missing-fetch');
  const timeoutMs = Number.isSafeInteger(options.timeoutMs) ? options.timeoutMs : MCP_TIMEOUT_MS;
  const endpoint = `${config.url}/mcp`;
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: jsonRpcId(),
    method: 'tools/call',
    params: { name, arguments: args && typeof args === 'object' && !Array.isArray(args) ? args : {} },
  });
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(Math.min(Math.max(timeoutMs, 1), 30_000)),
    });
    if (!response || response.status !== 200) return skipped(response?.status === 401 ? 'unauthorized' : 'unreachable');
    const raw = await readBounded(response, MAX_MCP_BYTES);
    let rpc;
    try { rpc = JSON.parse(raw); } catch { return skipped('invalid-json'); }
    return parseToolResult(rpc);
  } catch {
    return skipped('unreachable');
  }
}

function promptFromPayload(payload) {
  if (typeof payload === 'string') return payload;
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.prompt === 'string') return payload.prompt;
  if (!Array.isArray(payload.messages)) return '';
  const parts = [];
  for (const message of payload.messages) {
    if (!message || typeof message !== 'object') continue;
    const role = typeof message.role === 'string' ? message.role : 'user';
    const content = message.content;
    if (typeof content === 'string') {
      parts.push(`${role}: ${content}`);
      continue;
    }
    if (!Array.isArray(content)) continue;
    const texts = [];
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string') texts.push(block.text);
      else if (block?.type === 'image_url') texts.push('[image omitted]');
    }
    if (texts.length) parts.push(`${role}: ${texts.join('\n')}`);
  }
  return parts.join('\n\n');
}

function systemFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return undefined;
  if (typeof payload.system === 'string' && payload.system) return payload.system;
  if (!Array.isArray(payload.messages)) return undefined;
  const first = payload.messages.find((m) => m?.role === 'system' && typeof m.content === 'string');
  return first?.content;
}

/**
 * Route a prompt through hub_llm_route (Nemotron fleet ci01–ci06).
 * Advisory only; grants no authority.
 */
export async function routeNemotron(payload, options = {}) {
  const prompt = promptFromPayload(payload).slice(0, 32_768);
  if (!prompt.trim()) return { ok: false, skipped: false, reason: 'invalid-prompt' };
  const args = { prompt };
  const system = systemFromPayload(payload);
  if (typeof system === 'string' && system && system.length <= 8000) args.system = system.slice(0, 8000);
  if (payload && typeof payload === 'object') {
    if (typeof payload.model === 'string' && payload.model) args.model = payload.model.slice(0, 120);
    if (Number.isInteger(payload.max_tokens)) args.max_tokens = payload.max_tokens;
    if (typeof payload.temperature === 'number') args.temperature = payload.temperature;
    const preferred = payload.preferred_node ?? payload.preferredNode;
    if (typeof preferred === 'string' || Number.isInteger(preferred)) args.preferred_node = preferred;
    else if (typeof options.preferredNode === 'string') args.preferred_node = options.preferredNode;
  }
  if (args.preferred_node == null && options.rotateNode !== false) {
    args.preferred_node = NEMOTRON_HUB_NODES[Math.abs(prompt.length) % NEMOTRON_HUB_NODES.length];
  }
  const called = await callHubTool('hub_llm_route', args, options);
  if (!called.ok) return called;
  const result = called.result && typeof called.result === 'object' ? called.result : {};
  return {
    ok: result.ok === true || typeof result.text === 'string',
    skipped: false,
    node: typeof result.node === 'string' ? result.node : null,
    model: typeof result.model === 'string' ? result.model : null,
    text: typeof result.text === 'string' ? result.text : '',
    usage: result.usage && typeof result.usage === 'object' ? result.usage : null,
    grantsAuthority: false,
    result,
  };
}

/** Query hub knowledge. Advisory only. */
export async function queryKnowledge(query, opts = {}) {
  if (typeof query !== 'string' || !query.trim()) return { ok: false, skipped: false, reason: 'invalid-query' };
  const args = { query: query.slice(0, 300) };
  if (typeof opts.domain === 'string' && opts.domain) args.domain = opts.domain;
  if (Number.isInteger(opts.limit)) args.limit = opts.limit;
  return callHubTool('hub_knowledge_query', args, opts);
}

function parseSse(text, maxEvents) {
  const events = [];
  const blocks = text.split(/\n\n/);
  for (const block of blocks) {
    if (events.length >= maxEvents) break;
    const dataLines = [];
    let id = null;
    let kind = 'message';
    for (const line of block.split(/\n/)) {
      if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('event:')) kind = line.slice(6).trim() || 'message';
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) continue;
    const raw = dataLines.join('\n');
    let data = raw;
    try { data = JSON.parse(raw); } catch { /* keep text */ }
    events.push({ id, kind, data });
  }
  return events;
}

/**
 * Bounded read of GET /events (SSE). Always returns quickly; never tails forever.
 */
export async function readHubEvents(opts = {}) {
  const env = opts.env ?? process.env;
  const config = readHubConfig(env);
  if (!config.ok) return skipped(config.reason);
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') return skipped('missing-fetch');
  const timeoutMs = Number.isSafeInteger(opts.timeoutMs) ? opts.timeoutMs : EVENTS_TIMEOUT_MS;
  const maxEvents = Number.isSafeInteger(opts.maxEvents) ? Math.min(Math.max(opts.maxEvents, 1), MAX_EVENTS) : 20;
  const params = new URLSearchParams();
  if (Number.isSafeInteger(opts.sinceSeq) && opts.sinceSeq >= 0) params.set('since_seq', String(opts.sinceSeq));
  const endpoint = `${config.url}/events${params.size ? `?${params}` : ''}`;
  const headers = {
    Authorization: `Bearer ${config.token}`,
    Accept: 'text/event-stream',
  };
  if (opts.lastEventId != null && String(opts.lastEventId).length <= 32) {
    headers['Last-Event-ID'] = String(opts.lastEventId);
  }
  try {
    const response = await fetchImpl(endpoint, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(Math.min(Math.max(timeoutMs, 1), 10_000)),
    });
    if (!response || response.status !== 200) return skipped(response?.status === 401 ? 'unauthorized' : 'unreachable');
    const raw = await readBounded(response, MAX_EVENT_BYTES);
    return { ok: true, skipped: false, events: parseSse(raw, maxEvents) };
  } catch {
    return skipped('unreachable');
  }
}

/** Post a hub_send notification. Grants no authority and dispatches no work. */
export async function sendHub(payload, extra = {}, options = {}) {
  if (typeof payload !== 'string' || !payload.trim()) return { ok: false, skipped: false, reason: 'invalid-payload' };
  const args = { payload: payload.slice(0, 4000) };
  if (typeof extra.recipient === 'string') args.recipient = extra.recipient;
  if (typeof extra.kind === 'string') args.kind = extra.kind;
  if (typeof extra.correlation_id === 'string') args.correlation_id = extra.correlation_id;
  if (typeof extra.idempotency_key === 'string') args.idempotency_key = extra.idempotency_key.slice(0, 80);
  return callHubTool('hub_send', args, options);
}

/** Fire-and-forget hub_send. Never throws and never blocks the caller on hub latency beyond the timeout. */
export function mirrorHubSend(payload, extra = {}, options = {}) {
  return Promise.resolve()
    .then(() => sendHub(payload, extra, options))
    .catch(() => skipped('unreachable'));
}
