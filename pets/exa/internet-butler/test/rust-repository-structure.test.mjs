import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript-ast';
import {withRustSurface} from '../src/research/rustSurface.mjs';
import {inspectRepositoryStructure} from '../src/research/repositoryStructure.mjs';
import {auditDelta} from '../src/research/auditCoverage.mjs';
const exe=process.env.BUTLER_RUST_SURFACE,pin=process.env.BUTLER_RUST_SURFACE_SHA256;
const enabled=!!(exe&&pin),opts={skip:!enabled&&'explicit locally built Rust parser and pin required'};
const root='src/lib.rs',a='src/a.rs',b='src/b/mod.rs',hash=x=>createHash('sha1').update(x).digest('hex');
const source=(path,text)=>({path,text});
const defaultSources=[source(root,'mod a; mod b; pub fn run() { a::f(); }'),source(a,'use crate::b::G; pub fn f() {}'),source(b,'pub struct G; pub fn g() { crate::a::f(); }'),source('src/ui.ts','export function ui() {}')];
const file=x=>{const bytes=Buffer.from(x.text);return [x.path,hash(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes])),bytes.length];};
function capture(s=defaultSources){return {schema:'butler.repository-source-capture/v1',repository:'owner/repo',revision:'a'.repeat(40),treeSha:'b'.repeat(40),prefix:'src',complete:true,files:s.map(file),gitlinks:[],sources:s};}
const inspect=c=>withRustSurface(exe,pin,rustSurface=>inspectRepositoryStructure(c,ts,{rustSurface,rustRoot:root}));
test('native AST and mixed repository use the existing coverage graph',opts,()=>{
 const o=inspect(capture());assert.equal(o.parsedFiles,4);assert.equal(o.rust.parsedFiles,3);assert.equal(o.rust.allDeclaredRustParsed,true);assert.equal(o.allDeclaredJsTsParsed,true);assert.equal(o.moduleResolutionVerified,false);assert.equal(o.rust.parserSha256,pin);assert.ok(o.symbols.some(s=>s.name==='fn:f'&&s.digestScope==='whole_file'));assert.ok(o.symbols.some(s=>s.name==='ui'));assert.ok(o.dependencies.some(d=>d.path===a&&d.destination===b));assert.ok(o.dependencies.some(d=>d.path===b&&d.destination===a));assert.equal(o.coverage.reportedFacetMask,0);assert.deepEqual(o,inspect({...capture(),sources:[...defaultSources].reverse()}));
 const next=structuredClone(defaultSources);next[2].text+=' pub fn new_fn() {}';const delta=auditDelta(o.capture,inspect(capture(next)).capture);assert.ok(delta.impacted.includes('repo:owner/repo:'+a));assert.ok(delta.impacted.includes('repo:owner/repo:'+root));
});
test('ambiguous declarations, unresolved names and missing contents stay open',opts,()=>{
 const s=[source(root,'#[cfg(unix)] mod a; mod b; mod missing;'),source(a,'#[cfg(unix)] fn f(){} #[cfg(windows)] fn f(){}'),source(b,'use crate::{a,b,unknown};'),source('src/b.rs','pub fn duplicate(){}')];const c=capture(s),o=inspect(c);assert.ok(o.rust.structuralGaps);assert.ok(o.symbols.some(s=>s.state==='ambiguous'));assert.ok(o.dependencies.some(d=>d.status==='ambiguous_rust_module'));assert.ok(o.dependencies.some(d=>d.specifier==='unknown'&&d.destination===null));assert.equal(o.coverage.coverage.find(s=>s.id==='symbols').expected,null);
 const missing={...c,sources:s.slice(1)};const m=inspect(missing);assert.equal(m.rust.allDeclaredRustParsed,false);assert.ok(m.coverage.frontier.some(x=>x.startsWith('unobserved-source:')));assert.ok(m.files.filter(x=>x.status==='parsed').every(x=>!x.moduleContextAvailable));
});
test('invalid Rust syntax and changed source bytes are not qualified',opts,()=>{
 const s=[source(root,'mod a;'),source(a,'fn {')];const o=inspect(capture(s));assert.equal(o.rust.parsedFiles,1);assert.equal(o.files.find(x=>x.path===a).status,'parser_refused');assert.equal(o.rust.allDeclaredRustParsed,false);const bad=capture();bad.sources=structuredClone(bad.sources);bad.sources[1].text+=' tampered';assert.throws(()=>inspect(bad),/source bytes/);
});
test('parser pin and CLI fail closed; offline private data does not require public classification',opts,()=>{
 assert.throws(()=>withRustSurface(exe,'0'.repeat(64),()=>assert.fail('wrong pin executed')),/SHA-256 mismatch/);
 const dir=mkdtempSync(join(tmpdir(),'butler-native-rust-test-'));try{
  const p=join(dir,'input.json');writeFileSync(p,JSON.stringify(capture()));const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));const run=(...a)=>spawnSync(process.execPath,[cli,'--repository-structure='+p,'--data-scope=private',...a],{encoding:'utf8'});const flags=['--rust-parser='+exe,'--rust-parser-sha256='+pin,'--rust-root='+root];const result=run(...flags);assert.equal(result.status,2,result.stderr);assert.equal(JSON.parse(result.stdout).rust.parsedFiles,3);assert.equal(run(flags[0]).stdout,'');assert.equal(run(...flags,'--execute=1').stdout,'');assert.equal(run(...flags,'--prepare').stdout,'');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
