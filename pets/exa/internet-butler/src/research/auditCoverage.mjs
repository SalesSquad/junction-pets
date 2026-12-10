/** Offline audit accounting over supplied inventories. Never source authority. */
import {createHash} from 'node:crypto';
import {planResearch} from './stochasticPlanner.mjs';
const facets=['product','source','contracts','data','engineering','transfer'];
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,k)=>object(x)&&Object.keys(x).length===k.split(',').length&&k.split(',').every(v=>Object.hasOwn(x,v));
const text=x=>typeof x==='string'&&x.isWellFormed()&&x.length>0&&x.length<=1024&&!/[\x00-\x1f\x7f]/u.test(x);
const hash=x=>typeof x==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x);
const integer=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const need=(v,m='invalid audit capture')=>{if(!v)throw Error(m);};
const unique=a=>new Set(a).size===a.length;
const sorted=a=>[...a].sort();
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const bounded=(x,n)=>Array.isArray(x)&&x.length<=n;
const kinds=['repository','file','symbol','api','model','runtime','experiment','data','transfer','product'];
export function normalizeAudit(input){
 need(exact(input,'schema,target,roots,scopes,nodes')&&input.schema==='butler.audit-capture/v2'&&text(input.target)&&bounded(input.roots,10000)&&input.roots.length>0&&input.roots.every(text)&&unique(input.roots)&&bounded(input.scopes,512)&&input.scopes.length>0&&bounded(input.nodes,30000));
 const scopes=new Map(),nodes=new Map();let edges=0;
 for(const s of input.scopes){need(exact(s,'id,facet,kind,expected')&&text(s.id)&&!scopes.has(s.id)&&facets.includes(s.facet)&&kinds.includes(s.kind)&&(s.expected===null||integer(s.expected,10000000)));scopes.set(s.id,{...s});}
 for(const n of input.nodes){
  need(exact(n,'id,scope,digest,links,review')&&text(n.id)&&!nodes.has(n.id)&&scopes.has(n.scope)&&hash(n.digest)&&bounded(n.links,30000)&&n.links.every(text)&&unique(n.links));
  edges+=n.links.length;need(edges<=100000,'audit edge bound');
  const r=n.review;need(r===null||(exact(r,'digest,receipt,status')&&r.digest===n.digest&&typeof r.receipt==='string'&&/^[a-f0-9]{64}$/.test(r.receipt)&&['reviewed','blocked'].includes(r.status)),'unbound review receipt');
  nodes.set(n.id,{id:n.id,scope:n.scope,digest:n.digest,links:sorted(n.links),review:r===null?null:{digest:r.digest,receipt:r.receipt,status:r.status}});
 }
 const counts=new Map();for(const n of nodes.values())counts.set(n.scope,(counts.get(n.scope)||0)+1);
 for(const s of scopes.values())need(s.expected===null||(counts.get(s.id)||0)<=s.expected,'inventory exceeds declared count');
 return {schema:input.schema,target:input.target,roots:sorted(input.roots),scopes:[...scopes.values()].sort((a,b)=>a.id<b.id?-1:1),nodes:[...nodes.values()].sort((a,b)=>a.id<b.id?-1:1)};
}
export function auditCoverage(input){
 const c=normalizeAudit(input),by=new Map(c.nodes.map(n=>[n.id,n])),seen=new Set(),missing=new Set(),queue=[...c.roots];
 for(let i=0;i<queue.length;i++){const id=queue[i];if(seen.has(id)||missing.has(id))continue;const n=by.get(id);if(!n){missing.add(id);continue;}seen.add(id);queue.push(...n.links);}
 const rows=new Map(c.scopes.map(s=>[s.id,{...s,discovered:0,reachable:0,reportedReviewed:0,blocked:0,pending:0}]));
 for(const n of c.nodes){const s=rows.get(n.scope);s.discovered++;if(seen.has(n.id))s.reachable++;if(n.review?.status==='reviewed')s.reportedReviewed++;else if(n.review?.status==='blocked')s.blocked++;else s.pending++;}
 const coverage=[...rows.values()].map(s=>({...s,missingCount:s.expected===null?null:s.expected-s.discovered,declaredReviewComplete:s.expected!==null&&s.expected===s.discovered&&s.reachable===s.discovered&&s.reportedReviewed===s.discovered}));
 const frontier=sorted(missing),unreachable=c.nodes.filter(n=>!seen.has(n.id)).map(n=>n.id),pending=c.nodes.filter(n=>seen.has(n.id)&&n.review===null).map(n=>n.id);
 const mask=facets.reduce((m,f,i)=>{const a=coverage.filter(s=>s.facet===f);return a.length&&a.every(s=>s.declaredReviewComplete)&&!frontier.length&&!unreachable.length?m|(1<<i):m;},0);
 return {schema:'butler.audit-coverage/v2',target:c.target,captureSha256:digest(c),coverage,frontier,unreachable,pending,reportedFacetMask:mask,nextFacets:facets.filter((_,i)=>!(mask&(1<<i))),declaredReviewComplete:mask===63,authority:'advisory-only',reviewReceiptsAttested:false,sourceTruthVerified:false,providerCalls:0,externalActionExecuted:false};
}
/** Compare logical identities and invalidate all reverse-reachable dependants. */
export function auditDelta(before,after){
 const a=normalizeAudit(before),b=normalizeAudit(after);need(a.target===b.target,'audit target mismatch');
 const old=new Map(a.nodes.map(n=>[n.id,n])),next=new Map(b.nodes.map(n=>[n.id,n]));
 const shape=n=>JSON.stringify([n.scope,n.digest,n.links]);
 const added=b.nodes.filter(n=>!old.has(n.id)).map(n=>n.id),removed=a.nodes.filter(n=>!next.has(n.id)).map(n=>n.id),changed=b.nodes.filter(n=>old.has(n.id)&&shape(n)!==shape(old.get(n.id))).map(n=>n.id);
 const reviewChanged=b.nodes.filter(n=>old.has(n.id)&&JSON.stringify(n.review)!==JSON.stringify(old.get(n.id).review)).map(n=>n.id);
 const oldScopes=new Map(a.scopes.map(s=>[s.id,JSON.stringify([s.facet,s.kind,s.expected])])),newScopes=new Map(b.scopes.map(s=>[s.id,JSON.stringify([s.facet,s.kind,s.expected])]));
 const scopeChanged=sorted(new Set([...oldScopes.keys(),...newScopes.keys()].filter(k=>oldScopes.get(k)!==newScopes.get(k))));
 const reverse=new Map();for(const n of [...a.nodes,...b.nodes])for(const x of n.links){const v=reverse.get(x)||new Set();v.add(n.id);reverse.set(x,v);}
 const queue=[...new Set([...added,...removed,...changed,...reviewChanged,...a.nodes.filter(n=>scopeChanged.includes(n.scope)).map(n=>n.id),...b.nodes.filter(n=>scopeChanged.includes(n.scope)).map(n=>n.id),...a.roots.filter(x=>!b.roots.includes(x)),...b.roots.filter(x=>!a.roots.includes(x))])],impact=new Set(queue);
 for(let i=0;i<queue.length;i++)for(const p of reverse.get(queue[i])||[])if(!impact.has(p)){impact.add(p);queue.push(p);}
 const impacted=b.nodes.filter(n=>impact.has(n.id)).map(n=>n.id),unchanged=b.nodes.filter(n=>old.has(n.id)&&!impact.has(n.id)).map(n=>n.id);
 const priorUnreachable=new Set(auditCoverage(a).unreachable),newUnreachable=new Set(auditCoverage(b).unreachable);
 const reuseCandidates=unchanged.filter(id=>old.get(id).review?.status==='reviewed'&&!priorUnreachable.has(id)&&!newUnreachable.has(id)&&JSON.stringify(next.get(id).review)===JSON.stringify(old.get(id).review));
 return {schema:'butler.audit-delta/v2',target:b.target,beforeSha256:digest(a),afterSha256:digest(b),added,removed,changed,reviewChanged,scopeChanged,impacted,unchanged,reuseCandidates,reviewReuseAuthorized:false,externalActionExecuted:false};
}
/** Import the existing Knowledge Ledger Git-tree inventory without promoting metadata to content evidence. */
export function importGitInventory(input,target){
 need(object(input)&&['partly-public-git-tree-inventory/1','butler.git-tree-inventory/v1'].includes(input.schema)&&text(target)&&bounded(input.repositories,511)&&input.repositories.length>0);
 const scopes=[{id:'repositories',facet:'source',kind:'repository',expected:null}],nodes=[],roots=[];
 for(const r of input.repositories){
  need(object(r)&&typeof r.repo==='string'&&/^[\w.-]+\/[\w.-]+$/.test(r.repo)&&hash(r.tree_sha)&&typeof r.complete==='boolean'&&bounded(r.files,30000)&&bounded(r.gitlinks,30000));
  const id='repo:'+r.repo,scope='files:'+r.repo,links=[];roots.push(id);
  scopes.push({id:scope,facet:'source',kind:'file',expected:r.complete?r.files.length+r.gitlinks.length:null});
  for(const f of r.files){need(Array.isArray(f)&&f.length===3);const [path,sha,size]=f;need(text(path)&&hash(sha)&&integer(size,Number.MAX_SAFE_INTEGER)&&!path.startsWith('/')&&!path.split('/').some(p=>!p||p==='.'||p==='..'));const key=id+':'+path;links.push(key);nodes.push({id:key,scope,digest:sha,links:[],review:null});}
  for(const f of r.gitlinks){need(Array.isArray(f)&&f.length===2);const [path,sha]=f;need(text(path)&&hash(sha)&&!path.startsWith('/')&&!path.split('/').some(p=>!p||p==='.'||p==='..'));const key=id+':'+path;links.push(key);nodes.push({id:key,scope,digest:sha,links:['unexpanded-gitlink:'+key],review:null});}
  nodes.push({id,scope:'repositories',digest:r.tree_sha,links,review:null});
 }
 return normalizeAudit({schema:'butler.audit-capture/v2',target,roots,scopes,nodes});
}
/** Use the existing exact stochastic planner with the observed mask derived from the supplied ledger. */
export function planAudit(input,assumptions){
 const report=auditCoverage(input);need(object(assumptions)&&assumptions.requiredMask===63&&assumptions.observedMask===report.reportedFacetMask,'planning assumptions do not bind to audit coverage');
 return {...planResearch(assumptions),captureSha256:report.captureSha256,reviewReceiptsAttested:false,executionAuthorized:false};
}
/** Inventory supported OpenAPI 3.0/3.1 components and dependencies; refs are never fetched. */
export function importOpenApi(spec,target){
 need(object(spec)&&/^3\.[01]\.\d+$/.test(spec.openapi)&&object(spec.paths)&&text(target),'unsupported OpenAPI capture');
 const groups=['schemas','parameters','requestBodies','responses','headers','securitySchemes'];
 const declared=spec.components??{};need(object(declared),'invalid OpenAPI components');
 const components=new Map(groups.map(group=>{
  const table=Object.hasOwn(declared,group)?declared[group]:{};
  need(object(table)&&Object.keys(table).length<=30000,'invalid OpenAPI component table');
  return [group,table];
 }));
 const schemas=components.get('schemas');
 const componentId=(group,name)=>group==='schemas'?'schema:'+name:'component:'+group+':'+name;
 let visited=0;
 function canonical(v,depth=0){
  need(depth<=64&&++visited<=300000,'OpenAPI structure bound');
  if(Array.isArray(v))return v.map(x=>canonical(x,depth+1));
  if(object(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k],depth+1)]));
  return v;
 }
 const stable=v=>digest(canonical(v));
 function links(v){
  const found=new Set(),stack=[[v,false]];
  while(stack.length){const [a,parentResource]=stack.pop();if(!a||typeof a!=='object')continue;
   const nestedResource=parentResource||(/^3\.1\./.test(spec.openapi)&&Object.hasOwn(a,'$id'));
   if(Object.hasOwn(a,'$ref')){const ref=a.$ref;need(text(ref),'invalid OpenAPI reference');const m=ref.match(/^#\/components\/([^/]+)\/([^/]+)$/);const name=m?.[2].replace(/~1/g,'/').replace(/~0/g,'~');found.add(!nestedResource&&m&&!/~(?![01])/u.test(m[2])&&components.has(m[1])&&Object.hasOwn(components.get(m[1]),name)?componentId(m[1],name):'unresolved-ref:'+ref);}
   for(const key of ['$dynamicRef','$recursiveRef'])if(Object.hasOwn(a,key)){need(text(a[key]),'invalid dynamic reference');found.add('unresolved-ref:'+a[key]);}
   for(const v of Object.values(a))if(v&&typeof v==='object')stack.push([v,nestedResource]);
  }return sorted(found);
 }
 const root='openapi',nodes=[],rootLinks=[],methods=new Set(['get','put','post','delete','options','head','patch','trace']);let partial=Object.keys(spec.webhooks??{}).length>0;
 for(const [group,entries] of components)for(const [name,value] of Object.entries(entries)){
  need(text(name)&&(object(value)||(group==='schemas'&&typeof value==='boolean')),'invalid OpenAPI component');
  const id=componentId(group,name);rootLinks.push(id);
  const scope=group==='schemas'?'schemas':'components';
  const content=group==='schemas'?{version:spec.openapi,dialect:spec.jsonSchemaDialect??null,schema:value}:{version:spec.openapi,group,value};
  nodes.push({id,scope,digest:stable(content),links:links(value),review:null});
 }
 function securityLinks(effective){
  if(effective===undefined)return [];
  need(bounded(effective,1000)&&effective.every(object),'invalid OpenAPI security requirements');
  const schemes=components.get('securitySchemes');
  return effective.flatMap(requirements=>Object.keys(requirements).map(name=>{
   need(text(name),'invalid OpenAPI security requirement name');
   return Object.hasOwn(schemes,name)?componentId('securitySchemes',name):'unresolved-security-scheme:'+name;
  }));
 }
 for(const [path,item] of Object.entries(spec.paths)){
  if(path.startsWith('x-'))continue;
  need(path.startsWith('/')&&text(path)&&object(item),'invalid OpenAPI path item');
  const shared=Object.fromEntries(Object.entries(item).filter(([k])=>!methods.has(k)));
  if(Object.hasOwn(item,'$ref')){partial=true;rootLinks.push(...links({$ref:item.$ref}));}
  for(const [method,op] of Object.entries(item))if(methods.has(method)){
   need(object(op),'invalid OpenAPI operation');if(Object.hasOwn(op,'$ref')||Object.keys(op.callbacks??{}).length)partial=true;
   const security=Object.hasOwn(op,'security')?op.security:spec.security;
   const id=method.toUpperCase()+' '+path,body={version:spec.openapi,security:security??null,servers:spec.servers??null,shared,operation:op};
   rootLinks.push(id);nodes.push({id,scope:'operations',digest:stable(body),links:sorted(new Set([...links(body),...securityLinks(security)])),review:null});
  }
 }
 if(partial)rootLinks.push('unexpanded-openapi-paths-callbacks-or-webhooks');
 for(const name of Object.keys(declared))if(!components.has(name)&&!name.startsWith('x-'))rootLinks.push('unexpanded-component:'+name);
 const componentCount=nodes.filter(n=>n.scope==='components').length;
 const operationCount=nodes.filter(n=>n.scope==='operations').length;
 nodes.push({id:root,scope:'contract',digest:stable(spec),links:sorted(new Set(rootLinks)),review:null});
 return normalizeAudit({schema:'butler.audit-capture/v2',target,roots:[root],scopes:[{id:'contract',facet:'contracts',kind:'api',expected:1},{id:'operations',facet:'contracts',kind:'api',expected:partial?null:operationCount},{id:'schemas',facet:'contracts',kind:'model',expected:Object.keys(schemas).length},...(componentCount?[{id:'components',facet:'contracts',kind:'model',expected:componentCount}]:[])],nodes});
}
