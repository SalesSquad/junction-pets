import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { markFabricated } from "../src/lib/citations.ts";
import { applyCitationJudgments } from "../src/lib/judge.ts";
import { bindStrictQuotes } from "../src/lib/strictResearch.ts";
import type { Claim, Evidence } from "../src/lib/types.ts";

type Fixture = {id:string;split:string;family:string;highlights:string[];quote:string;expected:"present"|"fabricated";missingSource?:boolean};
const raw=readFileSync(new URL("./fixtures/contiguous-citation-holdout-20261209.json",import.meta.url));
const cases:Fixture[]=JSON.parse(raw.toString("utf8")).cases;
const fixtureSha="cb5e6d68e6e1f51778c70d7ceff51fffba5084e11737d2cbcf43bdef44b1efe5";
function input(c:Fixture):{claim:Claim;evidence:Evidence[]} {
  return {claim:{text:c.quote,sourceId:c.missingSource?"missing":"source",quote:c.quote},
    evidence:[{id:"source",title:"Fixture",url:"https://example.org/document",domain:"example.org",
      highlights:c.highlights,provenance:"SYNTHETIC"}]};
}
test("frozen fixture families are disjoint",()=>{
  assert.equal(createHash("sha256").update(raw).digest("hex"),fixtureSha);
  const dev=new Set(cases.filter(c=>c.split==="development").map(c=>c.family));
  for(const c of cases.filter(c=>c.split==="holdout"))assert.equal(dev.has(c.family),false);
  assert.equal(cases.filter(c=>c.split==="holdout").length,12);
});
for(const split of ["development","holdout"])test(split+" contiguous quote presence labels and refusal preservation",()=>{
  for(const c of cases.filter(c=>c.split===split)){
    const {claim,evidence}=input(c);
    const result=markFabricated([claim],evidence)[0]!;
    assert.equal(result.verdict==="fabricated"?"fabricated":"present",c.expected,c.id);
    if(c.expected==="fabricated"){
      assert.equal(result.needsReview,true,c.id);
      // Even an independently supplied high-scoring synthetic judgment cannot
      // override an already failed source-presence check.
      const judged=applyCitationJudgments([result],{c0:{type:"choice",choice:"supports",confidence:1,probabilities:{supports:1,contradicts:0,says_nothing:0}}})[0]!;
      assert.equal(judged.verdict,"fabricated",c.id);
      assert.equal(judged.needsReview,true,c.id);
      assert.equal(bindStrictQuotes([result],evidence)[0]!.verdict,"fabricated",c.id);
    } else {
      assert.equal(result.verdict,undefined,c.id);
      assert.equal(result.needsReview,undefined,c.id);
    }
  }
});
test("strict exact policy remains separate from legacy normalization",()=>{
  const c=cases.find(x=>x.id==="h-garden-positive")!,{claim,evidence}=input(c);
  assert.equal(markFabricated([claim],evidence)[0]!.verdict,undefined);
  assert.equal(bindStrictQuotes([claim],evidence)[0]!.verdict,"fabricated");
});
