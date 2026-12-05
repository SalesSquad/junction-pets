import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/lib/council.ts';
import { reviewCrossSources } from '../relay/cross-source-review.mjs';
import { buildConflictDossier } from '../relay/conflict-dossier.mjs';
import { replayConflictVersions } from '../relay/conflict-version-replay.mjs';
import { pointInTimeDate, cellarBaseCelex } from '../src/warrant/pointInTime.ts';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const sha=s=>createHash('sha256').update(s).digest('hex');
const aText='The fictional permit fee is ten units.';
const bText='The fictional permit fee is twenty units.';
const older='2024-01-01', newer='2025-01-01';
const ukRef={source:'ukleg',path:'uksi/2000/999999/regulation/4'};
const uk=(date,ref=ukRef)=>'https://www.legislation.gov.uk/'+ref.path+'/'+date+'/data.xml';
const euRef={source:'eurlex',celex:'32000R9999'};
const eu=(date,ref=euRef)=>'https://publications.europa.eu/resource/celex/0'+ref.celex.slice(1)+'-'+date.replaceAll('-','');
const capture=(url,body,accept=null)=>({url,accept,status:200,body,bodySha256:sha(body)});
const ukText=(date,text,ref=ukRef)=>capture(uk(date,ref),'<Legislation><Body><Text>'+text+'</Text></Body></Legislation>');
const euText=(date,text)=>capture(eu(date),'<html><body><p>'+text+'</p></body></html>','application/xhtml+xml');
const prefix='PREFIX cdm: <http://publications.europa.eu/ontology/cdm#> ';
const query=q=>'https://publications.europa.eu/webapi/rdf/sparql?query='+encodeURIComponent(prefix+q);
const versionsQuery=query('SELECT DISTINCT ?celex ?date WHERE { ?w cdm:resource_legal_id_celex ?celex . FILTER(STRSTARTS(STR(?celex), "02000R9999-")) OPTIONAL { ?w cdm:act_consolidated_date ?date } } ORDER BY ?celex');
const validityQuery=query('SELECT DISTINCT ?entry ?application ?end ?inForce ?changed WHERE { ?w cdm:resource_legal_id_celex ?id . FILTER(STR(?id) = "32000R9999") OPTIONAL { ?w cdm:resource_legal_date_entry-into-force ?entry } OPTIONAL { ?w cdm:resource_legal_date_application ?application } OPTIONAL { ?w cdm:resource_legal_date_end-of-validity ?end } OPTIONAL { ?w cdm:resource_legal_in-force ?inForce } BIND(EXISTS { { ?a cdm:resource_legal_amends_resource_legal ?w } UNION { ?w cdm:resource_legal_amended_by_resource_legal ?a } UNION { ?a cdm:resource_legal_corrects_resource_legal ?w } UNION { ?w cdm:resource_legal_corrected_by_resource_legal ?a } } AS ?changed) }');
const cell=(url,rows)=>capture(url,JSON.stringify({results:{bindings:rows}}),'application/sparql-results+json');
const v=value=>({value});
const versionRow=date=>({celex:v(eu(date).split('/').at(-1)),date:v(date)});
const metadata=(rows=[versionRow(older),versionRow(newer)],validity=[{entry:v('2000-01-01'),inForce:v('true'),changed:v('true')}])=>[cell(versionsQuery,rows),cell(validityQuery,validity)];
async function fixture({kind='uk',eventDate=newer,refB,extra=[]}={}){
 const ref=kind==='uk'?ukRef:euRef, rightRef=refB??ref, url=kind==='uk'?uk:eu;
 const source=(id,date,text,ref)=>({id,url:url(date,ref),highlights:[text],provenance:'LIVE',publishedDate:date});
 const a=source('a',older,aText,ref),b=source('b',newer,bText,rightRef);
 const claim={text:aText,sourceId:'a',quote:aText,verdict:'supported',probability:.96,needsReview:false};
 const trace=await reviewCrossSources([claim],[a,b],1,async p=>({...p,verdict:'contradicts',probability:.96}));
 const dossier=buildConflictDossier(trace,[claim],[a,b]);assert.equal(dossier.status,'review_required');
 const review={dossierSha256:dossier.dossierSha256,original:{excerptSha256:dossier.original.excerptSha256,scopeKey:'fictional-fee',effectiveFrom:older,effectiveThrough:'2024-12-31'},alternate:{excerptSha256:dossier.alternate.excerptSha256,scopeKey:'fictional-fee',effectiveFrom:newer,effectiveThrough:'2025-12-31'}};
 const captures=kind==='uk'?[ukText(older,aText),ukText(newer,bText,rightRef)]:[...metadata(),euText(older,aText),euText(newer,bText)];
 const bundle={schema:'butler.official-version-replay/v1',dataScope:'public',dossierSha256:dossier.dossierSha256,reviewSha256:sha(canonicalJson(review)),eventDate,capturedOn:'2026-01-01',original:{ref,snapshotDate:older,excerptSha256:dossier.original.excerptSha256},alternate:{ref:rightRef,snapshotDate:newer,excerptSha256:dossier.alternate.excerptSha256},captures:[...captures,...extra]};
 return {dossier,review,bundle,run:patch=>replayConflictVersions(dossier,review,{...bundle,...patch})};
}
// All fixture contents and SPARQL responses are constructed, not official source captures.
for(const kind of ['uk','eu'])test(kind+' exact snapshot replay and event-date selection',async()=>{
 const f=await fixture({kind});const r=await f.run();assert.equal(r.status,'comparison_ready',JSON.stringify(r));assert.equal(r.versionRelation,'different_snapshot_urls_same_reference');assert.equal(r.original.snapshot.excerptPresent,true);assert.equal(r.original.event.excerptPresent,false);assert.equal(r.original.event.sameSnapshotUrl,false);assert.equal(r.alternate.event.sameSnapshotUrl,true);assert.equal(r.alternate.event.excerptPresent,true);assert.equal(r.original.reviewedIntervalAtEvent,'outside_declared_interval');assert.equal(r.alternate.reviewedIntervalAtEvent,'inside_declared_interval');assert.equal(r.captureCounts.unused,0);assert.equal(r.claimPromotionAllowed,false);assert.equal(r.captureAuthenticityVerified,false);assert.equal(r.captureCompletenessVerified,false);assert.equal(r.legalApplicabilityVerified,false);assert.equal(r.providerCalls,0);assert.doesNotMatch(JSON.stringify(r),/fictional permit/);
});
test('EU earlier event uses earlier consolidation, not later date-blind version',async()=>{const f=await fixture({kind:'eu',eventDate:'2024-06-01'});const r=await f.run();assert.equal(r.status,'comparison_ready');assert.equal(r.original.event.url,eu(older));assert.equal(r.alternate.event.url,eu(older));assert.equal(r.original.event.excerptPresent,true);assert.equal(r.alternate.event.excerptPresent,false);});
test('UK exact event date may differ from both captured snapshots',async()=>{const f=await fixture({eventDate:'2024-06-01'});const held=await f.run();assert.equal(held.status,'review_required');assert.equal(held.original.reason,'event_version_unavailable');const r=await f.run({captures:[...f.bundle.captures,ukText('2024-06-01',aText)]});assert.equal(r.status,'comparison_ready');assert.equal(r.original.event.sameSnapshotUrl,false);assert.equal(r.original.event.sameNormalizedText,true);assert.equal(r.original.event.excerptPresent,true);});
test('different typed provision references stay distinct',async()=>{const refB={...ukRef,path:'uksi/2000/999999/regulation/5'};const f=await fixture({refB,extra:[ukText(newer,aText)]});const r=await f.run();assert.equal(r.status,'comparison_ready');assert.equal(r.versionRelation,'different_document_references');assert.notEqual(r.original.event.url,r.alternate.event.url);});
test('exact quote absent or selected snapshot not the dossier URL holds',async()=>{const f=await fixture({kind:'eu'});const badText=await f.run({captures:[...metadata(),euText(older,'A different excerpt.'),euText(newer,bText)]});assert.equal(badText.original.reason,'snapshot_excerpt_missing');assert.equal(badText.status,'review_required');const wrongSnapshot=await f.run({captures:[...metadata([versionRow(older),versionRow(newer),versionRow('2024-06-01')]),euText(older,aText),euText(newer,bText)],original:{...f.bundle.original,snapshotDate:'2024-07-01'}});assert.equal(wrongSnapshot.status,'review_required');assert.equal(wrongSnapshot.original.status,'review_required');});
test('missing or contradictory EU metadata never falls back to adopted text',async()=>{const f=await fixture({kind:'eu'});for(const captures of [[euText(older,aText),euText(newer,bText)],[...metadata([{...versionRow(older),date:v('2024-02-01')},versionRow(newer)]),euText(older,aText),euText(newer,bText)],[...metadata([versionRow(newer)]),euText(older,aText),euText(newer,bText)],[...metadata([versionRow(older),versionRow(newer)],[{entry:v('2000-01-01'),inForce:v('false'),changed:v('true')}]),euText(older,aText),euText(newer,bText)]]){const r=await f.run({captures});assert.equal(r.status,'review_required');assert.equal(r.original.event,null);assert.equal(r.claimPromotionAllowed,false);}});
test('tampered hashes, foreign identity, extra fields, invalid date, unbounded and denied captures reject',async()=>{const f=await fixture();for(const patch of [{reviewSha256:'0'.repeat(64)},{dossierSha256:'0'.repeat(64)},{dataScope:'private'},{eventDate:'2025-02-29'},{eventDate:'2026-01-02'},{capturedOn:'9999-01-01'},{original:{...f.bundle.original,ref:{...ukRef,path:'uksi/2000/999999/regulation/5'}}},{original:{...f.bundle.original,ref:{...ukRef,path:'uksi/2000/999999/regulation/../4'}}},{original:{...f.bundle.original,excerptSha256:'0'.repeat(64)}},{captures:[{...f.bundle.captures[0],body:'changed'}]},{captures:[{...f.bundle.captures[0],status:403}]},{captures:[{...f.bundle.captures[0],url:'https://example.org/a'}]},{captures:[{...f.bundle.captures[0],url:f.bundle.captures[0].url+'?x=1'}]},{captures:[f.bundle.captures[0],f.bundle.captures[0]]},{captures:Array(13).fill(f.bundle.captures[0])},{captures:[ukText(older,'x'.repeat(2*1024*1024))]},{extra:true}])await assert.rejects(f.run(patch),/invalid public official-version replay bundle/);});
test('unexpected unused capture prevents complete comparison',async()=>{const f=await fixture({extra:[ukText('2024-08-01',aText)]});const r=await f.run();assert.equal(r.original.status,'replayed');assert.equal(r.alternate.status,'replayed');assert.equal(r.captureCounts.unused,1);assert.equal(r.status,'review_required');});
test('existing CLI is offline, bounded and rejects extra execution flags',async t=>{const f=await fixture();const dir=mkdtempSync(join(tmpdir(),'butler-version-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const paths=['dossier','review','bundle'].map(n=>join(dir,n+'.json'));[f.dossier,f.review,f.bundle].forEach((x,i)=>writeFileSync(paths[i],JSON.stringify(x)));const script=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const args=['--experimental-strip-types',script,'--conflict-dossier='+paths[0],'--reviewed-applicability='+paths[1],'--official-version-capture='+paths[2],'--data-scope=public'];const res=spawnSync(process.execPath,args,{encoding:'utf8',timeout:5000});assert.equal(res.status,0,res.stderr);assert.equal(JSON.parse(res.stdout).status,'comparison_ready');assert.notEqual(spawnSync(process.execPath,[...args,'--execute=1'],{timeout:5000}).status,0);writeFileSync(paths[2],JSON.stringify({...f.bundle,captures:[f.bundle.captures[0]]}));assert.equal(spawnSync(process.execPath,args,{timeout:5000}).status,2);});
// Public publisher metadata identities observed on EUR-Lex (2026-12-05).
// Not a captured CELLAR response, complete version history or annotated legal gold.
test('source-backed CELEX version identity smoke (three documented version IDs)',()=>{
 for(const [id,date] of [['02016R0399-20170407','2017-04-07'],['02016R0399-20240710','2024-07-10'],['02016R0399-20251012','2025-10-12']]){const url='https://publications.europa.eu/resource/celex/'+id;assert.deepEqual(pointInTimeDate(url),{date,kind:'from'});assert.equal(cellarBaseCelex(url),'32016R0399');}
});
test('new replay never calls global fetch, including when a capture is missing',async()=>{
 const oldFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('network prohibited in offline replay test');};
 try{const f=await fixture({kind:'eu'});assert.equal((await f.run()).status,'comparison_ready');assert.equal((await f.run({captures:[euText(older,aText)]})).status,'review_required');assert.equal(calls,0);}finally{globalThis.fetch=oldFetch;}
});
test('a captured newer version at the event date is not substituted with older content',async()=>{
 const f=await fixture({kind:'eu',eventDate:'2025-12-01'});const third='2025-11-01';const captures=[...metadata([versionRow(older),versionRow(newer),versionRow(third)]),euText(older,aText),euText(newer,bText)];const missing=await f.run({captures});assert.equal(missing.status,'review_required');assert.equal(missing.original.reason,'event_version_unavailable');assert.equal(missing.alternate.event,null);
 const complete=await f.run({captures:[...captures,euText(third,'The fictional permit fee is thirty units.')]});assert.equal(complete.status,'comparison_ready');assert.equal(complete.original.event.url,eu(third));assert.equal(complete.alternate.event.excerptPresent,false);assert.equal(complete.claimPromotionAllowed,false);
});
test('a fully captured but different snapshot is explicitly held as a version mismatch',async()=>{
 const f=await fixture({kind:'eu'});const middle='2024-06-01';const r=await f.run({captures:[...metadata([versionRow(older),versionRow(newer),versionRow(middle)]),euText(older,aText),euText(newer,bText),euText(middle,'A third fictional excerpt.')],original:{...f.bundle.original,snapshotDate:'2024-07-01'}});assert.equal(r.status,'review_required');assert.equal(r.original.reason,'snapshot_version_mismatch');assert.equal(r.original.snapshot,null);
});
// Independent day-index oracle, 128 event dates around a constructed version boundary.
for(let shard=0;shard<4;shard++)test('event boundary oracle shard '+shard,async()=>{
 const f=await fixture({kind:'eu'});const pivot=Date.UTC(2025,0,1);for(let n=shard*32-64;n<(shard+1)*32-64;n++){
  const eventDate=new Date(pivot+n*86400000).toISOString().slice(0,10);const r=await f.run({eventDate});const expected=n<0?eu(older):eu(newer);
  assert.equal(r.status,'comparison_ready');assert.equal(r.original.event.url,expected);assert.equal(r.alternate.event.url,expected);assert.equal(r.original.event.excerptPresent,n<0);assert.equal(r.alternate.event.excerptPresent,n>=0);assert.equal(r.claimPromotionAllowed,false);
 }
});
