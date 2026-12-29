#!/usr/bin/env node
/** Existing Butler MCP, read-only by default; explicit owner-private reviewed-note retention is opt-in. No scheduling. */
import {parseArgs} from "node:util";
import {portfolioFrontier} from "../src/research/portfolioFrontier.mjs";
import {candidateUrl} from "../src/research/openai-discovery.mjs";
import {freezeProductExperiment,reviewProductExperiment,updateProductExperimentHandoff} from "../src/research/productExperiment.mjs";
import {fetchPublicSources} from "../src/research/publicFetchSources.mjs";
import {withdrawResearchEvidence} from "../src/research/evidenceWithdrawal.mjs";
import {reviewPublicFieldProposals} from "../src/research/publicFieldProposals.mjs";
import {reviewPublicCaptures,comparePublicCaptureBriefs} from "../src/research/publicCaptureBrief.mjs";
import {projectResearchReport} from "../src/memory/researchReport.mjs";
import {projectResearchBundle} from "../src/memory/researchBundle.mjs";
import {compareResearchReports} from "../src/research/researchComparison.mjs";
import {projectResearchHistory} from "../src/memory/researchHistory.mjs";
import {createPortfolioRuntime} from "../src/memory/portfolio-runtime.mjs";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
const MAX=4*1024*1024;
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===keys.split(",").filter(Boolean).sort().join(",");
const obj={type:"object"},str={type:"string"},bool={type:"boolean"};
const schema=(properties,required)=>({type:"object",properties,required,additionalProperties:false});
const permit=(ok)=>{if(!ok)throw Error("invalid tool arguments");};
const urlOK=value=>typeof value==='string'&&candidateUrl(value)===value;
const args=parseArgs({options:{"notes-root":{type:"string"},"public-search":{type:"boolean"},"owned-corpus":{type:"string"},"owned-corpus-sha256":{type:"string"},"owned-snapshot":{type:"string"},"owned-snapshot-sha256":{type:"string"},"owned-previous-snapshot":{type:"string"},"owned-previous-snapshot-sha256":{type:"string"},"research-db":{type:"string"},"local-source-audit":{type:"boolean"},"scoped-source-audit":{type:"boolean"},"source-test-evidence":{type:"boolean"},"original-test-receipt":{type:"boolean"},"product-experiments":{type:"boolean"},"owned-change-targets":{type:"string"},"owned-change-targets-sha256":{type:"string"},"owned-change-previous-corpus":{type:"string"},"owned-change-previous-corpus-sha256":{type:"string"}},allowPositionals:false}).values;
const runtime=args["notes-root"]?createPortfolioRuntime(args["notes-root"]):null;
const noteMemory=args["research-db"]?(await import("../src/memory/publicBriefMemory.mjs")).createPublicBriefMemory({path:args["research-db"]}):null;
const live=args["public-search"]===true;
const ownedPath=args["owned-corpus"],ownedPin=args["owned-corpus-sha256"];
const currentPath=args["owned-snapshot"],currentPin=args["owned-snapshot-sha256"],priorPath=args["owned-previous-snapshot"],priorPin=args["owned-previous-snapshot-sha256"];
const pairing=(a,b)=>(a===undefined)===(b===undefined);
if(!pairing(ownedPath,ownedPin)||!pairing(currentPath,currentPin)||!pairing(priorPath,priorPin)||
 [live,ownedPath!==undefined,currentPath!==undefined].filter(Boolean).length>1||priorPath!==undefined&&currentPath===undefined)
 throw Error("choose one pinned owned corpus, pinned portfolio snapshot, or explicit legacy search; earlier snapshot requires current snapshot");
