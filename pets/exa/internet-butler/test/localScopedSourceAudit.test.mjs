import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {auditScopedLocalSources,replayScopedLocalAudit,prepareScopedDiscovery} from "../src/research/scopedSourceAudit.mjs";
const sha=(v,algorithm="sha256")=>createHash(algorithm).update(v).digest("hex");
const fixture=(id,text,revision="a".repeat(40))=>{
 const b=Buffer.from(text);return {id,repository:"synthetic/fixture",revision,path:id+".json",blobSha:sha(Buffer.concat([Buffer.from("blob "+b.length+"\0"),b]),"sha1"),sha256:sha(b),text,discoverySpan:{start:0,end:b.length,sha256:sha(b)}};
};
const field=(ids,entity="alpha",fieldPath=["sample","hour"],type="integer",objectPath=[])=>({id:"q",question:"What is the exact field?",query:"exact hour sample",language:"en",type,selector:{kind:"json-object-field",entity,entityKey:"id",fieldPath},scopes:ids.map(sourceId=>({sourceId,objectPath}))});
const run=(sources,fields=[field(sources.map(x=>x.id))],options={})=>auditScopedLocalSources({sources,fields},options);
const receipt=(input,ranks,unavailable=[],queryUnavailable=false)=>({schema:"butler.scoped-e5-discovery/v1",inputSha256:prepareScopedDiscovery(input).inputSha256,modelRevision:"614241f622f53c4eeff9890bdc4f31cfecc418b3",modelPins:{"model.onnx":"dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88","tokenizer.json":"0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"},rows:[{id:"q",rankedSourceIds:ranks,unavailableSourceIds:unavailable,queryUnavailable}]});
test("same field different entity is not conflict; exact source relation and actual audit replay",async()=>{
 const a=fixture("a",'{"name":"Ääni","id":"alpha","sample":{"hour":24}}'),b=fixture("b",'{"id":"beta","sample":{"hour":31}}');
 const input={sources:[a,b],fields:[field(["a","b"])]};
 const r=await auditScopedLocalSources(input),row=r.rows[0];
 assert.equal(row.answerState,"captured");assert.deepEqual(row.choices.map(x=>x.value),[24]);
 assert.deepEqual(row.scopeObservations.map(x=>x.status),["literal","different_entity"]);
 const v=row.scopeObservations[0].valueAnchor;assert.equal(Buffer.from(a.text).subarray(v.start,v.end).toString(),"24");
 assert.equal(r.semanticSupportEstablished,false);assert.equal(r.humanReviewRequired,true);
 const replay=await replayScopedLocalAudit(input,r);
 assert.equal(replay.sourceBytesMatched,true);assert.equal(replay.extractionReplayed,true);assert.equal(replay.humanReviewPerformed,false);
});
test("same entity across source versions differing value is conflict; equal value citations retained",async()=>{
 const a=fixture("a",'{"id":"alpha","sample":{"hour":24}}'),b=fixture("b",'{"id":"alpha","sample":{"hour":31}}',"b".repeat(40));
 const r=await run([a,b]);assert.equal(r.rows[0].answerState,"conflict");assert.deepEqual(r.rows[0].choices.map(x=>x.value),[24,31]);
 const c=fixture("c",'{"id":"alpha","sample":{"hour":24}}',"c".repeat(40));const equal=await run([a,c]);assert.equal(equal.rows[0].answerState,"captured");assert.equal(equal.rows[0].choices[0].refs.length,2);
});
test("missing requested entity/field is unknown; unresolved entity or unsupported type blocks unique capture",async()=>{
 const a=fixture("a",'{"id":"alpha","sample":{"hour":24}}'),b=fixture("b",'{"id":"beta","sample":{"hour":31}}');
 assert.equal((await run([b])).rows[0].answerState,"unknown");
 assert.equal((await run([fixture("c",'{"id":"alpha","sample":{}}')])).rows[0].answerState,"unknown");
 assert.equal((await run([a,fixture("d",'{"sample":{"hour":41}}')])).rows[0].answerState,"unknown");
 assert.equal((await run([a,fixture("e",'{"id":"alpha","sample":{"hour":2.5}}')])).rows[0].answerState,"unknown");
 assert.equal((await run([a,fixture("f",'{"id":"alpha","sample":{"hour":null}}')])).rows[0].answerState,"unknown");
});
test("strict JSON duplicate decoded keys refused",async()=>{
 await assert.rejects(run([fixture("a",'{"id":"alpha","id":"beta","sample":{"hour":24}}')]),/duplicate-key/);
 await assert.rejects(run([fixture("a",'{"id":"alpha","\\u0069d":"beta","sample":{"hour":24}}')]),/duplicate-key/);
 await assert.rejects(run([fixture("a",'{"id":"alpha","sample":{"hour":24,}}')]),/invalid/);
});
test("exact nested object scope and typed string interior/boolean spans",async()=>{
 const a=fixture("a",'{"items":[{"id":"alpha","name":"Mänty","active":false},{"id":"beta","name":"Other","active":true}]}');
 const r=await run([a],[field(["a"],"alpha",["name"],"text",["items",0]),{...field(["a"],"alpha",["active"],"boolean",["items",0]),id:"q2"}]);
 assert.deepEqual(r.rows.map(x=>x.choices[0].value),["Mänty",false]);
 const v=r.rows[0].scopeObservations[0].valueAnchor;assert.equal(Buffer.from(a.text).subarray(v.start,v.end).toString(),"Mänty");
 const esc=fixture("b",'{"id":"alpha","name":"M\\u00e4nty"}');assert.equal((await run([esc],[field(["b"],"alpha",["name"],"text")])).rows[0].answerState,"unknown");
});
test("record-block must be complete exact source-native entity/field/value lines",async()=>{
 const a=fixture("a","Title\nEntity: alpha\nField: rows\nValue: 24\nTail"),b=Buffer.from(a.text);
 const begin=b.indexOf(Buffer.from("Entity:")),end=b.indexOf(Buffer.from("\nTail"));
 const f={id:"q",question:"Rows?",query:"rows alpha",language:"en",type:"integer",selector:{kind:"record-block",entity:"alpha",field:"rows"},scopes:[{sourceId:"a",recordSpan:{start:begin,end,sha256:sha(b.subarray(begin,end))}}]};
 assert.equal((await run([a],[f])).rows[0].choices[0].value,24);
 const trunc={...f,scopes:[{sourceId:"a",recordSpan:{start:begin,end:end-1,sha256:sha(b.subarray(begin,end-1))}}]};
 assert.equal((await run([a],[trunc])).rows[0].answerState,"unknown");
});
test("E5 ranking cannot change exact answer or conflict, and input-bound receipt is checked",async()=>{
 const a=fixture("a",'{"id":"alpha","sample":{"hour":24}}'),b=fixture("b",'{"id":"beta","sample":{"hour":31}}'),input={sources:[a,b],fields:[field(["a","b"])]};
 const base=await auditScopedLocalSources(input),model=await auditScopedLocalSources(input,{e5Receipt:receipt(input,["b","a"])});
 assert.equal(model.rows[0].answerState,base.rows[0].answerState);assert.deepEqual(model.rows[0].choices,base.rows[0].choices);
 assert.equal(model.rows[0].discovery.e5.rankedSourceIds[0],"b");assert.equal(model.rows[0].discovery.e5.producerIdentityAuthenticated,false);
 assert.deepEqual((await auditScopedLocalSources(input,{e5Unavailable:true})).rows[0].choices,base.rows[0].choices);
 await assert.rejects(auditScopedLocalSources(input,{e5Receipt:receipt(input,["foreign"],["a"])}),/rank scope/);
 await assert.rejects(auditScopedLocalSources(input,{e5Receipt:{...receipt(input,["a","b"]),inputSha256:"0".repeat(64)}}),/binding/);
});
test("tampered source/span/replay refused",async()=>{
 const a=fixture("a",'{"id":"alpha","sample":{"hour":24}}'),input={sources:[a],fields:[field(["a"])]};
 await assert.rejects(auditScopedLocalSources({...input,sources:[{...a,text:a.text.replace("24","25")}]}),/source bytes/);
 await assert.rejects(auditScopedLocalSources({...input,sources:[{...a,discoverySpan:{...a.discoverySpan,sha256:"0".repeat(64)}}]}),/span digest/);
 const r=await auditScopedLocalSources(input);await assert.rejects(replayScopedLocalAudit(input,{...r,coverage:{captured:0,unknown:1,conflict:0}}),/replay mismatch/);
});
