import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createPublicResearch, validatePublicResearchInput } from '../relay/public-research.mjs';
import { canonicalJson } from '../src/lib/council.ts';
const token='synthetic-research-test-token-000000000000';
const req={socket:{remoteAddress:'127.0.0.1',localPort:8787},headers:{authorization:'Bearer '+token}};
const input={dataScope:'public',question:'Find the public opening hours for a museum'};
const a={id:'a',url:'https://museum.example.org/hours',title:'Museum hours',highlights:['The museum opens at 10 AM every weekday.']};
const b={id:'b',url:'https://city.example.org/museum',title:'City museum hours',highlights:['The museum opens at 9 AM every weekday.']};
function fixture({enabled=true,results=[a,b],crossVerdict='contradicts',crossError=false,badOriginal=false,riskError=false,sourceError=false}={}){
 const calls=[];
 const h=createPublicResearch({token,health:{exa:true,typesafe:true,writer:true},crossSourceReview:enabled,fetchRelay:async(path,init)=>{
  const body=JSON.parse(init.body);calls.push({path,body,headers:init.headers});
  if(path==='/api/exa/search')return Response.json({results});
  assert.equal(path,'/api/typesafe/judge');
  if(riskError&&body.state.action||sourceError&&body.state.results?.[0]?.title===b.title)return new Response('synthetic unavailable',{status:503});
  const answers={};
  for(const [k,q] of Object.entries(body.questions)){
   if(q.type==='noul')answers[k]={type:'noul',noul:k.endsWith('injection')?.02:.95};
   else if(q.type==='choice'){
    const pair=body.state.claims?.[0],cross=pair&&pair.text!==pair.quote;
    if(cross&&crossError)return new Response('synthetic refusal',{status:403});
    const choice=k==='handler'?'general_errand':cross?crossVerdict:badOriginal?'contradicts':'supports';
    const keys=Object.keys(q.criteria);answers[k]={type:'choice',choice,confidence:.96,probabilities:Object.fromEntries(keys.map(x=>[x,x===choice?.96:.04/(keys.length-1)]))};
   }else answers[k]={type:'score',score:1,confidence:.9,probabilities:{}};
  }
  return Response.json({answers});
 }});
 return {h,calls,crossCalls:()=>calls.filter(x=>x.body.state?.claims?.some(p=>p.text!==p.quote))};
}
test('direct request requires operator opt-in, authorization and exact public input; task validator rejects extension',async()=>{
 const disabled=fixture({enabled:false});assert.equal((await disabled.h.run(req,{...input,crossReviewBudget:2})).status,403);assert.equal(disabled.calls.length,0);
 const {h,calls}=fixture();assert.equal(h.crossSourceReview,true);
 assert.equal((await h.run({...req,headers:{authorization:'Bearer wrong'}},{...input,crossReviewBudget:2})).status,401);
 for(const body of [{...input,crossReviewBudget:0},{...input,crossReviewBudget:33},{...input,crossReviewBudget:'2'},{...input,crossReviewBudget:2,document:'private'},{...input,crossReviewBudget:2,dataScope:'private'}])assert.equal((await h.run(req,body)).status,400);
 assert.equal(validatePublicResearchInput({...input,crossReviewBudget:2}).status,400);assert.equal(calls.length,0);
});
test('default path unchanged; contradiction opt-in blocks whole packet after first cross call',async()=>{
 const old=fixture();const baseline=await old.h.run(req,input);assert.equal(baseline.body.status,'research_ready',JSON.stringify(baseline.body));assert.equal(baseline.body.claims.length,2);assert.equal(old.crossCalls().length,0);assert.equal(Object.hasOwn(baseline.body,'crossReview'),false);assert.equal(Object.hasOwn(baseline.body,'conflictDossier'),false);
 const {h,calls,crossCalls}=fixture();const request={...input,crossReviewBudget:2};const r=await h.run(req,request);
 assert.equal(r.status,200);assert.equal(r.body.status,'review_required');assert.equal(r.body.crossReview.status,'conflict');assert.equal(r.body.crossReview.plannedPairs,2);assert.equal(crossCalls().length,1);assert.equal(r.body.claims.length,0);assert.equal(r.body.proposal,null);assert.equal(r.body.omittedClaimCount,2);
 assert.equal(r.body.conflictDossier.status,'review_required');assert.equal(r.body.conflictDossier.original.excerpt,a.highlights[0]);assert.equal(r.body.conflictDossier.alternate.excerpt,b.highlights[0]);assert.equal(r.body.conflictDossier.alternate.excerptSha256,r.body.crossReview.checks[0].highlightSha256);assert.equal(r.body.sources.length,0);
 assert.equal(r.body.requestSha256,createHash('sha256').update(canonicalJson(request)).digest('hex'));assert.equal(r.body.receiptChainVerified,true);assert.equal(r.body.receipts.filter(x=>x.subject==='Check alternate public source').length,1);
 assert.ok(r.body.receipts.every(x=>x.capability!=='action.send'));assert.ok(calls.every(x=>!JSON.stringify(x.headers).includes(token)));
});
test('all confident cross judgments preserve original exact citation packet without claiming independent truth',async()=>{
 const {h,crossCalls}=fixture({crossVerdict:'says_nothing'});const r=await h.run(req,{...input,crossReviewBudget:2});
 assert.equal(r.body.status,'research_ready');assert.equal(r.body.crossReview.status,'no_conflict_detected');assert.equal(r.body.crossReview.confidentPairs,2);assert.equal(crossCalls().length,2);assert.equal(r.body.claims.length,2);assert.ok(r.body.claims.every(c=>c.evidence.highlight.includes(c.quote)));assert.equal(r.body.proposal.requiresApproval,true);assert.equal(r.body.externalActionExecuted,false);
});
test('no additional call when budget, alternate sources or original citation gate fails',async()=>{
 for(const [opts,budget,reason] of [[{},1,'budget_exceeded'],[{results:[a]},2,'no_other_source_url'],[{badOriginal:true},2,'initial_review_required']]){
  const {h,crossCalls}=fixture(opts);const r=await h.run(req,{...input,crossReviewBudget:budget});assert.equal(r.body.status,'review_required');assert.equal(r.body.crossReview.reason,reason);assert.equal(crossCalls().length,0);assert.equal(r.body.proposal,null);
 }
});
test('provider refusal holds packet and never dispatches remaining cross pairs',async()=>{
 const {h,crossCalls}=fixture({crossError:true});const r=await h.run(req,{...input,crossReviewBudget:2});assert.equal(r.body.status,'review_required');assert.equal(r.body.crossReview.reason,'uncertain_judgment');assert.equal(crossCalls().length,1);assert.equal(r.body.proposal,null);assert.equal(r.body.receiptChainVerified,true);
});
test('earlier source or risk provider failure stops new review calls',async()=>{
 for(const opts of [{riskError:true},{sourceError:true}]){const {h,crossCalls}=fixture(opts);const r=await h.run(req,{...input,crossReviewBudget:2});assert.equal(r.body.status,'review_required');assert.equal(r.body.crossReview.reason,'initial_review_required');assert.equal(crossCalls().length,0);assert.equal(r.body.proposal,null);}
});