const portfolio=currentPath!==undefined?await import("../src/research/ownedPortfolioSnapshot.mjs"):null;
const current=portfolio?await portfolio.readOwnedPortfolioSnapshot(currentPath,currentPin):null;
const prior=priorPath!==undefined?await portfolio.readOwnedPortfolioSnapshot(priorPath,priorPin):null;
if(prior&&(canonicalJson(prior.plan)!==canonicalJson(current.plan)||prior.technical.some((x,i)=>x.branch!==current.technical[i].branch)))throw Error("incompatible pinned portfolio snapshot scopes");
const changePath=args["owned-change-targets"],changePin=args["owned-change-targets-sha256"];
const previousCorpusPath=args["owned-change-previous-corpus"],previousCorpusPin=args["owned-change-previous-corpus-sha256"];
if(!pairing(changePath,changePin)||(changePath!==undefined&&ownedPath===undefined&&!current)||
 !pairing(previousCorpusPath,previousCorpusPin)||(previousCorpusPath!==undefined&&(ownedPath===undefined||changePath===undefined)))
 throw Error("change desk requires explicit owned source and target pins; a pinned previous corpus requires current corpus and targets");
const sourceTools=ownedPath!==undefined||current?await import("../src/research/ownedPublicCorpus.mjs"):null;
const currentCorpus=current?.corpus??(sourceTools?await sourceTools.readOwnedPublicCorpus(ownedPath,ownedPin):null);
const owned=sourceTools?await sourceTools.createOwnedPublicSearch(currentCorpus):null;
const previousCorpus=previousCorpusPath!==undefined?await sourceTools.readOwnedPublicCorpus(previousCorpusPath,previousCorpusPin):null;
const changeDesk=changePath===undefined?null:await (await import("../src/research/ownedChangeDesk.mjs")).createChangeDesk(
 owned,changePath,changePin,previousCorpus?{before:previousCorpus,after:currentCorpus}:null);
