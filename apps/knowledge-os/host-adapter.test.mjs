import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createKnowledgeAppHandler} from './host-adapter.mjs';

const projectId = 'knowledge-os', digest = 'a'.repeat(64), sourceRevision = 'b'.repeat(40);
const descriptor = {projectId, module: 'graphify', digest, observedAt: '2026-11-01T00:00:00Z', coverage: 'partial'};
const project = {project: {projectId, observedAt: descriptor.observedAt, works: [{id: 'work_existing'}]}, sources: [{sourceKey: 'graphify-index', stale: true, staleReason: 'latest_attempt_failed', lastAttempt: {attemptedAt: '2026-11-02T00:00:00Z'}, lastSuccess: {sourceRevision, observedAt: descriptor.observedAt}}]};
const search = {projectId, module: 'graphify', digest, query: 'routing', limit: 20};
const result = {projectId, module: 'graphify', digest, coverage: 'partial', total: 1, truncated: false, items: [{id: 'record-1', title: 'Source routing', summary: 'Source-attributed metadata.', sourceRef: `https://github.com/Example/project/commit/${sourceRevision}`, sourceRevision, observedAt: descriptor.observedAt}]};
const calls = [];
function dependencies(change = {}) {
  return {
    async authorize() {return {actorId: 'owner', audience: 'owner-private'};},
    async readProject(scope) {calls.push(['project', scope]); return project;},
    async listDatasets(scope) {calls.push(['manifest', scope]); return [descriptor];},
    async searchDataset(scope) {calls.push(['search', scope]); return result;},
    ...change,
  };
}
const contextRequest = (query = '?projectId=knowledge-os') => new Request(`https://app.example/apps/knowledge-os/api/context${query}`);
const searchRequest = (input = search, origin = 'https://app.example') => new Request('https://app.example/apps/knowledge-os/api/search', {method: 'POST', headers: {'Content-Type': 'application/json', Origin: origin}, body: JSON.stringify(input)});

test('anonymous/public host and request-supplied identity cannot unlock private readers', async () => {
  const request = new Request(contextRequest(), {headers: {'oai-authenticated-user-id': 'owner', 'x-owner-private': 'true'}});
  assert.equal((await createKnowledgeAppHandler()(request)).status, 401);
  assert.equal((await createKnowledgeAppHandler(dependencies({authorize: async () => ({actorId: 'owner', audience: 'public'})}))(request)).status, 401);
  assert.equal((await createKnowledgeAppHandler({authorize: dependencies().authorize})(request)).status, 503);
});

test('authenticated context preserves original source freshness and exact snapshot selectors', async () => {
  calls.length = 0;
  const response = await createKnowledgeAppHandler(dependencies())(contextRequest());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const body = await response.json();
  assert.equal(body.schema, 'knowledge-app.context/v1');
  assert.deepEqual(body.datasets, [descriptor]);
  assert.equal(body.sources[0].stale, true);
  assert.equal(body.sources[0].observedAt, descriptor.observedAt);
  assert.deepEqual(body.workIds, ['work_existing']);
  assert.equal(calls.every(([, scope]) => scope.actorId === 'owner' && scope.projectId === projectId), true);
});

test('search executes only the declared project/module/digest and preserves source evidence', async () => {
  calls.length = 0;
  const response = await createKnowledgeAppHandler(dependencies())(searchRequest());
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.digest, digest);
  assert.equal(body.items[0].sourceRevision, sourceRevision);
  assert.equal(body.coverage, 'partial');
  assert.equal(calls.find(([name]) => name === 'search')[1].actorId, 'owner');
  for (const input of [{...search, digest: 'c'.repeat(64)}, {...search, module: 'dam'}, {...search, projectId: 'other'}]) {
    assert.equal((await createKnowledgeAppHandler(dependencies())(searchRequest(input))).status, input.projectId === 'other' ? 503 : 409);
  }
});

test('search rejects absent implicit version, foreign origin, extra actor fields and unbounded input', async () => {
  for (const input of [{...search, digest: undefined}, {...search, actorId: 'other'}, {...search, limit: 21}, {...search, query: ' '}, {...search, projectId: 1}, {...search, query: 'x'.repeat(9000)}]) {
    assert.equal((await createKnowledgeAppHandler(dependencies())(searchRequest(input))).status, 400);
  }
  assert.equal((await createKnowledgeAppHandler(dependencies())(searchRequest(search, 'https://foreign.example'))).status, 403);
  assert.equal((await createKnowledgeAppHandler(dependencies())(contextRequest('?projectId=knowledge-os&actorId=other'))).status, 400);
});

test('mismatched or unsafe upstream data is unavailable, never substituted into a different source', async () => {
  for (const value of [{...result, projectId: 'other'}, {...result, digest: 'c'.repeat(64)}, {...result, module: 'dam'}, {...result, items: [{...result.items[0], summary: '/Users/private/document'}]}, {...result, items: [{...result.items[0], summary: 'Bearer ' + 'x'.repeat(30)}]}]) {
    assert.equal((await createKnowledgeAppHandler(dependencies({searchDataset: async () => value}))(searchRequest())).status, 503);
  }
  const response = await createKnowledgeAppHandler(dependencies({readProject: async () => {throw new Error('D1 secret SQL path');}}))(contextRequest());
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /secret|SQL/);
});

