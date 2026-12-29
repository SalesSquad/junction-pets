/** Paired qualification of an existing Work; never an admission or dispatch gate. */
import {canonicalJson,sha256Hex} from "../lib/council.ts";
const exact=(v,k)=>v && typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===k.split(",").sort().join(",");
const sha=(v,n=64)=>typeof v==="string"&&v.length===n&&/^[\da-f]+$/.test(v)&&!/^0+$/.test(v);
const id=v=>typeof v==="string"&&/^[a-z][a-z0-9-]{0,63}$/.test(v);
const repo=v=>typeof v==="string"&&/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(v);
const bound=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const pin=async v=>sha256Hex(canonicalJson(v));
const need=(v,why)=>{if(!v)throw Error(why);};
const ordered=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const guardNames=["noDuplicateWrite","privacyPreserved","revocationEnforced"];
const allowedMedia=["screenshot","video","audio"];
const modes=["synthetic","isolated-product","live-product"];
const states=["absent","active","already-implemented","unverified"];
function refs(a) {
  return Array.isArray(a)&&a.length<=6&&a.every((x)=>exact(x,"kind,sha256")&&allowedMedia.includes(x.kind)&&sha(x.sha256))&&
    new Set(a.map(x=>x.kind+":"+x.sha256)).size===a.length;
}

export async function freezeProductExperiment(spec) {
  need(exact(spec,"schema,work,source,control,safety,scenarios"),"invalid experiment");
  const {work,source,control,safety,scenarios}=spec;
  need(spec.schema==="butler.product-experiment/v1"&&exact(work,"repository,pr,journey,scope")&&repo(work.repository)&&
    bound(work.pr,1,1e9)&&id(work.journey)&&id(work.scope),"invalid original work");
  need(exact(source,"researchDigest,planDigest,factoryRequestDigest,ownerReviewDigest,baselineRevision,candidateRevision")&&sha(source.researchDigest)&&
    sha(source.planDigest)&&sha(source.factoryRequestDigest)&&sha(source.ownerReviewDigest)&&sha(source.baselineRevision,40)&&sha(source.candidateRevision,40)&&
    source.baselineRevision!==source.candidateRevision,"invalid source binding");
  need(exact(control,"environmentDigest,runnerDigest,mode,maxLatencyRegressionMs,minImprovedScenarios")&&sha(control.environmentDigest)&&
    sha(control.runnerDigest)&&modes.includes(control.mode)&&bound(control.maxLatencyRegressionMs,0,60000)&&
    bound(control.minImprovedScenarios,1,32),"invalid controls");
  need(exact(safety,"noDuplicateWrite,privacyPreserved,revocationEnforced")&&guardNames.every(k=>typeof safety[k]==="boolean")&&
    guardNames.some(k=>safety[k]),"require a relevant safety invariant");
  need(Array.isArray(scenarios)&&scenarios.length>=2&&scenarios.length<=32&&control.minImprovedScenarios<=scenarios.length&&
    scenarios.every(x=>exact(x,"id,fixtureDigest,critical")&&id(x.id)&&sha(x.fixtureDigest)&&typeof x.critical==="boolean")&&
    new Set(scenarios.map(x=>x.id)).size===scenarios.length&&new Set(scenarios.map(x=>x.fixtureDigest)).size===scenarios.length&&
    scenarios.some(x=>x.critical),"invalid scenario set");
  const normalized={...spec,work:{...work,repository:work.repository.toLowerCase()},scenarios:[...scenarios].sort(ordered)};
  return {spec:normalized,specDigest:await pin(normalized),workKey:await pin(normalized.work)};
}

function validateTrial(rows, spec, revision, specDigest) {
  need(exact(rows,"specDigest,revision,environmentDigest,runnerDigest,executionDigest,results")&&rows.specDigest===specDigest&&
    rows.revision===revision&&rows.environmentDigest===spec.control.environmentDigest&&rows.runnerDigest===spec.control.runnerDigest&&
    sha(rows.executionDigest)&&Array.isArray(rows.results)&&rows.results.length===spec.scenarios.length,"unmatched trial inputs");
  const cases=new Map(spec.scenarios.map(x=>[x.id,x]));
  for(const x of rows.results) {
    need(exact(x,"id,fixtureDigest,completed,durationMs,interactions,guards,evidenceDigest,media")&&cases.has(x.id)&&
      x.fixtureDigest===cases.get(x.id).fixtureDigest&&typeof x.completed==="boolean"&&bound(x.durationMs,0,3600000)&&
      bound(x.interactions,0,10000)&&exact(x.guards,"noDuplicateWrite,privacyPreserved,revocationEnforced")&&
      guardNames.every(k=>typeof x.guards[k]==="boolean")&&sha(x.evidenceDigest)&&refs(x.media),"invalid scenario result");
    cases.delete(x.id);
  }
  return new Map(rows.results.map(x=>[x.id,x]));
}

