/** Project bounded runtime discoveries into the existing V2 graph; no review promotion. */
import {createHash} from 'node:crypto';
import {normalizeAudit,auditCoverage} from './auditCoverage.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const rootFacets=['product','source','contracts','data','engineering','limitations'];
const sourceId=url=>'source:'+sha(url),followId=url=>'follow:'+sha(url);
const need=(v,msg='invalid runtime coverage binding')=>{if(!v)throw Error(msg);};
export function projectRuntimeCoverage(plan,rounds){
 const {config,runtimeId}=plan;need(hex(runtimeId)&&Array.isArray(rounds)&&rounds.length<=config.maxRounds);
 const nodes=new Map(),rootLinks=new Set(),versions=new Map();
 const scopes=[{id:'runtime',facet:'engineering',kind:'runtime',expected:1},...rootFacets.map(id=>({id:'facet:'+id,facet:id==='limitations'?'engineering':id,kind:'runtime',expected:1})),{id:'followups',facet:'source',kind:'runtime',expected:null},{id:'sources',facet:'source',kind:'data',expected:null}];
 const initialId=id=>'task:'+id;
 for(const id of rootFacets)rootLinks.add(initialId(id));
 for(const [index,round] of rounds.entries()){
  need(round.round===index&&Array.isArray(round.facets)&&Array.isArray(round.followupUrls)&&Array.isArray(round.observedSourceRefs));
  const taskByFacet=new Map();
  for(const f of round.facets){
   let id,scope;if(index===0){need(rootFacets.includes(f.facet));id=initialId(f.facet);scope='facet:'+f.facet;}else{const m=/^source_([0-5])$/.exec(f.facet);need(m&&typeof round.followupUrls[Number(m[1])]==='string');id=followId(round.followupUrls[Number(m[1])]);scope='followups';}
   need(!taskByFacet.has(f.facet));rootLinks.add(id);
   if(f.status==='observed_advisory'){need(hex(f.observationDigest)&&!nodes.has(id));const n={id,scope,digest:f.observationDigest,links:[],review:null};nodes.set(id,n);taskByFacet.set(f.facet,{node:n,task:f});}
   else taskByFacet.set(f.facet,null);
  }
  for(const s of round.observedSourceRefs){
   need(typeof s.url==='string'&&hex(s.sourceSha256)&&Array.isArray(s.refs)&&s.refs.length>0);
   const id=sourceId(s.url),ds=versions.get(s.url)??new Set();ds.add(s.sourceSha256);versions.set(s.url,ds);
   for(const ref of s.refs){const bound=taskByFacet.get(ref.facet);need(bound&&bound.task.taskId===ref.taskId&&bound.task.revision===ref.revision&&hex(ref.resultDigest));if(!bound.node.links.includes(id))bound.node.links.push(id);}
  }
 }
 for(const [url,ds] of versions){const id=sourceId(url),digests=[...ds].sort();nodes.set(id,{id,scope:'sources',digest:digests.length===1?digests[0]:sha(digests),links:url===config.target?[]:[followId(url)],review:null});}
 nodes.set('runtime',{id:'runtime',scope:'runtime',digest:runtimeId,links:[...rootLinks],review:null});
 const auditCapture=normalizeAudit({schema:'butler.audit-capture/v2',target:config.target,roots:['runtime'],scopes,nodes:[...nodes.values()]});
 return {auditCapture,coverage:auditCoverage(auditCapture),sourceIndex:[...versions.keys()].sort().map(url=>({id:sourceId(url),url,followupId:url===config.target?null:followId(url)}))};
}
