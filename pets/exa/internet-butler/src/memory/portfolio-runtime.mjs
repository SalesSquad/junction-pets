// Read-only consumer of the existing Knowledge OS latest pointer.
// Caller supplies an already-authorized local checkout; never an HTTP request.
import {openSync,readSync,closeSync,fstatSync,constants,realpathSync} from "node:fs";
import {createHash} from "node:crypto";
import {join,resolve,relative,isAbsolute} from "node:path";
import {buildPortfolio,searchPortfolio,verificationCoverage} from "./portfolio.mjs";
import {portfolioSearchRank} from "./ranking.ts";

const MAX=16*1024*1024, POINTER="system/portfolio/source-projections/latest.json";
const SHA=/^[0-9a-f]{40}$/;
const patterns={
 registry:/^system\/portfolio\/registries\/projects\.json$/,
 catalog:/^system\/portfolio\/source-projections\/github-capability-source-[0-9]{8}\.json$/,
 reviews:/^system\/portfolio\/source-projections\/repository-capability-review-[0-9]{8}\.json$/
};
const keys=Object.keys(patterns);
const DIAGNOSTIC_SCHEMA="butler.portfolio-generation/v1";
const DIAGNOSTIC_ACTION="refresh the coherent Knowledge OS producer generation; do not change consumer pins";
const messages={
 notes_unavailable:"owner Knowledge OS checkout unavailable",
 pointer_unavailable:"owner portfolio pointer unavailable or invalid",
 component_unavailable:"pinned portfolio source unavailable or invalid",
 blob_mismatch:"portfolio Git blob mismatch",
 membership_mismatch:"portfolio registry/catalog membership differs",
 generation_inconsistent:"pinned portfolio generation failed identity/consistency checks",
};
export class PortfolioGenerationError extends Error {
 constructor(code,details={}){
  super(messages[code]??"portfolio generation unavailable");
  this.name="PortfolioGenerationError";
  this.diagnostic=Object.freeze({schema:DIAGNOSTIC_SCHEMA,state:"unavailable",code,action:DIAGNOSTIC_ACTION,...details,advisoryOnly:true,productionEligible:false});
 }
}
function fail(){throw Error("portfolio generation unavailable");}
function generationFailure(code,details){throw new PortfolioGenerationError(code,details);}
export function portfolioGenerationDiagnostic(error){return error instanceof PortfolioGenerationError?error.diagnostic:null;}
function readBounded(path,max){
 if(typeof path!=="string"||!path)fail();
 const fd=openSync(path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
 try{
  const st=fstatSync(fd);
  if(!st.isFile()||st.size>max)fail();
  const bytes=Buffer.alloc(max+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got;}
  if(n>max)fail();
  return bytes.subarray(0,n);
 }finally{closeSync(fd);}
}
function parse(raw){return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));}
export function readPinned(path,pin,context=null){
 if(typeof pin!=="string"||!SHA.test(pin))throw Error("explicit Git blob pin required");
 const raw=readBounded(path,MAX);
 const observedBlob=createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex");
 if(observedBlob!==pin){if(context)generationFailure("blob_mismatch",{...context,expectedBlob:pin,observedBlob});throw Error("portfolio Git blob mismatch");}
 return parse(raw);
}
function confined(root,path){
 const target=realpathSync(join(root,path)),rel=relative(root,target);
 if(!rel||rel===".."||rel.startsWith("../")||rel.startsWith("..\\")||isAbsolute(rel))fail();
 return target;
}
function exactKeys(v,w){return v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===w.length&&w.every(k=>Object.hasOwn(v,k));}
function validateOptions(input){
 const allowed=["query","repo","project","limit","includeArchived","includeCandidates","summary","capabilityId","expectedRevision"];
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!allowed.includes(k)))throw Error("invalid portfolio query");
 return input;
}
export function createPortfolioRuntime(notesRoot){
 let root;
 try{if(typeof notesRoot!=="string"||!notesRoot)fail();root=realpathSync(resolve(notesRoot));}
 catch{generationFailure("notes_unavailable",{component:"notes"});}
 function loadGeneration(){
  let raw,pointer,g;
  try{
   raw=readBounded(confined(root,POINTER),65536);pointer=parse(raw);g=pointer?.capability_discovery_projection;
   if(pointer?.schema!=="sales-squad.portfolio-source-projection-pointer/v1"||
      !exactKeys(g,["schema","source_revision","registry","catalog","reviews"])||
      g.schema!=="sales-squad.portfolio-capability-discovery-pointer/v1"||
      typeof g.source_revision!=="string"||!SHA.test(g.source_revision))fail();
  }catch{generationFailure("pointer_unavailable",{component:"pointer"});}
  const sourceRevision=g.source_revision, sourceBlobs={};
  const docs=keys.map(component=>{
   const ref=g[component],context={component,sourceRevision};
   try{
    if(!exactKeys(ref,["path","blob_sha"])||typeof ref.path!=="string"||!patterns[component].test(ref.path)||typeof ref.blob_sha!=="string"||!SHA.test(ref.blob_sha))fail();
    sourceBlobs[component]=ref.blob_sha;
    return readPinned(confined(root,ref.path),ref.blob_sha,context);
   }catch(error){if(error instanceof PortfolioGenerationError)throw error;generationFailure("component_unavailable",{...context,...(typeof ref?.blob_sha==="string"&&SHA.test(ref.blob_sha)?{expectedBlob:ref.blob_sha}:{})});}
  });
  let portfolio;
  try{portfolio=buildPortfolio(...docs);}
  catch(error){
   if(error?.message==="registry/source membership differs"){
    const registryRepositories=docs[0].github_inventory.filter(x=>typeof x?.name==="string"&&new RegExp("^SalesSquad/[A-Za-z0-9_.-]+$","i").test(x.name)).length;
    const catalogRepositories=docs[1].repositories.length;
    generationFailure("membership_mismatch",{component:"generation",sourceRevision,registryRepositories,catalogRepositories});
   }
   generationFailure("generation_inconsistent",{component:"generation",sourceRevision});
  }
  const generationSha256=createHash("sha256").update(raw).digest("hex");
  return {portfolio,sourceBlobs,sourceRevision,generationSha256,observations:loadObservations(root)};
 }
 // Advisory overlay, deliberately OUTSIDE the pinned generation: the
 // freshness chain's observation records live in the same Notes
 // checkout but are not part of the pointer's blob pins, and their
 // absence must never fail a lookup. Latest record per capability wins.
 function loadObservations(root){
  const map=new Map();
  try{
   const raw=readBounded(confined(root,"system/portfolio/observations/capability-observations.jsonl"),MAX);
   const text=new TextDecoder("utf-8",{fatal:true}).decode(raw);
   for(const line of text.split("\n")){
    if(!line.trim())continue;
    let r;try{r=JSON.parse(line);}catch{continue;}
    if(typeof r?.capability_id!=="string"||typeof r?.observed_at!=="string"||!Number.isFinite(Date.parse(r.observed_at)))continue;
    const prev=map.get(r.capability_id);
    if(!prev||Date.parse(r.observed_at)>=Date.parse(prev.observedAt))map.set(r.capability_id,{observedAt:r.observed_at,sha:typeof r.sha==="string"?r.sha:null,repo:typeof r.repo==="string"?r.repo:null,verified:r.verified===true,exitCode:Number.isSafeInteger(r.exit_code)?r.exit_code:null,evidence:typeof r.evidence==="string"?r.evidence:null});
   }
  }catch{/* overlay unavailable: every capability reports unobserved */}
  return map;
 }
 return Object.freeze({
  check(){
   const {portfolio,sourceBlobs,sourceRevision,generationSha256,observations}=loadGeneration();
   const vcov=verificationCoverage(portfolio,observations);
   return {schema:DIAGNOSTIC_SCHEMA,state:"ready",coverage:portfolio.coverage,sourceBlobs,sourceRevision,generationSha256,advisoryOnly:true,productionEligible:false,currentStateVerified:vcov.allVerified,verificationCoverage:vcov};
  },
  query(input){
   validateOptions(input);
   const {portfolio,sourceBlobs,sourceRevision,generationSha256,observations}=loadGeneration();
   return {...searchPortfolio(portfolio,input,portfolioSearchRank,observations),sourceBlobs,sourceRevision,generationSha256};
  }
 });
}
