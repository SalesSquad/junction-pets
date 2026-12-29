import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reviewCrossSources, validCrossReviewBudget } from '../relay/cross-source-review.mjs';
const e = (id, highlights, url = 'https://example.org/' + id) => ({ id, url, highlights, provenance: 'LIVE' });
const a = e('a', ['Museum opens at ten on weekdays.']);
const b = e('b', ['Museum opens at nine on weekdays.', 'Closed on Sunday.']);
const c = { text: 'Museum opens at ten on weekdays.', sourceId: 'a', quote: a.highlights[0], verdict: 'supported', probability: .96, needsReview: false };
const judgment = (pair, verdict = 'says_nothing', probability = .96) => ({ ...pair, verdict, probability, needsReview: verdict !== 'supported' });
const hash = s => createHash('sha256').update(s).digest('hex');
test('all other exact excerpts reviewed; says-nothing is not corroboration', async () => {
 const seen = []; const r = await reviewCrossSources([c], [a,b], 2, async p => { seen.push(p); return judgment(p); });
 assert.equal(r.status, 'no_conflict_detected'); assert.equal(r.plannedPairs, 2); assert.equal(r.confidentPairs, 2);
 assert.deepEqual(seen.map(p=>p.quote), b.highlights); assert.equal(r.checks[0].highlightSha256,hash(b.highlights[0]));
 assert.equal(r.checks[0].claimSha256,hash(c.text)); assert.equal(r.checks[0].sourceUrlSha256,hash(b.url));
 assert.equal(r.checks[0].verdict,'says_nothing'); assert.doesNotMatch(JSON.stringify(r), /Museum opens|Closed on Sunday/);
});
test('high-confidence contradiction stops before subsequent calls', async () => {
 let n=0; const r=await reviewCrossSources([c],[a,b],2,async p=>{n++;return judgment(p,'contradicts');});
 assert.equal(r.status,'conflict');assert.equal(r.reason,'advisory_contradiction');assert.equal(n,1);assert.equal(r.confidentPairs,1);
});
for(const [name,fn] of [ ['throw',()=>{throw Error('refused');}],['null',()=>null],['low confidence',p=>judgment(p,'supported',.6)],['NaN',p=>judgment(p,'supported',NaN)],['wrong quote',p=>({...judgment(p),quote:'different'} )],['wrong claim',p=>({...judgment(p),text:'different'})],['wrong source',p=>({...judgment(p),sourceId:'a'})],['unchecked',p=>judgment(p,'unchecked',1)] ]){
 test('holds and stops on '+name,async()=>{let n=0;const r=await reviewCrossSources([c],[a,b],2,async p=>{n++;return fn(p);});assert.equal(r.status,'review_required');assert.equal(r.reason,'uncertain_judgment');assert.equal(n,1);assert.equal(r.confidentPairs,0);});
}
test('budget checked before dispatch; same URL is not independent alternate URL',async()=>{
 let n=0; const judge=async p=>{n++;return judgment(p);};
 assert.equal((await reviewCrossSources([c],[a,b],1,judge)).reason,'budget_exceeded');
 assert.equal((await reviewCrossSources([c],[a],2,judge)).reason,'no_other_source_url');
 assert.equal((await reviewCrossSources([c],[a,{...b,url:a.url}],2,judge)).reason,'no_other_source_url');assert.equal(n,0);
});
test('all claims and sources must have valid prior evidence before dispatch',async()=>{
 let n=0;const judge=async p=>{n++;return judgment(p);};
 for(const claim of [{...c,verdict:'contradicts'},{...c,needsReview:true},{...c,probability:.7},{...c,probability:Infinity},{...c,quote:'forged excerpt'},{...c,sourceId:'missing'}])assert.equal((await reviewCrossSources([claim],[a,b],2,judge)).reason,'initial_review_required');
 for(const sources of [[a,a,b],[a,{...b,provenance:'SYNTHETIC'}],[a,{...b,highlights:['']}],[a,{...b,highlights:['x'.repeat(16001)]}]])assert.equal((await reviewCrossSources([c],sources,2,judge)).reason,'initial_review_required');
 assert.equal(n,0);
});
test('budget shape and maximum are strict',async()=>{
 for(const n of [undefined,null,0,33,1.5,'1',true,NaN]){assert.equal(validCrossReviewBudget(n),false);await assert.rejects(reviewCrossSources([c],[a,b],n,async p=>judgment(p)));}
 assert.equal(validCrossReviewBudget(1),true);assert.equal(validCrossReviewBudget(32),true);
});
test('same URL alternative capture remains checked if a distinct URL is also present',async()=>{
 const alt=e('alt',['Museum opens at nine.'],a.url);let n=0;
 const r=await reviewCrossSources([c],[a,alt,b],3,async p=>{n++;return judgment(p,p.sourceId==='alt'?'contradicts':'supported');});
 assert.equal(r.plannedPairs,3);assert.equal(r.status,'conflict');assert.equal(n,1);
});
// Exhaustive independently enumerated 3-valued judgment sequences with budget, in four test shards.
for(let shard=0;shard<4;shard++)test('cross-review oracle shard '+shard,async()=>{
 for(let k=shard*64;k<(shard+1)*64;k++){
  const labels=Array.from({length:4},(_,i)=>(k>>(2*i))&3);
  const sources=[a,e('b',['excerpt one','excerpt two','excerpt three','excerpt four'])];let calls=0;
  const r=await reviewCrossSources([c],sources,4,async p=>{const v=labels[calls++];return v===0?judgment(p,'supported'):v===1?judgment(p,'says_nothing'):v===2?judgment(p,'contradicts'):null;});
  const fail=labels.findIndex(v=>v>=2);const expected=fail<0?'no_conflict_detected':labels[fail]===2?'conflict':'review_required';
  assert.equal(r.status,expected);assert.equal(calls,fail<0?4:fail+1);assert.equal(r.confidentPairs,fail<0?4:fail+(labels[fail]===2?1:0));
 }
});

