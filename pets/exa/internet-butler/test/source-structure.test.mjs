import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const imported=await import('typescript-ast').catch(()=>null);
const ts=imported?.default??imported;
const skip=typeof ts?.createSourceFile!=='function'?'Compiler AST API unavailable; source-structure qualification not run':false;
import {inspectTypeScriptSource} from '../src/research/sourceStructure.mjs';
const sha=(b,a='sha256')=>createHash(a).update(b).digest('hex');
const pin=b=>({schema:'butler.source-identity/v1',repository:'owner/example',revision:'a'.repeat(40),path:'src/entry.ts',blobSha:sha(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]),'sha1'),sha256:sha(b)});
test('AST excludes comment/string decoys, records literal and unresolved imports, binds UTF-8 bytes',{skip},()=>{
 const b=Buffer.from('// 🐱 function fake() {}\nimport {x} from "./x";\nconst s="function fake2() {}";\nexport class A { m(){ return import("./lazy") } }\nfunction f(){ return require(path) }\n');
 const o=inspectTypeScriptSource(b,pin(b),ts);assert.equal(o.status,'parsed');assert.deepEqual(o.symbols.map(x=>x.name),['s','A','m','f']);assert.deepEqual(o.dependencies.map(x=>[x.kind,x.specifier]),[['import','./x'],['dynamic-import','./lazy'],['syntactic-require',null]]);
 for(const row of [...o.symbols,...o.dependencies])assert.equal(sha(b.subarray(row.startByte,row.endByte)),row.sha256);assert.equal(o.semanticReviewVerified,false);assert.equal(o.dependenciesResolved,false);
});
test('mutated bytes, unsupported parser and syntax errors fail closed',{skip},()=>{
 const b=Buffer.from('function f( {');assert.equal(inspectTypeScriptSource(b,pin(b),ts).status,'parse_incomplete');const good=Buffer.from('function f() {}');assert.throws(()=>inspectTypeScriptSource(good,pin(b),ts));assert.throws(()=>inspectTypeScriptSource(good,pin(good),{}));assert.throws(()=>inspectTypeScriptSource(good,{...pin(good),path:'../x.ts'},ts));
});
