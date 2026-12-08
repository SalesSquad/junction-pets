import test from "node:test";
import assert from "node:assert/strict";
import { technicalDocumentRank } from "../src/memory/ranking.ts";
import { finnishTechnicalRecast } from "../src/memory/finnishTechnicalRecast.ts";

test("Finnish query recasting supplements all-concept lexical witnesses only",()=>{
 const docs=[{id:"a",text:"The file path is a local string."},
             {id:"b",text:"File descriptions contain no other matching concept."},
             {id:"c",text:"A path is a local route."}];
 const result=finnishTechnicalRecast("tiedoston polku",docs,"fi");
 assert.deepEqual(result.rankedIds,["a"]);
 assert.deepEqual(result.recast.concepts,["polku","tiedosto"]);
 assert.deepEqual(result.recast.supplementalIds,["a"]);
 assert.equal(result.discovery.state,"unknown");
 assert.equal(result.semanticSupportEstablished,false);
 assert.equal(result.recast.evidenceEstablished,false);
 assert.equal(result.recast.defaultActivated,false);
});

test("the complete incumbent rank and decision stay unchanged as a prefix",()=>{
 const docs=[{id:"a",text:"Tiedoston esimerkki."},
             {id:"b",text:"A file path."},
             {id:"c",text:"A file directory."}];
 const base=technicalDocumentRank("tiedoston polku",docs,"fi");
 const result=finnishTechnicalRecast("tiedoston polku",docs,"fi");
 assert.deepEqual(result.rankedIds.slice(0,base.rankedIds.length),base.rankedIds);
 assert.deepEqual(result.lexicalIds,base.lexicalIds);
 assert.deepEqual(result.discovery,base.discovery);
 assert.deepEqual(result.recast.supplementalIds,["b"]);
});

test("one distinct concept cannot invent additional candidates",()=>{
 const docs=[{id:"a",text:"A file file file."}];
 const result=finnishTechnicalRecast("tiedosto tiedoston tiedostosta",docs,"fi");
 assert.deepEqual(result.recast.concepts,["tiedosto"]);
 assert.equal(result.recast.state,"insufficient_concepts");
 assert.deepEqual(result.recast.supplementalIds,[]);
});

test("English and unsupported terms preserve incumbent behavior",()=>{
 const docs=[{id:"a",text:"A matrix element and length."}];
 for(const [query,locale] of [["matrix element","en"],["tuntematon kysymys","fi"]] as const){
  const base=technicalDocumentRank(query,docs,locale);
  const result=finnishTechnicalRecast(query,docs,locale);
  assert.deepEqual(result.rankedIds,base.rankedIds);
  assert.deepEqual(result.discovery,base.discovery);
  assert.equal(result.semanticSupportEstablished,false);
 }
});

test("all supplemental rows have unique IDs and cannot promote discovery",()=>{
 const docs=[{id:"a",text:"A table row."},{id:"b",text:"A table row row."}];
 const query="taulukko rivi";
 const base=technicalDocumentRank(query,docs,"fi");
 const result=finnishTechnicalRecast(query,docs,"fi");
 assert.deepEqual(new Set(result.rankedIds),new Set(["a","b"]));
 assert.equal(result.rankedIds.length,2);
 assert.deepEqual(result.discovery,base.discovery);
 assert.equal(result.discovery.state,"unknown");
});
