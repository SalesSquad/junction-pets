import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { requestPayment, decidePayment, invoices } from './reconstruction.mjs';

async function runOriginal({ recipient, amount, voice = false, speech = false }) {
  const nodes = new Map();
  const node = id => nodes.get(id) ?? nodes.set(id, {
    value: '', checked: false, textContent: '', children: [], open: false,
    append(...xs) { this.children.push(...xs); },
    addEventListener(name, fn) { this[name] = fn; }, showModal() { this.open = true; }, close() { this.open = false; }
  }).get(id);
  const spoken = [];
  node('#recipient').value = recipient;
  node('#amount').value = amount;
  node('#voice').checked = voice;
  const document = { querySelector: node, createElement: () => ({ textContent: '', append() {} }) };
  const window = speech ? { speechSynthesis: { speak: x => spoken.push({ text: x.text, lang: x.lang }) } } : {};
  class SpeechSynthesisUtterance { constructor(text) { this.text = text; this.lang = ''; } }
  const source = await readFile(new URL('../../../../solutions/banker/app.mjs', import.meta.url), 'utf8');
  vm.runInNewContext(source, { document, window, SpeechSynthesisUtterance, Intl, Number, Math });
  node('#request').click();
  return { nodes, spoken };
}

test('fixed invoice data is frozen to original fixtures', () => {
  assert.deepEqual(invoices.map(x => ({...x})), [
    { name: 'AI Studio (demo)', cents: 1000 }, { name: 'Neural Cloud (demo)', cents: 2400 }, { name: 'Model Labs (demo)', cents: 750 }
  ]);
});

for (const vector of [
  { recipient: '', amount: '1' }, { recipient: 'Vendor', amount: '0' }, { recipient: 'Vendor', amount: 'nope' },
  { recipient: ' Vendor ', amount: '1.005' }, { recipient: 'Vendor', amount: '12.34', voice: true, speech: true }
]) test(`original differential ${JSON.stringify(vector)}`, async () => {
  const baseline = await runOriginal(vector);
  const candidate = requestPayment(vector, { speechSynthesis: vector.speech });
  assert.equal(candidate.message, baseline.nodes.get('#result').textContent);
  assert.equal(candidate.dialog, baseline.nodes.get('#approval').open);
  if (candidate.dialog) assert.equal(candidate.summary, baseline.nodes.get('#summary').textContent);
  assert.deepEqual(candidate.speech ? [candidate.speech] : [], baseline.spoken);
});

test('decisions retain the no-effect authority boundary', () => {
  assert.deepEqual(decidePayment('cancel'), { status:'rejected', dialog:false, message:'Demopyyntö hylätty.', effect:'none' });
  assert.equal(decidePayment('approve').effect, 'none');
  assert.throws(() => decidePayment('send'), /cancel or approve/);
});
