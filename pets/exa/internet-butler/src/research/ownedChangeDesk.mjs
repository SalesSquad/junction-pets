/** A source-pinned, read-only first Change Desk dossier. No execution or grants. */
import {createHash} from "node:crypto";
import {openSync,fstatSync,readSync,closeSync,constants} from "node:fs";
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {compareOwnedPublicCorpora} from "./ownedPublicCorpus.mjs";
import {reviewPublicFieldProposals} from "./publicFieldProposals.mjs";

const exact=(v,k)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===k.split(",").sort().join(",");
const sha=(v,n=64)=>typeof v==="string"&&v.length===n&&/^[a-f0-9]+$/.test(v)&&!/^0+$/.test(v);
const need=x=>{if(!x)throw Error("invalid or unpinned change desk evidence");};
const hash=x=>sha256Hex(canonicalJson(x));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const PATH="rust-toolchain.toml";
const FACTORY_IR="https://github.com/SalesSquad/factory/blob/1cea98606f1d539ef4a374c81c114c7089240cfa/factory/ir/examples/signal-board.ir.json";

// Deliberately narrow review rule, not arbitrary changelog interpretation.
// Rust 1.101 added this optional setting; it did NOT change the default.
const rule=Object.freeze({
 id:"cargo-build-profile-1-101",
 sourceUrl:"https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/",
 feature:"build.profile",introduced:"1.101.0",publishedDate:"2026-12-24",
 query:"Rust 1.101 Cargo build profile"
});
const quote="Rust 1.101 adds the build.profile setting to choose the default profile for most build commands";
const version=x=>typeof x==="string"&&/^(?:0|[1-9][0-9]{0,3})(?:\.(?:0|[1-9][0-9]{0,3})){2}$/.test(x);
function versionCmp(a,b){
 const aa=a.split(".").map(Number),bb=b.split(".").map(Number);
 for(let i=0;i<3;i++)if(aa[i]!==bb[i])return aa[i]-bb[i];
 return 0;
}
function toolchain(text){
 // Intentionally accept only simple, explicit toolchain declarations. No
 // broad TOML parser, moving channels, indirect environment or runtime inference.
 let value=null,seen=false;
 const keys=new Set();
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith("#"))continue;
  const section=/^\[([a-zA-Z0-9_-]+)\]\s*(?:#.*)?$/.exec(line);
  if(section){if(seen||section[1]!=="toolchain")return null;seen=true;continue;}
  const assignment=/^([a-z][a-z0-9_-]*)\s*=/.exec(line);
  if(!seen||!assignment||keys.has(assignment[1]))return null;
  keys.add(assignment[1]);
  if(/^channel\s*=/.test(line)){
   const pin=/^channel\s*=\s*"([^"]+)"\s*(?:#.*)?$/.exec(line);
   if(value!==null||!pin||!version(pin[1]))return null;
   value=pin[1];
  }else if(!/^(?:components|targets)\s*=\s*\[\s*(?:"[a-zA-Z0-9_-]+"\s*(?:,\s*"[a-zA-Z0-9_-]+"\s*)*,?)?\]\s*(?:#.*)?$/.test(line)&&
            !/^profile\s*=\s*"(?:minimal|default|complete)"\s*(?:#.*)?$/.test(line))return null;
 }
 return value;
}
function gitBlob(text){
 const bytes=Buffer.from(text,"utf8");
 return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
}
async function normalizeTargets(raw){
 need(exact(raw,"schema,targets")&&raw.schema==="butler.owned-change-desk-targets/v1"&&Array.isArray(raw.targets)&&raw.targets.length>=1&&raw.targets.length<=16);
 const seen=new Set(),rows=[];
 for(const a of raw.targets){
  need(exact(a,"repo,revision,treeSha,manifest")&&typeof a.repo==="string"&&/^SalesSquad\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/.test(a.repo)&&
   !seen.has(a.repo.toLowerCase())&&sha(a.revision,40)&&sha(a.treeSha,40));
  seen.add(a.repo.toLowerCase());
  let channel=null,blobSha=null;
  if(a.manifest!==null){
   need(exact(a.manifest,"path,blobSha,text")&&a.manifest.path===PATH&&sha(a.manifest.blobSha,40)&&
    typeof a.manifest.text==="string"&&a.manifest.text.isWellFormed()&&Buffer.byteLength(a.manifest.text)<=8192&&
    gitBlob(a.manifest.text)===a.manifest.blobSha);
   channel=toolchain(a.manifest.text);blobSha=a.manifest.blobSha;
  }
  rows.push({repo:a.repo,revision:a.revision,treeSha:a.treeSha,path:PATH,blobSha,channel});
 }
 return rows.sort((a,b)=>cmp(a.repo,b.repo));
}
export async function readChangeDeskTargets(path,expected){
 need(typeof path==="string"&&path.length>0&&path.length<=4096&&sha(expected));
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 let bytes;
 try{
  const stat=fstatSync(fd);
  need(stat.isFile()&&stat.size>0&&stat.size<=160*1024);
  bytes=Buffer.alloc(stat.size+1);
  let length=0,n;
  while(length<bytes.length&&(n=readSync(fd,bytes,length,bytes.length-length,null))>0)length+=n;
  need(length===stat.size);
  bytes=bytes.subarray(0,length);
 }finally{closeSync(fd);}
 need(createHash("sha256").update(bytes).digest("hex")===expected);
 const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes),raw=JSON.parse(text);
 // An owner capture is canonical so duplicate keys cannot silently disappear.
 need(text===canonicalJson(raw)+"\n");
 return {targets:await normalizeTargets(raw),pin:expected};
}

