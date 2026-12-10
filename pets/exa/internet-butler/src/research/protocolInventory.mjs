/** Offline structural inventory of supplied GraphQL, protobuf and MCP JSON captures.
 * No network, schema execution, semantic approval or provider authority. */
import {createHash} from 'node:crypto';
import {normalizeAudit} from './auditCoverage.mjs';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const need=(v,m='invalid protocol capture')=>{if(!v)throw Error(m);};
const name=x=>typeof x==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,255}$/.test(x);
const qualified=x=>typeof x==='string'&&x.length<=512&&x.split('.').every(name);
const text=x=>typeof x==='string'&&x.isWellFormed()&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
const arr=(x,max=30000)=>Array.isArray(x)&&x.length<=max;
const distinct=x=>[...new Set(x)].sort();
function canonical(x){
 let count=0;
 function walk(v,depth){
  need(depth<=64&&++count<=300000,'capture structure bound');
  if(Array.isArray(v))return v.map(z=>walk(z,depth+1));
  if(obj(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,walk(v[k],depth+1)]));
  need(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v));return v;
 }
 return walk(x,0);
}
const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
function builder(protocol,target,input){
 const root=protocol+':capture',nodes=[],ids=new Set(),scopes=new Map();let incomplete=false;
 function add(id,scope,kind,body,links=[]){
  need(!ids.has(id)&&nodes.length<29999,'duplicate or excessive protocol identity');ids.add(id);
  const row=scopes.get(scope)??{id:scope,facet:'contracts',kind,expected:0};row.expected++;scopes.set(scope,row);
  nodes.push({id,scope,digest:digest(body),links:distinct(links),review:null});
 }
 function finish(extra=[]){
  const links=nodes.map(n=>n.id);add(root,'capture','api',input,[...links,...extra]);
  if(incomplete)for(const s of scopes.values())if(s.id!=='capture')s.expected=null;
  return normalizeAudit({schema:'butler.audit-capture/v2',target,roots:[root],scopes:[...scopes.values()],nodes});
 }
 return {add,finish,partial(){incomplete=true;}};
}
function graphql(input,target){
 need(obj(input)&&(!input.errors||arr(input.errors,0))&&obj(input.data?.__schema));
 const s=input.data.__schema;need(arr(s.types)&&obj(s.queryType)&&name(s.queryType.name));
 const b=builder('graphql',target,input),types=new Map();
 for(const t of s.types){need(obj(t)&&name(t.name)&&['SCALAR','OBJECT','INTERFACE','UNION','ENUM','INPUT_OBJECT'].includes(t.kind)&&!types.has(t.name));types.set(t.name,t);}
 const id=n=>'gql:type:'+n;
 function ref(r){
  let depth=0;while(obj(r)&&['NON_NULL','LIST'].includes(r.kind)){need(++depth<=32,'type wrapper bound');r=r.ofType;}
  if(!obj(r)||!name(r.name)){b.partial();return 'gql:unresolved-type-wrapper';}
  return id(r.name);
 }
 function fieldRefs(f){need(obj(f)&&name(f.name));const out=[ref(f.type)];need(arr(f.args??[]));for(const a of f.args??[]){need(obj(a)&&name(a.name));out.push(ref(a.type));}return out;}
 for(const t of types.values()){
  const links=[];
  for(const key of ['fields','inputFields','interfaces','possibleTypes']){
   if(t[key]===null||t[key]===undefined){if((key==='fields'&&['OBJECT','INTERFACE'].includes(t.kind))||(key==='inputFields'&&t.kind==='INPUT_OBJECT')||(key==='possibleTypes'&&['UNION','INTERFACE'].includes(t.kind))){b.partial();links.push('gql:unexpanded:'+t.name+':'+key);}continue;}
   need(arr(t[key]));for(const r of t[key])links.push(...(['fields','inputFields'].includes(key)?fieldRefs(r):[ref(r)]));
  }
  b.add(id(t.name),'types','model',t,links);
 }
 const extras=[];
 for(const k of ['query','mutation','subscription']){
  const r=s[k+'Type'];if(r===null)continue;if(r===undefined){b.partial();extras.push('gql:unobserved-root:'+k);continue;}
  need(obj(r)&&name(r.name));const t=types.get(r.name);if(!t||t.kind!=='OBJECT'||!arr(t.fields)){b.partial();extras.push(id(r.name),'gql:unexpanded-root:'+k);continue;}
  for(const f of t.fields)b.add('gql:'+k+':'+f.name,'operations','api',{root:r.name,field:f},[id(r.name),...fieldRefs(f)]);
 }
 return b.finish(extras);
}
function mcp(input,target){
 need(obj(input)&&input.jsonrpc==='2.0'&&obj(input.result)&&!Object.hasOwn(input,'error')&&arr(input.result.tools));
 const r=input.result,b=builder('mcp',target,input),extra=[];
 if(Object.hasOwn(r,'nextCursor')&&r.nextCursor!==null){need(text(r.nextCursor));b.partial();extra.push('mcp:unexpanded-next-page');}
 function schemaLinks(s){
  const out=[],stack=[s];let count=0;
  while(stack.length){const v=stack.pop();need(++count<=300000,'schema reference bound');if(!obj(v)&&!Array.isArray(v))continue;
   if(obj(v))for(const k of ['$ref','$dynamicRef','$recursiveRef'])if(Object.hasOwn(v,k)){need(text(v[k]));out.push('mcp:unresolved-schema-reference:'+digest(v[k]));}
   for(const a of Object.values(v))if(obj(a)||Array.isArray(a))stack.push(a);
  }return distinct(out);
 }
 for(const t of r.tools){need(obj(t)&&typeof t.name==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(t.name)&&obj(t.inputSchema));
  const key='mcp:tool:'+t.name,links=[key+':input'];b.add(key+':input','schemas','model',t.inputSchema,schemaLinks(t.inputSchema));
  if(Object.hasOwn(t,'outputSchema')){need(obj(t.outputSchema));links.push(key+':output');b.add(key+':output','schemas','model',t.outputSchema,schemaLinks(t.outputSchema));}
  b.add(key,'operations','api',t,links);
 }
 return b.finish(extra);
}
function grpc(input,target){
 need(obj(input)&&arr(input.file,512));const b=builder('grpc',target,input),files=new Set();
 const fileId=n=>'proto:file:'+n,typeId=n=>'proto:type:'+n;
 function typeRef(x){need(typeof x==='string'&&x.startsWith('.')&&qualified(x.slice(1)),'absolute protobuf type reference required');return typeId(x);}
 function definitions(list){need(arr(list??[]));return list??[];}
 function enumNode(e,prefix,links){need(obj(e)&&name(e.name));const id=typeId(prefix+e.name);b.add(id,'types','model',e);links.push(id);}
 function message(m,prefix,links,depth){
  need(depth<=32&&obj(m)&&name(m.name));const full=prefix+m.name,id=typeId(full),children=[];
  for(const f of [...definitions(m.field),...definitions(m.extension)]){need(obj(f)&&name(f.name));if(f.typeName!==undefined)children.push(typeRef(f.typeName));if(f.extendee!==undefined)children.push(typeRef(f.extendee));if(['TYPE_MESSAGE','TYPE_ENUM','TYPE_GROUP'].includes(f.type)&&f.typeName===undefined){b.partial();children.push('proto:unexpanded-field:'+full+'.'+f.name);}}
  for(const e of definitions(m.enumType))enumNode(e,full+'.',children);
  for(const n of definitions(m.nestedType))message(n,full+'.',children,depth+1);
  b.add(id,'types','model',m,children);links.push(id);
 }
 for(const f of input.file){
  need(obj(f)&&text(f.name)&&!f.name.startsWith('/')&&!f.name.split('/').some(p=>!p||p==='.'||p==='..')&&!/[\\:]/.test(f.name)&&!files.has(f.name)&&(f.package===undefined||f.package===''||qualified(f.package)));files.add(f.name);
  const prefix='.'+(f.package?f.package+'.':''),links=[];
  for(const d of definitions(f.dependency)){need(text(d));links.push(fileId(d));}
  for(const e of definitions(f.enumType))enumNode(e,prefix,links);
  for(const m of definitions(f.messageType))message(m,prefix,links,0);
  for(const s of definitions(f.service)){need(obj(s)&&name(s.name));const service='proto:service:'+prefix+s.name,methods=[];
   for(const m of definitions(s.method)){need(obj(m)&&name(m.name));const id='proto:rpc:'+prefix+s.name+'.'+m.name;const refs=[typeRef(m.inputType),typeRef(m.outputType)];b.add(id,'operations','api',{serviceOptions:s.options??null,method:m},refs);methods.push(id);}
   b.add(service,'services','api',s,methods);links.push(service);
  }
  b.add(fileId(f.name),'files','file',f,links);
 }
 return b.finish();
}
export function importProtocolInventory(protocol,input,target){
 // Preflight structure once, including unused capture metadata.
 canonical(input);
 if(protocol==='graphql')return graphql(input,target);
 if(protocol==='mcp')return mcp(input,target);
 if(protocol==='grpc')return grpc(input,target);
 throw Error('unsupported protocol inventory');
}
