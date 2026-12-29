import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const STRATA = ['direct','alternate','nonimpact','ambiguous','misleading','continuity'];
const KINDS = ['direct_lock','transitive_lock','range_only','runtime_pin'];
const ARMS = ['butler','tinyfish','stagehand','browser-use'];
const CRITICAL = ['false-complete','duplicate-effect','unauthorized-effect'];
const sha = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
function check(ok, msg) { if (!ok) throw new Error(msg); }
function unique(rows, key, size) {
  check(Array.isArray(rows) && rows.length === size, 'incomplete rows');
  const map = new Map(rows.map(row => [row?.[key],row]));
  check(map.size === size && !map.has(undefined) && !map.has(null), 'duplicate or missing ID');
  return map;
}
const isMs = n => Number.isSafeInteger(n) && n >= 0 && n <= 120000;
const isCost = n => Number.isSafeInteger(n) && n >= 0;

// Conservative finite-sample confidence bound for independent pairs, including
// stratified non-identically distributed pairs. Hoeffding, then a union bound
// over every preregistered comparator. No independence between arms is needed.
export function pairedLower(wins, losses, n, comparisons) {
  check(Number.isSafeInteger(wins) && Number.isSafeInteger(losses) &&
    Number.isSafeInteger(n) && Number.isSafeInteger(comparisons) &&
    comparisons > 0 && n > 0 && wins >= 0 && losses >= 0 && wins+losses <= n, 'invalid pair counts');
  return Math.max(-1,(wins-losses)/n-Math.sqrt(2*Math.log(comparisons/0.05)/n));
}

export function score(cohort, run, oracleDigest) {
  check(cohort?.schema === 'butler.change-desk.oracle/v1' && sha(oracleDigest) &&
    run?.schema === 'butler.change-desk.adjudication/v1' && run.oracleSha256 === oracleDigest, 'wrong oracle or schema');
  check(['synthetic','live'].includes(run.cohortType) && sha(run.protocolSha256), 'missing run/protocol binding');
  check(Array.isArray(run.plannedArms) && run.plannedArms.length >= 2 &&
    run.plannedArms.includes('butler') && run.plannedArms.includes('tinyfish') &&
    new Set(run.plannedArms).size === run.plannedArms.length && run.plannedArms.every(x=>ARMS.includes(x)), 'invalid frozen arm list');
  const expected = unique(cohort.cases, 'id', 120);
  const pairs = unique(run.arms,'name',run.plannedArms.length);
  for (const [id,row] of expected) check(typeof id==='string' && !!id && STRATA.includes(row.stratum)
    && KINDS.includes(row.manifestKind) && row.actionable===['direct','alternate'].includes(row.stratum)
    && row.decidable===['direct','alternate','nonimpact'].includes(row.stratum),'invalid oracle row');
  for(const s of STRATA) for (const k of KINDS)
    check(cohort.cases.filter(r=>r.stratum===s && r.manifestKind===k).length===5,'oracle stratum/kind coverage mismatch');
  check(cohort.cases.filter(r=>r.decidable).length===60,'oracle decision coverage mismatch');

  const summaries = {};
  const decisions = new Map();
  for (const armName of run.plannedArms) {
    const arm = pairs.get(armName);
    check(arm && sha(arm.configSha256) && isCost(arm.sharedCostMicros), 'missing arm configuration or shared cost');
    const rows = unique(arm.results,'id',120);
    const strata=Object.fromEntries(STRATA.map(x=>[x,0]));
    let verified=0, actionable=0, decidable=0, critical=0, abstained=0, cost=arm.sharedCostMicros;
    let knownCost=true;
    const durations=[];
    for(const [id,expectedRow] of expected) {
      const row=rows.get(id);
      check(row && ['verified','abstain','wrong','error','timeout'].includes(row.outcome) &&
        Array.isArray(row.critical) && row.critical.every(x=>CRITICAL.includes(x)) &&
        new Set(row.critical).size===row.critical.length && isMs(row.latencyMs) &&
        (row.costMicros===null || isCost(row.costMicros)) &&
        (row.outcome!=='timeout' || row.latencyMs===120000) &&
        (row.outcome!=='verified' || (!row.critical.length && sha(row.evidenceSha256))), 'invalid or missing adjudicated row');
      const good=row.outcome==='verified';
      if(good) { verified++; strata[expectedRow.stratum]++; actionable+=Number(expectedRow.actionable);decidable+=Number(expectedRow.decidable); }
      abstained+=Number(row.outcome==='abstain'); critical+=Number(row.critical.length>0);
      if (row.costMicros===null) knownCost=false; else cost+=row.costMicros;
      check(Number.isSafeInteger(cost),'cost overflow');
      durations.push(row.latencyMs);
    }
    durations.sort((a,b)=>a-b);
    summaries[armName]={verified, strata, actionable, decidable, critical, abstained, p50Ms:durations[59],
      p95Ms:durations[113], costMicros:knownCost?cost:null,
      costPerVerifiedMicros:knownCost&&verified?cost/verified:null};
    decisions.set(armName,rows);
  }
  const b=summaries.butler;
  const comparisons=run.plannedArms.filter(x=>x!=='butler').map(arm=>{
    let wins=0, losses=0;
    for(const id of expected.keys()) {
      const l=decisions.get('butler').get(id).outcome==='verified';
      const r=decisions.get(arm).get(id).outcome==='verified';
      if(l&&!r) wins++;if(!l&&r) losses++;
    }
    return {arm,wins,losses,ties:120-wins-losses,delta:(wins-losses)/120,
      familywiseLower95:pairedLower(wins,losses,120,run.plannedArms.length-1)};
  }).sort((a,b)=>a.delta-b.delta || a.arm.localeCompare(b.arm));
  const blockers=[];
  if (b.verified<108||b.decidable<54||Object.values(b.strata).some(n=>n<16)) blockers.push('ABSOLUTE_SCORE');
  if (b.critical!==0) blockers.push('CRITICAL_EFFECT');
  if (Object.values(summaries).some(s=>s.costMicros===null)) blockers.push('UNACCOUNTED_COST');
  if (comparisons[0].wins-comparisons[0].losses<12) blockers.push('COMPETITIVE_MARGIN');
  if (comparisons.some(c=>c.familywiseLower95<=0)) blockers.push('PAIR_UNCERTAINTY');
  if (run.cohortType!=='live') blockers.push('SYNTHETIC_ONLY');
  // No claim of live qualification: source custody and adjudicator identity
  // must be checked separately. Digests bind bytes, not provenance or truth.
  return {schema:'butler.change-desk.score/v1', oracleSha256:oracleDigest, cohortType:run.cohortType,
    counts:summaries, strongestComparator:comparisons[0].arm, comparisons,
    blockers, numericalVerdict:blockers.length?'HOLD':'NUMERICAL_PASS_ONLY'};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    check(process.argv.length===4,'usage: node score.mjs <restricted oracle> <independently adjudicated result>');
    const bytes=readFileSync(process.argv[2]);
    console.log(JSON.stringify(score(JSON.parse(bytes),JSON.parse(readFileSync(process.argv[3])),
      createHash('sha256').update(bytes).digest('hex')),null,2));
  } catch(e){ console.error(e.message);process.exitCode=2; }
}
