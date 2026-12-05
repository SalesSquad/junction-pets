import assert from "node:assert/strict";
import { test } from "node:test";
import { bm25, lexicalRank, reciprocalRankFusion } from "../src/memory/ranking.ts";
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
test("BM25 preserves scores with repeated Unicode terms, empty documents and duplicate IDs",()=>{
 const docs=[{id:"same",text:"JUNA juna １２"},{id:"empty",text:"!"},{id:"other",text:"juna"},{id:"same",text:"１２ other words"}];
 const query="JUNA juna 12";
 const avg=7/4;
 const expected=(f:number,len:number,df:number)=>Math.log(1+(4-df+.5)/(df+.5))*f*2.2/(f+1.2*(.25+.75*len/avg));
 assert.deepEqual([...bm25(query,docs)],[["same",expected(1,3,2)],["other",expected(1,1,2)]]);
 assert.deepEqual([...bm25("!",docs)],[]);
 assert.deepEqual([...bm25("juna",[])],[]);
});
