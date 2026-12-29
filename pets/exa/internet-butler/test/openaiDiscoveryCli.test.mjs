import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, symlinkSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cli = fileURLToPath(new URL('../scripts/investigate.mjs', import.meta.url));
const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 5000 });
const capture = sources => ({object:'response',status:'completed',output:[{type:'web_search_call',status:'completed',action:{type:'search',sources}}]});
function fixture(t) {
 const dir=mkdtempSync(join(tmpdir(),'butler-discovery-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'capture.json');writeFileSync(file,JSON.stringify(capture([{url:'https://example.org/a'}])));return {dir,file};
}
test('existing CLI imports explicit public capture offline', t=>{
 const {file}=fixture(t);const r=invoke('--search-capture='+file,'--data-scope=public');assert.equal(r.status,0,r.stderr);const p=JSON.parse(r.stdout);assert.equal(p.providerCalls,0);assert.equal(p.eligibleForEvidenceCover,false);assert.equal(p.candidates[0].url,'https://example.org/a');
});
test('CLI rejects private scope and any combined execution or compilation flags',t=>{
 const {file}=fixture(t);for(const extra of [[],['--data-scope=private'],['--data-scope=public','--execute=1'],['--data-scope=public','--prepare'],['--data-scope=public','--compile=public question'],['--data-scope=public','--manifest='+file]])assert.notEqual(invoke('--search-capture='+file,...extra).status,0);
});
test('CLI refuses symlink, directory, oversized file and malformed capture',t=>{
 const {dir,file}=fixture(t);const sym=join(dir,'link.json');symlinkSync(file,sym);const folder=join(dir,'folder');mkdirSync(folder);const huge=join(dir,'huge.json');writeFileSync(huge,Buffer.alloc(2*1024*1024+1));const bad=join(dir,'bad.json');writeFileSync(bad,'{');for(const p of [sym,folder,huge,bad])assert.notEqual(invoke('--search-capture='+p,'--data-scope=public').status,0);
});
test('CLI holds empty candidate set with exit status 2',t=>{
 const {file}=fixture(t);writeFileSync(file,JSON.stringify(capture([])));const r=invoke('--search-capture='+file,'--data-scope=public');assert.equal(r.status,2,r.stderr);assert.equal(JSON.parse(r.stdout).status,'review_required');
});
test('original investigation compile and offline plan remain usable',t=>{
 const {dir}=fixture(t);const r=invoke('--compile=public technical question','--language=fi');assert.equal(r.status,0,r.stderr);const m=JSON.parse(r.stdout);assert.equal(m.facets.length,4);const file=join(dir,'manifest.json');writeFileSync(file,r.stdout);const p=invoke('--manifest='+file);assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).providerCalls,0);assert.equal(JSON.parse(p.stdout).tasks.length,4);
});
test('existing CLI compares two captures offline and refuses mixed flags',t=>{
 const {dir,file}=fixture(t);const exa=join(dir,'exa.json');writeFileSync(exa,JSON.stringify({results:[{url:'https://example.org/a',highlights:['source text']}]}));
 const r=invoke('--search-capture='+file,'--exa-capture='+exa,'--data-scope=public');assert.equal(r.status,0,r.stderr);const p=JSON.parse(r.stdout);assert.equal(p.metrics.overlap,1);assert.equal(p.providerCalls,0);assert.equal(p.eligibleForEvidenceCover,false);
 for(const args of [['--exa-capture='+exa,'--manifest='+file],['--search-capture='+file,'--encoder-ranking='+exa,'--data-scope=public'],['--search-capture='+file,'--exa-capture='+exa,'--data-scope=public','--execute=1']])assert.notEqual(invoke(...args).status,0);
});