export async function createChangeDesk(owned,path,pin,corpusPair=null){
 const {targets}=await readChangeDeskTargets(path,pin);
 let observation=null;
 if(corpusPair!==null){
  need(exact(corpusPair,"before,after"));
  const {before,after}=corpusPair;
  const delta=await compareOwnedPublicCorpora(before,after);
  need(delta.afterCorpusDigest===owned.status().corpusDigest);
  const event=delta.rows.find(x=>x.url===rule.sourceUrl);
  const previous=before.sources.find(x=>x.url===rule.sourceUrl);
  observation=Object.freeze({
   deltaDigest:delta.deltaDigest,beforeCorpusDigest:delta.beforeCorpusDigest,afterCorpusDigest:delta.afterCorpusDigest,
   sourceUrl:rule.sourceUrl,sourceCaptureDigest:event?.afterDigest??null,previousCaptureDigest:event?.beforeDigest??null,
   state:previous?.publishedDate===rule.publishedDate&&previous.excerpt.includes(quote)?"rule_already_observed":
    event&&["only_after_snapshot","capture_changed"].includes(event.status)?"candidate_difference":"no_candidate_difference",
   chronologicalChangeVerified:false
  });
 }
 async function review(input){
  const replay=Object.hasOwn(input??{},"expectedReceiptDigest");
  need(exact(input,"scope,rule,expectedCorpusDigest"+(replay?",expectedReceiptDigest":""))&&input.scope==="public"&&
   input.rule===rule.id&&sha(input.expectedCorpusDigest)&&input.expectedCorpusDigest===owned.status().corpusDigest&&
   (!replay||sha(input.expectedReceiptDigest)));
  const brief=await owned.researchBrief({scope:"public",query:rule.query,limit:3});
  const orgCapture=brief.fetchCapture?.publicSources.find(x=>x.url===rule.sourceUrl);
  const excerpt=brief.brief?.rows.find(x=>x.url===rule.sourceUrl);
  // Neither matching titles nor a lookalike URL can qualify the rule. Use the
  // incumbent literal verifier on the actual retained official wording.
  const start=excerpt?.exactProviderExcerpt.indexOf(quote)??-1;
  let evidence=null;
  if(brief.status==="matched"&&orgCapture?.publishedDate===rule.publishedDate&&start>=0){
   const proposal=await reviewPublicFieldProposals({captureInput:{query:rule.query,searchCaptures:[],fetchCaptures:[],
    publicSources:brief.fetchCapture.publicSources,limit:3},fields:[{key:"official_change",type:"text",selections:[{
     url:rule.sourceUrl,excerptSha256:excerpt.excerptSha256,start,end:start+quote.length}]}]});
   const cell=proposal.fields[0];
   if(cell.status==="captured"&&cell.choices[0].value===quote)
    evidence={sourceUrl:rule.sourceUrl,sourceCaptureDigest:orgCapture.captureDigest,briefDigest:proposal.briefDigest,
     proposalDigest:proposal.proposalDigest,literalSha256:cell.choices[0].evidence[0].literalSha256};
  }
  const impact=targets.map(target=>({...target,status:!evidence?"unknown_release_evidence":target.channel===null?"unknown_toolchain":
   versionCmp(target.channel,rule.introduced)<0?"review_on_upgrade":"available_on_declared_pin_review_config"}));
  const actionable=impact.filter(x=>x.status==="review_on_upgrade"||x.status==="available_on_declared_pin_review_config");
  const observed=observation===null||
   observation.state==="candidate_difference"&&observation.sourceCaptureDigest===evidence?.sourceCaptureDigest;
  let draft=null;
  if(evidence&&actionable.length===impact.length&&observed){
   // Stable proposal ID follows cited release evidence and exact affected
   // inputs, not time, retry counter or transient display ordering.
   const id=await hash({rule:rule.id,official:evidence.sourceCaptureDigest,targets:actionable});
   const command={type:"signal.create",id,title:"Review optional Cargo build profile settings",
    detail:["No default change is asserted. Verify actual CI toolchain and Cargo configuration before applying any setting.",
     evidence.sourceUrl,...actionable.map(x=>x.repo+" @ "+x.revision+" · "+x.channel+" · "+x.status)].join("\n"),
    source:"Butler Change Desk",urgency:"normal"};
   draft={command,consumerContract:FACTORY_IR,requiresEditorAuthorization:true,automaticDelivery:false};
  }
  const body={schema:"butler.owned-change-desk/v1",rule,sourceBinding:{corpusDigest:input.expectedCorpusDigest,targetsFileSha256:pin},
   status:!evidence?"hold_source_unverified":!observed?"hold_observation_not_new":!actionable.length?"hold_targets_unresolved":!draft?"review_partial":"review_required",
   ...(observation===null?{}:{observation}),
   evidence,impact,draft,scope:"declared_toolchain_only",publisherBytesAuthenticated:false,gitMembershipVerifiedByThisTool:false,
   runtimeVerified:false,defaultChangeAsserted:false,consumerReceived:false,externalActionExecuted:false,networkCalls:0,providerCalls:0,modelCalls:0};
  const receiptDigest=await hash(body);
  need(!replay||input.expectedReceiptDigest===receiptDigest);
  return {...body,receiptDigest};
 }
 return Object.freeze({review});
}