test('real strictCitationJudgments accepts only well-formed decisive choices and preserves exact pairs', async()=>{
 const {strictCitationJudgments}=await import('../src/lib/strictResearch.ts');
 const cases=[['supports',{supports:.96,contradicts:.02,says_nothing:.02},'no_conflict_detected',2],['says_nothing',{supports:.02,contradicts:.02,says_nothing:.96},'no_conflict_detected',2],['contradicts',{supports:.02,contradicts:.96,says_nothing:.02},'conflict',1],['supports',{supports:.5,contradicts:.5,says_nothing:0},'review_required',1],['supports',{supports:.96,contradicts:.96,says_nothing:.02},'review_required',1]];
 for(const [choice,probabilities,status,count] of cases){
  let calls=0;
  const r=await reviewCrossSources([c],[a,b],2,async pair=>(await strictCitationJudgments([pair],async(state,questions)=>{calls++;assert.deepEqual(state.claims,[{text:pair.text,quote:pair.quote}]);assert.deepEqual(Object.keys(questions),['c0']);return {c0:{type:'choice',choice,probabilities,confidence:1}};}))[0]);
  assert.equal(r.status,status);assert.equal(calls,count);
 }
});
test('real strict citation redaction holds before sending altered private-identifier text',async()=>{
 const {strictCitationJudgments}=await import('../src/lib/strictResearch.ts');
 const privateSource=e('b',['Contact the source at private@example.org.']);let calls=0;
 const r=await reviewCrossSources([c],[a,privateSource],1,async pair=>(await strictCitationJudgments([pair],async()=>{calls++;throw Error('must not dispatch');}))[0]);
 assert.equal(r.status,'review_required');assert.equal(r.reason,'uncertain_judgment');assert.equal(calls,0);
});
