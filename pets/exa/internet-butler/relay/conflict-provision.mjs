/** Review-only focus binding on the existing lawOn replay output.
 * Byte offsets refer to normalized UTF-8 resolver text, not raw HTTP bodies.
 * Neither declared article identity nor publisher authenticity is certified. */
import { createHash } from 'node:crypto';
import { canonicalJson } from '../src/lib/council.ts';
import { lawOn } from '../src/warrant/pointInTime.ts';
const sha = x => createHash('sha256').update(x).digest('hex');
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join(',') === keys;
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const fail = () => { throw Error('invalid reviewed provision binding'); };
const unique = (haystack, needle) => {
  const n=Buffer.from(needle,'utf8'), start=haystack.indexOf(n);
  if(start<0)return {status:'absent'};
  if(haystack.indexOf(n,start+1)>=0)return {status:'ambiguous'};
  return {status:'unique',startByte:start,endByte:start+n.length,sha256:sha(n)};
};
export function validateProvisionReview(p,bundle,classification,bundleSha256) {
  if(!exact(p,'alternate,bundleSha256,dataScope,dossierSha256,original,reviewSha256,schema')||p.schema!=='butler.provision-review/v1'||p.dataScope!=='public'||p.bundleSha256!==bundleSha256||p.dossierSha256!==classification.dossierSha256||p.reviewSha256!==classification.reviewSha256)fail();
  for(const key of ['original','alternate']){
    const r=p[key],ref=bundle[key].ref;
    if(!exact(r,'article,event,snapshot')||!(ref.source==='eurlex'?typeof r.article==='string'&&/^[1-9]\d{0,3}[a-z]?$/.test(r.article):r.article===null))fail();
    for(const f of [r.snapshot,r.event])if(!exact(f,'endByte,focusSha256,normalizedTextSha256,startByte')||!hex(f.focusSha256)||!hex(f.normalizedTextSha256)||!Number.isSafeInteger(f.startByte)||!Number.isSafeInteger(f.endByte)||f.startByte<0||f.endByte<=f.startByte||f.endByte>2*1024*1024)fail();
  }
  return sha(canonicalJson(p));
}
export async function bindProvision(v,ref,article,declared,source,raw) {
  const bytes=Buffer.from(v.text,'utf8');
  if(sha(bytes)!==declared.normalizedTextSha256||declared.endByte>bytes.length)fail();
  const focus=bytes.subarray(declared.startByte,declared.endByte);
  if(sha(focus)!==declared.focusSha256)fail();
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(focus);
  // Reuse existing article selector and require its exact, unique full-text span.
  // Selector agreement is not a legal assertion about an article's applicability.
  if(ref.source==='eurlex'){
    const selected=await lawOn({...ref,article},v.date,raw);
    if(selected.url!==v.url||selected.date!==v.date||selected.text!==text||!text.startsWith('Article '+article+' '))fail();
    const occurrence=unique(bytes,text);
    if(occurrence.status!=='unique'||occurrence.startByte!==declared.startByte||occurrence.endByte!==declared.endByte)fail();
  }else if(declared.startByte!==0||declared.endByte!==bytes.length)fail();
  const excerpt=unique(focus,source.excerpt),quote=unique(focus,source.quote);
  const absolute=r=>r.status==='unique'?{...r,startByte:r.startByte+declared.startByte,endByte:r.endByte+declared.startByte}:r;
  const bound=excerpt.status==='unique'&&quote.status==='unique'&&quote.startByte>=excerpt.startByte&&quote.endByte<=excerpt.endByte;
  return {status:'focus_bound',selector:ref.source==='eurlex'?'existing_article_selector':'uk_provision_endpoint',article,normalizedTextSha256:declared.normalizedTextSha256,focusSha256:declared.focusSha256,startByte:declared.startByte,endByte:declared.endByte,excerpt:absolute(excerpt),quote:absolute(quote),uniqueQuoteInsideExcerpt:bound};
}
export function summarizeProvisionReview(rows,bundle,p,classification,ready) {
  const a=rows.original,b=rows.alternate;
  const sameProvision=canonicalJson(bundle.original.ref)===canonicalJson(bundle.alternate.ref)&&p.original.article===p.alternate.article;
  let reason='focus_or_replay_unresolved',candidateSide=null;
  if(ready&&a.provision?.snapshot.uniqueQuoteInsideExcerpt&&b.provision?.snapshot.uniqueQuoteInsideExcerpt&&a.provision?.event&&b.provision?.event){
    const aa=a.provision.event,bb=b.provision.event;
    const ambiguous=[aa,bb].some(x=>x.excerpt.status==='ambiguous'||x.quote.status==='ambiguous');
    const consistentScope=sameProvision&&classification.scopeRelation==='same_reviewed_key';
    if(ambiguous)reason='ambiguous_event_occurrence';
    else if(!sameProvision&&classification.scopeRelation==='different_reviewed_keys')reason='scope_difference_candidate';
    else if(!consistentScope)reason='scope_or_provision_unresolved';
    else if(aa.normalizedTextSha256!==bb.normalizedTextSha256||aa.focusSha256!==bb.focusSha256||aa.startByte!==bb.startByte||aa.endByte!==bb.endByte)reason='event_focus_mismatch';
    else if(aa.uniqueQuoteInsideExcerpt&&bb.uniqueQuoteInsideExcerpt)reason='coexisting_event_excerpts';
    else if(classification.intervalRelation==='disjoint'){
      for(const [side,other] of [[a,b],[b,a]])if(side.provision.event.uniqueQuoteInsideExcerpt&&other.provision.event.excerpt.status==='absent'&&other.provision.event.quote.status==='absent'&&side.reviewedIntervalAtEvent==='inside_declared_interval'&&other.reviewedIntervalAtEvent==='outside_declared_interval'){
        reason='temporal_explanation_candidate';candidateSide=side===a?'original':'alternate';
      }
      if(!candidateSide)reason='declared_interval_or_event_text_unresolved';
    }else reason='overlap_or_time_unresolved';
  }
  return {schema:'butler.provision-adjudication/v1',status:'review_required',reason,candidateSide,sameDeclaredProvision:sameProvision,reviewerLabelsAuthenticated:false,publisherAuthenticated:false,legalApplicabilityVerified:false,claimPromotionAllowed:false,humanReviewRequired:true};
}
