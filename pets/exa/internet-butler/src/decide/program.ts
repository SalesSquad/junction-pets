/** Portable, non-executing compiled reasoning programs. No eval or tool dispatch.
 * A fuzzy logic score is not a calibrated probability that a conclusion is true.
 */
import type { Answer, Question } from "./decide.ts";

type Expr = Readonly<{kind:"atom";name:string}|{kind:"not";expr:Expr}|{kind:"and"|"or";left:Expr;right:Expr}>;
export type Program = Readonly<{task:string;questions:readonly Readonly<{name:string;question:string}>[];formula:string;ast:Expr}>;
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const prob=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
const nameOk=(x:unknown):x is string=>typeof x==="string"&&/^[a-z][a-z0-9_]{0,95}$/.test(x);
export function compileDecisionProgram(input:unknown):Program{
 if(!obj(input)||(typeof input.task!=="string"||!/^[a-z][a-z0-9_-]{0,95}$/.test(input.task))||typeof input.formula!=="string"||input.formula.length>2048||
    !Array.isArray(input.questions)||!input.questions.length||input.questions.length>16||
    Object.keys(input).sort().join(",")!=="formula,questions,task")throw Error("invalid program envelope");
 const questions=input.questions.map(q=>{
  if(!obj(q)||Object.keys(q).sort().join(",")!=="name,question"||!nameOk(q.name)||typeof q.question!=="string"||!q.question.trim()||q.question.length>2000)throw Error("invalid program question");
  return Object.freeze({name:q.name,question:q.question});
 });
 const names=new Set(questions.map(q=>q.name));if(names.size!==questions.length)throw Error("duplicate program question");
 const tokens:string[]=[];let offset=0;
 while(offset<input.formula.length){
  const rest=input.formula.slice(offset), whitespace=rest.match(/^\s+/);
  if(whitespace){offset+=whitespace[0].length;continue;}
  const token=rest.match(/^(?:[()]|(?:AND|OR|NOT)\b|[a-z][a-z0-9_]*)/);
  if(!token)throw Error("invalid formula token");
  tokens.push(token[0]);offset+=token[0].length;
  if(tokens.length>256)throw Error("formula token limit");
 }
 let i=0;const used=new Set<string>();
 const atom=(depth:number):Expr=>{
  if(depth>32)throw Error("formula nesting limit");
  const t=tokens[i++];
  if(t==="("){const e=or(depth+1);if(tokens[i++]!==")")throw Error("unbalanced formula");return e;}
  if(t==="NOT")return Object.freeze({kind:"not",expr:atom(depth+1)});
  if(!t||!names.has(t))throw Error("unknown or missing formula element");
  used.add(t);return Object.freeze({kind:"atom",name:t});
 };
 const and=(depth:number):Expr=>{let e=atom(depth);while(tokens[i]==="AND"){i++;e=Object.freeze({kind:"and",left:e,right:atom(depth)});}return e;};
 const or=(depth:number):Expr=>{let e=and(depth);while(tokens[i]==="OR"){i++;e=Object.freeze({kind:"or",left:e,right:and(depth)});}return e;};
 const ast=or(0);if(i!==tokens.length||used.size!==names.size)throw Error("trailing or unused formula elements");
 return Object.freeze({task:input.task,questions:Object.freeze(questions),formula:input.formula,ast});
}
export function programQuestions(program:Program):Question[]{
 return program.questions.map(q=>({kind:"yesno",name:q.name,instructions:q.question.replace(/\bthe excerpt\b/gi,"`excerpt`")}));
}
export function evaluateProbabilities(program:Program,values:unknown):number|null{
 if(!obj(values)||Object.keys(values).length!==program.questions.length||program.questions.some(q=>!Object.hasOwn(values,q.name)||!prob(values[q.name])))return null;
 const walk=(e:Expr):number=>{
  if(e.kind==="atom")return values[e.name] as number;
  if(e.kind==="not")return 1-walk(e.expr);
  return e.kind==="and"?Math.min(walk(e.left),walk(e.right)):Math.max(walk(e.left),walk(e.right));
 };
 return walk(program.ast);
}
export function evaluateAnswers(program:Program,answers:readonly Answer[]):number|null{
 if(!Array.isArray(answers)||answers.length!==program.questions.length)return null;
 const p:Record<string,number>=Object.create(null);
 for(const a of answers){if(!a||a.kind!=="yesno"||a.refused||!prob(a.p)||Object.hasOwn(p,a.name))return null;p[a.name]=a.p;}
 return evaluateProbabilities(program,p);
}
/** Decision policy can abstain; missing elements never become negative evidence. */
export function decisionAt(score:number|null,threshold:number):"yes"|"no"|"review"{
 if(!prob(threshold)||threshold<=.5||score===null||!prob(score))return "review";
 if(score>=threshold)return "yes";if(score<=1-threshold)return "no";return "review";
}
