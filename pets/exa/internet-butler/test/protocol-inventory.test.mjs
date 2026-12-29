import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importProtocolInventory} from '../src/research/protocolInventory.mjs';
import {auditCoverage,auditDelta} from '../src/research/auditCoverage.mjs';
const target='https://example.com/';
const named=(name,kind='OBJECT')=>({kind,name,ofType:null});
const field=(name,type,args=[])=>({name,type,args});
const string=named('String','SCALAR'),part=named('Part');
const graph={data:{__schema:{queryType:{name:'Query'},mutationType:null,subscriptionType:null,types:[{kind:'SCALAR',name:'String'},{kind:'OBJECT',name:'Query',fields:[field('part',part,[field('id',string)])]},{kind:'OBJECT',name:'Part',fields:[field('name',string),field('parent',part)]}]}}};
const proto={file:[{name:'parts.proto',package:'demo',dependency:['common.proto'],messageType:[{name:'Part',field:[{name:'id',type:'TYPE_STRING'},{name:'parent',type:'TYPE_MESSAGE',typeName:'.demo.Part'}]}],service:[{name:'Parts',method:[{name:'Get',inputType:'.demo.Part',outputType:'.demo.Part'}]}]},{name:'common.proto',package:'demo',messageType:[{name:'Meta'}]}]};
const tool={jsonrpc:'2.0',id:1,result:{tools:[{name:'get_part',description:'Read public catalog',inputSchema:{type:'object',properties:{id:{type:'string'}}},outputSchema:{type:'object'}}]}};
const capture=(protocol,input)=>importProtocolInventory(protocol,input,target);
const node=(c,id)=>c.nodes.find(n=>n.id===id);
test('GraphQL introspection: root operations, nested types, cycles and argument refs',()=>{
 const c=capture('graphql',graph),report=auditCoverage(c);assert.equal(report.coverage.find(s=>s.id==='types').discovered,3);assert.equal(report.coverage.find(s=>s.id==='operations').discovered,1);assert.deepEqual(report.frontier,[]);assert.deepEqual(node(c,'gql:query:part').links,['gql:type:Part','gql:type:Query','gql:type:String']);assert.ok(node(c,'gql:type:Part').links.includes('gql:type:Part'));assert.equal(report.reportedFacetMask,0);
 const next=structuredClone(graph);next.data.__schema.types[2].fields[0].name='label';const delta=auditDelta(c,capture('graphql',next));assert.ok(delta.changed.includes('gql:type:Part'));assert.ok(delta.impacted.includes('gql:query:part'));
});
test('GraphQL truncated wrappers and absent types remain unresolved',()=>{
 const g=structuredClone(graph);g.data.__schema.types[1].fields[0].type={kind:'LIST',name:null,ofType:null};g.data.__schema.types.pop();const c=capture('graphql',g),out=auditCoverage(c);assert.ok(out.frontier.includes('gql:unresolved-type-wrapper'));assert.equal(out.coverage.find(s=>s.id==='types').expected,null);assert.throws(()=>capture('graphql',{...g,errors:[{message:'partial'}]}));
 const d=structuredClone(graph);d.data.__schema.types.push(d.data.__schema.types[0]);assert.throws(()=>capture('graphql',d));
});
test('gRPC descriptor set: method/type links, nested definitions and missing imports',()=>{
 const p=structuredClone(proto);p.file[0].messageType[0].nestedType=[{name:'Child',field:[{name:'meta',type:'TYPE_MESSAGE',typeName:'.demo.Meta'}]}];const c=capture('grpc',p);assert.deepEqual(node(c,'proto:rpc:.demo.Parts.Get').links,['proto:type:.demo.Part']);assert.ok(node(c,'proto:type:.demo.Part').links.includes('proto:type:.demo.Part.Child'));assert.deepEqual(auditCoverage(c).frontier,[]);
 const next=structuredClone(p);next.file[1].messageType[0].field=[{name:'version',type:'TYPE_STRING'}];const d=auditDelta(c,capture('grpc',next));assert.ok(d.impacted.includes('proto:rpc:.demo.Parts.Get'));next.file.pop();assert.ok(auditCoverage(capture('grpc',next)).frontier.includes('proto:file:common.proto'));
 const invalid=structuredClone(p);invalid.file[0].service[0].method[0].inputType='relative';assert.throws(()=>capture('grpc',invalid));
});
test('MCP tool inventory: page boundary, unresolved refs, schema deltas, no invocation',()=>{
 const c=capture('mcp',tool);assert.deepEqual(node(c,'mcp:tool:get_part').links,['mcp:tool:get_part:input','mcp:tool:get_part:output']);assert.equal(auditCoverage(c).coverage.find(s=>s.id==='operations').discovered,1);
 const next=structuredClone(tool);next.result.nextCursor='private-cursor-value';next.result.tools[0].inputSchema.properties.id={$ref:'https://example.com/schema.json'};const n=capture('mcp',next),out=auditCoverage(n);assert.equal(out.coverage.find(s=>s.id==='operations').expected,null);assert.ok(out.frontier.includes('mcp:unexpanded-next-page'));assert.ok(out.frontier.some(s=>s.startsWith('mcp:unresolved-schema-reference:')));assert.ok(!JSON.stringify(n).includes('private-cursor-value'));assert.ok(auditDelta(c,n).impacted.includes('mcp:tool:get_part'));
 const duplicate=structuredClone(tool);duplicate.result.tools.push(duplicate.result.tools[0]);assert.throws(()=>capture('mcp',duplicate));assert.throws(()=>capture('mcp',{...tool,error:{message:'failure'}}));
});
test('canonical captures stable across JSON object order; unknown protocol and deep inputs refused',()=>{
 for(const [kind,value] of [['graphql',graph],['grpc',proto],['mcp',tool]]){const reverse=v=>Array.isArray(v)?v.map(reverse):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reverse(x)])):v;assert.deepEqual(capture(kind,value),capture(kind,reverse(value)));}
 assert.throws(()=>capture('unknown',tool));let deep={};for(let i=0;i<70;i++)deep={deep};assert.throws(()=>capture('mcp',{...tool,deep}));
});
test('protocol CLI imports offline and refuses any execution flags',async()=>{
 const {spawnSync}=await import('node:child_process');const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {fileURLToPath}=await import('node:url');const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const dir=mkdtempSync(join(tmpdir(),'butler-protocol-'));
 try{const p=join(dir,'capture.json');writeFileSync(p,JSON.stringify(tool));const args=['--protocol-inventory='+p,'--protocol=mcp','--audit-target='+target,'--data-scope=public'];const run=(...a)=>spawnSync(process.execPath,[cli,...a],{encoding:'utf8'});const x=run(...args);assert.equal(x.status,2,x.stderr);const r=JSON.parse(x.stdout);assert.equal(r.coverage.providerCalls,0);assert.equal(r.coverage.sourceTruthVerified,false);assert.equal(r.capture.nodes.length,4);for(const flag of ['--execute=1','--prepare','--compile=x','--audit-runtime=x'])assert.equal(run(...args,flag).stdout,'');}finally{rmSync(dir,{recursive:true,force:true});}
});
