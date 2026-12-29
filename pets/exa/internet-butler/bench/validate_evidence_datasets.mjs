#!/usr/bin/env node
/** Owner-local evidence candidate validation. No label inference, training,
 * publication, source acquisition, runtime dispatch or admission authority.
 * Heterogeneous producer schemas are explicit adapters, never guessed.
 */
import {createHash} from 'node:crypto';
import {readFileSync,openSync,fstatSync,closeSync,constants} from 'node:fs';
import {pathToFileURL} from 'node:url';

const MAX_BYTES=16*1024*1024, MAX_ROWS=12000, MAX_DATASETS=8;
const fail=code=>{throw new Error(code);};
const need=(ok,code)=>{if(!ok)fail(code);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=(v,max=4000)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const ident=v=>text(v,300)&&!/[\u0000-\u001f]/u.test(v);
const hex=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v);
const digest=v=>hex(v,64);
const revision=v=>hex(v,40)||hex(v,64);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const exact=(v,keys)=>plain(v)&&Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const required=(v,keys)=>plain(v)&&keys.every(k=>Object.hasOwn(v,k));
const arr=(v,min=0,max=MAX_ROWS)=>Array.isArray(v)&&v.length>=min&&v.length<=max;
const safePath=p=>ident(p)&&!p.startsWith('/')&&!p.includes('\\')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..');
const repoName=r=>typeof r==='string'&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r);
const labels=new Set(['supported','contradicted','unknown','conflict']);
const splitMap=new Map([['train','train_reserved'],['development','dev'],['train-reserved','train_reserved'],['train_reserved','train_reserved'],['train_candidate','train_reserved'],['historical_candidate','train_reserved'],['dev','dev'],['test','holdout'],['heldout','holdout'],['holdout','holdout'],['current_holdout','holdout'],['reference_only','reference']]);
const split=s=>{need(splitMap.has(s),'invalid_split');return splitMap.get(s);};
const count=(xs,key)=>Object.fromEntries([...xs.reduce((m,x)=>m.set(key(x),(m.get(key(x))??0)+1),new Map())].sort(([a],[b])=>a<b?-1:a>b?1:0));
function pin(repo,rev,path,blob,sourceSha256=null,kind='declared_source'){
 need(repoName(repo)&&revision(rev)&&safePath(path)&&hex(blob,40)&&
  (sourceSha256===null||digest(sourceSha256)),'invalid_source_pin');
 return {repo:repo.toLowerCase(),revision:rev,path,blob,sourceSha256,kind};
}
function absentPin(repo,rev,path,treeSha,kind='declared_pinned_absence'){
 need(repoName(repo)&&revision(rev)&&safePath(path)&&hex(treeSha,40),'invalid_absent_source_pin');
 return {repo:repo.toLowerCase(),revision:rev,path,blob:null,sourceSha256:null,treeSha,kind};
}
const scalar=v=>typeof v==='string'&&v.length<=16000||typeof v==='boolean'||Number.isSafeInteger(v);
const uniqueValues=values=>new Set(values.map(v=>JSON.stringify(v)));
function normalized({id,family,group,split:partition,question,label,labelKind,evidenceKind,questionOrigin='authored_fixture',pins,rights,repository}){
 need(ident(id)&&ident(family)&&ident(group)&&text(question,16000)&&text(label,120)&&
  ['source_derived','synthetic_fixture','operational_status','independent_gold','metadata_withheld','historical_human_reference'].includes(labelKind)&&
  text(evidenceKind,120)&&text(questionOrigin,120)&&arr(pins,1,32)&&text(rights,160)&&(repoName(repository)||repository==='public-archive:qasper-v0.3'),'invalid_case_metadata');
 // No current adapter can authenticate independently adjudicated gold. Future
 // support requires a separately verified review receipt and V4 admission.
 need(labelKind!=='independent_gold','independent_gold_unverified');
 return {id,family,group,rawSplit:partition,split:split(partition),label,labelKind,evidenceKind,questionOrigin,pins,rights,repository:repository.toLowerCase()};
}
function decode(bytes,expected){
 need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=MAX_BYTES&&digest(expected),'invalid_artifact');
 need(sha(bytes)===expected,'artifact_digest_mismatch');
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{fail('invalid_utf8');}
}
// JSON.parse alone accepts duplicate object keys. A small bounded scanner
// rejects them without interpreting any dataset fields or running expressions.
function parseStrict(raw){
 let i=0,nodes=0;
 const ws=()=>{while(i<raw.length&&/\s/u.test(raw[i]))i++;};
 function str(){
  need(raw[i]==='"','invalid_json');const start=i++;
  while(i<raw.length){
   const c=raw[i++];if(c==='\\'){i++;continue;}if(c==='"'){
    try{return JSON.parse(raw.slice(start,i));}catch{fail('invalid_json');}
   }
  }
  fail('invalid_json');
 }
 function visit(depth){
  need(++nodes<=500000&&depth<=64,'json_budget');ws();const c=raw[i];
  if(c==='{'){
   i++;ws();const keys=new Set();if(raw[i]==='}'){i++;return;}
   for(;;){ws();const k=str();need(!keys.has(k),'duplicate_json_key');keys.add(k);ws();need(raw[i++]===':','invalid_json');visit(depth+1);ws();const q=raw[i++];if(q==='}')return;need(q===',','invalid_json');}
  }
  if(c==='['){
   i++;ws();if(raw[i]===']'){i++;return;}
   for(;;){visit(depth+1);ws();const q=raw[i++];if(q===']')return;need(q===',','invalid_json');}
  }
  if(c==='"'){str();return;}
  const start=i;while(i<raw.length&&!/[\s,}\]]/u.test(raw[i]))i++;
  need(i>start,'invalid_json');
 }
 visit(0);ws();need(i===raw.length,'invalid_json');
 try{return JSON.parse(raw);}catch{fail('invalid_json');}
}
function jsonl(raw){
 const lines=raw.split('\n');if(lines.at(-1)==='')lines.pop();
 need(arr(lines,1)&&lines.every(l=>l.trim().length>0&&l.length<=MAX_BYTES),'invalid_jsonl');
 return lines.map(parseStrict);
}
function familiesBy(rows){
 const out=new Map();
 for(const r of rows){
  need(ident(r.id)&&!out.has(r.id),'duplicate_or_invalid_family');out.set(r.id,r);
 }
 return out;
}
function groupCheck(rows,key,expected,code){
 const groups=new Map();
 for(const r of rows){const k=key(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const values of groups.values())need(expected(values),code);
}
function business(raw){
 const rows=jsonl(raw);
 for(const r of rows){
  need(exact(r,'schema,id,sourceFamily,pairGroup,split,claim,label,labelKind,evidenceKind,source,rights,trainingEligible,reason')&&
   r.schema==='butler.portfolio-evidence-business/v1'&&r.split==='heldout'&&labels.has(r.label)&&r.label!=='conflict'&&
   r.labelKind==='source-derived'&&['synthetic_fixture_receipt','synthetic_contract_question'].includes(r.evidenceKind)&&
   exact(r.source,'repo,ref,path,blob')&&exact(r.rights,'scope,redistribution')&&r.rights.scope==='owner-private-derived-metadata'&&r.rights.redistribution===false&&
   r.trainingEligible===false&&text(r.reason,16000),'business_schema');
 }
 groupCheck(rows,r=>r.pairGroup,rs=>rs.length===3&&new Set(rs.map(r=>r.label)).size===3&&rs.every(r=>r.sourceFamily===rs[0].sourceFamily&&r.split===rs[0].split&&r.source.repo===rs[0].source.repo&&r.source.ref===rs[0].source.ref&&r.source.path===rs[0].source.path&&r.source.blob===rs[0].source.blob),'business_triplet');
 return rows.map(r=>normalized({id:r.id,family:r.sourceFamily,group:r.pairGroup,split:r.split,question:r.claim,label:r.label,labelKind:'source_derived',
  evidenceKind:r.evidenceKind,pins:[pin(r.source.repo,r.source.ref,r.source.path,r.source.blob)],rights:r.rights.scope,repository:r.source.repo}));
}
function creative(raw){
 const d=parseStrict(raw);
 need(exact(d,'schema,scope,families,rows')&&d.schema==='butler.evidence-shift-creative/v1'&&text(d.scope,1000)&&arr(d.families,1,100)&&arr(d.rows,1),'creative_schema');
 const families=familiesBy(d.families),rows=d.rows;
 for(const f of families.values()){
  need(exact(f,'id,split,repo,ref,path,blob,sha256')&&['dev','holdout'].includes(f.split)&&digest(f.sha256),'creative_family');
  pin(f.repo,f.ref,f.path,f.blob,f.sha256);
 }
 for(const r of rows){
  const f=families.get(r.sourceFamily);
  need(exact(r,'id,sourceFamily,groupId,split,origin,labelKind,rights,trainingEligible,publicationEligible,source,field,type,mutation,before,after,expected,sourceBaselineValue')&&f&&
   r.split===f.split&&r.groupId===r.sourceFamily+'-'+r.field&&r.origin==='synthetic-derived-from-pinned-owner-evidence'&&r.labelKind==='deterministic-synthetic-oracle-not-gold'&&
   r.rights==='owner-private-source-reference-only'&&r.trainingEligible===false&&r.publicationEligible===false&&
   exact(r.source,'repo,ref,path,blob,sha256,selector')&&['repo','ref','path','blob','sha256'].every(k=>r.source[k]===f[k])&&ident(r.source.selector)&&ident(r.field)&&
   ['integer','boolean'].includes(r.type)&&ident(r.mutation)&&arr(r.before,0,32)&&arr(r.after,0,32)&&
   ['same','changed','missing','conflict'].includes(r.expected),'creative_row');
  const validValue=r.type==='integer'?Number.isSafeInteger:v=>typeof v==='boolean';
  need(validValue(r.sourceBaselineValue)&&[...r.before,...r.after].every(validValue),'creative_value_type');
  const before=uniqueValues(r.before),after=uniqueValues(r.after);
  const expected=(before.size>1||after.size>1)?'conflict':(!before.size||!after.size)?'missing':
   [...before][0]===[...after][0]?'same':'changed';
  need(r.expected===expected,'creative_oracle_mismatch');
 }
 const mutations=['same','same_duplicate','changed','missing_before','missing_after','conflict_before','conflict_after'];
 groupCheck(rows,r=>r.groupId,rs=>rs.length===7&&mutations.every(m=>rs.filter(r=>r.mutation===m).length===1)&&
  rs.every(r=>r.sourceBaselineValue===rs[0].sourceBaselineValue&&r.source.selector===rs[0].source.selector&&r.type===rs[0].type),'creative_mutation_group');
 need([...families.keys()].every(id=>rows.some(r=>r.sourceFamily===id)),'creative_unused_family');
 return rows.map(r=>normalized({id:r.id,family:r.sourceFamily,group:r.groupId,split:r.split,question:r.field,label:r.expected,labelKind:'synthetic_fixture',
  evidenceKind:r.origin,pins:[pin(r.source.repo,r.source.ref,r.source.path,r.source.blob,r.source.sha256)],rights:r.rights,repository:r.source.repo}));
}
function twins(raw){
 const d=parseStrict(raw);
 need(exact(d,'schema,sourceRepository,sourceRevision,rights,labelProvenance,families,rows')&&
  d.schema==='butler.multilingual-evidence-twins/v1'&&repoName(d.sourceRepository)&&revision(d.sourceRevision)&&
  arr(d.families,1,100)&&arr(d.rows,1)&&exact(d.rights,'scope,redistributionEligible,trainingEligible')&&
  d.rights.scope==='owner_private_internal_evaluation_only'&&d.rights.redistributionEligible===false&&d.rights.trainingEligible===false&&
  exact(d.labelProvenance,'questions,answer,missing,independentHumanLabels')&&d.labelProvenance.questions==='agent_authored_EN_and_FI_translation_pairs'&&
  d.labelProvenance.answer==='exact_source_literal_utf8_span'&&d.labelProvenance.missing==='matched_synthetic_evidence_withdrawal'&&d.labelProvenance.independentHumanLabels===false,'twins_schema');
 const families=familiesBy(d.families),rows=d.rows;
 for(const f of families.values())need(exact(f,'id,split,path,blobSha,sha256')&&['development','test'].includes(f.split)&&digest(f.sha256),'twins_family');
 for(const r of rows){
  const f=families.get(r.familyId);
  need(exact(r,'id,pairId,familyId,split,language,variant,question,candidates,answer')&&f&&r.split===f.split&&
   ['en','fi'].includes(r.language)&&['present','missing'].includes(r.variant)&&((r.variant==='missing')===(r.answer===null))&&text(r.question,16000)&&arr(r.candidates,1,128),'twins_row');
  const cs=new Map();
  for(const c of r.candidates){
   need(exact(c,'id,text,start,end,sha256')&&c.id===c.sha256&&!cs.has(c.id)&&text(c.text,100000)&&
    Number.isSafeInteger(c.start)&&Number.isSafeInteger(c.end)&&c.start>=0&&c.end>c.start&&
    Buffer.byteLength(c.text)===c.end-c.start&&digest(c.sha256)&&sha(Buffer.from(c.text))===c.sha256,'twins_candidate_span');
   cs.set(c.id,c);
  }
  if(r.answer!==null){
   const a=r.answer,c=cs.get(a?.candidateId);
   need(exact(a,'candidateId,text,start,end')&&c&&text(a.text,100000)&&Number.isSafeInteger(a.start)&&Number.isSafeInteger(a.end)&&
    a.start>=0&&a.end>a.start&&a.end<=Buffer.byteLength(c.text)&&Buffer.from(c.text).subarray(a.start,a.end).equals(Buffer.from(a.text)),'twins_answer_span');
  }
 }
 groupCheck(rows,r=>r.pairId,rs=>{
  if(rs.length!==4||new Set(rs.map(r=>r.language+'\u0000'+r.variant)).size!==4||rs.some(r=>r.familyId!==rs[0].familyId||r.split!==rs[0].split))return false;
  const present=rs.filter(r=>r.variant==='present'),missing=rs.filter(r=>r.variant==='missing');
  return present.length===2&&missing.length===2&&present[0].answer.candidateId===present[1].answer.candidateId&&present[0].answer.text===present[1].answer.text&&
   missing.every(r=>!r.candidates.some(c=>c.id===present[0].answer.candidateId));
 },'twins_pair_group');
 need([...families.keys()].every(id=>rows.some(r=>r.familyId===id)),'twins_unused_family');
 return rows.map(r=>{const f=families.get(r.familyId);return normalized({id:r.id,family:r.familyId,group:r.pairId,split:r.split,question:r.question,
  label:r.answer===null?'unknown':'supported',labelKind:r.answer===null?'synthetic_fixture':'source_derived',evidenceKind:r.answer===null?'withheld_fixture':'literal_candidate_span',
  questionOrigin:'generated_multilingual_question',pins:[pin(d.sourceRepository,d.sourceRevision,f.path,f.blobSha,f.sha256)],rights:d.rights.scope,repository:d.sourceRepository});});
}
function evidenceShift(raw){
 const d=parseStrict(raw);
 need(exact(d,'schema,rights,labeling,trainingAdmitted,productionEligible,splits,families,pairs,skippedSelectors')&&d.schema==='butler.evidence-shift/v1'&&
  d.rights==='owner-private-source-research-only'&&d.trainingAdmitted===false&&d.productionEligible===false&&d.labeling==='closed-world deterministic typed scalar comparison; not human annotation'&&
  exact(d.splits,'train,dev,test')&&arr(d.families,1,100)&&arr(d.pairs,1,MAX_ROWS)&&Array.isArray(d.skippedSelectors),'shift_schema');
 const families=familiesBy(d.families),sources=new Map();
 for(const [id,f] of families){
  need(exact(f,'id,repository,split,revisions,rights,sources')&&repoName(f.repository)&&['train','dev','test'].includes(f.split)&&
   exact(f.revisions,'current,prior')&&revision(f.revisions.current)&&revision(f.revisions.prior)&&f.revisions.current!==f.revisions.prior&&
   f.rights===d.rights&&arr(f.sources,1,32),'shift_family');
  const src=new Map();
  for(const source of f.sources){
   need(exact(source,'id,revision,path,treeSha,exists,blobSha,sha256,format')&&safePath(source.path)&&hex(source.treeSha,40)&&
    ['json','toml'].includes(source.format)&&typeof source.exists==='boolean'&&!src.has(source.id),'shift_source');
   const prefix=source.revision===f.revisions.current?'current':source.revision===f.revisions.prior?'prior':null;
   need(prefix&&source.id===prefix+':'+source.path,'shift_source_id');
   const p=source.exists?pin(f.repository,source.revision,source.path,source.blobSha,source.sha256):
    absentPin(f.repository,source.revision,source.path,source.treeSha);
   need(source.exists?digest(source.sha256):source.blobSha===null&&source.sha256===null,'shift_source_presence');
   src.set(source.id,{source,pin:p});
  }
  sources.set(id,src);
 }
 const splitIds=[];
 for(const [part,ids] of Object.entries(d.splits)){
  need(arr(ids,1,100)&&new Set(ids).size===ids.length&&ids.every(id=>families.get(id)?.split===part),'shift_split_declaration');splitIds.push(...ids);
 }
 need(splitIds.length===families.size&&new Set(splitIds).size===families.size,'shift_split_coverage');
 const rows=[],seenPairs=new Set(),usedFamilies=new Set();
 for(const pair of d.pairs){
  const f=families.get(pair.familyId),src=sources.get(pair.familyId);
  need(exact(pair,'id,familyId,selector,path,question,assertedValue,cases')&&ident(pair.id)&&!seenPairs.has(pair.id)&&f&&
   ident(pair.selector)&&safePath(pair.path)&&text(pair.question,16000)&&scalar(pair.assertedValue)&&arr(pair.cases,5,5),'shift_pair');
  seenPairs.add(pair.id);usedFamilies.add(pair.familyId);
  const variants=['current','prior','withdrawal','changed','conflict'];
  need(variants.every(v=>pair.cases.filter(c=>c.variant===v).length===1),'shift_variant_group');
  for(const c of pair.cases){
   const natural=['current','prior'].includes(c.variant),expectedSource=(c.variant==='prior'?'prior':'current')+':'+pair.path;
   need(exact(c,'id,variant,sourceRefs,evidence,label,provenance')&&arr(c.sourceRefs,1,1)&&c.sourceRefs[0]===expectedSource&&src.has(expectedSource)&&
    arr(c.evidence,0,2)&&['supported','refuted','unknown','conflict'].includes(c.label)&&
    c.provenance===(natural?'source-derived':'synthetic-counterfactual'),'shift_case');
   const source=src.get(expectedSource);
   for(const e of c.evidence){
    need(exact(e,'sourceId,selector,value,origin')&&e.sourceId===expectedSource&&e.selector===pair.selector&&scalar(e.value)&&
     ['source-derived','synthetic-counterfactual'].includes(e.origin)&&(!natural||e.origin==='source-derived')&&
     (e.origin!=='source-derived'||source.source.exists),'shift_evidence');
   }
   const vs=uniqueValues(c.evidence.map(e=>e.value));
   const label=vs.size===0?'unknown':vs.size>1?'conflict':[...vs][0]===JSON.stringify(pair.assertedValue)?'supported':'refuted';
   need(c.label===label,'shift_oracle_mismatch');
   rows.push(normalized({id:c.id,family:f.id,group:pair.id,split:f.split,question:pair.question,label:c.label,
    labelKind:natural?'source_derived':'synthetic_fixture',evidenceKind:c.provenance,pins:[source.pin],rights:f.rights,repository:f.repository}));
  }
 }
 need(usedFamilies.size===families.size,'shift_unused_family');return rows;
}
// Atlas rows are metadata-only source assertions. The manifest is a separate
// owner-supplied artifact; its exact digest and row artifact binding are checked.
function atlas(raw,manifest,artifactDigest,observationRaw,observationDigest,artifactBytes,observationBytes){
 const d=parseStrict(manifest),observations=parseStrict(observationRaw);
 need(exact(d,'schema,dataset_id,scope,observed_at,source_family_split,artifact,source_observations,counts,rights,training_eligible,publication_eligible,semantic_gold,runtime_test_pass_gold')&&
  d.schema==='knowledge-os.portfolio-evidence-atlas/v1'&&ident(d.dataset_id)&&text(d.scope,1000)&&text(d.observed_at,100)&&
  d.training_eligible===false&&d.publication_eligible===false&&d.semantic_gold===false&&d.runtime_test_pass_gold===false&&
  exact(d.artifact,'format,path,sha256,bytes,rows')&&d.artifact.sha256===artifactDigest&&d.artifact.format==='jsonl'&&d.artifact.path==='rows.jsonl'&&d.artifact.bytes===artifactBytes&&
  exact(d.source_observations,'path,sha256,bytes,occurrences,unique_references,provider_blob_readbacks')&&d.source_observations.path==='source-observations.json'&&
  d.source_observations.sha256===observationDigest&&d.source_observations.bytes===observationBytes&&
  exact(d.rights,'state,training_eligible,publication_eligible,raw_source_body_retained')&&d.rights.state==='owner_source_metadata_only_unreviewed_training'&&
  d.rights.training_eligible===false&&d.rights.publication_eligible===false&&d.rights.raw_source_body_retained===false,'atlas_manifest');
 need(exact(observations,'schema,scope,registry_revision,registry_mapping_note,observations,independent_provider_blob_readbacks')&&
  observations.schema==='knowledge-os.portfolio-evidence-atlas-source-observations/v1'&&revision(observations.registry_revision)&&
  arr(observations.observations,1,100)&&arr(observations.independent_provider_blob_readbacks,1,MAX_ROWS),'atlas_observation_schema');
 const byFamily=new Map(),observedPins=new Map();
 const key=(repo,rev,path)=>repo.toLowerCase()+'@'+rev+':'+path;
 let occurrences=0,changed=0;
 for(const o of observations.observations){
  need(exact(o,'family,repo,current,commit_time,current_tree,prior,prior_tree,prior_commit_time,observed_at,files,prior_doc,absent_control')&&
   ident(o.family)&&!byFamily.has(o.family)&&repoName(o.repo)&&revision(o.current)&&revision(o.prior)&&hex(o.current_tree,40)&&hex(o.prior_tree,40)&&
   safePath(o.absent_control)&&arr(o.files,1,32)&&exact(o.prior_doc,'path,blob,sha256,bytes'),'atlas_observation_family');
  byFamily.set(o.family,o);
  function add(f,rev,tree){
   const p=pin(o.repo,rev,f.path,f.blob,f.sha256,'declared_git_readback');
   need(digest(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0,'atlas_observation_file');
   const k=key(o.repo,rev,f.path),frozen={...p,bytes:f.bytes,tree,observedAt:o.observed_at};
   if(observedPins.has(k))need(canonical(observedPins.get(k))===canonical(frozen),'atlas_observation_conflict');
   else observedPins.set(k,frozen);
   occurrences++;
  }
  for(const f of o.files){
   need(exact(f,'role,path,blob,sha256,bytes')&&['product_document','architecture_document','test_source'].includes(f.role),'atlas_observation_role');
   add(f,o.current,o.current_tree);
  }
  add(o.prior_doc,o.prior,o.prior_tree);
  const current=o.files.find(f=>f.role==='product_document');
  need(current,'atlas_product_observation');if(current.blob!==o.prior_doc.blob)changed++;
 }
 const readbacks=new Set();
 for(const r of observations.independent_provider_blob_readbacks){
  need(exact(r,'family,role,repo,ref,path,expected,observed,match')&&repoName(r.repo)&&revision(r.ref)&&safePath(r.path)&&hex(r.expected,40)&&
   r.expected===r.observed&&r.match===true,'atlas_readback');
  const k=key(r.repo,r.ref,r.path);need(!readbacks.has(k)&&observedPins.get(k)?.blob===r.observed,'atlas_readback_binding');readbacks.add(k);
 }
 need(occurrences===d.source_observations.occurrences&&observedPins.size===d.source_observations.unique_references&&
  readbacks.size===observedPins.size&&readbacks.size===d.source_observations.provider_blob_readbacks,'atlas_observation_counts');
 const groups=d.source_family_split;
 need(exact(groups,'frozen_before_readback,chronology_basis,historical_candidate,current_holdout,reference_only,partition_freeze')&&
  groups.frozen_before_readback===false&&arr(groups.historical_candidate,1,100)&&arr(groups.current_holdout,1,100)&&
  new Set([...groups.historical_candidate,...groups.current_holdout]).size===groups.historical_candidate.length+groups.current_holdout.length&&
  [...groups.historical_candidate,...groups.current_holdout].every(id=>byFamily.has(id)),'atlas_family_split');
 const rows=jsonl(raw);need(rows.length===d.artifact.rows,'atlas_row_count');
 const tuples=new Set(),usedHistorical=new Set(),usedHoldout=new Set();
 const result=rows.map(r=>{
  const family=byFamily.get(r.project_family);
  need(exact(r,'id,project_family,repository,partition,chronology,source_committed_at,source_observation_date,role,claim,oracle,label,label_origin,provenance,rights,training_eligible')&&family&&
   r.repository===family.repo&&['historical_candidate','current_holdout','reference_only'].includes(r.partition)&&['historical_pin','current_observed'].includes(r.chronology)&&
   ['product_document','architecture_document','test_source'].includes(r.role)&&
   exact(r.claim,'revision,path,expected_blob')&&revision(r.claim.revision)&&safePath(r.claim.path)&&
   exact(r.oracle,'status,actual_blob,source_sha256,bytes,tree_sha,verified_at')&&
   ['exact_match','different_blob','absent_at_pinned_tree','unknown_not_observed'].includes(r.oracle.status)&&r.label===r.oracle.status&&
   ['independent_git_byte_readback','counterfactual_reference_checked','metadata_withheld'].includes(r.label_origin)&&
   exact(r.rights,'state,training_eligible,publication_eligible')&&r.rights.state===d.rights.state&&
   r.rights.training_eligible===false&&r.rights.publication_eligible===false&&r.training_eligible===false,'atlas_row');
  const historic=r.chronology==='historical_pin';
  need(r.claim.revision===(historic?family.prior:family.current)&&r.source_committed_at===(historic?family.prior_commit_time:family.commit_time),'atlas_chronology');
  if(r.partition==='historical_candidate'){need(historic&&groups.historical_candidate.includes(r.project_family),'atlas_partition');usedHistorical.add(r.project_family);}
  if(r.partition==='current_holdout'){need(!historic&&groups.current_holdout.includes(r.project_family),'atlas_partition');usedHoldout.add(r.project_family);}
  const tuple=key(r.repository,r.claim.revision,r.claim.path)+':'+String(r.claim.expected_blob);
  need(!tuples.has(tuple),'atlas_duplicate_claim_tuple');tuples.add(tuple);
  const o=r.oracle,observed=observedPins.get(key(r.repository,r.claim.revision,r.claim.path));
  const provenance=r.provenance,donor=provenance?.counterfactual_expected_blob_from;
  need(exact(provenance,donor?'method,source_bytes_verified,source_body_retained,counterfactual_expected_blob_from':'method,source_bytes_verified,source_body_retained')&&
   provenance.source_body_retained===false,'atlas_provenance');
  let p;
  if(['exact_match','different_blob'].includes(o.status)){
   need(hex(r.claim.expected_blob,40)&&observed&&o.actual_blob===observed.blob&&o.source_sha256===observed.sourceSha256&&o.bytes===observed.bytes&&
    o.tree_sha===observed.tree&&o.verified_at===observed.observedAt&&((o.status==='exact_match')===(o.actual_blob===r.claim.expected_blob))&&r.label_origin!=='metadata_withheld'&&
    provenance.method==='exact_git_blob_sha1_and_sha256_with_provider_blob_readback'&&provenance.source_bytes_verified===true,'atlas_observed_pin');
   p=pin(r.repository,r.claim.revision,r.claim.path,o.actual_blob,o.source_sha256,'declared_git_readback');
  }else if(o.status==='absent_at_pinned_tree'){
   need(hex(r.claim.expected_blob,40)&&o.actual_blob===null&&o.source_sha256===null&&o.bytes===null&&o.tree_sha===family.current_tree&&
    o.verified_at===family.observed_at&&r.claim.path===family.absent_control&&r.label_origin==='counterfactual_reference_checked'&&
    provenance.method==='exact_git_tree_absence'&&provenance.source_bytes_verified===false,'atlas_absent_pin');
   p=absentPin(r.repository,r.claim.revision,r.claim.path,o.tree_sha);
  }else{
   need(r.claim.expected_blob===null&&o.actual_blob===null&&o.source_sha256===null&&o.bytes===null&&o.tree_sha===null&&o.verified_at===null&&
    r.label_origin==='metadata_withheld'&&r.partition==='reference_only'&&provenance.method==='withheld_reference_not_source_truth'&&provenance.source_bytes_verified===false,'atlas_unknown_pin');
   p={repo:r.repository.toLowerCase(),revision:r.claim.revision,path:r.claim.path,blob:null,sourceSha256:null,treeSha:null,kind:'withheld_reference'};
  }
  const pins=[p];
  if(donor){
   need(r.label_origin==='counterfactual_reference_checked'&&exact(donor,'repository,revision,path,blob')&&donor.blob===r.claim.expected_blob&&
    observedPins.get(key(donor.repository,donor.revision,donor.path))?.blob===donor.blob,'atlas_donor_binding');
   pins.push(pin(donor.repository,donor.revision,donor.path,donor.blob,null,'counterfactual_donor_reference'));
  }
  return normalized({id:r.id,family:r.project_family,group:r.project_family+'/'+r.claim.path,split:r.partition,
   question:r.claim.path,label:r.label,labelKind:r.label_origin==='metadata_withheld'?'metadata_withheld':
    r.label_origin==='counterfactual_reference_checked'?'synthetic_fixture':'source_derived',
   evidenceKind:r.label_origin,pins,rights:r.rights.state,repository:r.repository});
 });
 need(usedHistorical.size===groups.historical_candidate.length&&usedHoldout.size===groups.current_holdout.length,'atlas_partition_coverage');
 const actual={partitions:count(rows,r=>r.partition),labels:count(rows,r=>r.label),label_origin:count(rows,r=>r.label_origin),roles:count(rows,r=>r.role),historical_current_product_blob_changes:changed};
 need(canonical(actual)===canonical(d.counts),'atlas_count_mismatch');return result;
}
// Python canonical JSON compatibility for the ASCII/integer QASPER pointer
// manifest: its own unsigned-body pin is separate from the raw file pin.
function canonical(v){
 if(v===null||typeof v!=='object')return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
function qasperReference(raw){
 const d=parseStrict(raw);
 need(exact(d,'schema,archiveSha256,scope,sourceRights,trainingEligible,independentBlindModelHoldout,rawTextRetained,rows,counts,manifestSha256')&&
  d.schema==='butler.evidence-shift-qasper-reference/v1'&&d.scope==='previously-exposed-reference-only'&&
  d.sourceRights==='dataset-declared-CC-BY-4.0-underlying-paper-terms-not-cleared'&&d.trainingEligible===false&&
  d.independentBlindModelHoldout===false&&d.rawTextRetained===false&&digest(d.manifestSha256)&&
  exact(d.archiveSha256,'qasper-train-dev-v0.3.tgz,qasper-test-and-evaluator-v0.3.tgz')&&d.archiveSha256['qasper-train-dev-v0.3.tgz']==='a28fdf966db827bcee3d873107d6b6669864fb7ca8fbf73a192f5e39191bdb5a'&&
  d.archiveSha256['qasper-test-and-evaluator-v0.3.tgz']==='72a52a41193e2838b8074f80ac074b94f956b84886c36a61c58a7df4171bdd72'&&arr(d.rows,1,MAX_ROWS)&&plain(d.counts),'qasper_schema');
 const {manifestSha256,...unsigned}=d;
 need(sha(Buffer.from(canonical(unsigned)))===manifestSha256,'qasper_manifest_digest_mismatch');
 const rows=d.rows.map(r=>{
  need(exact(r,'caseId,paperId,split,questionSha256,candidateParagraphSetSha256,annotatedParagraphSha256,label,labelKind,trainingEligible')&&
   ident(r.caseId)&&ident(r.paperId)&&['dev','test'].includes(r.split)&&digest(r.questionSha256)&&digest(r.candidateParagraphSetSha256)&&
   arr(r.annotatedParagraphSha256,0,200)&&r.annotatedParagraphSha256.every(digest)&&new Set(r.annotatedParagraphSha256).size===r.annotatedParagraphSha256.length&&
   ['answerable','unanswerable'].includes(r.label)&&r.labelKind==='publisher-human-annotation-agreement'&&r.trainingEligible===false&&
   ((r.label==='answerable')===(r.annotatedParagraphSha256.length>0)),'qasper_row');
  const archive=r.split==='dev'?'qasper-train-dev-v0.3.tgz':'qasper-test-and-evaluator-v0.3.tgz';
  return normalized({id:r.caseId,family:r.paperId,group:r.paperId+'/'+r.questionSha256,split:r.split,question:r.questionSha256,label:r.label,
   labelKind:'historical_human_reference',evidenceKind:'previously_exposed_publisher_annotation_agreement',questionOrigin:'publisher_historical_question_reference',
   pins:[{kind:'public_archive_reference',archiveSha256:d.archiveSha256[archive],paperId:r.paperId}],rights:d.sourceRights,repository:'public-archive:qasper-v0.3'});
 });
 const bySplit=count(d.rows,r=>r.split),byLabel=count(d.rows,r=>r.label);
 const actual={rows:d.rows.length,dev:bySplit.dev??0,test:bySplit.test??0,answerable:byLabel.answerable??0,unanswerable:byLabel.unanswerable??0,paperFamilies:new Set(d.rows.map(r=>r.paperId)).size};
 need(exact(d.counts,'rows,dev,test,answerable,unanswerable,paperFamilies')&&Object.entries(actual).every(([k,v])=>d.counts[k]===v),'qasper_count_mismatch');
 return rows;
}
const adapters=new Map([
 ['butler.portfolio-evidence-business/v1',business],
 ['butler.evidence-shift-creative/v1',creative],
 ['butler.multilingual-evidence-twins/v1',twins],
 ['butler.evidence-shift/v1',evidenceShift],
 ['knowledge-os.portfolio-evidence-atlas/v1',atlas],
 ['butler.evidence-shift-qasper-reference/v1',qasperReference],
]);
const put=(map,key,value,code)=>{if(map.has(key))need(map.get(key)===value,code);else map.set(key,value);};
const participatory=r=>r.split!=='reference';
function pinIdentities(p){
 if(p.kind==='public_archive_reference')return ['public-archive:'+p.archiveSha256+':paper:'+p.paperId];
 const base=p.repo+'@'+p.revision+':'+p.path;
 if(p.blob===null)return [base+':tree:'+p.treeSha];
 const keys=[base+':'+p.blob,'git-blob:'+p.blob];
 if(p.sourceSha256)keys.push('source-sha256:'+p.sourceSha256);
 return keys;
}
function recordOwn(map,key,dataset,r){
 if(!map.has(key))map.set(key,{splits:new Set(),datasets:new Set()});
 const value=map.get(key);value.splits.add(r.split);value.datasets.add(dataset);
}
export function validateEvidenceDatasets(entries){
 need(arr(entries,1,MAX_DATASETS),'invalid_dataset_count');
 const artifactDigests=new Set(),schemas=new Set(),reports=[],globalRepo=new Map(),globalPins=new Map();
 let total=0;
 for(const entry of entries){
  need(plain(entry)&&typeof entry.schema==='string'&&adapters.has(entry.schema)&&!schemas.has(entry.schema),'unsupported_or_duplicate_schema');
  const wantsManifest=entry.schema==='knowledge-os.portfolio-evidence-atlas/v1';
  need(exact(entry,wantsManifest?'schema,bytes,expectedSha256,manifestBytes,expectedManifestSha256,sourceObservationBytes,expectedSourceObservationSha256':'schema,bytes,expectedSha256'),'invalid_descriptor');
  const raw=decode(entry.bytes,entry.expectedSha256);
  need(!artifactDigests.has(entry.expectedSha256),'duplicate_artifact');artifactDigests.add(entry.expectedSha256);schemas.add(entry.schema);
  const manifest=wantsManifest?decode(entry.manifestBytes,entry.expectedManifestSha256):null;
  const observationRaw=wantsManifest?decode(entry.sourceObservationBytes,entry.expectedSourceObservationSha256):null;
  const rows=adapters.get(entry.schema)(raw,manifest,entry.expectedSha256,observationRaw,entry.expectedSourceObservationSha256,entry.bytes.length,entry.sourceObservationBytes?.length);
  need(arr(rows,1,MAX_ROWS),'invalid_case_count');total+=rows.length;need(total<=MAX_ROWS,'total_case_budget');
  const ids=new Set(),families=new Map(),groups=new Map(),familyRepos=new Map(),groupIdentities=new Map(),pinOwners=new Map(),repos=new Map(),pins=new Set(),distinctPins=new Set();
  for(const r of rows){
   need(!ids.has(r.id),'duplicate_case_id');ids.add(r.id);
   put(familyRepos,r.family,r.repository,'family_repository_mismatch');
   // Reference-only metadata never contributes a train/dev/holdout group.
   if(!participatory(r))continue;
   const familyKey=r.repository+':'+r.family,groupKey=r.repository+':'+r.group;
   put(families,familyKey,r.split,'family_split_overlap');
   put(groups,groupKey,r.split+'\u0000'+familyKey,'group_split_overlap');
   put(groupIdentities,r.group,r.split+'\u0000'+familyKey,'group_split_overlap');
   recordOwn(repos,r.repository,entry.schema,r);recordOwn(globalRepo,r.repository,entry.schema,r);
   for(const p of r.pins){
    distinctPins.add(canonical(p));
    if(p.repo&&p.repo!==r.repository){recordOwn(repos,p.repo,entry.schema,r);recordOwn(globalRepo,p.repo,entry.schema,r);}
    for(const key of pinIdentities(p)){
    put(pinOwners,key,r.split,'source_pin_split_overlap');recordOwn(globalPins,key,entry.schema,r);pins.add(key);
    }
   }
  }
  const repoOverlap=[...repos].filter(([,v])=>v.splits.size>1).map(([k])=>k).sort();
  reports.push({schema:entry.schema,artifactSha256:entry.expectedSha256,...(wantsManifest?{manifestSha256:entry.expectedManifestSha256,sourceObservationSha256:entry.expectedSourceObservationSha256}:{}),
   cases:rows.length,sourceFamilies:new Set(rows.map(r=>r.repository+':'+r.family)).size,participatingFamilies:families.size,
   pairGroups:new Set(rows.map(r=>r.repository+':'+r.group)).size,distinctParticipatingPins:distinctPins.size,sourcePinIdentityKeys:pins.size,
   validatedLiteralAnswerSpans:rows.filter(r=>r.evidenceKind==='literal_candidate_span').length,
   rawSplits:count(rows,r=>r.rawSplit),normalizedSplits:count(rows,r=>r.split),labels:count(rows,r=>r.label),
   labelKinds:count(rows,r=>r.labelKind),evidenceKinds:count(rows,r=>r.evidenceKind),questionOrigins:count(rows,r=>r.questionOrigin),rights:count(rows,r=>r.rights),
   sourceFamilyDisjoint:true,projectDisjoint:repoOverlap.length===0,withinDatasetRepositoryOverlap:repoOverlap,
   independentGoldCount:0,trainingEligible:false,productionEligible:false});
 }
 const conflicts=[];
 for(const [repository,value] of globalRepo){
  if(value.splits.size>1&&value.datasets.size>1)conflicts.push({kind:'repository_cross_dataset_split',repository,splits:[...value.splits].sort(),schemas:[...value.datasets].sort()});
 }
 for(const [identity,value] of globalPins){
  if(value.splits.size>1&&value.datasets.size>1)conflicts.push({kind:'source_lineage_cross_dataset_split',identity,splits:[...value.splits].sort(),schemas:[...value.datasets].sort()});
 }
 conflicts.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1);
 const globalProjectDisjoint=[...globalRepo.values()].every(v=>v.splits.size===1);
 return {schema:'butler.evidence-dataset-quality-report/v1',datasetCount:reports.length,totalCases:total,
  structuralValidation:'passed',datasetReports:reports,globalProjectDisjoint,
  globalReferenceStatus:conflicts.length?'held_cross_dataset_overlap':globalProjectDisjoint?'reference_only_no_training':'reference_only_project_overlap',
  crossDatasetConflicts:conflicts,trainingEligible:false,trainingAdmitted:false,productionEligible:false,activation:false,
  sourceAuthentication:false,independentGoldCount:0,mandatoryFurtherGate:'existing_gpu/portfolio_eval_admission.py (V4); no qualification inferred'};
}
function readPinned(path,expected){
 need(text(path,4096)&&digest(expected),'invalid_cli_path_or_pin');
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const before=fstatSync(fd,{bigint:true});
  need(before.isFile()&&before.size>0n&&before.size<=BigInt(MAX_BYTES),'invalid_artifact_file');
  const bytes=readFileSync(fd),after=fstatSync(fd,{bigint:true});
  need(BigInt(bytes.length)===before.size&&before.size===after.size&&before.mtimeNs===after.mtimeNs&&before.ctimeNs===after.ctimeNs,'artifact_changed_during_read');
  return bytes;
 }finally{closeSync(fd);}
}
function cli(){
 const args=process.argv.slice(2),entries=[];
 let at=0;
 const get=flag=>{
  const value=args[at++];
  need(typeof value==='string'&&value.startsWith('--'+flag+'=')&&value.length>flag.length+3,'invalid_cli_argument');
  return value.slice(flag.length+3);
 };
 while(at<args.length){
  const schema=get('schema'),file=get('file'),expectedSha256=get('sha256');
  const entry={schema,bytes:readPinned(file,expectedSha256),expectedSha256};
  if(schema==='knowledge-os.portfolio-evidence-atlas/v1'){
   const manifest=get('manifest'),expectedManifestSha256=get('manifest-sha256');
   entry.manifestBytes=readPinned(manifest,expectedManifestSha256);entry.expectedManifestSha256=expectedManifestSha256;
   const sourceObservation=get('source-observations'),expectedSourceObservationSha256=get('source-observations-sha256');
   entry.sourceObservationBytes=readPinned(sourceObservation,expectedSourceObservationSha256);entry.expectedSourceObservationSha256=expectedSourceObservationSha256;
  }
  entries.push(entry);need(entries.length<=MAX_DATASETS,'invalid_dataset_count');
 }
 const report=validateEvidenceDatasets(entries);process.stdout.write(JSON.stringify(report,null,2)+'\n');
 if(report.crossDatasetConflicts.length)process.exitCode=2;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{cli();}catch(error){process.stderr.write('Evidence dataset validation refused: '+(error instanceof Error&&/^[a-z0-9_]+$/.test(error.message)?error.message:'invalid_input')+'\n');process.exitCode=2;}
}