test('public package carries no private host configuration and catalog copies only public assets', async () => {
  const [html, app, producer, navigation] = await Promise.all([
    readFile(new URL('./public/index.html', import.meta.url), 'utf8'),
    readFile(new URL('./public/app.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../../scripts/build-catalog.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../catalog/src/App.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(html, /Source snapshot/);
  assert.match(app, /digest: \$\('snapshot'\).value/);
  const privateAppUrl = 'https://mikael-workspace.ervamaamikael.chatgpt.site/apps/knowledge-os/index.html';
  assert.match(html, /Open private workspace/);
  assert.equal(html.includes(privateAppUrl), true);
  assert.doesNotMatch(html.replace(privateAppUrl, '') + app, /ervamaamikael|siwc_bypass|OAI-Sites-Authorization|Bearer\s|page_[a-f0-9]{32}|\/Users\//);
  assert.match(producer, /apps\/knowledge-os\/public/);
  assert.doesNotMatch(producer, /cp\([^;]*host-adapter/);
  assert.match(navigation, /publicAsset\('apps\/knowledge-os\/index.html'\)/);
});


test('JSON input requires the exact media type while allowing parameters and casing', async () => {
  for (const mediaType of ['application/jsonp', 'text/application/json', 'application/json-extra']) {
    const request = new Request(searchRequest(), {headers: {'Content-Type': mediaType, Origin: 'https://app.example'}});
    assert.equal((await createKnowledgeAppHandler(dependencies())(request)).status, 400);
  }
  const request = new Request(searchRequest(), {headers: {'Content-Type': 'Application/JSON; charset=utf-8', Origin: 'https://app.example'}});
  assert.equal((await createKnowledgeAppHandler(dependencies())(request)).status, 200);
});

test('context GET denies explicit cross-origin signals without requiring an Origin header', async () => {
  for (const headers of [
    {Origin: 'https://foreign.example'}, {Origin: 'null'},
    {'Sec-Fetch-Site': 'cross-site'}, {'Sec-Fetch-Site': 'same-site'},
    {Origin: 'https://app.example', 'Sec-Fetch-Site': 'same-site'},
  ]) {
    calls.length = 0;
    assert.equal((await createKnowledgeAppHandler(dependencies())(new Request(contextRequest(), {headers}))).status, 403);
    assert.equal(calls.length, 0);
  }
  for (const headers of [{}, {Origin: 'https://app.example'}, {'Sec-Fetch-Site': 'same-origin'}, {'Sec-Fetch-Site': 'none'}]) {
    assert.equal((await createKnowledgeAppHandler(dependencies())(new Request(contextRequest(), {headers}))).status, 200);
  }
});

test('immutable snapshot coverage cannot be upgraded or downgraded by search response', async () => {
  for (const [declared, returned] of [['partial', 'complete_for_declared_source'], ['complete_for_declared_source', 'partial']]) {
    const handle = createKnowledgeAppHandler(dependencies({
      listDatasets: async () => [{...descriptor, coverage: declared}],
      searchDataset: async () => ({...result, coverage: returned}),
    }));
    const response = await handle(searchRequest());
    assert.equal(response.status, 503);
  }
  for (const coverage of ['partial', 'complete_for_declared_source']) {
    const handle = createKnowledgeAppHandler(dependencies({
      listDatasets: async () => [{...descriptor, coverage}],
      searchDataset: async () => ({...result, coverage}),
    }));
    const response = await handle(searchRequest());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).coverage, coverage);
  }
});

test('search projection preserves explicit incomplete count and unique record identity', async () => {
  for (const candidate of [
    {...result, total: 2, truncated: false},
    {...result, total: Number.MAX_SAFE_INTEGER + 1, truncated: true},
    {...result, total: 2, items: [result.items[0], {...result.items[0]}]},
  ]) {
    const handle = createKnowledgeAppHandler(dependencies({searchDataset: async () => candidate}));
    assert.equal((await handle(searchRequest())).status, 503);
  }
  // Archived catalog queries may report only returned rows and mark a full page
  // bounded. Do not falsely require a known total across the external catalog.
  const bounded = {...result, truncated: true};
  const handle = createKnowledgeAppHandler(dependencies({searchDataset: async () => bounded}));
  assert.equal((await handle(searchRequest())).status, 200);
});

test('search rows require visible source provenance and record identity', async () => {
  // These are ordinary local metadata omissions, not authentication cases.
  for (const field of ['id', 'title', 'sourceRef', 'sourceRevision']) {
    for (const missing of ['', '   ']) {
      const candidate = {...result, items: [{...result.items[0], [field]: missing}]};
      const handle = createKnowledgeAppHandler(dependencies({searchDataset: async () => candidate}));
      const response = await handle(searchRequest());
      assert.equal(response.status, 503, field + ' is missing');
    }
  }
});

test('source reader retains attributable opaque references and optional summary', async () => {
  for (const item of [
    result.items[0],
    {...result.items[0], summary: '', sourceRef: 'Catalog note: Finnish design', sourceRevision: 'snapshot-2026-11-01'},
    {...result.items[0], title: 'Lähdeviite', summary: 'Suomenkielinen muistio', sourceRef: 'Muistio: lähdemerkintä'},
  ]) {
    const candidate = {...result, items: [item]};
    const handle = createKnowledgeAppHandler(dependencies({searchDataset: async () => candidate}));
    const response = await handle(searchRequest());
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).items, [item]);
  }
});