/** A supplied digest is an identity only. Authenticate the producer outside this advisory. */
export async function reviewProductExperiment(arg) {
  need(exact(arg,"spec,baseline,candidate,prior"),"invalid experiment review");
  const {spec,specDigest,workKey}=await freezeProductExperiment(arg.spec);
  const prior=arg.prior;
  need(exact(prior,"workKey,state,verifiedRevision,receiptDigest")&&prior.workKey===workKey&&states.includes(prior.state)&&
    ((prior.state==="unverified"&&prior.verifiedRevision===null&&prior.receiptDigest===null)||
      (sha(prior.verifiedRevision,40)&&sha(prior.receiptDigest))),"unmatched original Work");
  if (prior.state!=="unverified") need(prior.verifiedRevision===spec.source.baselineRevision,"stale prior Work observation");
  const base=validateTrial(arg.baseline,spec,spec.source.baselineRevision,specDigest);
  const cand=validateTrial(arg.candidate,spec,spec.source.candidateRevision,specDigest);
  need(arg.baseline.executionDigest!==arg.candidate.executionDigest,"duplicate execution receipt");
  const rows=spec.scenarios.map(x=>{
    const a=base.get(x.id),b=cand.get(x.id);
    const sameEvidence=a.evidenceDigest===b.evidenceDigest;
    const requiredGuards=guardNames.filter(k=>spec.safety[k]);
    const guardFailures=requiredGuards.filter(k=>!b.guards[k]);
    const completionRegression=a.completed&&!b.completed;
    const slower=a.completed&&b.completed&&b.durationMs-a.durationMs>spec.control.maxLatencyRegressionMs;
    const extraInteractions=a.completed&&b.completed&&b.interactions>a.interactions;
    const improved=b.completed&&!sameEvidence&&(!a.completed||(!slower&&!extraInteractions&&b.interactions<a.interactions));
    return {id:x.id,baselineCompleted:a.completed,candidateCompleted:b.completed,
      durationDeltaMs:a.completed&&b.completed?b.durationMs-a.durationMs:null,
      interactionDelta:a.completed&&b.completed?b.interactions-a.interactions:null,
      guardFailures,criticalIncomplete:x.critical&&!b.completed,completionRegression,slower,extraInteractions,sameEvidence,improved};
  });
  const blocked=rows.some(x=>x.guardFailures.length||x.criticalIncomplete||x.completionRegression||x.slower||x.extraInteractions||x.sameEvidence);
  const improvedScenes=rows.filter(x=>x.improved).length;
  const decision=prior.state==="already-implemented"?"reuse-existing":
    prior.state==="unverified"?"hold-unknown-work":
    blocked?"reject-regression":
    prior.state==="active"?"continue-original-work":
    improvedScenes<spec.control.minImprovedScenarios?"hold-insufficient-benefit":
    spec.control.mode==="synthetic"?"synthetic-benefit-only":"suggest-independent-review";
  const body={schema:"butler.product-experiment-review/v1",work:spec.work,workKey,specDigest,mode:spec.control.mode,
    researchDigest:spec.source.researchDigest,factoryPlanDigest:spec.source.planDigest,factoryRequestDigest:spec.source.factoryRequestDigest,priorReceiptDigest:prior.receiptDigest,
    baselineExecutionDigest:arg.baseline.executionDigest,candidateExecutionDigest:arg.candidate.executionDigest,
    baselineTrialDigest:await pin({...arg.baseline,results:[...arg.baseline.results].sort(ordered)}),
    candidateTrialDigest:await pin({...arg.candidate,results:[...arg.candidate.results].sort(ordered)}),
    decision,improvedScenes,rows,authority:"advisory-only",authenticated:false,canStart:false,canMerge:false,canRelease:false};
  return {...body,reviewDigest:await pin(body)};
}

/** Return a review-only revision of the existing Factory handoff; never alter its test evidence. */
export async function updateProductExperimentHandoff(arg) {
  need(exact(arg,"experiment,handoff"),"invalid handoff arguments");
  const {handoff,experiment}=arg;
  const review=await reviewProductExperiment(experiment);
  need(exact(handoff,"schema,opportunity_id,factory_base_commit,consumer_base_commit,factory_request,product_ir,capabilities,patterns,recipe_ids,gap_ids,generation,reproduction,consumer_tests,independent_reviews,decision")&&
    handoff.schema==="genome.opportunity-factory-handoff/v1"&&/^OPP-[A-F0-9]{12}$/.test(handoff.opportunity_id)&&
    sha(handoff.factory_base_commit,40)&&handoff.consumer_base_commit===experiment.spec.source.baselineRevision&&
    exact(handoff.factory_request,"path,sha256")&&handoff.factory_request.sha256===review.factoryRequestDigest&&
    exact(handoff.decision,"status,recommendation,next_action")&&["candidate","concept","prototype","review"].includes(handoff.decision.status),
    "inapplicable or mismatched Factory handoff");
  const recommendation=review.decision==="reject-regression"?"NO_GO":"DEFER";
  const actions={
    "reject-regression":"Resolve recorded regression on the original Work and repeat the same paired controls.",
    "reuse-existing":"Reuse the verified existing implementation; no additional work request.",
    "hold-unknown-work":"Recover current owner Work evidence before any implementation.",
    "continue-original-work":"Continue the original Work; no parallel work request.",
    "hold-insufficient-benefit":"Retain the incumbent; obtain evidence of user benefit before reconsidering.",
    "synthetic-benefit-only":"Qualify the real isolated product journey; synthetic benefits do not qualify deployment.",
    "suggest-independent-review":"Verify the source and paired results independently before any adoption decision.",
  };
  return {review,handoff:{...handoff,decision:{status:"review",recommendation,next_action:actions[review.decision]}}};
}
