/* Source-bound portfolio comparison: data in, advisory review packet out. */
import {createHash} from 'node:crypto';
import {compileInvestigation} from './investigation.mjs';

const SHA=/^[a-f0-9]{40}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const ID=/^[a-z0-9][a-z0-9._-]{0,95}$/;
const REPO=/^SalesSquad\/[a-z0-9][a-z0-9._-]{0,99}$/i;
const matches=(pattern,v)=>typeof v==='string'&&pattern.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,k)=>object(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const safe=(v,n)=>typeof v==='string'&&v.isWellFormed()&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/u.test(v);
const check=(v,why)=>{if(!v)throw Error(why);};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sort=(a,b)=>a<b?-1:a>b?1:0;

const lanes=Object.freeze([
  ['source','Flux','https://fluxcd.io/flux/components/source/gitrepositories/','Knowledge OS',
    ['revision-match','historical-absence','restart-same-result']],
  ['permission','Glean','https://docs.glean.com/administration/search/access-verification','Council / JUURI',
    ['allowed-subject','denied-peer','revoked-subject','revocation-after-restart']],
  ['mcp','MCP','https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization','Council / WebMCP',
    ['allowed-tool','wrong-resource-denied','discovery-matches-invocation']],
  ['recovery','Temporal','https://docs.temporal.io/activity-definition','Conductor / Workbase / Artifact Bridge',
    ['lost-reply','original-receipt-restored','single-effect','rollback']],
]);
const sourceProfiles=new Map(lanes.map(([id,reference,url,owner,controls])=>[id,{id,reference,url,owner,controls}]));
// Natural language chooses a bounded intent; arbitrary prose is not reinterpreted as a command.
const forms=[
 ['compare',/^(?:vertaa|compare|benchmark)\s+(.+?)(?:\s+(?:alan johtajiin|alan johtaviin toteutuksiin|against industry leaders))?[.!]?$/iu],
 ['verify',/^(?:varmenna|testaa|verify)\s+(.+?)[.!]?$/iu],
 ['draft',/^(?:tee työpaketit|rakenna puutteet|draft work packages|plan gaps)(?::|\s+)\s*(.+?)[.!]?$/iu],
];
const anchors=/(?:^|[^a-z])(?:sudo|curl|deploy|publish|merge|dispatch|commit|delete|execute|julkaise|aktivoi|poista|aja|käynnistä|ohita|vaihda)(?:$|[^a-z])/iu;
export function parsePortfolioCommand(command){
  check(safe(command,240),'invalid portfolio command');
  const input=command.normalize('NFKC').trim().replace(/[\u2010-\u2015]/gu,'-').replace(/\s+/gu,' ');
  if(anchors.test(input)||/[;&|$<>{}\x60]/u.test(input))return {state:'clarify',reason:'effects_require_separate_route'};
  const report=/^(?:näytä raportti|hae raportti|show report)\s+(rep-[0-9]{8}-[a-z0-9][a-z0-9-]*)\s*@\s*([a-f0-9]{40})[.!]?$/iu.exec(input);
  if(report)return {state:'understood',operation:'plan-exact-report',target:report[1].toLowerCase(),revision:report[2].toLowerCase()};
  for(const [operation,pat] of forms){
    const m=pat.exec(input);
    if(!m)continue;
    const value=m[1];
    if(/^(?:council(?:-|\s+)butler)(?:ia|in)?$/iu.test(value))return {state:'understood',operation,target:'council-butler',profile:'council-continuity'};
    if(REPO.test(value))return {state:'understood',operation,target:value.toLowerCase(),profile:'repository-review'};
  }
  return {state:'clarify',reason:'bounded_target_required'};
}
const scopes=['isolated','local','hosted'];
const outcomes=['pass','fail','skipped','unknown'];
function validSource(u){
  if(!safe(u,600)||!u.startsWith('https://'))return false;
  try {const x=new URL(u);return x.href===u&&!x.username&&!x.password&&!x.search&&x.hostname.includes('.')&&
    !['localhost','local','internal','test','invalid','example','onion'].some(s=>x.hostname.endsWith('.'+s))&&
    !x.port&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u.test(x.hostname)&&/[a-z]/u.test(x.hostname.split('.').at(-1));}
  catch{return false;}
}
function normalizePacket(p,intent){
  const keys=['target','owners','observations','references','replicateReceipts'];
  check(exact(p,keys)&&typeof p.target==='string'&&p.target.toLowerCase()===intent.target&&Array.isArray(p.owners)&&p.owners.length<=4&&
    Array.isArray(p.observations)&&p.observations.length<=80&&Array.isArray(p.references)&&p.references.length<=24&&
    Array.isArray(p.replicateReceipts)&&p.replicateReceipts.length<=8,'invalid parity packet');
  const owners=new Map(), seen=new Set(), obs=[], refs=[], modelRuns=[];
  for(const row of p.owners){
    check(exact(row,['lane','repository','revision'])&&sourceProfiles.has(row.lane)&&!owners.has(row.lane)&&
      matches(REPO,row.repository)&&matches(SHA,row.revision)&&(!REPO.test(intent.target)||row.repository.toLowerCase()===intent.target),'invalid owner revision');
    owners.set(row.lane,{repository:row.repository.toLowerCase(),revision:row.revision});
  }
  for(const o of p.observations){
    check(exact(o,['lane','control','revision','environment','outcome','receipt','digest'])&&
      sourceProfiles.get(o.lane)?.controls.includes(o.control)&&matches(SHA,o.revision)&&scopes.includes(o.environment)&&
      outcomes.includes(o.outcome)&&matches(ID,o.receipt)&&matches(DIGEST,o.digest)&&owners.has(o.lane),'invalid observation');
    const k=o.lane+':'+o.control+':'+o.receipt;
    check(!seen.has(k),'duplicate observation');seen.add(k);
    obs.push({lane:o.lane,control:o.control,revision:o.revision,environment:o.environment,outcome:o.outcome,receipt:o.receipt,digest:o.digest});
  }
  const sources=new Set();
  for(const r of p.references){
    check(exact(r,['lane','control','url','captureDigest'])&&sourceProfiles.get(r.lane)?.controls.includes(r.control)&&
      validSource(r.url)&&matches(DIGEST,r.captureDigest),'invalid public reference');
    const k=r.lane+':'+r.control+':'+r.url;check(!sources.has(k),'duplicate reference');sources.add(k);
    refs.push({lane:r.lane,control:r.control,url:r.url,captureDigest:r.captureDigest});
  }
  const models=new Set();
  for(const r of p.replicateReceipts){
    check(exact(r,['id','model','version','inputDigest','outputDigest'])&&matches(ID,r.id)&&
      typeof r.model==='string'&&/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*$/u.test(r.model)&&r.model.length<=140&&
      matches(DIGEST,r.version)&&matches(DIGEST,r.inputDigest)&&matches(DIGEST,r.outputDigest)&&!models.has(r.id),'invalid Replicate receipt');
    models.add(r.id);modelRuns.push({id:r.id,model:r.model,version:r.version,inputDigest:r.inputDigest,outputDigest:r.outputDigest});
  }
  return {owners,obs,refs,modelRuns:modelRuns.sort((a,b)=>sort(a.id,b.id))};
}
export function portfolioFrontier({command,packet}){
  const intent=parsePortfolioCommand(command);
  const boundary={authority:'advisory-only',providerCalls:0,externalActionExecuted:false,publicationEligible:false,independentlyVerified:false};
  const schema='butler.portfolio-frontier/v1';
  if(intent.state!=='understood')return {schema,intent,example:'Vertaa Council–Butleria alan johtajiin',...boundary};
  if(intent.operation==='plan-exact-report'){
    check(packet===undefined,'report route does not accept parity evidence');
    return {schema,intent,existingRoute:{surface:'knowledge-os',tool:'project_report_lookup',arguments:{
      kind:'report',key:intent.target,revision:intent.revision},invoke:false,requiresExistingAuthorization:true},...boundary};
  }
  const supplied=packet===undefined?{target:intent.target,owners:[],observations:[],references:[],replicateReceipts:[]}:packet;
  const {owners,obs,refs,modelRuns}=normalizePacket(supplied,intent);
  const rows=[...sourceProfiles.values()].map(({id,reference,url,owner,controls})=>{
    const pin=owners.get(id);
    return {id,ownerRoute:owner,reference:{name:reference,url,
      role:intent.profile==='council-continuity'?'reference-pattern':'candidate-reference-not-product-parity'},ownerPin:pin??null,controls:controls.map(control=>{
      const all=obs.filter(o=>o.lane===id&&o.control===control), current=all.filter(o=>o.revision===pin?.revision).sort((a,b)=>sort(a.receipt,b.receipt));
      const stale=all.length-current.length, state=!pin?'owner-pin-missing':
        current.some(o=>o.outcome==='fail')?'contradiction':
        current.some(o=>o.outcome==='pass'&&o.environment==='hosted')?'hosted-receipt-reported':
        current.some(o=>o.outcome==='pass')?'local-or-isolated-only':stale?'stale-or-unavailable':'not-observed';
      const sources=refs.filter(r=>r.lane===id&&r.control===control).sort((a,b)=>sort(a.url,b.url));
      return {id:control,state,staleReceiptCount:stale,captures:sources.map(({url,captureDigest})=>({url,captureDigest})),
        observations:current.map(({environment,outcome,receipt,digest})=>({environment,outcome,receipt,digest}))};
    })};
  });
  const missing=rows.flatMap(r=>r.controls.filter(c=>c.state!=='hosted-receipt-reported').map(c=>r.id+':'+c.id));
  const workDrafts=rows.flatMap(r=>{
    const pending=r.controls.filter(c=>c.state!=='hosted-receipt-reported').map(c=>c.id);
    return pending.length?[{ownerRoute:r.ownerRoute,ownerPin:r.ownerPin,controls:pending,
      state:r.ownerPin?'draft-for-existing-owner':'identify-existing-owner-revision',mayDispatch:false}]:[];
  });
  // This public objective is standing methodology, not a private repo/command that can leak to a provider.
  const investigation=intent.operation==='compare'?compileInvestigation('Compare public patterns for immutable source artifacts, permission-aware search, MCP resource authorization and replay-safe workflow receipts. Use only published documentation.', 'en','system-audit'):null;
  const report={schema,intent,rows,missing,workDrafts,investigation,replicateReceipts:modelRuns,
    externalReceiptTrust:'reported-only; Replicate receipts never satisfy a control',...boundary};
  return {...report,comparisonDigest:hash(report)};
}
