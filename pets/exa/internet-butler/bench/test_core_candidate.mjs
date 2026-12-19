import test from 'node:test';
import assert from 'node:assert/strict';
import { ARMS, normalize, armScores, predict, compare, selectDev } from './core_candidate.mjs';
import { murmur, readWeights, scores } from './core_reference_scores.mjs';
const base={id:'a',nano:[2,1,0,-1],scratch:[1,3,0,-2],transfer:[-1,0,1,2]};
const metric=(correct=2,pairAllCorrect=0,rawKnownErrorsOnUnknownConflict=0)=>({cases:4,correct,pairAllCorrect,rawKnownErrorsOnUnknownConflict,withheld:4,productionEligible:false});
const reports=()=>Object.fromEntries(ARMS.map(a=>[a,metric()]));
function model(){return {schema:'butler.typed-encoder/v2',productionEligible:false,dimensions:[4096,32,4,48],arrays:Object.fromEntries(Object.entries({E:[4096,32],W:[140,48],b:[48],v:[48]}).map(([k,shape])=>[k,{shape,f32le:Buffer.alloc(shape.reduce((a,b)=>a*b,1)*4).toString('base64')}]))};}
const question={instructions:'Does the evidence support the assertion?',options:{supported:'Supported',refuted:'Refuted',conflict:'Conflict'}};
test('normalization is invariant to positive affine score scaling',()=>{
 assert.deepEqual(normalize([2,4,6,8]),normalize([11,17,23,29]));
 assert.deepEqual(normalize([3,3,3,3]),[0,0,0,0]);
 for(const a of [[1,2,3], [1,2,3,NaN], [1,2,3,Infinity],null])assert.throws(()=>normalize(a));
});
test('all arms use fixed weights and refuse every decision including ties',()=>{
 assert.equal(predict('nano',base).label,'supported');assert.equal(predict('scratch',base).label,'refuted');
 assert.equal(predict('transfer',base).label,'unknown');
 assert.deepEqual(armScores('nano-transfer',base),normalize(base.nano).map((v,i)=>(v+normalize(base.transfer)[i])/2));
 for(const a of ARMS)assert.equal(predict(a,base).abstain,true);
 assert.equal(predict('nano',{id:'a',nano:[1,1,1,1]}).label,'tie');assert.throws(()=>predict('unregistered',base));
});
test('dev selection is deterministic and defaults to Nano on equal results',()=>{
 const s=reports();assert.equal(selectDev(s).winner,'nano');assert.equal(selectDev(s).improvesNano,false);
 s.transfer=metric(3);assert.equal(selectDev(s).winner,'transfer');assert.equal(selectDev(s).improvesNano,true);
 s.scratch=metric(3,1);assert.equal(selectDev(s).winner,'scratch');s.transfer=metric(3,1,1);assert.equal(selectDev(s).winner,'scratch');
 assert.equal(selectDev(s).threshold,1.01);assert.equal(selectDev(s).productionEligible,false);
});
test('dev selection rejects missing arms, unequal counts, unrefused results and promotion',()=>{
 for(const edit of [s=>delete s.transfer,s=>s.scratch.cases=5,s=>s.scratch.withheld=3,s=>s.scratch.productionEligible=true,s=>s.scratch.correct=5]){const s=reports();edit(s);assert.throws(()=>selectDev(s));}
});
test('comparison requires exact case order, identities and nonempty set',()=>{
 const cs=[{id:'a',gold:'supported'}];const sum=(c,p)=>({n:c.length,correct:p[0].label===c[0].gold,withheld:p[0].abstain});
 assert.deepEqual(compare(cs,[base],sum,['nano']),{nano:{n:1,correct:true,withheld:true}});
 assert.throws(()=>compare(cs,[{...base,id:'wrong'}],sum));assert.throws(()=>compare([],[],sum));assert.throws(()=>compare([cs[0],cs[0]],[base,base],sum));
});
test('known MurmurHash3 vectors match existing AXIOM reference',()=>{assert.equal(murmur(''),0);assert.equal(murmur('foo'),-156908512);assert.equal(murmur('hello'),613153351);});
test('weights decode all 137888 parameters and score deterministically',()=>{
 const p=readWeights(model());assert.equal(Object.values(p).reduce((a,b)=>a+b.length,0),137888);
 assert.deepEqual(scores('Observed information',question,p),[0,0,0,0]);
 p.b[0]=1;p.v[0]=1;const z=scores('Observed information',question,p);assert.deepEqual(z,[Math.tanh(1),Math.tanh(1),Math.tanh(1),Math.tanh(1)]);
 assert.deepEqual(scores('Observed information',question,p),z);
});
test('bad model contract, tensor sizes, NaN and malformed source fail closed',()=>{
 for(const edit of [m=>m.productionEligible=true,m=>m.dimensions[1]=31,m=>m.arrays.v.shape=[47],m=>m.arrays.v.f32le='AAAA',m=>{const b=Buffer.alloc(192);b.writeFloatLE(NaN);m.arrays.v.f32le=b.toString('base64');}]){const m=model();edit(m);assert.throws(()=>readWeights(m));}
 const p=readWeights(model());for(const s of ['',null,'x'.repeat(24001)])assert.throws(()=>scores(s,question,p));
 assert.throws(()=>scores('a',{...question,options:{refuted:'No',supported:'Yes',conflict:'Both'}},p));
});
