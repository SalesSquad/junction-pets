import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { importOpenAISearchCapture, MAX_CAPTURE_BYTES } from '../src/research/openai-discovery.mjs';
const source = url => ({ type: 'url', url });
const cite = url => ({ type: 'url_citation', url, title: 'UNTRUSTED TITLE', start_index: 0, end_index: 4 });
const search = (sources = [source('https://example.org/a')]) => ({ type: 'web_search_call', status: 'completed', action: { type: 'search', query: 'PRIVATE QUERY', sources } });
const message = (annotations = [cite('https://example.org/a')]) => ({ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'PRIVATE MODEL TEXT', annotations }] });
const response = (output = [search(), message()]) => ({ object: 'response', status: 'completed', error: null, incomplete_details: null, output });
const bytes = x => Buffer.from(JSON.stringify(x));
const run = x => importOpenAISearchCapture(bytes(x), { dataScope: 'public' });
const rejects = x => assert.throws(() => run(x), /invalid or incomplete/);
test('captured source and citation merge without exporting model text, titles or query', () => {
  const raw = bytes(response([search([source('https://example.org/a'), source('https://example.com/b')]), message([cite('https://example.org/a'), cite('https://example.net/c')])]));
  const r = importOpenAISearchCapture(raw, { dataScope: 'public' });
  assert.deepEqual(r.candidates, [{ url: 'https://example.org/a', consulted: true, cited: true }, { url: 'https://example.net/c', consulted: false, cited: true }, { url: 'https://example.com/b', consulted: true, cited: false }]);
  assert.equal(r.captureSha256, createHash('sha256').update(raw).digest('hex'));
  assert.equal(r.eligibleForEvidenceCover, false); assert.equal(r.providerExecutionAttested, false); assert.equal(r.providerCalls, 0); assert.equal(r.externalActionExecuted, false);
  assert.doesNotMatch(JSON.stringify(r), /PRIVATE|UNTRUSTED/);
});
test('multiple completed searches and duplicate sources have deterministic ordering', () => {
  const r = run(response([search([source('https://example.org/b'), source('https://example.org/a')]), search([source('https://example.org/a')]), { type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: 'https://example.org/z' } }, message([])]));
  assert.equal(r.counts.calls, 3); assert.equal(r.counts.searches, 2); assert.equal(r.candidates.length, 2); assert.equal(r.candidates[0].url, 'https://example.org/a');
});
test('missing or empty source list is not silently replaced by model prose', () => {
  const s = search(); delete s.action.sources; rejects(response([s, message()]));
  const r = run(response([search([]), message([])])); assert.equal(r.status, 'review_required'); assert.equal(r.candidates.length, 0);
});
test('scope, bounded input and strict UTF-8', () => {
  for (const raw of [Buffer.alloc(0), Buffer.alloc(MAX_CAPTURE_BYTES + 1), Buffer.from([255]), Buffer.from('{')]) assert.throws(() => importOpenAISearchCapture(raw, { dataScope: 'public' }));
  for (const dataScope of [undefined, 'private', 'PUBLIC']) assert.throws(() => importOpenAISearchCapture(bytes(response()), { dataScope }));
});
for (const status of ['in_progress', 'failed', 'cancelled', 'incomplete', null, undefined]) {
  test('refuses response and search status ' + status, () => { rejects({ ...response(), status }); rejects(response([{ ...search(), status }, message()])); });
}
for (const item of [{type:'function_call'}, {type:'mcp_call'}, null, {type:'message',role:'assistant',status:'completed',content:[{type:'refusal',refusal:'no'}]}]) {
  test('refuses unexpected item ' + JSON.stringify(item), () => rejects(response([search(), item])));
}
test('refuses missing search, explicit errors and malformed citations', () => {
  rejects(response([message()])); rejects({...response(),error:{code:'denied'}}); rejects({...response(),incomplete_details:{reason:'max_output_tokens'}});
  for (const patch of [{start_index:-1},{end_index:200},{end_index:0},{url:null},{type:'file_citation'}]) rejects(response([search(),message([{...cite('https://example.org/a'),...patch}])]));
});
test('excludes credential-like, local, non-HTTPS and ambiguous URLs', () => {
  const bad = ['http://example.org','https://user:pass@example.org','https://example.org/?token=PRIVATE','https://example.org/#PRIVATE','https://127.0.0.1/a','https://[::1]/a','https://localhost/a','https://host.local/a','https://api.internal/a','https://foo.onion/a','https://example.org:8080/a','https://example.org./a','https://example.org/a\\b','https://example.org/white space','javascript:alert(1)'];
  const r = run(response([search(bad.map(source)),message([])])); assert.equal(r.counts.excluded,bad.length); assert.equal(r.status,'review_required'); assert.doesNotMatch(JSON.stringify(r),/PRIVATE|pass@/);
});
test('bounded candidate and output counts fail closed', () => {
  rejects(response([search(Array.from({length:257},(_,i)=>source('https://example.org/'+i)))]));
  rejects(response([search(Array.from({length:256},(_,i)=>source('https://example.org/'+i))),message([cite('https://example.net/z')])]));
  rejects(response(Array.from({length:129},()=>search([]))));
});
