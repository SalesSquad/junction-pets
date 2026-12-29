import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/lib/council.ts';
import { buildConflictDossier, classifyReviewedConflict } from '../relay/conflict-dossier.mjs';
import { reviewCrossSources } from '../relay/cross-source-review.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const sha=s=>createHash('sha256').update(s).digest('hex');
const a={id:'a',url:'https://museum.example.org/hours',publishedDate:'2024-01-01',highlights:['The museum opens at 10 AM every weekday.'],provenance:'LIVE'};
const b={id:'b',url:'https://city.example.org/museum',publishedDate:'2025-01-01',highlights:['The museum opens at 9 AM every weekday.'],provenance:'LIVE'};
const c={text:a.highlights[0],sourceId:'a',quote:a.highlights[0],verdict:'supported',probability:.96,needsReview:false};
const trace=await reviewCrossSources([c],[a,b],1,async p=>({...p,verdict:'contradicts',probability:.96}));
const dossier=buildConflictDossier(trace,[c],[a,b]);
const annotation=(s,scopeKey='museum-weekday',effectiveFrom='2024-01-01',effectiveThrough='2024-12-31')=>({scopeKey,effectiveFrom,effectiveThrough,excerptSha256:s.excerptSha256});
const review=(left={},right={})=>({dossierSha256:dossier.dossierSha256,original:{...annotation(dossier.original),...left},alternate:{...annotation(dossier.alternate),...right}});
const classify=(left,right)=>classifyReviewedConflict(dossier,review(left,right));
test('terminal contradiction has both exact excerpts and content hashes without a verdict promotion',()=>{
 assert.equal(dossier.status,'review_required'); assert.equal(dossier.original.excerpt,a.highlights[0]); assert.equal(dossier.alternate.excerpt,b.highlights[0]); assert.equal(dossier.original.excerptSha256,sha(a.highlights[0])); assert.equal(dossier.alternate.excerptSha256,trace.checks[0].highlightSha256); assert.equal(dossier.publicationDatesDiffer,true); assert.equal(dossier.temporalStatus,'effective_dates_not_established'); assert.equal(dossier.scopeStatus,'scope_not_established');
 const {dossierSha256,...body}=dossier;assert.equal(dossierSha256,sha(canonicalJson(body)));
});
test('non-conflict traces cannot manufacture a dossier',()=>{for(const status of ['review_required','no_conflict_detected',undefined])assert.equal(buildConflictDossier({...trace,status},[c],[a,b]),null);});
test('mutation of claim, alternate URL, excerpt, id or confidence withholds all raw content',()=>{
 const inputs=[[trace,[{...c,text:'Changed claim'}],[a,b]],[trace,[c],[a,{...b,url:'https://city.example.org/changed'}]],[trace,[c],[a,{...b,highlights:['Changed source text.']}]],[trace,[c],[a,b,b]],[{...trace,checks:[{...trace.checks[0],probability:.4}]},[c],[a,b]]];
 for(const x of inputs){const r=buildConflictDossier(...x);assert.equal(r.status,'withheld');assert.equal(Object.hasOwn(r,'original'),false);assert.equal(Object.hasOwn(r,'claim'),false);}
});
test('identifier-bearing or URL query-bearing captures withheld rather than rewritten',async()=>{
 for(const alt of [{...b,highlights:['Contact private@example.org about opening hours.']},{...b,url:'https://city.example.org/museum?token=secret'},{...b,url:'https://127.0.0.1/museum'}]){
  const t=await reviewCrossSources([c],[a,alt],1,async p=>({...p,verdict:'contradicts',probability:.96})); const r=buildConflictDossier(t,[c],[a,alt]);assert.equal(r.status,'withheld');assert.doesNotMatch(JSON.stringify(r),/private@|token=|127\.0/);
 }
 const original={...a,highlights:[a.highlights[0]+' Contact private@example.org.']};assert.equal(buildConflictDossier(trace,[c],[original,b]).status,'withheld');
});
test('reviewed dates and scope keys classify, never promote; publication not used',()=>{
 assert.equal(classify().classification,'overlapping_scope_conflict');assert.equal(classify({}, {effectiveFrom:'2025-01-01',effectiveThrough:'2025-12-31'}).classification,'temporal_difference_candidate');assert.equal(classify({}, {scopeKey:'museum-weekend'}).classification,'scope_difference_candidate');assert.equal(classify({scopeKey:null},{}).classification,'scope_unresolved');assert.equal(classify({effectiveFrom:null,effectiveThrough:null},{}).classification,'time_unresolved');
 const r=classify({}, {effectiveFrom:'2024-12-31',effectiveThrough:'2025-01-01'});assert.equal(r.intervalRelation,'overlap');assert.equal(r.claimPromotionAllowed,false);assert.equal(r.reviewerLabelsAuthenticated,false);assert.equal(r.humanReviewRequired,true);
});
test('reject malformed scope, dates and altered dossier or review hashes',()=>{
 for(const x of [{scopeKey:''},{scopeKey:'private@example.org'},{effectiveFrom:'2023-02-29'},{effectiveFrom:'0000-01-01'},{effectiveThrough:'2023-01-01'},{effectiveThrough:null},{excerptSha256:'0'.repeat(64)},{extra:true}])assert.throws(()=>classify(x,{}));
 assert.throws(()=>classifyReviewedConflict({...dossier,claim:'mutated'},review()));assert.throws(()=>classifyReviewedConflict(dossier,{...review(),dossierSha256:'0'.repeat(64)}));
 const {dossierSha256:_,...raw}=dossier;const tampered={...raw,original:{...raw.original,excerpt:'mutated'}};const forged={...tampered,dossierSha256:sha(canonicalJson(tampered))};assert.throws(()=>classifyReviewedConflict(forged,{...review(),dossierSha256:forged.dossierSha256}));
});
// Independently enumerate closed intervals over 8 calendar days, including touching boundaries.
for(let shard=0;shard<4;shard++)test('interval oracle shard '+shard,()=>{
 const day=i=>'2024-02-'+String(i+22).padStart(2,'0'); const intervals=[];for(let i=0;i<8;i++)for(let j=i;j<8;j++)intervals.push([i,j]);
 for(let k=shard*9;k<(shard+1)*9;k++)for(const [u,v] of intervals){const [i,j]=intervals[k];const overlap=Array.from({length:8},(_,d)=>d).some(d=>i<=d&&d<=j&&u<=d&&d<=v);const r=classify({effectiveFrom:day(i),effectiveThrough:day(j)},{effectiveFrom:day(u),effectiveThrough:day(v)});assert.equal(r.classification,overlap?'overlapping_scope_conflict':'temporal_difference_candidate');assert.equal(r.claimPromotionAllowed,false);}
});
test('existing CLI classification is offline and rejects combined execution flags',t=>{
 const dir=mkdtempSync(join(tmpdir(),'butler-conflict-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const d=join(dir,'d.json'),r=join(dir,'r.json');writeFileSync(d,JSON.stringify(dossier));writeFileSync(r,JSON.stringify(review()));const script=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const args=['--experimental-strip-types',script,'--conflict-dossier='+d,'--reviewed-applicability='+r,'--data-scope=public'];const res=spawnSync(process.execPath,args,{encoding:'utf8',timeout:5000});assert.equal(res.status,0,res.stderr);assert.equal(JSON.parse(res.stdout).classification,'overlapping_scope_conflict');assert.notEqual(spawnSync(process.execPath,[...args,'--execute=1'],{timeout:5000}).status,0);assert.notEqual(spawnSync(process.execPath,args.slice(0,-1),{timeout:5000}).status,0);
});
