import test from 'node:test';
import assert from 'node:assert/strict';
import {attach,preview,TOOL} from '../src/ui/portfolioWebMcp.mjs';
import {portfolioFrontier} from '../src/research/portfolioFrontier.mjs';
const a='a'.repeat(40);
const status='Näytä portfolion työtilanne';
const report='Näytä raportti rep-20261219-example @ '+a;
const source='Varmenna lähde SalesSquad/Agents @ '+a;
const call=(t,command)=>JSON.parse(t.execute({command}).content[0].text);
const host=()=>({calls:0,registerTool(tool,options){this.calls++;this.tool=tool;this.options=options;}});
test('seven browser and stdio intents are identical',()=>{
 for(const command of [status,report,source,'Vertaa Council–Butleria alan johtajiin','Tee työpaketit: SalesSquad/Factory','Käynnistä UpCloud','testaa jotain']){
  assert.deepEqual(preview({command}).intent,portfolioFrontier({command}).intent);
  assert.equal(preview({command}).invoked,false);
 }
});
test('new stdio read routes never execute',()=>{
 for(const command of [status,source])assert.equal(portfolioFrontier({command}).existingRoute.invoke,false);
 assert.equal(portfolioFrontier({command:source}).intent.revision,a);
});
test('strict argument shape; no coercion',()=>{
 for(const x of [undefined,[],{command:1},{command:'a'.repeat(241)},{command:report,packet:{}},{command:'\n'+source}])assert.equal(preview(x).error,'invalid_arguments');
});
test('disabled by default; separate contexts; rollback affects only A',async()=>{
 const A=host(),B=host();
 const one=attach(A),two=attach(B);
 assert.deepEqual([A.calls,B.calls],[0,0]);
 assert.equal(await one.start(),'enabled');assert.equal(await one.start(),'already-started');
 assert.equal(A.tool.name,TOOL);assert.equal(B.calls,0);assert.equal(call(A.tool,source).intent.revision,a);
 assert.equal(await two.start(),'enabled');
 one.stop();assert.equal(A.options.signal.aborted,true);assert.equal(call(A.tool,source).error,'not_enabled');
 assert.deepEqual(call(B.tool,report),preview({command:report}));two.stop();
});
test('pending registration does not expose a result; stop during registration leaves it disabled',async()=>{
 let resolve;
 const C=host();C.registerTool=(tool)=>{C.tool=tool;return new Promise(r=>resolve=r)};
 const three=attach(C),pending=three.start();
 assert.equal(call(C.tool,status).error,'not_enabled');
 three.stop();resolve();assert.equal(await pending,'stopped');
 assert.equal(call(C.tool,status).error,'not_enabled');
});
test('unsupported and registration failure are not activation',async()=>{
 assert.equal(await attach(null).start(),'unsupported');
 assert.equal(await attach({registerTool(){throw new Error('test')}}).start(),'registration-failed');
});
