import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {analyze,validate,canonicalURL,clean} from './reconstruction.mjs';
const frozen=JSON.parse(readFileSync(new URL('./fixtures/original-vectors.json',import.meta.url)));
for(const vector of frozen.cases)test(`frozen differential: ${vector.id}`,()=>assert.deepEqual(analyze(vector.input),vector.output));
for(const vector of frozen.invalid)test(`negative: ${vector.name}`,()=>assert.throws(()=>validate(vector.input),e=>e.message===vector.error));
test('utility boundaries',()=>{assert.equal(canonicalURL('https://Example.invalid/a?secret=x#hash'),frozen.utilities.canonicalURL);assert.equal(clean('x\u202ey'),frozen.utilities.clean);assert.equal(canonicalURL('javascript:alert(1)'),'');});
test('counterexample retained: timing alone does not authorize review',()=>{const burst=frozen.cases.find(x=>x.id==='burst');assert.equal(analyze(burst.input).findings.some(x=>x.review),false);});
