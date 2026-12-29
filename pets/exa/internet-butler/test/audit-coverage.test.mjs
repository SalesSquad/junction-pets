import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditCoverage,auditDelta,importGitInventory,importOpenApi,planAudit,normalizeAudit} from '../src/research/auditCoverage.mjs';
const h='a'.repeat(40),j='b'.repeat(40),r='c'.repeat(64);
const node=(id,links=[],review=null,digest=h,scope='files')=>({id,scope,digest,links,review});
const review={digest:h,receipt:r,status:'reviewed'};
const capture=(nodes,roots=['a'],expected=nodes.length)=>({schema:'butler.audit-capture/v2',target:'example',roots,scopes:[{id:'files',facet:'source',kind:'file',expected}],nodes});
test('cycles, missing dependencies and unreachable nodes remain explicit',()=>{
 const result=auditCoverage(capture([node('a',['b','missing'],review),node('b',['a']),node('c',[],review)]));
 assert.deepEqual(result.frontier,['missing']);assert.deepEqual(result.unreachable,['c']);assert.deepEqual(result.pending,['b']);assert.equal(result.coverage[0].reportedReviewed,2);assert.equal(result.coverage[0].reachable,2);assert.equal(result.declaredReviewComplete,false);assert.equal(result.sourceTruthVerified,false);
});
test('unknown denominator, missing entries, blocked reviews and stale receipts cannot close scope',()=>{
 for(const c of [capture([node('a',[],review)],['a'],null),capture([node('a',[],review)],['a'],2),capture([node('a',[],{...review,status:'blocked'})])])assert.equal(auditCoverage(c).coverage[0].declaredReviewComplete,false);
 assert.throws(()=>auditCoverage(capture([node('a',[],review,j)])));assert.throws(()=>auditCoverage(capture([node('a'),node('a')])));assert.throws(()=>auditCoverage(capture([node('a')],['a'],0)));
 assert.equal(auditCoverage(capture([node('a',[],review)])).coverage[0].declaredReviewComplete,true);
});
test('coverage canonicalization is stable; all six facets required; reports never attest truth',()=>{
 const c=capture([node('a',['b','c'],review),node('b',[],review),node('c',[],review)]);
 const b=structuredClone(c);b.nodes.reverse();b.nodes.find(n=>n.id==='a').links.reverse();assert.equal(auditCoverage(c).captureSha256,auditCoverage(b).captureSha256);
 assert.equal(auditCoverage(c).reportedFacetMask,2);assert.equal(auditCoverage(c).declaredReviewComplete,false);
 const fs=['product','source','contracts','data','engineering','transfer'];const all={...c,roots:fs,scopes:fs.map(id=>({id,facet:id,kind:'file',expected:1})),nodes:fs.map(id=>node(id,[],review,h,id))};const out=auditCoverage(all);assert.equal(out.reportedFacetMask,63);assert.equal(out.declaredReviewComplete,true);assert.equal(out.reviewReceiptsAttested,false);
});
test('delta invalidates transitive dependants, removals and changed scope; no automatic reuse',()=>{
 const a=capture([node('a',['b'],review),node('b',['c'],review),node('c',[],review),node('d',[],review)],['a','d']);const b=structuredClone(a);b.nodes[2]=node('c',[],null,j);
 const d=auditDelta(a,b);assert.deepEqual(d.changed,['c']);assert.deepEqual(d.impacted,['a','b','c']);assert.deepEqual(d.reuseCandidates,['d']);assert.equal(d.reviewReuseAuthorized,false);
 b.nodes.splice(2,1);b.scopes[0].expected=3;assert.deepEqual(auditDelta(a,b).impacted,['a','b','d']);assert.throws(()=>auditDelta(a,{...b,target:'other'}));
});
test('exhaustive directed graphs: independent transitive closure oracle for reachability and invalidation',()=>{
 const ids=['a','b','c','d'],edges=ids.flatMap(a=>ids.filter(b=>b!==a).map(b=>[a,b]));let cases=0;
 for(let mask=0;mask<4096;mask++){
  const adj=ids.map((a,i)=>ids.map((b,k)=>i===k||edges.some(([x,y],e)=>x===a&&y===b&&!!(mask&(1<<e)))));
  for(let k=0;k<4;k++)for(let i=0;i<4;i++)for(let q=0;q<4;q++)adj[i][q]||=adj[i][k]&&adj[k][q];
  const ns=ids.map(a=>node(a,edges.filter(([x],e)=>x===a&&!!(mask&(1<<e))).map(([,y])=>y),review));
  const c=capture(ns);assert.deepEqual(auditCoverage(c).unreachable,ids.filter((_,k)=>!adj[0][k]));cases++;
  for(let k=0;k<4;k++){const b=structuredClone(c);b.nodes[k].digest=j;b.nodes[k].review=null;assert.deepEqual(auditDelta(c,b).impacted,ids.filter((_,i)=>adj[i][k]));cases++;}
 }assert.equal(cases,20480);
});
test('Git inventory only imports metadata; partial trees and gitlinks cannot close',()=>{
 const input={schema:'butler.git-tree-inventory/v1',repositories:[{repo:'owner/repo',tree_sha:h,complete:true,files:[['src/a.rs',j,20]],gitlinks:[['vendor/lib',h]]}]};const c=importGitInventory(input,'https://example.com');const out=auditCoverage(c);assert.equal(out.coverage.find(s=>s.kind==='file').discovered,2);assert.equal(out.coverage.find(s=>s.kind==='file').reportedReviewed,0);assert.equal(out.frontier.length,1);assert.equal(out.reportedFacetMask,0);
 const partial=structuredClone(input);partial.repositories[0].complete=false;assert.equal(importGitInventory(partial,'target').scopes.find(s=>s.kind==='file').expected,null);
 for(const path of ['../x','/x','a//b']){const bad=structuredClone(input);bad.repositories[0].files[0][0]=path;assert.throws(()=>importGitInventory(bad,'target'));}
});
test('existing planner consumes coverage mask and rejects inflated observations',()=>{
 const c=capture([node('a',[],review)]);const input={schema:'butler.stochastic-plan/v1',requiredMask:63,observedMask:2,tokenBudget:3,timeBudget:3,remainingSteps:2,tools:[{id:'remaining',hypotheticalMask:61,probability:1,tokenCost:1,timeCost:1}],verification:{probability:1,tokenCost:1,timeCost:1},costWeight:0};const plan=planAudit(c,input);assert.equal(plan.recommendation.toolId,'remaining');assert.equal(plan.assumptionsOnly,true);assert.equal(plan.executionAuthorized,false);assert.throws(()=>planAudit(c,{...input,observedMask:63}));
});
test('offline CLI refuses execution flags and exits 2 on unresolved inventory',async()=>{
 const {spawnSync}=await import('node:child_process');const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {fileURLToPath}=await import('node:url');const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const dir=mkdtempSync(join(tmpdir(),'audit-v2-'));
 try{const p=join(dir,'capture.json');writeFileSync(p,JSON.stringify(capture([node('a')])));const run=(...x)=>spawnSync(process.execPath,[cli,...x],{encoding:'utf8'});const x=run('--audit-capture='+p,'--data-scope=public');assert.equal(x.status,2,x.stderr);assert.equal(JSON.parse(x.stdout).coverage.providerCalls,0);for(const flag of ['--execute=1','--prepare','--compile=other','--profile=system-audit']){const x=run('--audit-capture='+p,'--data-scope=public',flag);assert.notEqual(x.status,0);assert.equal(x.stdout,'');}}finally{rmSync(dir,{recursive:true,force:true});}
});
test('OpenAPI inventory retains schema relationships and unresolved references, canonicalizes key ordering',()=>{
 const spec={openapi:'3.1.0',paths:{'/part':{parameters:[{$ref:'#/components/parameters/id'}],get:{responses:{200:{content:{'application/json':{schema:{$ref:'#/components/schemas/Part'}}}}}},post:{requestBody:{$ref:'https://example.com/schema.json'}}}},components:{schemas:{Part:{properties:{parent:{$ref:'#/components/schemas/Part'}}}}}};
 const c=importOpenApi(spec,'target'),out=auditCoverage(c);assert.equal(out.coverage.find(s=>s.id==='operations').discovered,2);assert.equal(out.coverage.find(s=>s.id==='schemas').discovered,1);assert.deepEqual(out.frontier,['unresolved-ref:#/components/parameters/id','unresolved-ref:https://example.com/schema.json']);assert.equal(out.reportedFacetMask,0);
 const b=structuredClone(spec);b.paths['/part'].parameters.push({name:'other',in:'query'});const d=auditDelta(c,importOpenApi(b,'target'));assert.ok(d.changed.includes('GET /part'));assert.ok(d.changed.includes('POST /part'));
 assert.equal(auditCoverage(importOpenApi({components:spec.components,paths:spec.paths,openapi:spec.openapi},'target')).captureSha256,out.captureSha256);
 const partial=structuredClone(spec);partial.paths['/more']={$ref:'#/components/pathItems/More'};assert.equal(importOpenApi(partial,'target').scopes.find(s=>s.id==='operations').expected,null);
 assert.throws(()=>importOpenApi({...spec,openapi:'2.0'},'target'));
});
test('review reuse candidates exclude unreachable or newly blocked observations',()=>{
 const a=capture([node('a',['b'],review),node('b',[],review),node('c',[],review)],['a']);const b=structuredClone(a);b.nodes[1].review={...review,status:'blocked'};assert.deepEqual(auditDelta(a,b).reuseCandidates,[]);assert.deepEqual(auditDelta(a,b).reviewChanged,['b']);b.nodes[0].links=[];assert.deepEqual(auditDelta(a,b).reuseCandidates,[]);
});

