import assert from "node:assert/strict";
import { test } from "node:test";
import { lexicalRank, reciprocalRankFusion } from "../src/memory/ranking.ts";
test("reciprocal rank fusion counts a candidate once per lane and is deterministic",()=>{
 const a=reciprocalRankFusion([["b","a","b","b"],["a","b"]]);
 assert.deepEqual(a,reciprocalRankFusion([["b","a"],["a","b"]]));
 assert.equal(a[0]?.[0],"a");
 assert.throws(()=>reciprocalRankFusion([["a"]],0));
});
test("BM25 lexical ranking uses text, never an attached label",()=>{
 const docs=[{id:"rail",text:"train delay compensation"},{id:"flight",text:"airport luggage"}];
 assert.deepEqual(lexicalRank("train delay",docs),["rail"]);
 assert.deepEqual(lexicalRank("unknown",docs),[]);
});
