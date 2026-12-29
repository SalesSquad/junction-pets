import {test} from "node:test";
import assert from "node:assert/strict";
import {lexicalRank,technicalDocumentRank} from "../src/memory/ranking.ts";
test("exact lexical prefix remains identical while technical aliases add candidate recall",()=>{
 const docs=[{id:"report",text:"projectResearchReport verifies selected literals"},{id:"partial",text:"project planning notes"},{id:"other",text:"table geometry"}];
 const q="project research report",baseline=lexicalRank(q,docs),r=technicalDocumentRank(q,docs);
 assert.deepEqual(r.rankedIds.slice(0,baseline.length),baseline);assert.deepEqual(r.lexicalIds,baseline);
 assert.ok(r.rankedIds.includes("report"));assert.equal(r.discovery.candidateId,"report");assert.equal(r.semanticSupportEstablished,false);
 assert.deepEqual(technicalDocumentRank(q,docs.slice().reverse()).rankedIds,r.rankedIds);
 assert.equal(technicalDocumentRank("projectResearchReport",docs).discovery.candidateId,"report");
});
test("explicit unknown, ambiguity, exact anchors, Finnish opt-in, and no authority",()=>{
 const docs=[{id:"a",text:"sourceSha source hash"},{id:"b",text:"source SHA other record"},{id:"c",text:"unrelated data"}];
 assert.equal(technicalDocumentRank("source sha",docs).discovery.state,"ambiguous");
 assert.equal(technicalDocumentRank("sourceSha",docs).discovery.candidateId,"a");
 assert.equal(technicalDocumentRank("source unsupported",docs).discovery.state,"unknown");
 assert.equal(technicalDocumentRank("source unsupported",docs).discovery.candidateId,null);
 const fi=[{id:"x",text:"kirjastossa on aineistoa"}];
 assert.deepEqual(technicalDocumentRank("kirjasto",fi,"en").rankedIds,[]);
 assert.equal(technicalDocumentRank("kirjasto",fi,"fi").discovery.candidateId,"x");
 assert.equal(technicalDocumentRank("kirjasto",fi,"fi").method,"finnish-nominal");
 assert.equal(technicalDocumentRank("none",[]).discovery.state,"unknown");
 const negation=technicalDocumentRank("live support",[{id:"x",text:"No live support is provided."}]);
 assert.equal(negation.discovery.candidateId,"x"); // documents mentioning a phrase, never support
 assert.equal(negation.semanticSupportEstablished,false);
});
test("source identity, size and locale boundaries reject rather than merge or expand input",()=>{
 assert.throws(()=>technicalDocumentRank("a",[{id:"x",text:"abc"},{id:"x",text:"def"}]));
 assert.throws(()=>technicalDocumentRank("x".repeat(513),[]));
 assert.throws(()=>technicalDocumentRank("a",[{id:"x",text:"x".repeat(131073)}]));
 assert.throws(()=>technicalDocumentRank("a",[],"de" as "en"));
});
