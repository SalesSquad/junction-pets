/** Offline-only replay of the existing point-in-time resolver. Captured bytes
 * and reviewer declarations are not publisher authentication or legal advice. */
import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/lib/council.ts';
import { classifyReviewedConflict } from './conflict-dossier.mjs';
import { validateProvisionReview, bindProvision, summarizeProvisionReview } from './conflict-provision.mjs';
import { lawOn, validLawDate, pointInTimeDate, pointInTimeUrl, cellarBaseCelex } from '../src/warrant/pointInTime.ts';
const sha = s => createHash('sha256').update(s).digest('hex');
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join(',') === keys;
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const MAX_BYTES = 2 * 1024 * 1024;
const fail = () => { throw Error('invalid public official-version replay bundle'); };
function validRef(ref) {
  return exact(ref,'celex,source') && ref.source === 'eurlex' && typeof ref.celex === 'string' && /^3\d{4}[A-Z]\d{4}$/.test(ref.celex) ||
    exact(ref,'path,source') && ref.source === 'ukleg' && typeof ref.path === 'string' && /^(?:ukpga|uksi|asp|ssi|nia|nisr|anaw|asc|wsi)\/\d{4}\/[1-9]\d{0,6}\/(?:section|regulation|article)\/[1-9]\d{0,5}[A-Z]?$/.test(ref.path);
}
function versionMatches(ref, url, date) {
  const v = pointInTimeDate(url);
  if (!v || !validLawDate(v.date)) return false;
  return ref.source === 'eurlex' ? url.startsWith('https://') && v.kind === 'from' && v.date <= date && cellarBaseCelex(url) === ref.celex :
    v.kind === 'exact' && v.date === date && url === pointInTimeUrl(ref,date);
}
function transport(captures) {
  if (!Array.isArray(captures) || captures.length < 1 || captures.length > 12) fail();
  const entries = new Map(), used = new Set(); let total = 0;
  const key = (url,accept) => canonicalJson([url,accept]);
  for (const c of captures) {
    if (!exact(c,'accept,body,bodySha256,status,url') || c.status !== 200 || typeof c.url !== 'string' || c.url.length > 4096 ||
        ![null,'application/xhtml+xml','application/sparql-results+json'].includes(c.accept) || typeof c.body !== 'string' || !c.body.length ||
        !hex(c.bodySha256) || Buffer.from(c.body,'utf8').toString('utf8') !== c.body || sha(c.body) !== c.bodySha256) fail();
    const n = Buffer.byteLength(c.body); total += n;
    if (n > MAX_BYTES || total > MAX_BYTES) fail();
    let u; try { u = new URL(c.url); } catch { fail(); }
    if (u.href !== c.url || u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) fail();
    if (c.accept === 'application/sparql-results+json') {
      if (u.origin !== 'https://publications.europa.eu' || u.pathname !== '/webapi/rdf/sparql' || [...u.searchParams.keys()].join(',') !== 'query') fail();
    } else if (c.accept === 'application/xhtml+xml') {
      if (u.origin !== 'https://publications.europa.eu' || !cellarBaseCelex(c.url) || u.search) fail();
    } else if (u.origin !== 'https://www.legislation.gov.uk' || u.search || !pointInTimeDate(c.url)) fail();
    const k=key(c.url,c.accept); if(entries.has(k)) fail(); entries.set(k,c);
  }
  // Deliberately never call fetch. Only exact request URL + Accept matches are replayed.
  const raw = async (url,init) => {
    const k=key(url,new Headers(init?.headers).get('accept')), c=entries.get(k);
    if(!c) throw Error('missing exact captured request');
    used.add(k); return new Response(c.body,{status:200});
  };
  return {raw,counts:()=>({provided:entries.size,used:used.size,unused:entries.size-used.size}),manifest:()=>[...entries.entries()].map(([k,c])=>({requestSha256:sha(k),bodySha256:c.bodySha256,bodyBytes:Buffer.byteLength(c.body),used:used.has(k)})).sort((a,b)=>a.requestSha256<b.requestSha256?-1:a.requestSha256>b.requestSha256?1:0)};
}
export async function replayConflictVersions(dossier, review, bundle, {provisionReview}={}) {
  // Reuse V2's exact dossier and reviewer binding; no alternate source admission.
  const classification=classifyReviewedConflict(dossier,review);
  if (!exact(bundle,'alternate,capturedOn,captures,dataScope,dossierSha256,eventDate,original,reviewSha256,schema') || bundle.schema!=='butler.official-version-replay/v1' || bundle.dataScope!=='public' ||
      bundle.dossierSha256!==classification.dossierSha256 || bundle.reviewSha256!==classification.reviewSha256 ||
      !validLawDate(bundle.eventDate)||!validLawDate(bundle.capturedOn)||bundle.eventDate>bundle.capturedOn||bundle.capturedOn>new Date().toISOString().slice(0,10)) fail();
  for (const side of ['original','alternate']) {
    const r=bundle[side];
    if (!exact(r,'excerptSha256,ref,snapshotDate')||!validRef(r.ref)||r.excerptSha256!==dossier[side].excerptSha256||!validLawDate(r.snapshotDate)||r.snapshotDate>bundle.capturedOn||!versionMatches(r.ref,dossier[side].url,r.snapshotDate)) fail();
  }
  const bundleSha256=sha(canonicalJson(bundle));
  const provisionReviewSha256=provisionReview===undefined?null:validateProvisionReview(provisionReview,bundle,classification,bundleSha256);
  const replay=transport(bundle.captures), rows={};
  const view=(v,s)=>({url:v.url,date:v.date,normalizedTextSha256:sha(v.text),excerptPresent:v.text.includes(s.excerpt),quotePresent:v.text.includes(s.quote)});
  for (const side of ['original','alternate']) {
    const r=bundle[side], s=dossier[side], declared=review[side];
    const row={status:'review_required',reason:'snapshot_unavailable',snapshot:null,event:null,
      reviewedIntervalAtEvent:declared.effectiveFrom===null?'unknown':declared.effectiveFrom<=bundle.eventDate&&bundle.eventDate<=declared.effectiveThrough?'inside_declared_interval':'outside_declared_interval'};
    rows[side]=row;
    try {
      const snap=await lawOn(r.ref,r.snapshotDate,replay.raw);
      if(snap.url!==s.url||snap.date!==r.snapshotDate||!versionMatches(r.ref,snap.url,r.snapshotDate)){row.reason='snapshot_version_mismatch';continue;}
      row.snapshot=view(snap,s);
      if(!row.snapshot.excerptPresent||!row.snapshot.quotePresent){row.reason='snapshot_excerpt_missing';continue;}
      if(provisionReview){
        row.reason='snapshot_provision_unresolved';
        const focus=await bindProvision(snap,r.ref,provisionReview[side].article,provisionReview[side].snapshot,s,replay.raw);
        row.provision={snapshot:focus,event:null};
        if(!focus.uniqueQuoteInsideExcerpt)continue;
      }
      row.reason='event_version_unavailable';
      const event=await lawOn(r.ref,bundle.eventDate,replay.raw);
      if(event.date!==bundle.eventDate||!versionMatches(r.ref,event.url,bundle.eventDate)){row.reason='event_version_unresolved';continue;}
      row.event={...view(event,s),sameSnapshotUrl:event.url===snap.url,sameNormalizedText:sha(event.text)===row.snapshot.normalizedTextSha256};
      if(provisionReview){
        row.reason='event_provision_unresolved';
        row.provision.event=await bindProvision(event,r.ref,provisionReview[side].article,provisionReview[side].event,s,replay.raw);
      }
      row.status='replayed';row.reason='captured_resolver_output_only';
    } catch { /* Missing/malformed response or existing resolver refusal: retain the held state. */ }
  }
  const complete=Object.values(rows).every(r=>r.status==='replayed');
  const sameRef=canonicalJson(bundle.original.ref)===canonicalJson(bundle.alternate.ref);
  const versionRelation=!complete?'unresolved':!sameRef?'different_document_references':rows.original.snapshot.url===rows.alternate.snapshot.url?'same_snapshot_url':'different_snapshot_urls_same_reference';
  const counts=replay.counts();
  const ready=complete&&counts.unused===0;
  const manifest=provisionReview?replay.manifest():null;
  return {schema:'butler.conflict-version-replay/v1',status:ready?'comparison_ready':'review_required',authority:'review-only',
    dossierSha256:classification.dossierSha256,reviewSha256:classification.reviewSha256,bundleSha256,eventDate:bundle.eventDate,capturedOn:bundle.capturedOn,
    classification:classification.classification,scopeRelation:classification.scopeRelation,versionRelation,original:rows.original,alternate:rows.alternate,captureCounts:counts,
    ...(provisionReview?{provisionReviewSha256,captureManifest:{entries:manifest,sha256:sha(canonicalJson(manifest)),authenticityVerified:false},adjudication:summarizeProvisionReview(rows,bundle,provisionReview,classification,ready)}:{}),
    captureAuthenticityVerified:false,captureCompletenessVerified:false,legalApplicabilityVerified:false,providerCalls:0,externalActionExecuted:false,humanReviewRequired:true,claimPromotionAllowed:false};
}
