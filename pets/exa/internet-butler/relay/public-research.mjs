/** Opt-in loopback-only, authenticated public research. No documents, actions or user grants. */
import { timingSafeEqual } from "node:crypto";
import { Council, MemoryCouncilStore, canonicalJson, sha256Hex } from "../src/lib/council.ts";
import { createEgress } from "../src/lib/egress.ts";
import { runErrand } from "../src/lib/butler.ts";
import { LocalModel } from "../src/lib/localModel.ts";
import { redact } from "../src/lib/redact.ts";
import { strictCitationJudgments } from "../src/lib/strictResearch.ts";
import { reviewCrossSources, validCrossReviewBudget } from "./cross-source-review.mjs";
import { buildConflictDossier } from "./conflict-dossier.mjs";
const paths=new Map([["/api/exa/search","exa.search"],["/api/typesafe/judge","typesafe.judge"],["/api/write","writer.hosted"]]);
const loopback=new Set(["127.0.0.1","::1","::ffff:127.0.0.1"]);
const safeToken=s=>typeof s==="string"&&/^[A-Za-z0-9_.~-]{32,256}$/.test(s);
export function validatePublicResearchInput(body){
 if(!body||typeof body!=="object"||Array.isArray(body)||!["dataScope,question","dataScope,question,retrieval"].includes(Object.keys(body).sort().join(","))||body.dataScope!=="public"||typeof body.question!=="string"||body.question.trim().length<5||body.question.length>2000)
  return {status:400,error:"only explicitly public question (5–2000 characters); no private documents, grants or actions"};
 if(Object.hasOwn(body,"retrieval")&&(body.retrieval!=="dual"||body.question.length>1700))return {status:400,error:"dual retrieval requires explicit dual profile and question <=1700 characters"};
 if(Object.keys(redact(body.question).removed).length)return {status:400,error:"detected identifier; public research requires de-identified public questions"};
 return null;
}
export function normalizePublicResearchInput(body){
 if(validatePublicResearchInput(body))throw Error("invalid public research input");
 return {dataScope:"public",question:body.question.trim(),...(body.retrieval==="dual"?{retrieval:"dual"}:{})};
}
export function createPublicResearch({token,health,enabledHost=true,writer=false,dualSearch=false,crossSourceReview=false,fetchRelay}={}){
 let busy=false;
 const enabled=enabledHost&&safeToken(token);
 function admit(req){
  if(!enabled)return {status:503,error:"public research is disabled"};
  if(!loopback.has(req.socket?.remoteAddress)||req.headers?.origin!==undefined)return {status:403,error:"local non-browser agent required"};
  const auth=req.headers?.authorization;
  const got=typeof auth==="string"&&auth.startsWith("Bearer ")?auth.slice(7):"";
  if(!safeToken(got)||got.length!==token.length||!timingSafeEqual(Buffer.from(got),Buffer.from(token)))return {status:401,error:"agent authentication required"};
  return null;
 }
 async function run(req,body){
  const denial=admit(req);if(denial)return denial;
  // Direct one-shot requests only: durable task validation deliberately retains its original schema.
  const wantsCross=!!body&&typeof body==="object"&&!Array.isArray(body)&&Object.hasOwn(body,"crossReviewBudget");
  const crossBudget=wantsCross?body.crossReviewBudget:undefined;
  if(wantsCross){
   if(!validCrossReviewBudget(crossBudget))return {status:400,error:"crossReviewBudget must be an integer from 1 to 32"};
   if(crossSourceReview!==true)return {status:403,error:"cross-source review is not operator-enabled"};
   const {crossReviewBudget:_,...base}=body;body=base;
  }
  const invalid=validatePublicResearchInput(body);if(invalid)return invalid;
  if(body.retrieval==="dual"&&!dualSearch)return {status:403,error:"dual retrieval is not operator-enabled"};
  if(!health?.exa||!health?.typesafe)return {status:503,error:"search and typed source reviewer required"};
  if(busy)return {status:429,error:"one active public research request per relay"};
  busy=true;
  try{
   const store=new MemoryCouncilStore();
   // This is a new bounded request-local council, never a user's persistent grants.
   store.grants={"exa.search":"allow","exa.contents":"deny","typesafe.judge":"allow","writer.hosted":writer?"allow":"deny","action.send":"deny"};
   const council=new Council(store);await council.init();
   const localPort=req.socket.localPort;
   if(!Number.isInteger(localPort)||localPort<1||localPort>65535)return {status:500,error:"local relay unavailable"};
   const transport=fetchRelay??((path,init)=>fetch("http://127.0.0.1:"+localPort+path,{...init,redirect:"error",signal:AbortSignal.timeout(30000)}));
   const egress=createEgress(council,async(path,init)=>{
     if(typeof path!=="string"||!paths.has(path))throw Error("disallowed upstream path");
     // Existing provider relay receives only council-redacted JSON, never agent credentials.
     return transport(path,init);
   });
   const timeline=[];
   const result=await runErrand({council,egress,model:new LocalModel(),health:{...health,writer:writer&&!!health.writer},outcomes:{bonus:()=>0,record:async()=>{}},emit:e=>timeline.push({step:e.step,status:e.status,provenance:e.provenance}),strictEvidence:true,researchRetrieval:body.retrieval},body.question.trim(),"");
   if(await council.verifyChain()!==null)return {status:500,error:"receipt chain integrity failure"};
   const allClaims=result.draft?.claims??[];
   const initialReviewFailed=!!result.stoppedReason||result.risk?.provenance!=="LIVE"||timeline.some(e=>e.status==="blocked"||e.status==="error")||result.dropped.some(e=>e.reason==="missing or invalid source judgment")||council.getReceipts().some(r=>r.kind!=="allowed");
   const crossReview=wantsCross?await reviewCrossSources(initialReviewFailed?[]:allClaims,initialReviewFailed?[]:result.evidence,crossBudget,async pair=>{
     const [checked]=await strictCitationJudgments([pair],async(state,questions)=>{
       const {data}=await egress("typesafe.judge","/api/typesafe/judge",{state,questions},"Check alternate public source");
       return data.answers;
     });
     return checked;
   }):undefined;
   if(wantsCross&&await council.verifyChain()!==null)return {status:500,error:"receipt chain integrity failure"};
   const conflictDossier=crossReview?.status==="conflict"?buildConflictDossier(crossReview,allClaims,result.evidence):null;
   const claims=crossReview&&crossReview.status!=="no_conflict_detected"?[]:allClaims.filter(c=>c.verdict==="supported"&&c.needsReview===false);
   const sourceDigest=source=>sha256Hex(canonicalJson({url:source.url,title:source.title,highlights:source.highlights,publishedDate:source.publishedDate}));
   const boundClaims=await Promise.all(claims.map(async c=>{
     const source=result.evidence.find(e=>e.id===c.sourceId);
     const highlightIndex=source?.highlights.findIndex(h=>h.includes(c.quote))??-1;
     if(!source||highlightIndex<0)throw Error("strict evidence binding unavailable");
     const highlight=source.highlights[highlightIndex];
     return {...c,evidence:{url:source.url,highlightIndex,highlight,highlightSha256:await sha256Hex(highlight),quoteSha256:await sha256Hex(c.quote),sourceSha256:await sourceDigest(source)}};
   }));
   const citedIds=new Set(claims.map(c=>c.sourceId));
   const sources=await Promise.all(result.evidence.filter(e=>citedIds.has(e.id)).map(async e=>({id:e.id,title:e.title,url:e.url,highlights:e.highlights.slice(),publishedDate:e.publishedDate,sourceSha256:await sourceDigest(e),judgment:e.judgment,provenance:e.provenance})));
   return {status:200,body:{schema:"butler.public-research/v1",requestSha256:await sha256Hex(canonicalJson({...normalizePublicResearchInput(body),...(wantsCross?{crossReviewBudget:crossBudget}:{})})),retrieval:result.retrieval,...(crossReview?{crossReview}:{}),...(conflictDossier?{conflictDossier}:{}),captureMode:fetchRelay?"injected-transport-unattested":"local-relay-provider-path",status:result.stoppedReason?"blocked":claims.length&&claims.length===allClaims.length?"research_ready":"review_required",
     handler:result.handler,reason:result.stoppedReason?"research incomplete; review required":undefined,
     claims:boundClaims,sources,omittedClaimCount:allClaims.length-claims.length,droppedSourceCount:result.dropped.length,
     proposal:claims.length?{kind:"human-review-draft",requiresApproval:true,executed:false,body:claims.map(c=>c.text).join("\n"),recipient:null}:null,
     provenance:"LIVE_PROVIDER_OR_EXTRACTIVE_DRAFT",authority:"advisory-only",humanReviewRequired:true,externalActionExecuted:false,
     timeline,receipts:council.getReceipts(),receiptChainVerified:true}};
  }catch{return {status:502,error:"public research unavailable; no external action executed"}}
  finally{busy=false}
 }
 return {enabled,dualSearch:enabled&&dualSearch===true,crossSourceReview:enabled&&crossSourceReview===true,admit,run};
}
