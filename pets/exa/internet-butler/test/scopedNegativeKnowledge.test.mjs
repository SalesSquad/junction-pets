import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {auditScopedLocalSources,replayScopedNegativeKnowledge} from "../src/research/scopedSourceAudit.mjs";

const hash=(v,alg="sha256")=>createHash(alg).update(v).digest("hex");
function source(id,object,revision="a".repeat(40)){
 const text=JSON.stringify(object),b=Buffer.from(text);
 return {id,repository:"synthetic/fixture",revision,path:id+".json",blobSha:hash(Buffer.concat([Buffer.from("blob "+b.length+"\0"),b]),"sha1"),sha256:hash(b),text,discoverySpan:{start:0,end:b.length,sha256:hash(b)}};
}
const row=(ids,fieldPath=["enabled"])=>({id:"finding",question:"Is the option stated?",query:"exact stated option",language:"en",type:"boolean",
 selector:{kind:"json-object-field",entity:"Ääni",entityKey:"id",fieldPath},
 scopes:ids.map(sourceId=>({sourceId,objectPath:[]}))});
const bundle=(sources,field=row(sources.map(x=>x.id)))=>({sources,fields:[field]});
const derive=async input=>replayScopedNegativeKnowledge(input,await auditScopedLocalSources(input));
const cli=(request,args=[])=>spawnSync(process.execPath,[new URL("../scripts/local-scoped-source-audit.mjs",import.meta.url).pathname,...args],{input:JSON.stringify(request),encoding:"utf8"});

test("independent own-property baseline matches 64 two-object evidence combinations",async()=>{
 const objects=[{id:"Ääni"},{id:"Ääni",enabled:false},{id:"Ääni",enabled:true},{id:"Ääni",enabled:null},{id:"Other"},{enabled:false},{id:"Ääni",enabled:{}},{id:"Ääni",enabled:"false"}];
 for(const a of objects)for(const b of objects){
  const input=bundle([source("a",a),source("b",b)]);
  const result=await derive(input);
  const expected=[a,b].every(x=>x.id==="Ääni"&&!Object.hasOwn(x,"enabled"));
  assert.equal(result.receipts.length,Number(expected));
  if(expected) assert.equal(result.receipts[0].objectCount,2);
  assert.equal(result.maySuppressDiscovery,false);
  assert.equal(result.independentReplication,false);
  assert.equal(result.sourceCurrentStateVerified,false);
  assert.equal(result.providerCalls,0);
 }
});

test("receipt refuses nested paths, wrong object path and a different record label",async()=>{
 assert.equal((await derive(bundle([source("a",{id:"Ääni",nested:"inaccessible"})],row(["a"],["nested","enabled"])))).receipts.length,0);
 const f=row(["a"]);f.scopes[0].objectPath=["absent"];
 assert.equal((await derive(bundle([source("a",{id:"Ääni"})],f))).receipts.length,0);
 const text="Entity: Ääni\nField: other\nValue: false",b=Buffer.from(text);
 const record={...source("a",null),text,blobSha:hash(Buffer.concat([Buffer.from("blob "+b.length+"\0"),b]),"sha1"),sha256:hash(b),discoverySpan:{start:0,end:b.length,sha256:hash(b)}};
 const plan={...row(["a"]),selector:{kind:"record-block",entity:"Ääni",field:"enabled"},scopes:[{sourceId:"a",recordSpan:record.discoverySpan}]};
 assert.equal((await derive(bundle([record],plan))).receipts.length,0);
});

test("cannot reuse across source revision or selector, nor forge audit",async()=>{
 const a=bundle([source("a",{id:"Ääni"})]),audit=await auditScopedLocalSources(a);
 const revised=bundle([source("a",{id:"Ääni"},"b".repeat(40))]);
 const changed=bundle([source("a",{id:"Ääni",enabled:false},"b".repeat(40))]);
 const selected=bundle(a.sources,row(["a"],["other"]));
 for(const candidate of [revised,changed,selected])await assert.rejects(replayScopedNegativeKnowledge(candidate,audit),/replay mismatch/);
 assert.notEqual((await derive(revised)).receipts[0].scopeSha256,(await derive(a)).receipts[0].scopeSha256);
 const tampered=structuredClone(audit);tampered.rows[0].scopeObservations[0].objectAnchor.sha256="0".repeat(64);
 await assert.rejects(replayScopedNegativeKnowledge(a,tampered),/replay mismatch/);
});

test("actual legacy audit and new replay CLI in fresh processes; rejects runtime model flags",()=>{
 const input=bundle([source("a",{id:"Ääni"})]);
 const a=cli({mode:"audit",input});assert.equal(a.status,0,a.stderr);
 const audit=JSON.parse(a.stdout);assert.equal(audit.rows[0].answerState,"unknown");
 const r={mode:"negative-replay",input,audit};
 const b=cli(r),c=cli(r);assert.equal(b.status,0,b.stderr);assert.equal(c.status,0,c.stderr);
 assert.equal(b.stdout,c.stdout);
 const out=JSON.parse(b.stdout);assert.equal(out.receipts[0].kind,"direct_key_missing_in_declared_objects");
 assert.equal(out.sourceInputSha256,audit.sourceInputSha256);
 assert.equal(JSON.stringify(out).includes("Ääni"),false);
 assert.equal(cli(r,["--e5-model-dir","unused"]).status,2);
 assert.equal(cli({...r,fresh:true}).status,2);
 assert.equal(cli({mode:"replay",input,audit}).status,0);
});
