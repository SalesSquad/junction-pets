/** Bounded public research missions composed from existing durable task operations.
 * No new task database, credentials, external write authority or automatic retries.
 */
import { createHash } from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex');
const json=JSON.stringify;
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).sort().join(',')===keys.split(',').sort().join(',');
const int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
const str=(x,a,b)=>typeof x==='string'&&x.trim().length>=a&&x.length<=b;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const count=x=>{let n=0;while(x){x&=x-1;n++;}return n;};
const order=(a,b)=>a<b?-1:a>b?1:0;

/** Exact observed evidence cover: maximize covered facets, then minimize
 * source count and actual serialized bytes. DP over (coverage,count), not
 * all source subsets. Valid only for observed/admitted evidence masks.
 */
export function selectEvidenceCover(required,items,{maxSources=12,maxBytes=131072}={}){
 if(!int(required,1,4095)||!Array.isArray(items)||items.length>96||!int(maxSources,1,16)||!int(maxBytes,1,1048576))throw Error('invalid cover limits');
 const ids=new Set();const sorted=items.slice().sort((a,b)=>order(a.id,b.id));
 let dp=new Map([['0:0',{mask:0,n:0,bytes:0,ids:[]}]]);
 for(const c of sorted){
  if(!exact(c,'id,mask,bytes')||!str(c.id,1,8192)||ids.has(c.id)||!int(c.mask,1,required)||(c.mask&~required)!==0||!int(c.bytes,1,1048576))throw Error('invalid evidence candidate');
  ids.add(c.id);const next=new Map(dp);
  for(const s of dp.values()){
   const mask=s.mask|c.mask,n=s.n+1,bytes=s.bytes+c.bytes;
   if(mask===s.mask||n>maxSources||bytes>maxBytes)continue;
   const key=mask+':'+n,prior=next.get(key),candidate={mask,n,bytes,ids:[...s.ids,c.id]};
   if(!prior||bytes<prior.bytes||(bytes===prior.bytes&&order(json(candidate.ids),json(prior.ids))<0))next.set(key,candidate);
  }
  dp=next;
 }
 const best=[...dp.values()].sort((a,b)=>count(b.mask)-count(a.mask)||a.n-b.n||a.bytes-b.bytes||order(json(a.ids),json(b.ids)))[0];
 return {...best,required,complete:best.mask===required,states:dp.size};
}
const TEMPLATES={
 en:[['answer','Find direct public evidence answering: '],['authority','Find original authoritative public sources for: '],['limitations','Find contradictory evidence, exceptions and limitations concerning: '],['next_steps','Find documented public procedures or next steps concerning: ']],
 fi:[['answer','Etsi suora julkinen näyttö kysymykseen: '],['authority','Etsi alkuperäiset viralliset julkiset lähteet aiheesta: '],['limitations','Etsi ristiriitainen näyttö, poikkeukset ja rajoitukset aiheesta: '],['next_steps','Etsi dokumentoidut julkiset menettelyt ja jatkotoimet aiheesta: ']],
 de:[['answer','Finde direkte öffentliche Belege zu: '],['authority','Finde ursprüngliche maßgebliche öffentliche Quellen zu: '],['limitations','Finde Gegenbelege, Ausnahmen und Grenzen zu: '],['next_steps','Finde dokumentierte öffentliche Verfahren und nächste Schritte zu: ']]
};
const AUDIT_TEMPLATES={
 en:[['product','Inventory public products, actors, workflows and visible behavior; distinguish observed from inferred: '],['source','Enumerate public repositories, pinned trees, file/blob inventory, licenses, selected symbols and tests; report missing content: '],['contracts','Inventory public API operations, schemas, versions, state transitions and integration contracts; report inaccessible artifacts: '],['data','Map data sources, identities, ontologies, provenance, licensing, annotation, training and feedback loops: '],['engineering','Reconstruct algorithms and architecture from evidence; compare independent baselines, test oracles and failure modes: '],['transfer','Map findings to existing owned components, gaps and verification work; record evidence, limits and durable delivery: ']],
 fi:[['product','Inventoi julkiset tuotteet, toimijat, työnkulut ja näkyvä toiminta; erota havainnot päätelmistä: '],['source','Inventoi julkiset repot, pinnatut Git-puut, tiedostot, blobit, lisenssit, symbolit ja testit; kirjaa puuttuva sisältö: '],['contracts','Inventoi julkiset API-operaatiot, skeemat, versiot, tilasiirtymät ja integraatiosopimukset; kirjaa pääsyesteet: '],['data','Kartoita aineistot, identiteetit, ontologiat, provenienssi, lisenssit, annotointi, koulutus ja palautesilmukat: '],['engineering','Rekonstruoi algoritmit ja arkkitehtuuri näytöstä; vertaa riippumattomia baselineja, testiorakkeleita ja vikatiloja: '],['transfer','Yhdistä löydökset olemassa oleviin omiin komponentteihin, aukkoihin ja varmennukseen; kirjaa evidenssi, rajat ja toimitus: ']],
 de:[['product','Inventarisiere öffentliche Produkte, Akteure, Abläufe und beobachtbares Verhalten; trenne Befunde und Schlüsse: '],['source','Inventarisiere öffentliche Repos, fixierte Git-Bäume, Dateien, Blobs, Lizenzen, Symbole und Tests; dokumentiere Lücken: '],['contracts','Inventarisiere öffentliche APIs, Schemas, Versionen, Zustände und Integrationsverträge; dokumentiere fehlenden Zugriff: '],['data','Erfasse Datenquellen, Identitäten, Ontologien, Herkunft, Lizenzen, Annotationen, Training und Feedback: '],['engineering','Rekonstruiere Algorithmen und Architektur anhand von Belegen; vergleiche unabhängige Baselines, Testorakel und Fehlerfälle: '],['transfer','Ordne Erkenntnisse vorhandenen eigenen Komponenten und Lücken zu; dokumentiere Belege, Grenzen und Übergabe: ']]
};
/** Compile a fixed research recipe, not instructions extracted from web pages. */
export function compileInvestigation(objective,language='en',profile='general'){
 const templates=profile==='general'?TEMPLATES:profile==='system-audit'?AUDIT_TEMPLATES:null;
 if(!templates||!Object.hasOwn(templates,language)||!str(objective,5,1700))throw Error('invalid public objective, language or profile');
 return {schema:'butler.investigation/v1',dataScope:'public',objective:objective.trim(),ttlMinutes:1440,facets:templates[language].map(([id,prefix])=>({id,question:prefix+objective.trim()}))};
}
export function normalizeInvestigation(input){
 if(!exact(input,'schema,dataScope,objective,ttlMinutes,facets')||input.schema!=='butler.investigation/v1'||input.dataScope!=='public'||!str(input.objective,5,2000)||!int(input.ttlMinutes,1,43200)||!Array.isArray(input.facets)||!int(input.facets.length,1,6))throw Error('invalid public investigation manifest');
 const ids=new Set(),questions=new Set();const facets=input.facets.map(f=>{
  if(!exact(f,'id,question')||!str(f.id,1,48)||!/^[a-z][a-z0-9_-]*$/.test(f.id)||ids.has(f.id)||!str(f.question,5,2000)||questions.has(f.question.trim()))throw Error('invalid or duplicate facet');
  ids.add(f.id);questions.add(f.question.trim());return {id:f.id,question:f.question.trim()};
 });
 const manifest={schema:input.schema,dataScope:'public',objective:input.objective.trim(),ttlMinutes:input.ttlMinutes,facets};
 const missionId=sha(json(manifest));
 return {manifest,missionId,tasks:facets.map(f=>({facet:f.id,create:{op:'create',requestKey:'inv_'+sha(json([missionId,f.id])).slice(0,60),input:{dataScope:'public',question:f.question},maxRuns:1,intervalMinutes:0,ttlMinutes:manifest.ttlMinutes}}))};
}
function validJob(j,s){return obj(j)&&j.schema==='butler.research-task/v1'&&str(j.id,1,128)&&['queued','waiting','running','completed','cancelled','expired','unknown','review_required'].includes(j.state)&&typeof j.expired==='boolean'&&int(j.rev,1,Number.MAX_SAFE_INTEGER)&&j.requestKey===s.requestKey&&j.spec?.input?.dataScope==='public'&&j.spec?.input?.question===s.input.question&&j.spec?.maxRuns===1&&j.spec?.intervalMinutes===0&&j.spec?.ttlMinutes===s.ttlMinutes&&j.externalActionExecuted===false;}
/** Caller is the existing authenticated local task client. It must throw on
 * transport/HTTP errors. Budget counts explicit advance attempts, not provider
 * calls or dollars; all downstream calls retain the existing Council checks.
 */
