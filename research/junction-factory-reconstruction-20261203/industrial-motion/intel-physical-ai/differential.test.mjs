import test from 'node:test';import assert from 'node:assert/strict';
import * as original from '../../../../solutions/intel-physical-ai/core.mjs';import * as rebuilt from './reconstruction.mjs';
const project=s=>s.state;
for(const [id,commands] of Object.entries({
  'clear-01':['gate','route'],'scratch-02':['gate','route'],'ambiguous-03':['gate','reinspect','review','route'],
  'threshold-touch-06':['gate','review','route'],'low-confidence-04':['gate'],'missing-camera-05':['gate']}))test(`frozen differential ${id}`,()=>{
    let a=original.createSession(id),b=rebuilt.createSession(id),at=100;for(const type of commands){const c={id:`c-${at}`,type,at};a=original.apply(a,c);b=rebuilt.apply(b,c);assert.deepEqual(project(b),project(a));at+=100}});
test('negative boundaries fail closed',()=>{let a=rebuilt.apply(rebuilt.createSession('clear-01'),{id:'a',type:'gate',at:100});assert.throws(()=>rebuilt.apply(a,{id:'b',type:'route',at:99}));assert.throws(()=>rebuilt.apply(a,{id:'a',type:'route',at:200}));assert.equal(rebuilt.apply(rebuilt.createSession('clear-01'),{id:'x',type:'tick',at:30001}).state.phase,'stopped')});
