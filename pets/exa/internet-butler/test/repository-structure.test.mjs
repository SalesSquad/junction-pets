import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import ts from 'typescript-ast';
import {inspectRepositoryStructure} from '../src/research/repositoryStructure.mjs';
import {auditDelta} from '../src/research/auditCoverage.mjs';
const sha=x=>createHash('sha1').update(x).digest('hex');
const file=(path,text)=>{const b=Buffer.from(text);return [path,sha(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b])),b.length];};
const pin='a'.repeat(40),a={path:'src/a.ts',text:'import {b} from "./b.ts"; export function a(){return b()}'},b={path:'src/b.ts',text:'import {a} from "./a.ts"; export function b(){return a()}'},c={path:'src/c.ts',text:'import "./missing"; import "node:fs"; import "pkg"; const p=import(name); import "../outside.ts";'};
const input=(sources=[a,b,c])=>({schema:'butler.repository-source-capture/v1',repository:'owner/repo',revision:pin,treeSha:pin,prefix:'src',complete:true,files:[file(a.path,a.text),file(b.path,b.text),file(c.path,c.text),file('src/lib.rs','fn x(){}')],gitlinks:[],sources});
test('repo structural inventory binds exact bytes, graph cycles and conservative dependencies',()=>{
 const o=inspectRepositoryStructure(input(),ts);assert.equal(o.parsedFiles,3);assert.equal(o.eligibleFiles,3);assert.equal(o.allDeclaredJsTsParsed,true);assert.deepEqual(o.unsupportedSourceFiles,['src/lib.rs']);assert.equal(o.semanticReviewVerified,false);assert.equal(o.treeMembershipAttested,false);assert.equal(o.moduleResolutionVerified,false);
 assert.deepEqual(o.dependencies.map(d=>d.status),['exact_inventory_path','exact_inventory_path','unresolved_relative','node_builtin_reference','external_or_alias','nonliteral','outside_scope']);assert.equal(o.coverage.frontier.length,4);assert.equal(o.coverage.reportedFacetMask,0);assert.ok(o.symbols.some(s=>s.name==='a'));assert.deepEqual(o,inspectRepositoryStructure({...input(),files:input().files.reverse(),sources:[c,b,a]},ts));
});
test('missing contents and malformed files cannot claim full structural coverage',()=>{
 const o=inspectRepositoryStructure(input([a]),ts);assert.equal(o.parsedFiles,1);assert.equal(o.allDeclaredJsTsParsed,false);assert.equal(o.coverage.coverage.find(s=>s.id==='symbols').expected,null);assert.ok(o.coverage.frontier.some(s=>s.startsWith('unobserved-source:')));
 const bad=structuredClone(input());bad.sources[0].text='tampered';assert.throws(()=>inspectRepositoryStructure(bad,ts));const dup=input([a,a]);assert.throws(()=>inspectRepositoryStructure(dup,ts));const other=input();other.files.push(file('../outside','x'));assert.throws(()=>inspectRepositoryStructure(other,ts));const partial=input();partial.complete=false;assert.equal(inspectRepositoryStructure(partial,ts).allDeclaredJsTsParsed,false);
});
test('source change invalidates exact importing paths and their reverse dependants',()=>{
 const previous=inspectRepositoryStructure(input(),ts),next=input();next.sources[1]={...b,text:b.text.replace('return a()','return a()+1')};next.files[1]=file(b.path,next.sources[1].text);next.revision='b'.repeat(40);next.treeSha='c'.repeat(40);const d=auditDelta(previous.capture,inspectRepositoryStructure(next,ts).capture);assert.ok(d.impacted.includes('repo:owner/repo:src/a.ts'));assert.ok(d.impacted.includes('repo:owner/repo:src/b.ts'));assert.ok(!d.impacted.includes('repo:owner/repo:src/c.ts'));
});
test('repository CLI offline plan refuses mixed execution flags',async()=>{
 const {spawnSync}=await import('node:child_process'),{mkdtempSync,writeFileSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{fileURLToPath}=await import('node:url');const dir=mkdtempSync(join(tmpdir(),'butler-repo-'));
 try{const p=join(dir,'capture.json');writeFileSync(p,JSON.stringify(input()));const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const run=(...a)=>spawnSync(process.execPath,[cli,'--repository-structure='+p,'--data-scope=public',...a],{encoding:'utf8'});const x=run();assert.equal(x.status,2,x.stderr);assert.equal(JSON.parse(x.stdout).parsedFiles,3);for(const flag of ['--execute=1','--prepare','--audit-runtime=x','--protocol=mcp'])assert.equal(run(flag).stdout,'');}finally{rmSync(dir,{recursive:true,force:true});}
});
