/** Source-bound structural repository inventory. No target execution or inferred module resolution. */
import {createHash} from 'node:crypto';
import {posix} from 'node:path';
import {inspectTypeScriptSource} from './sourceStructure.mjs';
import {importGitInventory,normalizeAudit,auditCoverage} from './auditCoverage.mjs';
const sha=(b,alg='sha256')=>createHash(alg).update(b).digest('hex');
const hex40=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k.split(',').sort().join(',');
const need=(v,m='invalid repository source capture')=>{if(!v)throw Error(m);};
const pathOK=p=>typeof p==='string'&&p.length<=512&&p.isWellFormed()&&!/[\\\x00-\x1f\x7f]/.test(p)&&!p.split('/').some(s=>!s||s==='.'||s==='..');
const supported=p=>/\.(?:[cm]?[jt]s|[jt]sx)$/.test(p);
const sourceLike=p=>/\.(?:rs|go|py|rb|java|kt|kts|swift|c|h|cc|cpp|hpp|cs|php|scala|lua|sql|zig|ex|exs|vue|svelte)$/.test(p);
const sorted=a=>[...a].sort();
const fileId=(repo,p)=>'repo:'+repo+':'+p;
export function inspectRepositoryStructure(input,ts,{rustSurface=null,rustRoot=null}={}){
 need(exact(input,'schema,repository,revision,treeSha,prefix,complete,files,gitlinks,sources')&&input.schema==='butler.repository-source-capture/v1'&&typeof input.repository==='string'&&/^[\w.-]+\/[\w.-]+$/.test(input.repository)&&hex40(input.revision)&&hex40(input.treeSha)&&(input.prefix===''||pathOK(input.prefix))&&typeof input.complete==='boolean'&&Array.isArray(input.files)&&input.files.length<=10000&&Array.isArray(input.gitlinks)&&input.gitlinks.length<=1000&&Array.isArray(input.sources)&&input.sources.length<=1000);
 const rustEnabled=rustSurface!==null;need(!rustEnabled?rustRoot===null:typeof rustSurface.project==='function'&&/^[a-f0-9]{64}$/.test(rustSurface.sha256)&&pathOK(rustRoot)&&rustRoot.endsWith('.rs'),'invalid Rust root or parser');
 const eligiblePath=p=>supported(p)||(rustEnabled&&p.endsWith('.rs'));
 const inScope=p=>pathOK(p)&&(!input.prefix||p.startsWith(input.prefix+'/'));
 const files=new Map();for(const f of input.files){need(Array.isArray(f)&&f.length===3&&inScope(f[0])&&hex40(f[1])&&Number.isSafeInteger(f[2])&&f[2]>=0&&!files.has(f[0]));files.set(f[0],f);}
 const gitlinks=new Set();for(const g of input.gitlinks){need(Array.isArray(g)&&g.length===2&&inScope(g[0])&&hex40(g[1])&&!files.has(g[0])&&!gitlinks.has(g[0]));gitlinks.add(g[0]);}
 if(rustEnabled)need(files.has(rustRoot),'Rust root must be listed in inventory');
 const supplied=new Map();let totalBytes=0;
 for(const s of input.sources){need(exact(s,'path,text')&&files.has(s.path)&&eligiblePath(s.path)&&!supplied.has(s.path)&&typeof s.text==='string'&&s.text.isWellFormed());const b=Buffer.from(s.text,'utf8'),f=files.get(s.path);totalBytes+=b.length;need(totalBytes<=16*1024*1024&&b.length===f[2]&&b.length<=131072&&sha(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]),'sha1')===f[1],'source bytes do not match inventory');supplied.set(s.path,b);}
 const target='github:'+input.repository+(input.prefix?'/'+input.prefix:'');
 const capture=importGitInventory({schema:'butler.git-tree-inventory/v1',repositories:[{repo:input.repository,tree_sha:input.treeSha,complete:input.complete,files:input.files,gitlinks:input.gitlinks}]},target);
 const nodes=new Map(capture.nodes.map(n=>[n.id,n])),symbols=[],results=[],dependencies=[];let parsed=0,eligible=0,rustParsed=0,rustEligible=0,rustPartial=false;
 for(const p of sorted(files.keys())){
  if(!eligiblePath(p))continue;eligible++;const isRust=p.endsWith('.rs');if(isRust)rustEligible++;const n=nodes.get(fileId(input.repository,p)),b=supplied.get(p),f=files.get(p);
  if(!b){n.links.push('unobserved-source:'+n.id);results.push({path:p,status:'missing_content'});continue;}
  if(isRust){
   let r;try{r=rustSurface.project(b,supplied.get(rustRoot));}catch{rustPartial=true;n.links.push('unparsed-source:'+n.id);results.push({path:p,status:'parser_refused',language:'rust'});continue;}
   parsed++;rustParsed++;const sourceSha=sha(b),unresolved=(kind,key)=>{rustPartial=true;n.links.push('rust-unresolved:'+sha(JSON.stringify([p,kind,key])));};
   if(r.opaque)unresolved('opaque',r.opaque);if(!r.moduleContext)unresolved('module-context',rustRoot);
   for(const symbol of r.symbols){
    const id='rust-symbol:'+sha(JSON.stringify([p,symbol.name]));need(!nodes.has(id),'duplicate Rust symbol identity');
    const links=symbol.state==='ambiguous'?['rust-ambiguous:'+id]:[];if(links.length)rustPartial=true;
    nodes.set(id,{id,scope:'symbols',digest:sourceSha,links,review:null});n.links.push(id);symbols.push({id,path:p,kind:'rust_projection',name:symbol.name,state:symbol.state,sha256:sourceSha,digestScope:'whole_file'});
   }
   if(r.moduleContext){
    const m=r.moduleContext;if(m.opaque)unresolved('module-opaque',m.opaque);
    // Root bytes affect the meaning of all crate-root references, even when
    // a module declaration or a previously missing path changes.
    if(p!==rustRoot)n.links.push(fileId(input.repository,rustRoot));
    const edges=[...m.references,...(p===rustRoot?m.declarations:[])];
    for(const d of edges){
     let destination=null,status='unresolved_rust_module';
     if(['external','edge'].includes(d.kind)&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(d.name)){
      const candidates=[posix.join(posix.dirname(rustRoot),d.name+'.rs'),posix.join(posix.dirname(rustRoot),d.name,'mod.rs')].filter(q=>inScope(q)&&files.has(q));
      if(candidates.length===1){destination=candidates[0];status='exact_declared_rust_module';}else if(candidates.length>1)status='ambiguous_rust_module';
     }
     const id='rust-dependency:'+sha(JSON.stringify([p,d.kind,d.name]));need(!nodes.has(id),'duplicate Rust dependency identity');
     const links=destination?[fileId(input.repository,destination)]:['unresolved-dependency:'+id];if(!destination)rustPartial=true;
     nodes.set(id,{id,scope:'dependencies',digest:sourceSha,links,review:null});n.links.push(id);dependencies.push({id,path:p,kind:'rust_'+d.kind,specifier:d.name,status,destination,sha256:sourceSha,digestScope:'whole_file'});
    }
   }
   results.push({path:p,status:'parsed',language:'rust',sha256:sourceSha,symbols:r.symbols.length,opaque:r.opaque,moduleContextAvailable:!!r.moduleContext});continue;
  }
  if(!b.length){results.push({path:p,status:'empty_source'});parsed++;continue;}
  const structure=inspectTypeScriptSource(b,{schema:'butler.source-identity/v1',repository:input.repository,revision:input.revision,path:p,blobSha:f[1],sha256:sha(b)},ts);
  if(structure.status!=='parsed'){n.links.push('unparsed-source:'+n.id);results.push({path:p,status:structure.status,diagnostics:structure.diagnostics});continue;}
  parsed++;results.push({path:p,status:'parsed',sha256:structure.identity.sha256,symbols:structure.symbols.length,dependencies:structure.dependencies.length});
  for(const s of structure.symbols){const id='symbol:'+sha(JSON.stringify([p,s.kind,s.startByte,s.endByte]));need(!nodes.has(id),'duplicate symbol identity');nodes.set(id,{id,scope:'symbols',digest:s.sha256,links:[],review:null});n.links.push(id);symbols.push({id,path:p,...s});}
  for(const d of structure.dependencies){
   const spec=d.specifier;let status='external_or_alias',dest=null;
   if(spec===null)status='nonliteral';
   else if(spec.startsWith('./')||spec.startsWith('../')){
    const candidate=posix.normalize(posix.join(posix.dirname(p),spec));
    if(!pathOK(candidate)||!inScope(candidate))status='outside_scope';
    else if(files.has(candidate)){status='exact_inventory_path';dest=candidate;}
    else status='unresolved_relative';
   }else if(spec.startsWith('node:'))status='node_builtin_reference';
   const dependencyId='dependency:'+sha(JSON.stringify([p,d.kind,d.startByte,d.endByte]));const links=dest?[fileId(input.repository,dest)]:status==='node_builtin_reference'?[]:['unresolved-dependency:'+dependencyId];
   need(!nodes.has(dependencyId),'duplicate dependency identity');nodes.set(dependencyId,{id:dependencyId,scope:'dependencies',digest:d.sha256,links,review:null});n.links.push(dependencyId);dependencies.push({id:dependencyId,path:p,...d,status,destination:dest});
  }
 }
 const allParsed=input.complete&&parsed===eligible,allJsTsParsed=input.complete&&parsed-rustParsed===eligible-rustEligible;
 capture.scopes.push({id:'symbols',facet:'source',kind:'symbol',expected:allParsed&&!rustPartial?symbols.length:null},{id:'dependencies',facet:'source',kind:'file',expected:allParsed&&!rustPartial?dependencies.length:null});
 capture.nodes=[...nodes.values()];const normalized=normalizeAudit(capture);
 return {schema:'butler.repository-structure/v1',repository:input.repository,revision:input.revision,treeSha:input.treeSha,prefix:input.prefix,inventoryFiles:files.size,eligibleFiles:eligible,suppliedFiles:supplied.size,parsedFiles:parsed,unsupportedSourceFiles:sorted([...files.keys()].filter(p=>!eligiblePath(p)&&sourceLike(p))),allDeclaredJsTsParsed:allJsTsParsed,...(rustEnabled?{rust:{root:rustRoot,parserSha256:rustSurface.sha256,eligibleFiles:rustEligible,parsedFiles:rustParsed,allDeclaredRustParsed:input.complete&&rustParsed===rustEligible,structuralGaps:rustPartial||rustParsed!==rustEligible||!input.complete}}:{}),files:results,symbols,dependencies,capture:normalized,coverage:auditCoverage(normalized),treeMembershipAttested:false,semanticReviewVerified:false,moduleResolutionVerified:false,externalActionExecuted:false};
}
