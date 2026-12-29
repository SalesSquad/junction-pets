import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import {
  callHubTool, routeNemotron, queryKnowledge, readHubEvents, sendHub,
  readHubConfig, hubConfigured, DEFAULT_COUNCIL_HUB_URL, NEMOTRON_HUB_NODES,
} from './council-hub-client.mjs';

const TOKEN = 'hub-test-token-canary-never-log';

function listen(handler) {
  const server = createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function enabledEnv(url) {
  return {
    JUNCTION_COUNCIL_HUB_ENABLED: '1',
    COUNCIL_HUB_URL: url,
    COUNCIL_HUB_TOKEN: TOKEN,
  };
}

test('disabled or unset hub fails open without network', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error('network forbidden'); };
  assert.equal(DEFAULT_COUNCIL_HUB_URL, 'https://apps.taimiai.com');
  assert.deepEqual(NEMOTRON_HUB_NODES, ['ci01', 'ci02', 'ci03', 'ci04', 'ci05', 'ci06']);
  assert.equal(hubConfigured({}), false);
  assert.equal(readHubConfig({ JUNCTION_COUNCIL_HUB_ENABLED: '1' }).reason, 'unset');
  for (const env of [{}, { JUNCTION_COUNCIL_HUB_ENABLED: '1' }, { COUNCIL_HUB_TOKEN: TOKEN }]) {
    const skipped = await callHubTool('hub_snapshot', {}, { env, fetchImpl });
    assert.equal(skipped.ok, false);
    assert.equal(skipped.skipped, true);
    const routed = await routeNemotron({ prompt: 'hello' }, { env, fetchImpl });
    assert.equal(routed.skipped, true);
    const knowledge = await queryKnowledge('rights', { env, fetchImpl });
    assert.equal(knowledge.skipped, true);
    const events = await readHubEvents({ env, fetchImpl });
    assert.equal(events.skipped, true);
  }
  assert.equal(calls, 0);
});

test('callHubTool posts JSON-RPC tools/call and returns structuredContent', async () => {
  const seen = [];
  const { server, url } = await listen(async (req, res) => {
    const body = JSON.parse(await readBody(req));
    seen.push({ url: req.url, auth: req.headers.authorization, body, origin: req.headers.origin });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      jsonrpc: '2.0', id: body.id,
      result: {
        content: [{ type: 'text', text: '{"ok":true}' }],
        structuredContent: { ok: true, grantsAuthority: false, echo: body.params },
        isError: false,
      },
    }));
  });
  try {
    const result = await callHubTool('hub_snapshot', { unused: false }, { env: enabledEnv(url) });
    assert.equal(result.ok, true);
    assert.equal(result.result.grantsAuthority, false);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, '/mcp');
    assert.equal(seen[0].auth, `Bearer ${TOKEN}`);
    assert.equal(seen[0].origin, undefined);
    assert.equal(seen[0].body.method, 'tools/call');
    assert.equal(seen[0].body.params.name, 'hub_snapshot');
  } finally {
    server.close();
  }
});

test('routeNemotron uses hub_llm_route and prefers ci01–ci06 nodes', async () => {
  const { server, url } = await listen(async (req, res) => {
    const body = JSON.parse(await readBody(req));
    assert.equal(body.params.name, 'hub_llm_route');
    assert.equal(typeof body.params.arguments.prompt, 'string');
    assert.ok(NEMOTRON_HUB_NODES.includes(body.params.arguments.preferred_node));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      jsonrpc: '2.0', id: body.id,
      result: {
        isError: false,
        structuredContent: {
          ok: true, node: body.params.arguments.preferred_node, model: 'nemotron',
          text: 'fleet-ok', usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
          grantsAuthority: false,
        },
      },
    }));
  });
  try {
    const result = await routeNemotron({
      messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hello fleet' }],
    }, { env: enabledEnv(url) });
    assert.equal(result.ok, true);
    assert.equal(result.text, 'fleet-ok');
    assert.equal(result.grantsAuthority, false);
    assert.ok(NEMOTRON_HUB_NODES.includes(result.node));
  } finally {
    server.close();
  }
});

test('queryKnowledge and hub_send stay advisory', async () => {
  const names = [];
  const { server, url } = await listen(async (req, res) => {
    const body = JSON.parse(await readBody(req));
    names.push(body.params.name);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      jsonrpc: '2.0', id: body.id,
      result: { isError: false, structuredContent: { advisoryOnly: true, excerpts: [], grantsAuthority: false } },
    }));
  });
  try {
    const knowledge = await queryKnowledge('denied boarding', { env: enabledEnv(url), domain: 'eu', limit: 3 });
    assert.equal(knowledge.ok, true);
    const sent = await sendHub('junction mirror', { kind: 'event' }, { env: enabledEnv(url) });
    assert.equal(sent.ok, true);
    assert.deepEqual(names, ['hub_knowledge_query', 'hub_send']);
  } finally {
    server.close();
  }
});

test('readHubEvents parses a bounded SSE window', async () => {
  const { server, url } = await listen(async (req, res) => {
    assert.equal(req.url.startsWith('/events'), true);
    assert.equal(req.headers.authorization, `Bearer ${TOKEN}`);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end('id: 7\nevent: handoff\ndata: {"seq":7,"kind":"handoff"}\n\n');
  });
  try {
    const result = await readHubEvents({ env: enabledEnv(url), timeoutMs: 1000, maxEvents: 5 });
    assert.equal(result.ok, true);
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].kind, 'handoff');
    assert.equal(result.events[0].data.seq, 7);
  } finally {
    server.close();
  }
});

test('unreachable hub fails open', async () => {
  const env = enabledEnv('http://127.0.0.1:1');
  const result = await callHubTool('hub_snapshot', {}, { env, timeoutMs: 200 });
  assert.equal(result.ok, false);
  assert.equal(result.skipped, true);
});