test('OpenAPI component changes invalidate only dependent operations',()=>{
 const target='public-contract';
 const before={openapi:'3.1.0',security:[{token:[]}],paths:{
  '/thing':{get:{parameters:[{$ref:'#/components/parameters/Id'}],responses:{200:{$ref:'#/components/responses/Thing'}}}},
  '/health':{get:{security:[],responses:{200:{description:'ok'}}}},
 },components:{
  schemas:{Thing:{type:'string'}},
  parameters:{Id:{name:'id',in:'query',schema:{type:'string'}}},
  headers:{Rate:{schema:{type:'integer'}}},
  responses:{Thing:{description:'ok',headers:{Rate:{$ref:'#/components/headers/Rate'}},content:{'application/json':{schema:{$ref:'#/components/schemas/Thing'}}}}},
  securitySchemes:{token:{type:'http',scheme:'bearer'}},
 }};
 const initial=importOpenApi(before,target);
 assert.deepEqual(initial.nodes.find(n=>n.id==='GET /thing').links,['component:parameters:Id','component:responses:Thing','component:securitySchemes:token']);
 assert.deepEqual(initial.nodes.find(n=>n.id==='GET /health').links,[]);
 assert.deepEqual(auditCoverage(initial).frontier,[]);
 for(const [group,name,field,newValue] of [['schemas','Thing','type','number'],['parameters','Id','required',true],['headers','Rate','description','new'],['securitySchemes','token','bearerFormat','JWT']]){
  const after=structuredClone(before);after.components[group][name][field]=newValue;
  const delta=auditDelta(initial,importOpenApi(after,target));
  assert.ok(delta.impacted.includes('GET /thing'),JSON.stringify(delta));
  assert.ok(delta.unchanged.includes('GET /health'),JSON.stringify(delta));
  assert.equal(delta.reviewReuseAuthorized,false);
 }
});
test('OpenAPI missing or external components remain unresolved, explicit public operation inherits no auth',()=>{
 const input={openapi:'3.1.0',security:[{missing:[]}],paths:{
  '/x':{post:{requestBody:{$ref:'#/components/requestBodies/x~1y~0z'},responses:{200:{$ref:'https://example.com/remote.json'}}}},
  '/public':{get:{security:[]}},
 },components:{requestBodies:{'x/y~z':{content:{'application/json':{schema:{$ref:'#/components/schemas/Missing'}}}}}}};
 const capture=importOpenApi(input,'public-contract');
 assert.deepEqual(capture.nodes.find(n=>n.id==='GET /public').links,[]);
 assert.ok(capture.nodes.find(n=>n.id==='POST /x').links.includes('component:requestBodies:x/y~z'));
 assert.deepEqual(auditCoverage(capture).frontier,[
  'unresolved-ref:#/components/schemas/Missing',
  'unresolved-ref:https://example.com/remote.json','unresolved-security-scheme:missing',
 ]);
});

test('a change to global auth does not invalidate operations with an explicit override',()=>{
 const spec={openapi:'3.1.0',security:[{a:[]}],components:{securitySchemes:{a:{type:'http',scheme:'bearer'},b:{type:'http',scheme:'basic'}}},paths:{'/inherits':{get:{}},'/override':{get:{security:[]}}}};
 const before=importOpenApi(spec,'https://api.example.test');
 spec.security=[{b:[]}];
 const after=importOpenApi(spec,'https://api.example.test');
 const node=(capture,id)=>capture.nodes.find(candidate=>candidate.id===id);
 assert.notEqual(node(before,'GET /inherits').digest,node(after,'GET /inherits').digest);
 assert.deepEqual(node(before,'GET /override'),node(after,'GET /override'));
});

test('schema resource-relative references remain unresolved rather than using document components',()=>{
 const spec={openapi:'3.1.0',paths:{},components:{schemas:{Target:{},OwnResource:{$id:'own.json',properties:{child:{$ref:'#/components/schemas/Target'}}}}}};
 const capture=importOpenApi(spec,'https://api.example.test');
 const nested=capture.nodes.find(node=>node.id==='schema:OwnResource');
 assert.deepEqual(nested.links,['unresolved-ref:#/components/schemas/Target']);
});