if(live&&(process.env.EXA_API_KEY||process.env.EXA_MCP_URL))throw Error("public-search requires the existing keyless fixed provider");
const seen=new Set();
const publicSearch=live?await import("../relay/exa-mcp.mjs"):null;
const tools=new Map();
const add=(name,description,inputSchema,run)=>tools.set(name,{name,description,inputSchema,run});
add("butler_portfolio_frontier","Compile a bounded Finnish or English comparison, verification or work-package command into a source-bound advisory parity packet. Does not search, dispatch, spend or approve.",schema({command:{type:"string",minLength:1,maxLength:240},packet:obj},["command"]),a=>{permit(exact(a,"command")||exact(a,"command,packet"));return portfolioFrontier(a);});
add("butler_report","Verify a retained research collection and explicit literal table plan; return cited advisory report.",schema({collection:obj,plan:obj},["collection","plan"]),async a=>{permit(exact(a,"collection,plan"));return projectResearchReport(a.collection,a.plan);});
add("butler_bundle","Produce lossless JSON and safe spreadsheet evidence export from retained research captures.",schema({collection:obj,plan:obj},["collection","plan"]),async a=>{permit(exact(a,"collection,plan"));return projectResearchBundle(a.collection,a.plan);});
add("butler_compare","Compare two explicit retained reports; distinguish changed, unchanged, changed selection, unknown and conflict. Not real-world change proof.",schema({before:obj,after:obj},["before","after"]),async a=>{permit(exact(a,"before,after"));return compareResearchReports(a.before,a.after);});
add("butler_history","Replay existing retained observation history with exact snapshot bindings.",schema({history:obj,snapshots:{type:"array",maxItems:30,items:obj}},["history","snapshots"]),async a=>{permit(exact(a,"history,snapshots"));return projectResearchHistory(a.history,a.snapshots);});
add("butler_public_brief","Local lexical research brief over explicitly supplied retained public search and single-source fetch captures; no API or model call. Exact provider excerpts, coverage and unknown terms.",schema({query:{type:"string",minLength:1,maxLength:512},searchCaptures:{type:"array",maxItems:8,items:obj},fetchCaptures:{type:"array",maxItems:12,items:obj},limit:{type:"integer",minimum:1,maximum:12},publicSources:{type:"array",maxItems:12,items:obj},filters:obj},["query","searchCaptures","fetchCaptures","limit"]),reviewPublicCaptures);
add("butler_public_delta","Compare exact retained public provider capture pairs for same query, separate observed content and selection differences. No real-world time or change proof.",schema({before:obj,after:obj},["before","after"]),comparePublicCaptureBriefs);
add("butler_withdraw_evidence","Inspect dependence on selected retained citations or captured tasks without asserting causality.",schema({collection:obj,plan:obj,withdrawal:obj},["collection","plan","withdrawal"]),a=>{permit(exact(a,"collection,plan,withdrawal"));return withdrawResearchEvidence(a.collection,a.plan,a.withdrawal);});
add("butler_public_fields","Evaluate explicit typed selections from retained public provider capture; preserve conflicting and missing values.",schema({captureInput:obj,fields:{type:"array",minItems:1,maxItems:16,items:obj}},["captureInput","fields"]),reviewPublicFieldProposals);
if(args["product-experiments"]===true){
add("butler_freeze_product_experiment","Pre-register paired user journeys under an existing Work and exact Factory plan. Source identity only, no execution.",schema({spec:obj},["spec"]),a=>{permit(exact(a,"spec"));return freezeProductExperiment(a.spec);});
add("butler_review_product_experiment","Compare matched journey receipts, retain regressions and advisory outcome. No source authentication, dispatch or release.",schema({spec:obj,baseline:obj,candidate:obj,prior:obj},["spec","baseline","candidate","prior"]),reviewProductExperiment);
add("butler_project_factory_experiment","Project a paired experiment decision into the existing Factory handoff contract. No changes to test evidence, files or Work.",schema({experiment:obj,handoff:obj},["experiment","handoff"]),updateProductExperimentHandoff);
}
if(args["local-source-audit"]===true){
 const {auditLocalSources,replayLocalSourceAudit}=await import("../src/research/localSourceAudit.mjs");
 add("butler_local_source_audit","Audit explicitly supplied pinned local document bytes and caller-selected literal spans; return advisory EN/FI source choices, conflict and unknown. No file access, provider calls or inference.",schema({input:obj},["input"]),a=>{permit(exact(a,"input"));return auditLocalSources(a.input);});
 add("butler_local_source_replay","Replay one existing local source audit from the same caller-supplied bytes, with exact evidence checks. No provider, persistence or human approval.",schema({input:obj,audit:obj},["input","audit"]),a=>{permit(exact(a,"input,audit"));return replayLocalSourceAudit(a.input,a.audit);});
}
if(args["scoped-source-audit"]===true){
 const {auditScopedLocalSources,replayScopedLocalAudit}=await import("../src/research/scopedSourceAudit.mjs");
 const optionalDiscovery={e5Receipt:obj,e5Unavailable:bool};
 const scopedOptions=(a,required)=>{
  permit(a&&typeof a==="object"&&!Array.isArray(a)&&required.every(k=>Object.hasOwn(a,k))&&Object.keys(a).every(k=>required.includes(k)||Object.hasOwn(optionalDiscovery,k)));
  const options={};
  if(Object.hasOwn(a,"e5Receipt")){permit(a.e5Receipt!==null&&typeof a.e5Receipt==="object"&&!Array.isArray(a.e5Receipt));options.e5Receipt=a.e5Receipt;}
  if(Object.hasOwn(a,"e5Unavailable")){permit(typeof a.e5Unavailable==="boolean");options.e5Unavailable=a.e5Unavailable;}
  permit(!(options.e5Unavailable&&options.e5Receipt));return options;
 };
 add("butler_scoped_source_audit","Evaluate explicitly supplied pinned local technical source bytes and caller-bound structured scopes; optional input-bound local E5 discovery receipt is unauthenticated and advisory only. No provider, model process, filesystem, semantic inference or action.",schema({input:obj,...optionalDiscovery},["input"]),a=>{const options=scopedOptions(a,["input"]);return auditScopedLocalSources(a.input,options);});
 add("butler_scoped_source_replay","Replay one scoped local source audit against the same supplied bytes, explicit scopes and optional discovery receipt. No provider, model process, persistence or authorization.",schema({input:obj,audit:obj,...optionalDiscovery},["input","audit"]),a=>{const options=scopedOptions(a,["input","audit"]);return replayScopedLocalAudit(a.input,a.audit,options);});
}
if(args["source-test-evidence"]===true){
 const {inspectSourceTestEvidence}=await import("../src/research/sourceTestEvidence.mjs");
 add("butler_source_test_evidence","Match separately pinned implementation and test excerpts to one original named test receipt. Advisory only; no provider authentication, execution, or semantic claim.",schema({selection:obj,expectedSelectionSha256:str,implementation:obj,test:obj,terminal:{anyOf:[obj,{type:"null"}]}},["selection","expectedSelectionSha256","implementation","test"]),a=>{permit(exact(a,"selection,expectedSelectionSha256,implementation,test")||exact(a,"selection,expectedSelectionSha256,implementation,test,terminal"));return inspectSourceTestEvidence(a);});
}
if(args["original-test-receipt"]===true){
 const {planOriginalTestReceipt,reviewOriginalTestReceipt}=await import("../src/research/originalTestReceipt.mjs");
 add("butler_locate_original_test","Find bounded readback locators, not commands or verified outcomes, from independently acquired owner PR discussion tied to exact source.",schema({request:obj,pr:obj,discussion:obj},["request","pr","discussion"]),a=>{permit(exact(a,"request,pr,discussion"));return planOriginalTestReceipt(a.request,a.pr,a.discussion);});
 add("butler_review_original_test","Check separately read original terminal receipts for the named case and identical tested/merged trees (Node or opt-in single-case Cargo/libtest), plus optional pinned target applicability; no execution, provider authentication, ownership or production claim.",schema({request:obj,pr:obj,discussion:obj,testedCommit:obj,mergedCommit:obj,receipts:{type:"array",maxItems:8,items:obj},target:obj},["request","pr","discussion","testedCommit","mergedCommit","receipts"]),a=>{permit(exact(a,"request,pr,discussion,testedCommit,mergedCommit,receipts")||exact(a,"request,pr,discussion,testedCommit,mergedCommit,receipts,target"));return reviewOriginalTestReceipt(a);});
}
if(noteMemory){
 add("butler_remember","Explicitly retain reviewed owner-private research note and source hashes in configured existing task DB. No provider body retained.",schema({captureInput:obj,expectedBriefDigest:str,note:{type:"string",maxLength:2000},retention:{const:"reviewed-public-metadata-and-owner-note"}},["captureInput","expectedBriefDigest","note","retention"]),noteMemory.retain);
 add("butler_recall","Recall local owner-reviewed advisory notes; source freshness and truth not established.",schema({query:str,limit:{type:"integer",minimum:1,maximum:20}},["query","limit"]),noteMemory.recall);
}
if(runtime){
 add("butler_knowledge_status","Read exact source-bound owner Knowledge OS generation status.",schema({},[]),a=>{permit(exact(a,""));return runtime.check();});
 const lexicalKeys=["query","repo","project","limit"];
 const declaredCapability={type:"string",pattern:"^[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}$"};
 const revision={type:"string",pattern:"^[a-f0-9]{40}$"};
 add("butler_knowledge_lookup","Find navigation leads in the configured private Knowledge OS checkout, or read an exact capability pointer at its owner revision. No execution rights.",
  {type:"object",oneOf:[schema({query:str,repo:str,project:str,limit:{type:"integer",minimum:1,maximum:20}},[]),
   schema({repo:str,capabilityId:declaredCapability,expectedRevision:revision},["repo","capabilityId","expectedRevision"])]},
  a=>{permit((a&&typeof a==="object"&&!Array.isArray(a)&&Object.keys(a).every(k=>lexicalKeys.includes(k)))||
    exact(a,"repo,capabilityId,expectedRevision"));return runtime.query(a);});
}
if(prior&&current){
 add("butler_owned_radar","Compare two operator-pinned same-scope public snapshots using explicit lexical review rules. No network, source authenticity, delivery or world-change claim.",schema({rules:{type:"array",minItems:1,maxItems:16,items:schema({id:{type:"string",maxLength:48},query:{type:"string",minLength:1,maxLength:512}},["id","query"])}},["rules"]),a=>{permit(exact(a,"rules"));return portfolio.projectOwnedRadar(prior,current,a.rules);});
}
if(owned){
 add("butler_owned_search_status","Read the admitted snapshot scope and source count. No network or live-web coverage claim.",schema({},[]),a=>{permit(exact(a,""));return owned.status();});
 const searchSchema=schema({scope:{const:"public"},query:{type:"string",minLength:1,maxLength:512},limit:{type:"integer",minimum:1,maximum:5}},["scope","query","limit"]);
 const fetchSchema=schema({scope:{const:"public"},urls:{type:"array",minItems:1,maxItems:3,uniqueItems:true,items:str}},["scope","urls"]);
 add("butler_search","Search the pinned owner-admitted public excerpt snapshot with existing local BM25. No Exa, network, or live-web claim.",searchSchema,owned.search);
 add("butler_fetch_sources","Read source-attributed excerpts from this session's discovered snapshot URLs. Pass publicSources directly to butler_public_brief with empty searchCaptures/fetchCaptures.",fetchSchema,owned.fetchSources);
 add("butler_fetch","Read previously discovered admitted public excerpts; no live fetch or network.",fetchSchema,owned.fetchSources);
 add("butler_owned_research_brief","One read-only research brief from the pinned owned corpus: query, select at most three excerpts and apply the existing public brief review. No provider, network, model, truth or publication authority.",schema({scope:{const:"public"},query:{type:"string",minLength:1,maxLength:512},limit:{type:"integer",minimum:1,maximum:3}},["scope","query","limit"]),owned.researchBrief);
 add("butler_owned_public_dataset","Export explicit caller-labeled typed rows from the same pinned owned corpus and exact reviewed brief. Unknowns, conflicts and literal citation witnesses retained in JSON and formula-inert CSV; optional exact per-cell required source coverage in JSON. No inference, network or publication authority.",schema({scope:{const:"public"},query:{type:"string",minLength:1,maxLength:512},limit:{type:"integer",minimum:1,maximum:3},expectedCorpusDigest:{type:"string",pattern:"^[a-f0-9]{64}$"},expectedBriefDigest:{type:"string",pattern:"^[a-f0-9]{64}$"},plan:obj,
  requiredEvidence:{type:"array",minItems:1,maxItems:120,items:schema({
   row:{type:"string",maxLength:120},column:{type:"string",maxLength:64},
   urls:{type:"array",minItems:1,maxItems:3,uniqueItems:true,items:{type:"string",maxLength:2048}}},["row","column","urls"])}},
  ["scope","query","limit","expectedCorpusDigest","expectedBriefDigest","plan"]),owned.publicDataset);
}
if(changeDesk){
 const hash={type:"string",pattern:"^[a-f0-9]{64}$"};
 add("butler_review_owned_change","Check official captured Cargo release evidence against pinned repository toolchain declarations. Produce an advisory Signal draft and a replayable receipt, never execute a change.",schema({
  scope:{const:"public"},rule:{const:"cargo-build-profile-1-101"},expectedCorpusDigest:hash,expectedReceiptDigest:hash},
 ["scope","rule","expectedCorpusDigest"]),changeDesk.review);
}
if(live){
 add("butler_fetch_sources","Read one to three previously discovered public URLs into separately attributed captures for butler_public_brief. Inspect per-source failures; never combine excerpts across URLs.",schema({scope:{const:"public"},urls:{type:"array",minItems:1,maxItems:3,uniqueItems:true,items:str}},["scope","urls"]),a=>fetchPublicSources(a,{observed:seen,fetchOne:publicSearch.exaMcpFetch}));
 add("butler_search","Explicit public information query through the existing keyless Exa search provider. No credentials, private data or automatic follow-up.",schema({scope:{const:"public"},query:{type:"string",minLength:1,maxLength:512},limit:{type:"integer",minimum:1,maximum:5}},["scope","query","limit"]),async a=>{
  permit(exact(a,"scope,query,limit")&&a.scope==="public"&&typeof a.query==="string"&&a.query.trim()&&a.query.length<=512&&a.query.isWellFormed()&&Number.isInteger(a.limit)&&a.limit>=1&&a.limit<=5);
  const candidates=await publicSearch.exaMcpSearch({query:a.query,objective:"Return relevant authoritative public informational source pages; no personal records or private information.",numResults:a.limit});
  const sources=candidates.map(x=>({url:candidateUrl(x.url),title:x.title,highlights:x.highlights})).filter(x=>x.url!==null).slice(0,a.limit);
  for(const s of sources){if(seen.size<30)seen.add(s.url);}
  const body={schema:"butler.public-search-capture/v1",provider:"exa-keyless",scope:"public",query:a.query,sources,authority:"discovery-only",trainingEligible:false,publicationEligible:false};
  return {...body,captureDigest:await sha256Hex(canonicalJson(body))};
 });
 add("butler_fetch","Read public URLs returned by this process's prior search. Grouped output is for display only; use butler_fetch_sources for separate evidence captures.",schema({scope:{const:"public"},urls:{type:"array",minItems:1,maxItems:3,uniqueItems:true,items:{type:"string"}}},["scope","urls"]),async a=>{
  permit(exact(a,"scope,urls")&&a.scope==="public"&&Array.isArray(a.urls)&&a.urls.length>=1&&a.urls.length<=3&&new Set(a.urls).size===a.urls.length&&a.urls.every(u=>typeof u==="string"&&seen.has(u)&&urlOK(u)));
  const excerpt=await publicSearch.exaMcpFetch({urls:a.urls,maxCharacters:4000});
  permit(typeof excerpt==="string"&&excerpt.length<=16000&&excerpt.isWellFormed());
  const body={schema:"butler.public-fetch-capture/v1",provider:"exa-keyless",scope:"public",requestedUrls:a.urls,excerpt,authority:"provider-output-only",trainingEligible:false,publicationEligible:false};
  return {...body,captureDigest:await sha256Hex(canonicalJson(body))};
 });
}
let initialized=false,ready=false;
const send=x=>process.stdout.write(JSON.stringify(x)+"\n");
const error=(id,code,message)=>send({jsonrpc:"2.0",id,error:{code,message}});
async function handle(line){
 let r;try{r=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(line));}catch{error(null,-32700,"Parse error");return;}
 const id=r?.id??null,validId=typeof id==="string"||Number.isSafeInteger(id)||id===null;
 if(!r||Array.isArray(r)||r.jsonrpc!=="2.0"||typeof r.method!=="string"||!validId){error(null,-32600,"Invalid Request");return;}
 if(r.method==="notifications/initialized"&&!Object.hasOwn(r,"id")){if(initialized)ready=true;return;}
 if(!Object.hasOwn(r,"id"))return;
 const result=value=>send({jsonrpc:"2.0",id,result:value});
 if(r.method==="initialize"&&!initialized){
  if(typeof r.params?.protocolVersion!=="string"){error(id,-32602,"Invalid params");return;}
  initialized=true;result({protocolVersion:"2025-03-26",capabilities:{tools:{}},serverInfo:{name:"butler-research",version:"0.1.0"}});return;
 }
 if(!ready){error(id,-32000,"Initialize first");return;}
 if(r.method==="ping"){result({});return;}
 if(r.method==="tools/list"){result({tools:[...tools.values()].map(({run,...t})=>({...t,annotations:{readOnlyHint:t.name!=="butler_remember",destructiveHint:false,openWorldHint:live&&["butler_search","butler_fetch","butler_fetch_sources"].includes(t.name)}}))});return;}
 if(r.method!=="tools/call"){error(id,-32601,"Method not found");return;}
 const t=tools.get(r.params?.name);
 if(!t||!exact(r.params,"name,arguments")){error(id,-32602,"Invalid tool call");return;}
 try{
  const value=JSON.stringify(await t.run(r.params.arguments));
  if(Buffer.byteLength(value,"utf8")>MAX)throw Error("result too large");
  result({content:[{type:"text",text:value}],isError:false});
 }catch{result({content:[{type:"text",text:"Butler refused invalid, stale, unavailable or unverified input."}],isError:true});}
}
let pending=Buffer.alloc(0);
for await(const chunk of process.stdin){
 let offset=0;
 while(offset<chunk.length){
  const end=chunk.indexOf(10,offset),stop=end<0?chunk.length:end,part=chunk.subarray(offset,stop);
  if(pending.length+part.length>MAX){error(null,-32600,"Frame limit");process.exitCode=2;process.stdin.destroy();break;}
  pending=Buffer.concat([pending,part]);if(end<0)break;await handle(pending);pending=Buffer.alloc(0);offset=end+1;
 }
 if(process.exitCode===2)break;
}
if(pending.length&&process.exitCode!==2){error(null,-32600,"Incomplete frame");process.exitCode=2;}
noteMemory?.close();
