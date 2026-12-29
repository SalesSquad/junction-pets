import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {buildEvidenceTwins} from "./evidence-twins-build.mjs";
const fixture=JSON.parse(readFileSync(new URL("./evidence-twins-v1.json",import.meta.url),"utf8"));
const hash=b=>createHash("sha256").update(b).digest("hex");
const root=fileURLToPath(new URL("../../../../../",import.meta.url));

function verify(data){
 assert.equal(data.schema,"butler.multilingual-evidence-twins/v1");
 assert.equal(data.rights.trainingEligible,false);assert.equal(data.rights.redistributionEligible,false);
 assert.equal(data.labelProvenance.independentHumanLabels,false);
 const families=new Map(),pairs=new Map(),rowIds=new Set(),splitHashes=new Map();
 for(const family of data.families){
  assert.ok(!families.has(family.id));
  const bytes=execFileSync("git",["-C",root,"show",data.sourceRevision+":"+family.path]);
  assert.equal(hash(bytes),family.sha256);
  assert.equal(execFileSync("git",["-C",root,"rev-parse",data.sourceRevision+":"+family.path],{encoding:"utf8"}).trim(),family.blobSha);
  families.set(family.id,{...family,bytes});
  assert.ok(!splitHashes.has(family.sha256)||splitHashes.get(family.sha256)===family.split);
  splitHashes.set(family.sha256,family.split);
 }
 for(const row of data.rows){
  assert.ok(!rowIds.has(row.id));rowIds.add(row.id);
  const family=families.get(row.familyId);assert.ok(family);assert.equal(row.split,family.split);
  assert.equal(row.candidates.length,2);assert.equal(new Set(row.candidates.map(c=>c.id)).size,2);
  for(const c of row.candidates){
   assert.equal(c.end-c.start,Buffer.byteLength(c.text));assert.equal(hash(family.bytes.subarray(c.start,c.end)),c.sha256);
   assert.equal(family.bytes.subarray(c.start,c.end).toString("utf8"),c.text);assert.equal(c.id,c.sha256);
   assert.ok(!splitHashes.has(c.sha256)||splitHashes.get(c.sha256)===family.split);splitHashes.set(c.sha256,family.split);
  }
  if(row.variant==="present"){
   const a=row.answer,c=row.candidates.find(c=>c.id===a.candidateId);assert.ok(c);
   const selected=Buffer.from(c.text).subarray(a.start,a.end);
   assert.equal(selected.toString("utf8"),a.text);
   assert.equal(a.end-a.start,Buffer.byteLength(a.text));
  }else assert.equal(row.answer,null);
  const members=pairs.get(row.pairId)??[];members.push(row);pairs.set(row.pairId,members);
 }
 for(const members of pairs.values()){
  assert.equal(members.length,4);
  assert.equal(new Set(members.map(r=>r.familyId)).size,1);assert.equal(new Set(members.map(r=>r.split)).size,1);
  const expect=(language,variant)=>{const found=members.filter(r=>r.language===language&&r.variant===variant);assert.equal(found.length,1);return found[0]};
  const en=expect("en","present"),fi=expect("fi","present"),enMissing=expect("en","missing"),fiMissing=expect("fi","missing");
  assert.notEqual(en.question,fi.question);assert.deepEqual(en.answer,fi.answer);assert.deepEqual(en.candidates,fi.candidates);assert.deepEqual(enMissing.candidates,fiMissing.candidates);
  assert.equal(en.question,enMissing.question);assert.equal(fi.question,fiMissing.question);
  assert.ok(!enMissing.candidates.some(c=>c.id===en.answer.candidateId||c.text.normalize("NFKC").toLowerCase().includes(en.answer.text.normalize("NFKC").toLowerCase())));
  assert.equal(enMissing.candidates.filter(c=>en.candidates.some(p=>p.id===c.id)).length,1);
 }
 return {families:families.size,pairs:pairs.size,rows:rowIds.size};
}
test("frozen serialized dataset replays exactly from pinned source",()=>assert.deepEqual(fixture,buildEvidenceTwins()));
test("independent UTF8 source/answer oracle and matched EN/FI family splits",()=>{
 assert.deepEqual(verify(fixture),{families:12,pairs:24,rows:96});
 for(const split of ["development","test"]){
  assert.equal(fixture.families.filter(x=>x.split===split).length,6);assert.equal(fixture.rows.filter(x=>x.split===split).length,48);
 }
});
test("mutated spans, source clocks, pair split and missing-evidence labels fail",()=>{
 for(const mutate of [
  x=>x.rows[0].candidates[0].text+="x",x=>x.rows[0].answer.start++,
  x=>x.families[0].blobSha="0".repeat(40),x=>x.rows[0].split="test",
  x=>x.rows[1].answer=x.rows[0].answer,x=>x.rows[1].candidates=x.rows[0].candidates
 ]){
  const bad=structuredClone(fixture);mutate(bad);assert.throws(()=>verify(bad));
 }
});
