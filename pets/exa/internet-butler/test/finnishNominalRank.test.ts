import assert from "node:assert/strict";
import {test} from "node:test";
import {lexicalRank,finnishNominalRank,technicalDocumentRank,finnishMultiwordNominalRank} from "../src/memory/ranking.ts";
test("Finnish fallback is explicit, exact-first, deterministic and ranking-only",()=>{
 const docs=[{id:"b",text:"kaupungissa"},{id:"a",text:"koululle"},{id:"c",text:"kaupungista"}];
 assert.deepEqual(finnishNominalRank("kaupunki",docs,"fi"),[]); // stem alternation not covered
 const regular=[{id:"b",text:"taloissa"},{id:"a",text:"talossa"}];
 assert.deepEqual(finnishNominalRank("talo",regular,"fi"),[]); // short stem not expanded
 const candidates=[{id:"b",text:"kirjastossa"},{id:"a",text:"kirjastolle"}];
 assert.deepEqual(lexicalRank("kirjasto",candidates),[]);
 assert.deepEqual(finnishNominalRank("kirjasto",candidates,"fi"),["a","b"]);
 assert.deepEqual(finnishNominalRank("kirjasto",candidates.slice().reverse(),"fi"),["a","b"]);
 assert.deepEqual(finnishNominalRank("kirjasto",candidates,"en"),[]);
 const exact=[...candidates,{id:"c",text:"kirjasto"}];assert.deepEqual(finnishNominalRank("kirjasto",exact,"fi"),lexicalRank("kirjasto",exact));
});
test("unrecognized suffix, multikey and unrelated queries do not expand",()=>{
 const docs=[{id:"x",text:"kirjastopalvelu"},{id:"y",text:"kirjastossa"}];
 assert.deepEqual(finnishNominalRank("kirjasto palvelu",docs,"fi"),[]);
 assert.deepEqual(finnishNominalRank("kirjasto",docs.slice(0,1),"fi"),[]);
 assert.deepEqual(finnishNominalRank("satama",docs,"fi"),[]);
 assert.deepEqual(finnishNominalRank("kirjasto",[], "fi"),[]);
});

test("multiword regular nominal hints preserve incumbent and require all distinct witnesses",()=>{
 const docs=[{id:"a",text:"Kirjastossa palvelussa on taulu."},{id:"b",text:"Kirjastossa on taulu."},{id:"c",text:"Palvelussa on numero."}];
 const q="kirjasto palvelu",base=technicalDocumentRank(q,docs,"fi");
 const r=finnishMultiwordNominalRank(q,docs,"fi");
 assert.deepEqual(r.rankedIds,["a"]);
 assert.deepEqual(r.rankedIds.slice(0,base.rankedIds.length),base.rankedIds);
 assert.deepEqual(r.discovery,base.discovery);
 assert.equal(r.discovery.state,"unknown");
 assert.equal(r.semanticSupportEstablished,false);
 assert.equal(r.nominalMultiword.evidenceEstablished,false);
 assert.equal(r.nominalMultiword.defaultActivated,false);
 assert.deepEqual(finnishMultiwordNominalRank(q,docs.slice(1),"fi").nominalMultiword.supplementalIds,[]);
 assert.deepEqual(finnishMultiwordNominalRank(q,docs.slice().reverse(),"fi").rankedIds,r.rankedIds);
 const partial=[{id:"x",text:"kirjasto"},...docs];
 const mixed=finnishMultiwordNominalRank(q,partial,"fi"),prior=technicalDocumentRank(q,partial,"fi");
 assert.deepEqual(mixed.rankedIds.slice(0,prior.rankedIds.length),prior.rankedIds);
 assert.deepEqual(mixed.nominalMultiword.supplementalIds,["a"]);
 assert.deepEqual(mixed.discovery,prior.discovery);
});
test("multiword hints refuse unsupported query shape and preserve exact behavior",()=>{
 const docs=[{id:"a",text:"Kirjastossa palvelussa on taulu."}];
 for(const [q,lang] of [["kirjasto palvelu","en"],["kirjasto kirjasto","fi"],["kirjasto palvelu?","fi"],["kirjasto ja palvelu","fi"],["kirjasto palvelu 123","fi"],["kirjasto","fi"]] as const){
  const r=finnishMultiwordNominalRank(q,docs,lang);
  assert.deepEqual(r.rankedIds,technicalDocumentRank(q,docs,lang).rankedIds);
  assert.deepEqual(r.nominalMultiword.supplementalIds,[]);
 }
 assert.deepEqual(finnishMultiwordNominalRank("kirjasto palvelu",[{id:"a",text:"kirjastopalvelu"}],"fi").nominalMultiword.supplementalIds,[]);
 assert.deepEqual(finnishMultiwordNominalRank("kirjasto palvelu",[{id:"a",text:"kirjastossa kirjastossa"}],"fi").nominalMultiword.supplementalIds,[]);
 assert.throws(()=>finnishMultiwordNominalRank("kirjasto palvelu",[...docs,...docs],"fi"),/invalid technical candidate/);
});
