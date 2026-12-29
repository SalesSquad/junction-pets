import assert from "node:assert/strict";
import {test} from "node:test";
import {lexicalRank,finnishNominalRank} from "../src/memory/ranking.ts";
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
