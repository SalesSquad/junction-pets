// Deliberately separate from DecisionProvider: unqualified diagnostics cannot become warrant authority.
import type { Question } from "./decide.ts";
import { canonicalJson, sha256Hex } from "../lib/council.ts";
type TextQuestion = Exclude<Question, {kind:"box"}>;
export type ShadowDiagnostic = {
  name:string;kind:TextQuestion["kind"];probabilities:Record<string,number>;
  unknownProbability:number;confidence:number;wouldAbstain:boolean;
  abstentionReason:string|null;p?:number;choice?:string|null;score?:number|null;scoreConditionalOnAnswerable?:boolean;
};
export type ShadowReport = {
  backend:string;modelSha256:string;diagnostics:ShadowDiagnostic[];counts?:Record<string,number>;ms:number;error?:string;
};
export type ShadowDecisionResult = {
  schema:"butler.typed-shadow/v1";provider:"own-decisions-shadow";model:string;
  productionEligible:false;advisoryOnly:true;requestDigest:string;
  answers:{name:string;kind:TextQuestion["kind"];refused:true}[];
  reports:ShadowReport[];ms:number;
};
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const prob=(x:unknown):x is number=>finite(x)&&x>=0&&x<=1;
const sha=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function validDiagnostic(d:ShadowDiagnostic,q:TextQuestion){
  if(!d||d.name!==q.name||d.kind!==q.kind||!prob(d.unknownProbability)||!prob(d.confidence)||typeof d.wouldAbstain!=="boolean"||!d.probabilities||typeof d.probabilities!=="object")return false;
  const keys=q.kind==="yesno"?["yes","no"]:q.kind==="choice"?Object.keys(q.options):q.levels.map((_,i)=>String(i));
  if(Object.keys(d.probabilities).length!==keys.length||keys.some(k=>!Object.hasOwn(d.probabilities,k)||!prob(d.probabilities[k])))return false;
  if(Math.abs(keys.reduce((s,k)=>s+d.probabilities[k]!,d.unknownProbability)-1)>1e-6)return false;
  if(Math.abs(Math.max(d.unknownProbability,...keys.map(k=>d.probabilities[k]!))-d.confidence)>1e-6)return false;
  if(q.kind==="yesno"&&(!prob(d.p)||Math.abs(d.p-d.probabilities.yes!)>1e-6))return false;
  // Python decode uses the first maximum over known keys followed by unknown.
  // Never treat a claimed winner or an abstention flag as independently valid.
  const values=[...keys.map(k=>d.probabilities[k]!),d.unknownProbability];
  const max=Math.max(...values), winner=values.indexOf(max), unknown=winner===keys.length;
  const tie=values.filter(p=>p===max).length>1;
  if(unknown){if(!d.wouldAbstain||d.abstentionReason!=="unknown")return false;}
  else if(tie){if(!d.wouldAbstain||d.abstentionReason!=="tie")return false;}
  else if(d.abstentionReason!==(d.wouldAbstain?"low_confidence":null))return false;
  if(q.kind==="choice"&&d.choice!==(unknown?null:keys[winner]))return false;
  if(q.kind==="score"){
    if(d.scoreConditionalOnAnswerable!==true)return false;
    const mass=1-d.unknownProbability;
    if(mass===0){if(d.score!==null)return false;}
    else {
      const expected=keys.reduce((sum,k,i)=>sum+i*d.probabilities[k]!,0)/mass;
      if(!finite(d.score)||d.score<0||d.score>q.levels.length-1||Math.abs(d.score-expected)>1e-6)return false;
    }
  }
  return true;
}
export function localShadowClient(opts:{baseUrl:string;token:string;expectedModels:readonly string[];timeoutMs?:number;fetchImpl?:typeof fetch}){
  const u=new URL(opts.baseUrl);
  if(u.protocol!=="http:"||!["127.0.0.1","[::1]"].includes(u.hostname)||u.username||u.password||u.pathname!=="/"||u.search||u.hash||!u.port)throw new Error("explicit local loopback endpoint required");
  if(opts.token.length<32||!opts.expectedModels.length||opts.expectedModels.some(x=>!sha(x))||new Set(opts.expectedModels).size!==opts.expectedModels.length)throw new Error("explicit expected model digests required");
  const f=opts.fetchImpl??fetch;
  return {
    async shadow(source:string,questions:TextQuestion[]):Promise<ShadowDecisionResult>{
      if(typeof source!=="string"||!source.trim()||source.length>24000||!Array.isArray(questions)||questions.length<1||questions.length>100||new Set(questions.map(q=>q.name)).size!==questions.length)throw new Error("invalid shadow batch");
      if(questions.some(q=>!["yesno","choice","score"].includes(q.kind)))throw new Error("unsupported question");
      const req={schema:"butler.typed-shadow/v1",mode:"shadow",source,questions};
      const requestDigest=await sha256Hex(canonicalJson(req));
      const body=JSON.stringify(req);
      if(body.length>160000)throw new Error("request too large");
      const res=await f(new URL("/v1/shadow-decisions",u),{method:"POST",redirect:"error",cache:"no-store",headers:{"content-type":"application/json","authorization":"Bearer "+opts.token},body,signal:AbortSignal.timeout(opts.timeoutMs??60000)});
      if(!res.ok)throw new Error("local shadow request failed: "+res.status);
      const r=await res.json() as ShadowDecisionResult;
      if(r.schema!=="butler.typed-shadow/v1"||r.provider!=="own-decisions-shadow"||r.advisoryOnly!==true||r.productionEligible!==false||r.requestDigest!==requestDigest||!finite(r.ms)||r.ms<0||
        !Array.isArray(r.answers)||r.answers.length!==questions.length||r.answers.some((a,i)=>a.name!==questions[i]!.name||a.kind!==questions[i]!.kind||a.refused!==true||Object.keys(a).sort().join(",")!=="kind,name,refused")||
        !Array.isArray(r.reports)||r.reports.length!==opts.expectedModels.length||new Set(r.reports.map(x=>x.modelSha256)).size!==opts.expectedModels.length)throw new Error("invalid shadow receipt");
      for(const report of r.reports){
        if(!opts.expectedModels.includes(report.modelSha256)||!finite(report.ms)||report.ms<0||!Array.isArray(report.diagnostics))throw new Error("unexpected model receipt");
        if(report.error){if(report.diagnostics.length)throw new Error("partial failed report");continue;}
        if(report.diagnostics.length!==questions.length||report.diagnostics.some((d,i)=>!validDiagnostic(d,questions[i]!)))throw new Error("invalid diagnostics");
      }
      return r;
    }
  };
}