export async function runInvestigation(input,taskCall,{advanceBudget=0,maxSources=12,maxBytes=131072,readbackParallelism=1}={}){
 const plan=normalizeInvestigation(input);if(typeof taskCall!=='function'||!int(advanceBudget,0,plan.tasks.length)||!int(readbackParallelism,1,6))throw Error('invalid investigation execution budget or readback parallelism');
 // Validate review budget before mutating any task.
 selectEvidenceCover((1<<plan.tasks.length)-1,[],{maxSources,maxBytes});
 let used=0,halt=false;const sources=new Map(),claimed=new Set();
 const slots=plan.tasks.map((t,i)=>({t,i,row:{facet:t.facet,status:'not_started',taskId:null,revision:null,observationDigest:null},job:null,pending:[]}));
 const uncertain=j=>['unknown','running','review_required'].includes(j.state);
 const fail=x=>{x.row.status='unknown_or_denied';x.pending=[];return false;};
 async function observe(x,j){
  const {t,row}=x;row.revision=j.rev;row.status=j.expired?'expired':j.state;x.job=j;
  if(uncertain(j))return false;
  if(j.expired||j.state!=='completed')return true;
  if(!j.observation)throw Error('completed task missing observation');
  const v=await taskCall({op:'verify',id:j.id});
  if(v.id!==j.id||v.revision!==j.rev||v.observationPresent!==true||v.observationIntegrity!=='verified')throw Error('observation verification mismatch');
  const b=j.observation.body;
  if(!hex(j.observation.resultDigest)||!hex(j.observation.evidenceDigest)||b?.schema!=='butler.public-research/v1'||b.status!=='research_ready'||b.externalActionExecuted!==false||b.authority!=='advisory-only'||!Array.isArray(b.claims)||!b.claims.length||b.claims.length>16||!Array.isArray(b.sources)||b.sources.length>16)throw Error('invalid verified advisory packet');
  if(b.sources.some(s=>!obj(s)||!str(s.id,1,256)||!str(s.url,1,2048)||!hex(s.sourceSha256)))throw Error('invalid source descriptor');
  const found=new Map(b.sources.map(s=>[s.id,s]));if(found.size!==b.sources.length)throw Error('duplicate source identity');const pending=[];
  for(const [claimIndex,c] of b.claims.entries()){
   const s=found.get(c?.sourceId);if(!s||c.verdict!=='supported'||c.needsReview!==false||!hex(s.sourceSha256)||c.evidence?.sourceSha256!==s.sourceSha256||typeof s.url!=='string')throw Error('unbound claim');
   const key=json([s.url,s.sourceSha256]);pending.push({key,s,ref:{facet:t.facet,taskId:j.id,revision:j.rev,claimIndex,resultDigest:j.observation.resultDigest}});
  }
  x.pending=pending;row.status='observed_advisory';row.observationDigest=j.observation.evidenceDigest;return true;
 }
 async function prepare(x){
  const {t,row}=x;
  try{
   const created=await taskCall(t.create);if(!validJob(created,t.create)||claimed.has(created.id))throw Error('task identity mismatch');
   claimed.add(created.id);row.taskId=created.id;
   const j=await taskCall({op:'get',id:created.id});if(!validJob(j,t.create)||j.id!==created.id||j.rev<created.rev)throw Error('task readback mismatch');
   return await observe(x,j);
  }catch{return fail(x);}
 }
 const queued=x=>x.row.status==='queued'&&x.job&&!x.job.expired;
 async function advance(x){
  const {t,job}=x;used++;
  try{
   const j=await taskCall({op:'advance',id:job.id,expectedRevision:job.rev});if(!validJob(j,t.create)||j.id!==job.id||j.rev<=job.rev)throw Error('task advance mismatch');
   return await observe(x,j);
  }catch{return fail(x);}
 }
 function hold(x){if(x.row.status==='not_started'||x.row.status==='queued')x.row.status='held_after_uncertain_call';}
 if(readbackParallelism===1){
  // Preserve the established serial route and stop before creating later tasks.
  for(const x of slots){if(halt){hold(x);continue;}halt=!await prepare(x);if(!halt&&queued(x)&&used<advanceBudget)halt=!await advance(x);}
 }else{
  // Preflight every admitted task before any provider advance. A failed or
  // uncertain read never triggers new provider work elsewhere in this mission.
  for(let i=0;i<slots.length;i+=readbackParallelism){
   const wave=slots.slice(i,i+readbackParallelism);if(halt){wave.forEach(hold);continue;}
   halt=(await Promise.all(wave.map(prepare))).some(ok=>!ok);
  }
  if(!halt){
   const admitted=slots.filter(queued).slice(0,advanceBudget);
   // The existing relay and durable service each enforce one active
   // research attempt. Never overlap advances or retry a busy response.
   for(const x of admitted){if(halt){hold(x);continue;}halt=!await advance(x);}
  }
  if(halt)slots.forEach(hold);
 }
 // Completion order is never evidence order. Merge only verified observations
 // in original facet order to preserve exact deterministic cover selection.
 for(const x of slots)for(const {key,s,ref} of x.pending){const old=sources.get(key)??{id:key,mask:0,source:s,refs:[]};old.mask|=1<<x.i;old.refs.push(ref);sources.set(key,old);}
 const facets=slots.map(x=>x.row);
 const items=[...sources.values()].map(s=>({id:s.id,mask:s.mask,bytes:Buffer.byteLength(json(s))}));
 const cover=selectEvidenceCover((1<<plan.tasks.length)-1,items,{maxSources,maxBytes});
 const versions=new Map();for(const s of sources.values()){const u=s.source.url;const set=versions.get(u)??new Set();set.add(s.source.sourceSha256);versions.set(u,set);}
 const captureDrift=[...versions].filter(([,v])=>v.size>1).map(([url,v])=>({url,sourceDigests:[...v].sort()}));
 return {schema:'butler.investigation-result/v1',missionId:plan.missionId,authority:'advisory-only',externalActionExecuted:false,advanceAttempts:used,advanceBudget,...(readbackParallelism===1?{}:{readbackParallelism}),facets,reviewStatus:cover.complete&&!captureDrift.length?'facet_evidence_ready':'review_required',coverage:{...cover,meaning:'at least one verified advisory claim per covered facet, not proof of answer completeness or truth'},selectedSources:cover.ids.map(id=>sources.get(id)),observedSourceRefs:[...sources.values()].map(s=>({url:s.source.url,sourceSha256:s.source.sourceSha256,refs:s.refs})),captureDrift,unresolved:facets.filter(x=>x.status!=='observed_advisory').map(x=>x.facet)};
}
