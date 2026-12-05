import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import Ajv from 'ajv';
import {executeCandidate,roundTrip} from './runtime.mjs';
const HERE=dirname(fileURLToPath(import.meta.url));
const ROOT=resolve(HERE,'../../..');
const readJson=async path=>JSON.parse(await readFile(path,'utf8'));
const files=(await readdir(join(HERE,'candidates'))).filter(x=>x.endsWith('.agent-ir.json')).sort();
const baseline=await readJson(join(HERE,'original-baseline.json'));

test('34 versioned candidates validate and JSON round-trip exactly',async()=>{
  const schema=await readJson(join(HERE,'agent-ir.schema.json'));
  const validate=new Ajv({strict:false}).compile(schema);
  assert.equal(files.length,34);
  for(const file of files){const ir=await readJson(join(HERE,'candidates',file));assert.ok(validate(ir),`${file}: ${JSON.stringify(validate.errors)}`);assert.deepEqual(roundTrip(ir),ir);assert.match(ir.unit.version,/^\d+\.\d+\.\d+$/);}
});

test('immutable source paths and Git blob identities remain exact',async()=>{
  const {execFileSync}=await import('node:child_process');
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:ROOT,encoding:'utf8'}).trim(),baseline.sourceCommit);
  for(const file of files){const ir=await readJson(join(HERE,'candidates',file));for(const source of ir.sources){assert.equal(execFileSync('git',['rev-parse',`${baseline.sourceCommit}:${source.path}`],{cwd:ROOT,encoding:'utf8'}).trim(),source.gitBlobSha);}}
});

test('frozen original malformed-input behavior has not drifted',async()=>{
  for(const [slug,expected] of Object.entries(baseline.units)){
    const ir=await readJson(join(HERE,'candidates',`${slug}.agent-ir.json`));
    const module=await import(pathToFileURL(join(ROOT,ir.executableBaseline.modulePath)));
    try {const serialized=JSON.stringify(module[expected.operation](undefined))??'undefined';assert.equal(expected.outcome,'return',slug);assert.equal(createHash('sha256').update(serialized).digest('hex'),expected.sha256,slug);}
    catch(error){assert.equal(expected.outcome,'throw',slug);assert.equal(`${error.constructor.name}:${error.message}`,expected.error,slug);}
  }
});

test('independent candidates are deterministic, semantic-boundary safe, and effect-free',async()=>{
  for(const file of files){const ir=await readJson(join(HERE,'candidates',file));const request={operation:ir.operations[0].id,input:{fictional:true,value:1}};const a=executeCandidate(ir,request);const b=executeCandidate(ir,{input:{value:1,fictional:true},operation:request.operation});assert.deepEqual(a,b);assert.equal(a.petId,ir.unit.id);assert.deepEqual(a.authority,{effectsAuthorized:false,providerCallsMade:false,companyEndorsed:false});}
});

test('negative boundaries reject unknown operations, executable values, cycles, and oversize input',async()=>{
  const ir=await readJson(join(HERE,'candidates',files[0]));
  assert.throws(()=>executeCandidate(ir,{operation:'not-declared',input:null}),/unknown operation/);
  assert.throws(()=>executeCandidate(ir,{operation:ir.operations[0].id,input:()=>{}}),/plain JSON/);
  const cycle={};cycle.self=cycle;assert.throws(()=>executeCandidate(ir,{operation:ir.operations[0].id,input:cycle}));
  assert.throws(()=>executeCandidate(ir,{operation:ir.operations[0].id,input:'x'.repeat(65537)}),/exceeds/);
});
