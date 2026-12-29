import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateEvidenceDatasets as validate} from './validate_evidence_datasets.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex');
const h40=x=>createHash('sha1').update(x).digest('hex');
const h64=x=>sha(x);
const json=x=>Buffer.from(JSON.stringify(x));
const jsonl=x=>Buffer.from(x.map(r=>JSON.stringify(r)).join('\n')+'\n');
const desc=(schema,bytes)=>({schema,bytes,expectedSha256:sha(bytes)});
const source=(repo='Owner/business')=>({repo,ref:h40(repo+'rev'),path:'README.md',blob:h40(repo+'blob')});
const businessSchema='butler.portfolio-evidence-business/v1';
const creativeSchema='butler.evidence-shift-creative/v1';
const twinSchema='butler.multilingual-evidence-twins/v1';
const shiftSchema='butler.evidence-shift/v1';
const qasperSchema='butler.evidence-shift-qasper-reference/v1';
const atlasSchema='knowledge-os.portfolio-evidence-atlas/v1';
const business=(repo='Owner/business')=>['supported','contradicted','unknown'].map(label=>({
 schema:businessSchema,id:'business/'+label,sourceFamily:'business',pairGroup:'business/group',split:'heldout',
 claim:'Invented bounded public fixture case: '+label,label,labelKind:'source-derived',evidenceKind:'synthetic_fixture_receipt',
 source:source(repo),rights:{scope:'owner-private-derived-metadata',redistribution:false},trainingEligible:false,reason:'Synthetic fixture only.'
}));
function creative(repo='Owner/creative',split='dev',id='creative'){
 const f={id,split,...source(repo),sha256:h64(repo+'sha')};
 const cases=[['same',[2],[2],'same'],['same_duplicate',[2,2],[2],'same'],['changed',[2],[3],'changed'],
  ['missing_before',[],[2],'missing'],['missing_after',[2],[],'missing'],['conflict_before',[2,3],[2],'conflict'],['conflict_after',[2],[2,3],'conflict']];
 const rows=cases.map(([mutation,before,after,expected])=>({id:id+'/'+mutation,sourceFamily:id,groupId:id+'-field',split,
  origin:'synthetic-derived-from-pinned-owner-evidence',labelKind:'deterministic-synthetic-oracle-not-gold',rights:'owner-private-source-reference-only',
  trainingEligible:false,publicationEligible:false,source:{repo:f.repo,ref:f.ref,path:f.path,blob:f.blob,sha256:f.sha256,selector:'value:/field'},
  field:'field',type:'integer',mutation,before,after,expected,sourceBaselineValue:2}));
 return {schema:creativeSchema,scope:'offline synthetic reference only',families:[f],rows};
}
function twins(){
 const f={id:'doc',split:'development',path:'docs/test.md',blobSha:h40('doc'),sha256:h64('doc')};
 const candidate=(text,start)=>({id:sha(text),text,start,end:start+Buffer.byteLength(text),sha256:sha(text)});
 const target=candidate('Ää exact',10),other=candidate('unrelated fixture',80);
 const rows=['en','fi'].flatMap(language=>['present','missing'].map(variant=>({
  id:language+'/'+variant,pairId:'pair',familyId:'doc',split:'development',language,variant,question:language==='en'?'Invented question?':'Kuvitteellinen kysymys?',
  candidates:variant==='present'?[target,other]:[other],answer:variant==='present'?{candidateId:target.id,text:'ä',start:2,end:4}:null
 })));
 return {schema:twinSchema,sourceRepository:'Owner/twins',sourceRevision:h40('twinsrev'),rights:{scope:'owner_private_internal_evaluation_only',redistributionEligible:false,trainingEligible:false},
  labelProvenance:{questions:'agent_authored_EN_and_FI_translation_pairs',answer:'exact_source_literal_utf8_span',missing:'matched_synthetic_evidence_withdrawal',independentHumanLabels:false},families:[f],rows};
}
function shift(){
 const families=[],pairs=[],splits={train:[],dev:[],test:[]},rights='owner-private-source-research-only';
 for(const part of Object.keys(splits)){
  const id='family-'+part,repository='Owner/'+id,current=h40(id+'current'),prior=h40(id+'prior'),path='manifest.json';
  const mk=(prefix,rev,exists)=>({id:prefix+':'+path,revision:rev,path,treeSha:h40(rev+'tree'),exists,blobSha:exists?h40(rev+'blob'):null,sha256:exists?h64(rev+'sha'):null,format:'json'});
  families.push({id,repository,split:part,revisions:{current,prior},rights,sources:[mk('current',current,true),mk('prior',prior,false)]});splits[part].push(id);
  const e=(value,origin)=>({sourceId:'current:'+path,selector:'field',value,origin});
  const cases=[['current',[e(2,'source-derived')],'supported'],['prior',[],'unknown'],['withdrawal',[],'unknown'],
   ['changed',[e(3,'synthetic-counterfactual')],'refuted'],['conflict',[e(2,'source-derived'),e(3,'synthetic-counterfactual')],'conflict']].map(([variant,evidence,label])=>({
    id:id+'/'+variant,variant,sourceRefs:[(variant==='prior'?'prior':'current')+':'+path],evidence,label,
    provenance:['current','prior'].includes(variant)?'source-derived':'synthetic-counterfactual'
   }));
  pairs.push({id:id+'/pair',familyId:id,selector:'field',path,question:'Invented value equal to 2?',assertedValue:2,cases});
 }
 return {schema:shiftSchema,rights,labeling:'closed-world deterministic typed scalar comparison; not human annotation',trainingAdmitted:false,productionEligible:false,splits,families,pairs,skippedSelectors:[]};
}
function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
function qasper(){
 const rows=['dev','test'].map((split,i)=>({caseId:h64('case'+i),paperId:'paper'+i,split,questionSha256:h64('q'+i),candidateParagraphSetSha256:h64('set'+i),
  annotatedParagraphSha256:i?[]:[h64('para')],label:i?'unanswerable':'answerable',labelKind:'publisher-human-annotation-agreement',trainingEligible:false}));
 const body={schema:qasperSchema,archiveSha256:{'qasper-train-dev-v0.3.tgz':'a28fdf966db827bcee3d873107d6b6669864fb7ca8fbf73a192f5e39191bdb5a','qasper-test-and-evaluator-v0.3.tgz':'72a52a41193e2838b8074f80ac074b94f956b84886c36a61c58a7df4171bdd72'},
  scope:'previously-exposed-reference-only',sourceRights:'dataset-declared-CC-BY-4.0-underlying-paper-terms-not-cleared',trainingEligible:false,independentBlindModelHoldout:false,rawTextRetained:false,rows,
  counts:{rows:2,dev:1,test:1,answerable:1,unanswerable:1,paperFamilies:2}};
 return {...body,manifestSha256:sha(canonical(body))};
}
function repinQasper(d){const{manifestSha256,...body}=d;d.manifestSha256=sha(canonical(body));return d;}
function atlas(){
 const state='owner_source_metadata_only_unreviewed_training',rights={state,training_eligible:false,publication_eligible:false};
 const observations=[],readbacks=[],rows=[];const path='README.md',stamp='2026-12-08T12:00:00Z';
 for(const [family,partition] of [['old','historical_candidate'],['new','current_holdout']]){
  const repo='Owner/'+family,current=h40(family+'current'),prior=h40(family+'prior'),current_tree=h40(family+'currenttree'),prior_tree=h40(family+'priortree');
  const file={role:'product_document',path,blob:h40(family+'currentblob'),sha256:h64(family+'currentsha'),bytes:10};
  const prior_doc={path,blob:h40(family+'priorblob'),sha256:h64(family+'priorsha'),bytes:11};
  const o={family,repo,current,commit_time:stamp,current_tree,prior,prior_tree,prior_commit_time:'2026-12-07T12:00:00Z',observed_at:stamp,
   files:[file],prior_doc,absent_control:'missing.md'};observations.push(o);
  for(const [ref,f] of [[current,file],[prior,prior_doc]])readbacks.push({family,role:'product_document',repo,ref,path,expected:f.blob,observed:f.blob,match:true});
  const historic=partition==='historical_candidate',f=historic?prior_doc:file;
  rows.push({id:family+'/observed',project_family:family,repository:repo,partition,chronology:historic?'historical_pin':'current_observed',
   source_committed_at:historic?o.prior_commit_time:o.commit_time,source_observation_date:historic?'2026-12-07':'2026-12-08',role:'product_document',
   claim:{revision:historic?prior:current,path,expected_blob:f.blob},
   oracle:{status:'exact_match',actual_blob:f.blob,source_sha256:f.sha256,bytes:f.bytes,tree_sha:historic?prior_tree:current_tree,verified_at:stamp},
   label:'exact_match',label_origin:'independent_git_byte_readback',provenance:{method:'exact_git_blob_sha1_and_sha256_with_provider_blob_readback',source_bytes_verified:true,source_body_retained:false},rights,training_eligible:false});
 }
 const obs={schema:'knowledge-os.portfolio-evidence-atlas-source-observations/v1',scope:'synthetic metadata fixture',registry_revision:h40('registry'),registry_mapping_note:'fixture',
  observations,independent_provider_blob_readbacks:readbacks};
 const bytes=jsonl(rows),observationBytes=json(obs);
 const manifest={schema:atlasSchema,dataset_id:'atlas-fixture',scope:'synthetic metadata only',observed_at:stamp,
  source_family_split:{frozen_before_readback:false,chronology_basis:'fixture',historical_candidate:['old'],current_holdout:['new'],reference_only:'context only',partition_freeze:'fixture'},
  artifact:{format:'jsonl',path:'rows.jsonl',sha256:sha(bytes),bytes:bytes.length,rows:rows.length},
  source_observations:{path:'source-observations.json',sha256:sha(observationBytes),bytes:observationBytes.length,occurrences:4,unique_references:4,provider_blob_readbacks:4},
  counts:{partitions:{historical_candidate:1,current_holdout:1},labels:{exact_match:2},label_origin:{independent_git_byte_readback:2},roles:{product_document:2},historical_current_product_blob_changes:2},
  rights:{...rights,raw_source_body_retained:false},training_eligible:false,publication_eligible:false,semantic_gold:false,runtime_test_pass_gold:false};
 const manifestBytes=json(manifest);
 return {entry:{...desc(atlasSchema,bytes),manifestBytes,expectedManifestSha256:sha(manifestBytes),sourceObservationBytes:observationBytes,expectedSourceObservationSha256:sha(observationBytes)},rows,manifest,obs};
}
test('all six explicit synthetic schema adapters remain reference-only, never gold or training',()=>{
 const entries=[desc(businessSchema,jsonl(business())),desc(creativeSchema,json(creative())),desc(twinSchema,json(twins())),desc(shiftSchema,json(shift())),desc(qasperSchema,json(qasper())),atlas().entry];
 const r=validate(entries);assert.equal(r.totalCases,33);assert.equal(r.datasetCount,6);
 assert.equal(r.trainingAdmitted,false);assert.equal(r.productionEligible,false);assert.equal(r.sourceAuthentication,false);assert.equal(r.independentGoldCount,0);
 assert.equal(r.datasetReports.find(x=>x.schema===twinSchema).validatedLiteralAnswerSpans,2);
 assert.equal(r.datasetReports.find(x=>x.schema===qasperSchema).labelKinds.historical_human_reference,2);
 assert.equal(r.datasetReports.find(x=>x.schema===shiftSchema).normalizedSplits.train_reserved,5);
});
test('business malformed artifact, label, rights, training flag and duplicate keys refuse',()=>{
 const rows=business();let e=desc(businessSchema,jsonl(rows));
 assert.throws(()=>validate([{...e,expectedSha256:'0'.repeat(64)}]),/artifact_digest_mismatch/);
 for(const mutate of [r=>r[0].trainingEligible=true,r=>delete r[0].rights,r=>r[0].label='proved',r=>r[1].id=r[0].id]){
  const copy=structuredClone(rows);mutate(copy);assert.throws(()=>validate([desc(businessSchema,jsonl(copy))]));
 }
 const duplicate=e.bytes.toString().replace('"trainingEligible":false','"trainingEligible":true,"trainingEligible":false');
 assert.throws(()=>validate([desc(businessSchema,Buffer.from(duplicate))]),/duplicate_json_key/);
});
test('creative oracle and exact pin/fold checks reject cross-split source identity',()=>{
 const d=creative();d.rows[2].expected='same';
 assert.throws(()=>validate([desc(creativeSchema,json(d))]),/creative_oracle_mismatch/);
 const a=creative('Owner/shared','dev','a'),b=creative('Owner/shared','holdout','b');
 a.families.push(...b.families);a.rows.push(...b.rows);
 assert.throws(()=>validate([desc(creativeSchema,json(a))]),/source_pin_split_overlap/);
});
test('multilingual literal UTF8 spans and generated translation grouping refuse mutation',()=>{
 for(const mutate of [d=>d.rows[0].candidates[0].sha256='0'.repeat(64),d=>d.rows[0].answer.start=1,d=>d.rows[1].candidates.push(d.rows[0].candidates[0]),d=>d.labelProvenance.independentHumanLabels=true]){
  const d=twins();mutate(d);assert.throws(()=>validate([desc(twinSchema,json(d))]));
 }
});
test('nested shift retains synthetic provenance and rejects wrong source, oracle or split',()=>{
 for(const mutate of [d=>d.pairs[0].cases[3].sourceRefs=['prior:manifest.json'],d=>d.pairs[0].cases[4].label='supported',d=>d.splits.test.push(d.families[0].id),d=>d.trainingAdmitted=true]){
  const d=shift();mutate(d);assert.throws(()=>validate([desc(shiftSchema,json(d))]));
 }
});
test('historical QASPER pointers refuse fresh-gold claim, archive drift and unresolved manifest pin',()=>{
 let d=qasper();d.rawTextRetained=true;assert.throws(()=>validate([desc(qasperSchema,json(repinQasper(d)))]));
 d=qasper();d.archiveSha256['qasper-train-dev-v0.3.tgz']='0'.repeat(64);assert.throws(()=>validate([desc(qasperSchema,json(repinQasper(d)))]));
 d=qasper();d.rows[0].paperId='changed';assert.throws(()=>validate([desc(qasperSchema,json(d))]),/qasper_manifest_digest_mismatch/);
});
test('Atlas requires all three artifact pins and exact observation/readback joins',()=>{
 const {entry,rows,manifest}=atlas();
 assert.throws(()=>validate([{...entry,expectedSourceObservationSha256:'0'.repeat(64)}]),/artifact_digest_mismatch/);
 rows[0].oracle.actual_blob=h40('forged');const bytes=jsonl(rows);manifest.artifact.sha256=sha(bytes);manifest.artifact.bytes=bytes.length;
 const manifestBytes=json(manifest);
 assert.throws(()=>validate([{...entry,bytes,expectedSha256:sha(bytes),manifestBytes,expectedManifestSha256:sha(manifestBytes)}]),/atlas_observed_pin/);
});
test('cross-package owner/repo overlap holds the aggregate without rewriting its folds',()=>{
 const a=desc(businessSchema,jsonl(business('Owner/shared'))),b=desc(creativeSchema,json(creative('owner/shared','dev')));
 const r=validate([a,b]);assert.equal(r.globalReferenceStatus,'held_cross_dataset_overlap');assert.equal(r.trainingEligible,false);
 assert.ok(r.crossDatasetConflicts.some(x=>x.kind==='repository_cross_dataset_split'&&x.repository==='owner/shared'));
 const reversed=validate([b,a]);assert.deepEqual(reversed.crossDatasetConflicts,r.crossDatasetConflicts);
});
test('CLI validates explicit pinned local artifacts; reports hold exit 2 and refuses symlinks',()=>{
 const dir=mkdtempSync(join(tmpdir(),'butler-dataset-validator-'));try{
  const a=desc(businessSchema,jsonl(business('Owner/shared'))),b=desc(creativeSchema,json(creative('Owner/shared','dev')));
  const pa=join(dir,'a.jsonl'),pb=join(dir,'b.json'),link=join(dir,'link.json');writeFileSync(pa,a.bytes);writeFileSync(pb,b.bytes);symlinkSync(pb,link);
  const script=fileURLToPath(new URL('./validate_evidence_datasets.mjs',import.meta.url));
  const args=(e,path)=>['--schema='+e.schema,'--file='+path,'--sha256='+e.expectedSha256];
  let run=spawnSync(process.execPath,[script,...args(a,pa)],{encoding:'utf8'});assert.equal(run.status,0);assert.equal(JSON.parse(run.stdout).totalCases,3);
  run=spawnSync(process.execPath,[script,...args(a,pa),...args(b,pb)],{encoding:'utf8'});assert.equal(run.status,2);assert.equal(JSON.parse(run.stdout).globalReferenceStatus,'held_cross_dataset_overlap');
  run=spawnSync(process.execPath,[script,...args(b,link)],{encoding:'utf8'});assert.equal(run.status,2);assert.equal(run.stdout,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
