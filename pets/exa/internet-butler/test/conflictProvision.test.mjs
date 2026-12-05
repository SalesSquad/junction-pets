import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canonicalJson } from '../src/lib/council.ts';
import { reviewCrossSources } from '../relay/cross-source-review.mjs';
import { buildConflictDossier } from '../relay/conflict-dossier.mjs';
import { replayConflictVersions } from '../relay/conflict-version-replay.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const cap=(url,body,accept=null)=>({url,body,accept,status:200,bodySha256:sha(body)});
const ukRef=n=>({source:'ukleg',path:'uksi/2015/621/regulation/'+n});
const uk=(ref,d)=>'https://www.legislation.gov.uk/'+ref.path+'/'+d+'/data.xml';
const euRef={source:'eurlex',celex:'32000R9999'};
const eu=d=>'https://publications.europa.eu/resource/celex/02000R9999-'+d.replaceAll('-','');
const old='2024-04-01',next='2025-04-01';
const aText='The fictional permit fee is £10.';
const bText='The fictional permit fee is £20.';
const binding=(full,focus=full)=>({normalizedTextSha256:sha(full),focusSha256:sha(focus),startByte:Buffer.byteLength(full.slice(0,full.indexOf(focus))),endByte:Buffer.byteLength(full.slice(0,full.indexOf(focus)))+Buffer.byteLength(focus)});
async function make({a,b,eventDate,captures,originalFocus,alternateFocus}){
 const evidence=[a,b].map((x,i)=>({id:i?'b':'a',url:x.url,highlights:[x.excerpt],provenance:'LIVE'}));
 const c={text:a.excerpt,sourceId:'a',quote:a.excerpt,verdict:'supported',probability:.96,needsReview:false};
 const trace=await reviewCrossSources([c],evidence,1,async p=>({...p,verdict:'contradicts',probability:.96}));
 const dossier=buildConflictDossier(trace,[c],evidence);assert.equal(dossier.status,'review_required');
 const declare=(s,side)=>({excerptSha256:dossier[side].excerptSha256,scopeKey:s.scope,effectiveFrom:s.from,effectiveThrough:s.through});
 const review={dossierSha256:dossier.dossierSha256,original:declare(a,'original'),alternate:declare(b,'alternate')};
 const bundle={schema:'butler.official-version-replay/v1',dataScope:'public',dossierSha256:dossier.dossierSha256,reviewSha256:sha(canonicalJson(review)),eventDate,capturedOn:'2026-12-05',original:{ref:a.ref,snapshotDate:a.from,excerptSha256:dossier.original.excerptSha256},alternate:{ref:b.ref,snapshotDate:b.from,excerptSha256:dossier.alternate.excerptSha256},captures};
 const provision={schema:'butler.provision-review/v1',dataScope:'public',dossierSha256:bundle.dossierSha256,reviewSha256:bundle.reviewSha256,bundleSha256:sha(canonicalJson(bundle)),original:originalFocus,alternate:alternateFocus};
 return {dossier,review,bundle,provision,run:p=>replayConflictVersions(dossier,review,bundle,{provisionReview:p??provision})};
}
function ukDoc(ref,date,text){return cap(uk(ref,date),'<Legislation><Body><Text>'+text+'</Text></Body></Legislation>');}
async function ukFixture({eventText=bText,snapshotA=aText,snapshotB=bText}={}){
 const ref=ukRef('4');const a={ref,url:uk(ref,old),excerpt:aText,scope:'fictional',from:old,through:'2025-03-31'},b={ref,url:uk(ref,next),excerpt:bText,scope:'fictional',from:next,through:'2026-03-31'};
 // A later event distinct from both snapshots keeps the source capture identities unambiguous.
 const eventDate='2025-04-02';const captures=[ukDoc(ref,old,snapshotA),ukDoc(ref,next,snapshotB),ukDoc(ref,eventDate,eventText)];
 const focus=(snap)=>({article:null,snapshot:binding(snap),event:binding(eventText)});
 return make({a,b,eventDate,captures,originalFocus:focus(snapshotA),alternateFocus:focus(snapshotB)});
}
test('UK full provision binds normalized UTF-8 bytes and manifest; no promotion',async()=>{
 const f=await ukFixture({snapshotA:'Åland '+aText,snapshotB:'Åland '+bText,eventText:'Åland '+bText});const r=await f.run();assert.equal(r.status,'comparison_ready');assert.equal(r.adjudication.reason,'temporal_explanation_candidate');assert.equal(r.adjudication.candidateSide,'alternate');assert.equal(r.original.provision.snapshot.excerpt.startByte,Buffer.byteLength('Åland '));assert.equal(r.alternate.provision.event.excerpt.endByte,Buffer.byteLength('Åland '+bText));assert.equal(r.adjudication.claimPromotionAllowed,false);assert.equal(r.adjudication.publisherAuthenticated,false);assert.equal(r.captureManifest.entries.length,3);assert.ok(r.captureManifest.entries.every(x=>x.used));assert.equal(r.captureManifest.sha256,sha(canonicalJson(r.captureManifest.entries)));assert.equal(r.captureManifest.authenticityVerified,false);assert.doesNotMatch(JSON.stringify(r),/fictional permit/);
});
test('tampered bundle/side and byte/hash fields cannot manufacture a focused result',async()=>{
 const f=await ukFixture();for(const patch of [{bundleSha256:'0'.repeat(64)},{dataScope:'private'},{original:{...f.provision.original,article:'7'}},{original:{...f.provision.original,snapshot:{...f.provision.original.snapshot,startByte:-1}}},{extra:true}])await assert.rejects(f.run({...f.provision,...patch}),/invalid reviewed provision binding/);
 for(const field of ['normalizedTextSha256','focusSha256','startByte','endByte']){const p=structuredClone(f.provision);p.original.snapshot[field]=field==='startByte'?1:field==='endByte'?p.original.snapshot.endByte-1:'0'.repeat(64);const r=await f.run(p);assert.equal(r.status,'review_required');assert.equal(r.adjudication.candidateSide,null);}
});
test('duplicate snapshot or event occurrences are never unique; coexisting excerpts remain held',async()=>{
 const duplicate=await ukFixture({snapshotA:aText+' '+aText});const d=await duplicate.run();assert.equal(d.status,'review_required');assert.equal(d.original.provision.snapshot.excerpt.status,'ambiguous');
 const eventDup=await ukFixture({eventText:bText+' '+bText});const r=await eventDup.run();assert.equal(r.adjudication.reason,'ambiguous_event_occurrence');assert.equal(r.adjudication.candidateSide,null);
 const coexist=await ukFixture({eventText:aText+' '+bText});const s=await coexist.run();assert.equal(s.adjudication.reason,'coexisting_event_excerpts');assert.equal(s.adjudication.candidateSide,null);
 const absent=await ukFixture({eventText:'Different text.'});assert.equal((await absent.run()).adjudication.candidateSide,null);
});
// Actual existing CELLAR resolver and article selector, using constructed exact requests.
const prefix='PREFIX cdm: <http://publications.europa.eu/ontology/cdm#> ';
const q=url=>'https://publications.europa.eu/webapi/rdf/sparql?query='+encodeURIComponent(prefix+url);
const v=value=>({value});const cell=(url,rows)=>cap(url,JSON.stringify({results:{bindings:rows}}),'application/sparql-results+json');
const versionQuery=q('SELECT DISTINCT ?celex ?date WHERE { ?w cdm:resource_legal_id_celex ?celex . FILTER(STRSTARTS(STR(?celex), "02000R9999-")) OPTIONAL { ?w cdm:act_consolidated_date ?date } } ORDER BY ?celex');
const validityQuery=q('SELECT DISTINCT ?entry ?application ?end ?inForce ?changed WHERE { ?w cdm:resource_legal_id_celex ?id . FILTER(STR(?id) = "32000R9999") OPTIONAL { ?w cdm:resource_legal_date_entry-into-force ?entry } OPTIONAL { ?w cdm:resource_legal_date_application ?application } OPTIONAL { ?w cdm:resource_legal_date_end-of-validity ?end } OPTIONAL { ?w cdm:resource_legal_in-force ?inForce } BIND(EXISTS { { ?a cdm:resource_legal_amends_resource_legal ?w } UNION { ?w cdm:resource_legal_amended_by_resource_legal ?a } UNION { ?a cdm:resource_legal_corrects_resource_legal ?w } UNION { ?w cdm:resource_legal_corrected_by_resource_legal ?a } } AS ?changed) }');
async function euFixture(){
 const head='Article 7 Scope ';const tail='Article 8 Other ';const focusA=head+aText+' ',focusB=head+bText+' ';
 // At the later date the old text still appears in a DIFFERENT article.
 const fullA='Préface '+focusA+tail+bText,fullB='Préface '+focusB+tail+aText;
 const captures=[cell(versionQuery,[old,next].map(d=>({celex:v(eu(d).split('/').at(-1)),date:v(d)}))),cell(validityQuery,[{entry:v('2000-01-01'),inForce:v('true'),changed:v('true')}]),...[[old,fullA],[next,fullB]].map(([d,text])=>cap(eu(d),'<html><body><p>'+text+'</p></body></html>','application/xhtml+xml'))];
 const a={ref:euRef,url:eu(old),excerpt:aText,scope:'article7',from:old,through:'2025-03-31'},b={ref:euRef,url:eu(next),excerpt:bText,scope:'article7',from:next,through:'2026-03-31'};
 return make({a,b,eventDate:next,captures,originalFocus:{article:'7',snapshot:binding(fullA,focusA),event:binding(fullB,focusB)},alternateFocus:{article:'7',snapshot:binding(fullB,focusB),event:binding(fullB,focusB)}});
}
test('EU same-document false positive outside reviewed article is excluded',async()=>{
 const f=await euFixture();const r=await f.run();assert.equal(r.status,'comparison_ready',JSON.stringify(r));assert.equal(r.original.event.excerptPresent,true);assert.equal(r.original.provision.event.excerpt.status,'absent');assert.equal(r.alternate.provision.event.excerpt.status,'unique');assert.equal(r.adjudication.reason,'temporal_explanation_candidate');assert.equal(r.adjudication.candidateSide,'alternate');assert.equal(r.original.provision.snapshot.startByte,Buffer.byteLength('Préface '));assert.equal(r.captureCounts.used,4);
 const oldResult=await replayConflictVersions(f.dossier,f.review,f.bundle);assert.equal(oldResult.original.event.excerptPresent,true);assert.equal(Object.hasOwn(oldResult,'adjudication'),false);
});
test('EU arbitrary article text, wrong article and UTF-8 split cannot pass focus binding',async()=>{
 const f=await euFixture();for(const edit of [p=>p.original.article='8',p=>p.original.snapshot= binding('Préface Article 7 Scope '+aText+' Article 8 Other '+bText,aText),p=>{const bytes=Buffer.from('Préface Article 7 Scope '+aText+' Article 8 Other '+bText);p.original.snapshot.startByte=3;p.original.snapshot.focusSha256=sha(bytes.subarray(3,p.original.snapshot.endByte));}]){const p=structuredClone(f.provision);edit(p);const r=await f.run(p);assert.equal(r.status,'review_required');assert.equal(r.adjudication.candidateSide,null);}
});
test('existing CLI supports optional focus only with all offline inputs; no live fallback',async t=>{
 const f=await ukFixture();const dir=mkdtempSync(join(tmpdir(),'butler-provision-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const paths=['dossier','review','bundle','provision'].map(n=>join(dir,n+'.json'));[f.dossier,f.review,f.bundle,f.provision].forEach((x,i)=>writeFileSync(paths[i],JSON.stringify(x)));const script=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const args=['--experimental-strip-types',script,'--conflict-dossier='+paths[0],'--reviewed-applicability='+paths[1],'--official-version-capture='+paths[2],'--provision-review='+paths[3],'--data-scope=public'];const res=spawnSync(process.execPath,args,{encoding:'utf8',timeout:5000});assert.equal(res.status,0,res.stderr);assert.equal(JSON.parse(res.stdout).adjudication.candidateSide,'alternate');for(const opts of [[...args,'--execute=1'],args.filter(x=>!x.startsWith('--official-version-capture='))])assert.notEqual(spawnSync(process.execPath,opts,{timeout:5000}).status,0);
});
const rates=JSON.parse(readFileSync(new URL('../bench/temporal-reference-rates.json',import.meta.url),'utf8'));
const sentence=r=>'Constructed reference '+r.scope+' hourly rate GBP '+(r.pence/100).toFixed(2)+'.';
// Source-backed table values; generated pair cases and synthetic transport are not independent gold.
for(let shard=0;shard<3;shard++)test('UK reference rate pair shard '+shard,async()=>{
 for(let i=shard*2;i<(shard+1)*2;i++)for(let j=i+1;j<rates.rows.length;j++)for(const event of [rates.rows[i].from,rates.rows[j].from]){
  const [x,y]=[rates.rows[i],rates.rows[j]], side=r=>({...r,ref:ukRef(r.regulation),url:uk(ukRef(r.regulation),r.from),excerpt:sentence(r)});const a=side(x),b=side(y);
  const lookup=s=>rates.rows.find(r=>r.scope===s.scope&&r.from<=event&&event<=r.through);const atA=lookup(a),atB=lookup(b);assert.ok(atA&&atB);
  const captured=new Map();for(const [r,date,text] of [[a,a.from,a.excerpt],[b,b.from,b.excerpt],[a,event,sentence(atA)],[b,event,sentence(atB)]]){const c=ukDoc(r.ref,date,text);captured.set(c.url,c);}
  const f=await make({a,b,eventDate:event,captures:[...captured.values()],originalFocus:{article:null,snapshot:binding(a.excerpt),event:binding(sentence(atA))},alternateFocus:{article:null,snapshot:binding(b.excerpt),event:binding(sentence(atB))}});
  const r=await f.run();assert.equal(r.status,'comparison_ready');assert.equal(r.adjudication.claimPromotionAllowed,false);
  if(x.scope===y.scope){assert.equal(r.adjudication.reason,'temporal_explanation_candidate');assert.equal(r.adjudication.candidateSide,event===x.from?'original':'alternate');}
  else{assert.equal(r.adjudication.reason,'scope_difference_candidate');assert.equal(r.adjudication.candidateSide,null);}
 }
});
// Independent byte-position oracle over four shards, Unicode prefixes and exact excerpts.
for(let shard=0;shard<4;shard++)test('UTF-8 offset oracle shard '+shard,async()=>{
 for(let i=shard*64;i<(shard+1)*64;i++){
  const prefix=['Å','€','🦀','e\u0301'][i%4].repeat(1+Math.floor(i/4))+' ';
  const f=await ukFixture({snapshotA:prefix+aText,snapshotB:prefix+bText,eventText:prefix+bText});
  const r=await f.run(),span=r.alternate.provision.event.excerpt;
  const expected=new TextEncoder().encode(prefix).length;
  assert.equal(span.startByte,expected);assert.equal(span.endByte,expected+new TextEncoder().encode(bText).length);assert.equal(span.sha256,sha(bText));assert.equal(r.adjudication.candidateSide,'alternate');assert.equal(r.claimPromotionAllowed,false);
 }
});
test('no global fetch is used even on malformed or missing capture',async()=>{
 const saved=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('offline test');};
 try{const f=await euFixture();assert.equal((await f.run()).adjudication.candidateSide,'alternate');const bundle={...f.bundle,captures:f.bundle.captures.slice(0,2)};const p={...f.provision,bundleSha256:sha(canonicalJson(bundle))};const r=await replayConflictVersions(f.dossier,f.review,bundle,{provisionReview:p});assert.equal(r.status,'review_required');assert.equal(r.adjudication.candidateSide,null);assert.equal(calls,0);}finally{globalThis.fetch=saved;}
});
