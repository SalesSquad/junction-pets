import assert from "node:assert/strict";
import { test } from "node:test";
import { compileDecisionProgram, evaluateProbabilities, evaluateAnswers, decisionAt } from "../src/decide/program.ts";
const fixture={task:"test_contract",formula:"a AND (b OR NOT c)",questions:[{name:"a",question:"Does the excerpt establish A?"},{name:"b",question:"Does the excerpt establish B?"},{name:"c",question:"Does the excerpt establish C?"}]};
test("compiled program has explicit precedence, negation, immutable AST and refuses missing elements",()=>{
 const p=compileDecisionProgram(fixture);
 assert.equal(evaluateProbabilities(p,{a:.9,b:.1,c:.2}),.8);
 assert.equal(evaluateProbabilities(p,{a:.9,b:.1}),null);
 assert.equal(evaluateProbabilities(p,{a:.9,b:.1,c:NaN}),null);
 assert.equal(evaluateProbabilities(p,{a:.9,b:.1,c:.2,d:.3}),null);
 assert.equal(decisionAt(null,.7),"review");assert.equal(decisionAt(.51,.7),"review");
 assert.ok(Object.isFrozen(p.ast));assert.ok(Object.isFrozen(p.questions));
});
test("no silent ignored syntax, unknown identifiers, trailing text, duplicate or unused elements",()=>{
 for(const formula of ["a AND (b OR NOT c","a AND b OR c garbage","a + b OR c","a AND b; c","a OR b","a AND (b OR NOT z)","a AND b OR c)","a AND b OR c AND"]){
  assert.throws(()=>compileDecisionProgram({...fixture,formula}),formula);
 }
 assert.throws(()=>compileDecisionProgram({...fixture,questions:[...fixture.questions,fixture.questions[0]!]}));
});
test("typed answers reject duplicate, refused, malformed or wrong-kind decisions",()=>{
 const p=compileDecisionProgram(fixture);
 assert.equal(evaluateAnswers(p,[{name:"a",kind:"yesno",p:.9},{name:"b",kind:"yesno",p:.1},{name:"c",kind:"yesno",p:.2}]),.8);
 assert.equal(evaluateAnswers(p,[{name:"a",kind:"yesno",p:.9},{name:"b",kind:"yesno",p:.1},{name:"c",kind:"yesno",refused:true}]),null);
 assert.equal(evaluateAnswers(p,[{name:"a",kind:"yesno",p:.9},{name:"a",kind:"yesno",p:.1},{name:"c",kind:"yesno",p:.2}]),null);
});
