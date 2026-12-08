import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {sourceGroundedShortlist,TOP_K} from "./e5_source_grounded_shortlist.mjs";
const sha=(b,algo="sha256")=>createHash(algo).update(b).digest("hex");
const fixture=(id,text,excerpt=text)=>{
 const bytes=Buffer.from(text);
 return {id,text:excerpt,excerptStart:bytes.indexOf(Buffer.from(excerpt)),source:{repository:"fixture/synthetic",revision:"a".repeat(40),path:id+".txt",blobSha:sha(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]),"sha1"),sha256:sha(bytes),text}};
};
const row=(candidateIds,selector={anchor:"Rivimäärä",relation:"after_colon",valueType:"integer"})=>({id:"q",query:"Mikä on rivimäärä?",locale:"fi",candidateIds,selector});
const run=(docs,ranks,extra={})=>sourceGroundedShortlist({row:row(docs.map(d=>d.id)),documents:docs,rankedIds:ranks,...extra});
test("exact Finnish byte span and Evidence Kit audit/replay",async()=>{
 const d=fixture("a","Åäily\nRivimäärä: 24\nLoppu","Rivimäärä: 24\nLoppu");
 const r=await run([d],["a"]);
 assert.equal(r.state,"present");assert.equal(r.selections.length,1);assert.equal(r.selections[0].value,"24");
 assert.equal(Buffer.from(d.text).subarray(r.selections[0].startByte,r.selections[0].endByte).toString(),"24");
 assert.equal(r.sourceBytesMatched,true);assert.equal(r.extractionReplayed,true);
 assert.equal(r.semanticSupportEstablished,false);assert.equal(r.humanReviewPerformed,false);
});
test("whole pool detects conflict beyond top-three",async()=>{
 const docs=[fixture("a","Rivimäärä: 24"),fixture("b","Vieras: 24"),fixture("c","Muu: 9"),fixture("d","Rivimäärä: 31")];
 const r=await run(docs,["a","b","c","d"]);
 assert.equal(TOP_K,3);assert.equal(r.state,"conflict");assert.deepEqual(r.selections.map(x=>x.value),["24","31"]);
 assert.equal(r.shortlist.includes("d"),false);
});
test("known below top-three remains unknown; full comparator recovers",async()=>{
 const docs=[fixture("a","Vieras: 24"),fixture("b","Muu: 9"),fixture("c","Rivejä: 24"),fixture("d","Rivimäärä: 31")];
 const rank=["a","b","c","d"];
 assert.equal((await run(docs,rank)).state,"unknown");
 assert.equal((await run(docs,rank,{mode:"full-selector"})).state,"present");
});
test("rank alone cannot support unrelated, missing or malformed evidence",async()=>{
 assert.equal((await run([fixture("x","Väärä rivimäärä 24")],["x"])).state,"unknown");
 assert.equal((await run([fixture("a","Rivimäärä: 24"),fixture("b","Rivimäärä: 2.5")],["a","b"])).state,"unknown");
 assert.equal((await run([fixture("a","Rivimäärä: 24")],["a"],{rankingInvalid:true})).state,"unknown");
 assert.equal((await run([fixture("a","Rivimäärä: 24")],["a"],{row:row(["a"],null)})).state,"unknown");
});
test("same literal across independent sources does not generate false conflict",async()=>{
 const r=await run([fixture("a","Rivimäärä: 24"),fixture("b","Rivimäärä: 24")],["a","b"]);
 assert.equal(r.state,"present");assert.equal(r.selections.length,2);
});
test("evidence blind control never chooses source",async()=>{
 const r=await run([fixture("a","Rivimäärä: 24")],["a"],{mode:"evidence-blind"});
 assert.equal(r.state,"unknown");assert.deepEqual(r.selections,[]);assert.deepEqual(r.matchedDocumentIds,[]);
});
test("bounded explicit relations and integer ambiguity",async()=>{
 for(const [text,selector,wanted] of [
 ["Field = true",{anchor:"Field",relation:"after_equals",valueType:"boolean"},"true"],
 ["Field: `alpha`",{anchor:"Field",relation:"inline_code",valueType:"string"},"alpha"],
 ['Field: "béta"',{anchor:"Field",relation:"quoted",valueType:"string"},"béta"],
 ["Field: 12 rows",{anchor:"Field",relation:"integer_after_anchor",valueType:"integer"},"12"],
 ["Field: 12.3",{anchor:"Field",relation:"integer_after_anchor",valueType:"integer"},null],
 ["Field: 1,000",{anchor:"Field",relation:"integer_after_anchor",valueType:"integer"},null]
 ]){
  const d=fixture("a",text);const r=await run([d],["a"],{row:row(["a"],selector)});
  assert.equal(r.state,wanted===null?"unknown":"present");if(wanted!==null)assert.equal(r.selections[0].value,wanted);
 }
});
test("wrong rank identity and tampered original bytes are refused",async()=>{
 const d=fixture("a","Rivimäärä: 24");
 await assert.rejects(run([d],["foreign"]),/rank scope/);
 await assert.rejects(run([{...d,source:{...d.source,text:"Rivimäärä: 25"}}],["a"]),/source excerpt mismatch/);
});
