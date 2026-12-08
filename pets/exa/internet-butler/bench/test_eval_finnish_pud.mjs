import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {grade,metrics,runPud} from "./eval_finnish_pud.mjs";
test("independent top1 precision, known/unknown recall and coverage oracle",()=>{
 const rows=[grade({gold:"a"},["a"]),grade({gold:"b"},["a","b"]),grade({gold:null},["a"]),grade({gold:null},[])];
 assert.deepEqual(metrics(rows),{rows:4,known:2,unknown:2,ranked:3,correctTop1:1,hit3:2,wrongKnownTop1:1,unknownRanked:1,precision:.333333,knownRecall:.5,unknownRecall:.5,coverage:.75,wrongRankRate:.666667});
 assert.equal(metrics([grade({gold:null},[])]).precision,null);
 assert.throws(()=>runPud(Buffer.from("{}")));
});
test("actual pinned source fixture produces unchanged rank results and valid pairing",()=>{
 const path=process.env.PUD_FROZEN_FIXTURE;
 if(!path)throw Error("explicit prospectively frozen source fixture required");
 const bytes=readFileSync(path),r=runPud(bytes);
 assert.deepEqual(r,runPud(bytes));assert.equal(r.observations.length,512);
 for(const genre of ["news","wikipedia"]){
  assert.equal(r.results[genre].lexical.known,128);assert.equal(r.results[genre].lexical.unknown,128);
 }
 assert.equal(r.trainingEligible,false);assert.equal(r.productionEligible,false);assert.equal(r.blindReleaseHoldout,false);
 assert.throws(()=>runPud(Buffer.concat([bytes,Buffer.from(" ")])));
});
