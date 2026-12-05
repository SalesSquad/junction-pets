import test from 'node:test';import assert from 'node:assert/strict';
import {decide as original} from '../../../../solutions/context-dev-live-web-decision/engine.mjs';
import {scenarios} from '../../../../solutions/context-dev-live-web-decision/fixtures.mjs';
import {decide as rebuilt} from './reconstruct.mjs';
for(const [name,value] of Object.entries(scenarios))test(`frozen differential: ${name}`,async()=>assert.deepEqual(await rebuilt(JSON.stringify(value)),await original(JSON.stringify(value))));
test('negative counterexamples remain closed',async()=>{for(const raw of ['',JSON.stringify({...scenarios.before,extra:true}),'x'.repeat(32769)])assert.deepEqual(await rebuilt(raw),await original(raw));});
test('authority is always false',async()=>{for(const value of Object.values(scenarios))assert.equal((await rebuilt(JSON.stringify(value))).actionAuthorized,false)});
