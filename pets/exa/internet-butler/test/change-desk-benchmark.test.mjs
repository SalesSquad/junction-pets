import test from 'node:test';
import assert from 'node:assert/strict';
import {score,pairedLower} from '../bench/change-desk/score.mjs';
import {freeze,validate} from '../bench/change-desk/freeze.mjs';
const d='a'.repeat(64);
function fixture(n=70,cohortType='live') {
  const cases=['direct','alternate','nonimpact','ambiguous','misleading','continuity'].flatMap((stratum,s)=>
    ['direct_lock','transitive_lock','range_only','runtime_pin'].flatMap((manifestKind,k)=>Array.from({length:5},(_,i)=>
      ({id:`case-${s}-${k}-${i}`,stratum,manifestKind,actionable:s<2,decidable:s<3}))));
  return [{schema:'butler.change-desk.oracle/v1',cases},
    {schema:'butler.change-desk.adjudication/v1',cohortType,oracleSha256:d,protocolSha256:d,plannedArms:['butler','tinyfish'],
      arms:['butler','tinyfish'].map(name=>({name,configSha256:d,sharedCostMicros:100,
        results:cases.map(({id},i)=>({id,outcome:name==='butler'||i<n?'verified':'error',evidenceSha256:d,
          critical:[],latencyMs:100+i,costMicros:10}))}))}];
}
const run=(a)=>score(...a,d);
test('same 120 pairs; reports shared costs and ranks',()=>{
  const x=run(fixture());
  assert.equal(x.numericalVerdict,'NUMERICAL_PASS_ONLY');
  assert.equal(x.counts.butler.verified,120);assert.equal(x.counts.butler.actionable,40);assert.equal(x.counts.butler.decidable,60);
  assert.equal(x.counts.butler.costMicros,1300);assert.equal(x.counts.butler.p95Ms,213);
  assert.deepEqual([x.comparisons[0].wins,x.comparisons[0].losses,x.comparisons[0].ties],[50,0,70]);
});
test('synthetic results cannot qualify',()=>assert.deepEqual(run(fixture(70,'synthetic')).blockers,['SYNTHETIC_ONLY']));
test('margin alone cannot pass conservative paired bound',()=>{
  const x=run(fixture(108));assert.deepEqual(x.blockers,['PAIR_UNCERTAINTY']);
});
test('higher familywise multiplicity cannot improve the lower bound',()=>assert.ok(pairedLower(50,0,120,3)<pairedLower(50,0,120,1)));
test('unknown charges are not imputed as zero',()=>{const a=fixture();a[1].arms[1].results[0].costMicros=null;
  assert.equal(run(a).counts.tinyfish.costMicros,null);assert.ok(run(a).blockers.includes('UNACCOUNTED_COST'));});
test('missing rows, duplicate IDs and extra undeclared arms reject',()=>{
  let a=fixture();a[1].arms[1].results.pop();assert.throws(()=>run(a),/incomplete/);
  a=fixture();a[1].arms[1].results[1].id=a[1].arms[1].results[0].id;assert.throws(()=>run(a),/duplicate/);
  a=fixture();a[1].arms.push(a[1].arms[0]);assert.throws(()=>run(a),/incomplete/);
});
test('oracle drift, missing primary arm and malformed stratum reject',()=>{
  let a=fixture();a[1].oracleSha256='b'.repeat(64);assert.throws(()=>run(a),/oracle/);
  a=fixture();a[1].plannedArms[1]='stagehand';assert.throws(()=>run(a),/arm list/);
  a=fixture();a[0].cases[0].stratum='alternate';assert.throws(()=>run(a),/coverage/);
});
test('critical effects block; provider success alone lacks evidence',()=>{
  let a=fixture();let x=a[1].arms[0].results[0];x.outcome='wrong';x.critical=['duplicate-effect'];
  assert.ok(run(a).blockers.includes('CRITICAL_EFFECT'));
  a=fixture();delete a[1].arms[0].results[0].evidenceSha256;assert.throws(()=>run(a),/invalid/);
});
test('timeout stays in denominator and must use fixed cutoff',()=>{
  const a=fixture();let x=a[1].arms[0].results[0];x.outcome='timeout';x.latencyMs=119000;assert.throws(()=>run(a),/invalid/);
  x.latencyMs=120000;assert.equal(run(a).counts.butler.verified,119);
});
test('compares against strongest, not easiest, predeclared arm',()=>{
  const a=fixture();a[1].plannedArms.push('stagehand');
  a[1].arms.push({...a[1].arms[0],name:'stagehand'});
  const x=run(a);assert.equal(x.strongestComparator,'stagehand');assert.ok(x.blockers.includes('COMPETITIVE_MARGIN'));
});

test('seeded packets reproducible and inputs do not expose oracle fields',()=>{
  const a=freeze('0'.repeat(32)), b=freeze('1'.repeat(32));
  assert.deepEqual(a,freeze('0'.repeat(32))); assert.notDeepEqual(a.manifest,b.manifest);
  assert.equal(a.manifest.caseCount,120);
  assert.equal(a.inputs.cases.filter(x=>x.actionable!==undefined||x.decidable!==undefined||x.expected).length,0);
  assert.ok(a.oracle.cases.every(x=>x.expected.reviewState!=='held'||x.expected.affectedRepos.length===0));
  for (const change of [
      x=>{x.inputs.cases[0].expected='leak'},
      x=>{x.inputs.cases[1].id=x.inputs.cases[0].id},
      x=>{x.oracle.cases[0].manifestKind='drift'},
      x=>{const i=x.oracle.cases.findIndex(y=>y.expected.citations.length); x.inputs.cases[i].documents.at(-1).body+='altered'},
      x=>{x.oracle.cases.find(y=>y.expected.reviewState==='verified').expected.receiptId='forged'},
    ]) { const x=structuredClone(a);change(x);assert.throws(()=>validate(x.inputs,x.oracle)); }
});
test('scorer consumes the actual frozen oracle shape; no product arms were run',()=>{
  const x=freeze('0'.repeat(32)), r=fixture(70,'synthetic')[1];
  r.oracleSha256=x.manifest.commitments.oracle;
  for(const a of r.arms) a.results.forEach((v,i)=>{v.id=x.oracle.cases[i].id});
  assert.equal(score(x.oracle,r,r.oracleSha256).numericalVerdict,'HOLD');
});
