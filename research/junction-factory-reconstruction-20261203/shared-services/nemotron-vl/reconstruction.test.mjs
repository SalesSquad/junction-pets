import test from 'node:test';import assert from 'node:assert/strict';import {syntheticFixture} from '../../../../services/nemotron-vl/fixture.mjs';import {validateRequest} from './reconstructed.mjs';
test('frozen fixture accepted',()=>assert.equal(validateRequest(syntheticFixture()).images.length,1));
test('empty question rejected',()=>{const r=syntheticFixture();r.question=' ';assert.throws(()=>validateRequest(r),/invalid-input/)});
test('counterexample: PNG dimension/pixel bounds are not implemented yet',()=>{const r=syntheticFixture();const b=Buffer.from(r.images[0].split(',')[1],'base64');b.writeUInt32BE(0xffffffff,16);r.images=['data:image/png;base64,'+b.toString('base64')];assert.doesNotThrow(()=>validateRequest(r));});
