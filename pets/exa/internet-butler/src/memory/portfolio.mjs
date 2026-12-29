import {portfolioAnswers} from "./portfolioAnswers.ts";

function check(ok,msg){if(!ok)throw Error(msg);}

function sha(s){return typeof s==="string"&&/^[0-9a-f]{40}$/.test(s);}

function name(s){return typeof s==="string"&&/^SalesSquad\/[A-Za-z0-9_.-]+$/i.test(s);}

function path(s){return typeof s==="string"&&s.length>0&&s.length<=1024&&!s.includes("\\")&&!/[\x00-\x1f\x7f]/.test(s)&&s.split("/").every(p=>p&&p!=="."&&p!=="..");}

function str(s,n=16000){return typeof s==="string"&&s.length<=n;}

function index(rows,key,label){const m=new Map();for(const r of rows){const k=key(r);check(k!=null&&!m.has(k),"duplicate/missing "+label);m.set(k,r);}return m;}

function observation(value){return typeof value==="string"&&value.length<=64&&Number.isFinite(Date.parse(value))?value:null;}

function reviewObservation(value){
  if(value===undefined)return null;
  check(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value,"invalid review observation");
  return value;
}

// Per-capability verification overlay. The butler-freshness chain's
// observation records (Knowledge OS observations store) are Butler's
// only runtime evidence: an observation states that a capability's own
// declared check ran at a recorded repo revision, with its exit code.
// A green observation keeps the capability "verified" for a freshness
// window; after it, the honest state is "stale" until the chain
// re-observes. No observation means "unobserved" — a declaration is
// never promoted to verified by a neighbor's evidence.
const VERIFICATION_FRESH_MS=7*24*3600*1000;
function observationKey(repo,id){return JSON.stringify([repo.toLowerCase(),id]);}
function indexCapabilityObservations(text,now=Date.now()){
  const map=new Map();
  for(const line of text.split("\n")){
    if(!line.trim())continue;
    let r;try{r=JSON.parse(line);}catch{continue;}
    if(!name(r?.repo)||!str(r.capability_id,256)||!r.capability_id||!sha(r.sha)||!observation(r.observed_at))continue;
    const time=Date.parse(r.observed_at);
    if(time>now)continue;
    const key=observationKey(r.repo,r.capability_id), prev=map.get(key);
    const row={observedAt:r.observed_at,sha:r.sha,repo:r.repo,verified:r.verified===true,
      exitCode:Number.isSafeInteger(r.exit_code)?r.exit_code:null,evidence:typeof r.evidence==="string"?r.evidence:null};
    const previousTime=prev?Date.parse(prev.observedAt):-Infinity;
    if(time>previousTime)map.set(key,row);
    else if(time===previousTime&&(prev.sha!==row.sha||prev.exitCode!==row.exitCode||
             prev.verified!==row.verified||prev.evidence!==row.evidence))
      map.set(key,{...prev,verified:false,conflicting:true});
  }
  return map;
}
function verificationState(obs,now=Date.now(),expected){
  if(!obs)return {state:"unobserved",currentStateVerified:false};
  const base={observedAt:obs.observedAt,sha:obs.sha??null,repo:obs.repo??null,exitCode:obs.exitCode??null,evidence:obs.evidence??null};
  const age=now-Date.parse(obs.observedAt);
  if(expected&&(!name(obs.repo)||obs.repo.toLowerCase()!==expected.repo.toLowerCase()))return {state:"unobserved",currentStateVerified:false};
  if(obs.conflicting)return {...base,state:"failed",reason:"conflicting_observations",currentStateVerified:false};
  if(!Number.isFinite(age)||age<0)return {...base,state:"failed",reason:"invalid_observation_time",currentStateVerified:false};
  if(expected&&obs.sha!==expected.revision)return {...base,state:"stale",reason:"revision_mismatch",currentStateVerified:false};
  if(obs.verified===true&&age>VERIFICATION_FRESH_MS)return {...base,state:"stale",currentStateVerified:false};
  if(obs.verified===true&&obs.exitCode===0&&sha(obs.sha)&&name(obs.repo)&&str(obs.evidence,2048)&&obs.evidence.trim())return {...base,state:"verified",currentStateVerified:true};
  return {...base,state:"failed",currentStateVerified:false};
}
function observedCapability(row,id,observations,now){
  return verificationState(observations?.get(observationKey(row.repo,id)),now,row);
}
function verificationCoverage(portfolio,observations,now=Date.now()){
  const declared=new Map();
  for(const r of portfolio.records)if(!r.archived)for(const s of r.sources)for(const id of s.declaredIds)
    declared.set(observationKey(r.repo,id),[r,id]);
  const counts={declared:declared.size,observed:0,verified:0,stale:0,failed:0,unobserved:0,allVerified:false};
  for(const [row,id] of declared.values()){
    const st=observedCapability(row,id,observations,now).state;
    counts[st]++;if(st!=="unobserved")counts.observed++;
  }
  counts.allVerified=counts.declared>0&&counts.verified===counts.declared;
  return counts;
}
function hitVerification(row,observations,now=Date.now()){
  if(!observations||row.archived)return null;
  const ids=[...new Set(row.sources.flatMap(s=>s.declaredIds))];
  const out={verified:[],stale:[],failed:[]};
  for(const id of ids){
    const st=observedCapability(row,id,observations,now).state;
    if(st!=="unobserved"&&out[st].length<32)out[st].push(id);
  }
  return (out.verified.length||out.stale.length||out.failed.length)?out:null;
}

function buildPortfolio(reg,cap,review){
  check(reg?.schema_version===1&&Array.isArray(reg.projects)&&Array.isArray(reg.github_inventory),"invalid project registry");
  check(cap?.schema==="sales-squad.github-capability-source/v1"&&Array.isArray(cap.repositories),"invalid source projection");
  check(review?.schema==="knowledge-os.repository-capability-review/v1"&&Array.isArray(review.rows),"invalid capability review");
  check(observation(cap.observed_at)&&observation(review.observedDate),"missing observation clock");
  const reviewObservedAt=observation(review.observedDate);
  check(cap.repositories.length<=4096&&reg.projects.length<=4096&&reg.github_inventory.length<=8192&&review.rows.length<=16384,"portfolio limit");
  const projects=index(reg.projects,x=>x.id,"project");
  const members=index(reg.github_inventory.filter(x=>name(x.name)),x=>String(x.provider_repository_id),"repository identity");
  index([...members.values()],x=>x.name.toLowerCase(),"repository name");
  const repos=index(cap.repositories,x=>String(x.id),"source identity");
  index(cap.repositories,x=>x.repo?.toLowerCase(),"source name");
  check(repos.size===members.size,"registry/source membership differs");
  const byReview=new Map();
  for(const r of review.rows){
    const owner=members.get(String(r.repoId));
    check(owner&&name(r.repo)&&owner.name.toLowerCase()===r.repo.toLowerCase(),"review identity mismatch");
    check(["merged","candidate_only"].includes(r.disposition)&&sha(r.revision)&&sha(r.observedDefault)&&path(r.implementation?.path)&&sha(r.implementation?.blob)&&str(r.capabilityId,256)&&str(r.capability)&&str(r.evidence),"invalid review");
    if(r.reviewKind!==undefined)check(r.reviewKind==="source_review","invalid review kind");
    const rowObservedDate=reviewObservation(r.observedDate)??reviewObservedAt;
    if(r.disposition==="merged")check(r.revision===r.observedDefault,"merged review revision mismatch");
    const rows=byReview.get(String(r.repoId))??[];
    rows.push({capabilityId:r.capabilityId,description:r.capability,disposition:r.disposition,revision:r.revision,path:r.implementation.path,blob:r.implementation.blob,evidence:r.evidence,observedDate:rowObservedDate,...(r.reviewKind===undefined?{}:{reviewKind:r.reviewKind}),qualificationRevision:sha(r.qualificationRevision)?r.qualificationRevision:null});
    byReview.set(String(r.repoId),rows);
  }
  let sourcePointers=0,declaredIds=0;
  const records=[];
  for(const [id,r] of repos){
    const m=members.get(id),p=projects.get(m?.project_id);
    check(/^[1-9]\d*$/.test(id)&&m&&name(r.repo)&&m.name.toLowerCase()===r.repo.toLowerCase()&&p,"unresolved source membership");
    check(sha(r.head)&&sha(r.tree_sha)&&str(r.default_branch,256)&&r.default_branch.length>0&&typeof r.archived==="boolean"&&typeof m.archived==="boolean"&&r.archived===m.archived&&r.default_branch===m.default_branch,"source identity or state mismatch");
    check(str(p.id,256)&&str(p.name,512)&&str(p.summary??"")&&Array.isArray(r.source_refs)&&r.source_refs.length<=4096,"invalid repository metadata");
    index(r.source_refs,s=>s.path,"source path");
    const sources=r.source_refs.map(s=>{
      check(path(s.path)&&sha(s.blob_sha)&&(s.bytes===undefined||(Number.isSafeInteger(s.bytes)&&s.bytes>=0)),"invalid source pointer");
      const ids=s.declared_ids??[];
      check(Array.isArray(ids)&&ids.length<=4096&&ids.every(x=>str(x,512)&&x.length>0),"invalid capability identifiers");
      const texts=s.declared_texts??[];
      check(Array.isArray(texts)&&texts.length<=4096&&texts.every(x=>str(x,1024)&&x.length>0),"invalid declared texts");
      sourcePointers++;declaredIds+=ids.length;
      const measured=Object.entries(s.declared_evidence??{}).filter(([id,e])=>ids.includes(id)&&/^E[0-3]$/.test(e?.level)).map(([id,e])=>[id,{level:e.level,measuredAt:observation(e.observed_at)}]);
      return {path:s.path,blob:s.blob_sha,revision:r.head,declaredIds:[...ids],declaredTexts:[...texts],...(measured.length?{declaredEvidence:Object.fromEntries(measured)}:{})};
    });
    records.push({repositoryId:id,repo:r.repo,branch:r.default_branch,archived:r.archived,revision:r.head,tree:r.tree_sha,observedAt:observation(r.observed_at)??observation(cap.observed_at)??observation(review.observedDate),project:{id:p.id,name:p.name,summary:p.summary??"",mappingStatus:m.mapping_status??"unknown"},sources,reviews:byReview.get(id)??[]});
  }
  return {records,catalogObservedAt:observation(cap.observed_at),reviewObservedAt,coverage:{repositories:records.length,projects:projects.size,mappedProjects:new Set(records.map(x=>x.project.id)).size,sourcePointers,declaredIds,reviews:review.rows.length,archived:records.filter(x=>x.archived).length}};
}

// Treat a future learned ranker as advisory: it may only reorder a subset of
// the exact candidate IDs supplied to it, never introduce or duplicate IDs.
function checkedRank(rank,query,docs){
  const allowed=new Set(docs.map(d=>d.id));
  const ids=rank(query,docs);
  check(Array.isArray(ids)&&ids.length<=allowed.size,"invalid ranked IDs");
  const seen=new Set(),result=[];
  for(const id of ids){
    check(typeof id==="string"&&allowed.has(id)&&!seen.has(id),"invalid ranked IDs");
    seen.add(id);result.push(id);
  }
  return result;
}

const ROOT_GUIDE=/^(README|AGENTS|CLAUDE)\.md$/;
const NEAREST=5; // rows shown when nothing answers the question
const NO_ANSWER="No row covers these words. Read nearest and ask again in other words, manifests are in English, before you build.";

/** Everything in the portfolio that can answer a question: one row per declared
 * capability, per other source pointer and per repository. */
function answerRows(records,reviewsFor){
  const rows=[];
  for(const x of records){
    const name=x.repo.split("/")[1],at={repositoryId:x.repositoryId,repo:x.repo},p=x.project;
    // The bucket for unmapped repositories describes the bucket, not the repository.
    const mapped=p.mappingStatus!=="unclassified";
    rows.push({...at,kind:"repository",id:null,path:x.sources.find(s=>ROOT_GUIDE.test(s.path))?.path??null,shown:mapped?p.summary:"",
      names:[x.repo,name],text:mapped?[p.id,p.name,p.summary].join(" "):""});
    for(const s of x.sources){
      const loose=s.declaredTexts.filter(t=>!s.declaredIds.some(id=>t.startsWith(id+": "))).join(" ");
      if(loose||!s.declaredIds.length&&!ROOT_GUIDE.test(s.path))rows.push({...at,kind:"source",id:null,path:s.path,shown:loose,names:[s.path],text:name+" "+loose});
      for(const id of s.declaredIds){
        const shown=s.declaredTexts.filter(t=>t.startsWith(id+": ")).map(t=>t.slice(id.length+2)).join(" ");
        rows.push({...at,kind:"capability",id,path:s.path,shown,names:[id],text:name+" "+shown,measured:s.declaredEvidence?.[id]});
      }
    }
    for(const y of reviewsFor(x))rows.push({...at,kind:"capability",id:y.capabilityId,path:y.path,shown:y.description,names:[y.capabilityId],text:name+" "+y.description});
  }
  return rows;
}

/** What is known to have run, or null. A declaration alone is not evidence. */
function answerEvidence(row,record,observations){
  const {state,observedAt,sha:at,reason}=row.id===null?{state:"unobserved"}:observedCapability(record,row.id,observations);
  if(state==="unobserved")return row.measured??null;
  return {...row.measured,state,observedAt,sha:at,...(reason?{reason}:{})};
}

// Reorder one shown source's declared IDs (and their declared texts, paired
// by the "id: " prefix) by query relevance, so a mega-repo source names the
// matching capability first instead of in catalog order. The ID/text sets
// are preserved exactly; texts without a declared-ID prefix keep their
// relative order at the end.
function reorderSource(s,rankOf){
  const origin=new Map(s.declaredIds.map((id,i)=>[id,i]));
  const textsById=new Map(s.declaredIds.map(id=>[id,[]]));
  const unpaired=[];
  for(const t of s.declaredTexts){
    const owner=s.declaredIds.find(id=>t.startsWith(id+": "));
    if(owner)textsById.get(owner).push(t);else unpaired.push(t);
  }
  const ids=[...s.declaredIds].sort((a,b)=>rankOf(a)-rankOf(b)||origin.get(a)-origin.get(b));
  return {...s,declaredIds:ids,declaredTexts:[...ids.flatMap(id=>textsById.get(id)),...unpaired]};
}

// Summary projection of one full hit: identity, repo, project summary text,
// capability IDs, source pointers as paths with per-source declared ID/text
// counts, slim review rows and the hit counts. Drops the heavy payload: full
// declaredIds/declaredTexts lists per source, blob/revision/tree hashes and
// observation timestamps. The hit set, ordering and counts are exactly the
// full mode's. For a question the IDs are the capabilities that answer it,
// best first: one repository declares over three hundred, and a list of them
// all does not say which one matched. A listing has them all.
function summarizeHit(hit,matching){
  const declared=new Set([...hit.sources.flatMap(s=>s.declaredIds),...hit.reviews.map(r=>r.capabilityId)]);
  const capabilityIds=matching??[...declared];
  return {repositoryId:hit.repositoryId,repo:hit.repo,branch:hit.branch,archived:hit.archived,project:hit.project,capabilityIds,capabilityCount:declared.size,...(hit.capabilityVerification?{verifiedCapabilityIds:capabilityIds.filter(id=>hit.capabilityVerification.verified.includes(id)),capabilityVerification:hit.capabilityVerification}:{}),sources:hit.sources.map(s=>({path:s.path,declaredIdCount:s.declaredIds.length,declaredTextCount:s.declaredTexts.length})),sourceCount:hit.sourceCount,matchingSourceCount:hit.matchingSourceCount,omittedSourceCount:hit.omittedSourceCount,reviews:hit.reviews.map(r=>({capabilityId:r.capabilityId,description:r.description,disposition:r.disposition,path:r.path})),reviewCount:hit.reviewCount};
}

// Exact capability IDs are declarations, not permission or runtime evidence.
// Never borrow another revision, neighboring route, candidate review or ranker
// result to fill a missing declaration.
function exactCapability(portfolio,{capabilityId,repo,expectedRevision},observations){
  check(typeof capabilityId==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}$/.test(capabilityId)&&name(repo)&&sha(expectedRevision),"exact lookup needs capability ID, owner repository and exact revision");
  const row=portfolio.records.find(x=>x.repo.toLowerCase()===repo.toLowerCase()&&!x.archived);
  const base={capabilityId,expectedRevision,observedRevision:row?.revision??null,advisoryOnly:true,productionEligible:false,currentStateVerified:false,verification:verificationState(),catalogObservedAt:portfolio.catalogObservedAt,sourcePointers:[]};
  if(!row)return {...base,state:"not_found"};
  if(row.revision!==expectedRevision)return {...base,state:"revision_mismatch"};
  const pointers=row.sources.filter(s=>s.declaredIds.includes(capabilityId));
  if(!pointers.length)return {...base,state:"not_found"};
  const verification=observedCapability(row,capabilityId,observations);
  return {...base,verification,currentStateVerified:verification.currentStateVerified,state:"declared_at_revision",repo:row.repo,repositoryId:row.repositoryId,observedAt:row.observedAt,sourcePointers:pointers.slice(0,24).map(({path,blob,revision,declaredTexts})=>({path,blob,revision,declaredTexts:declaredTexts.filter(text=>text.startsWith(capabilityId+": ")).slice(0,4)})),moreSourcePointers:Math.max(0,pointers.length-24)};
}

function searchPortfolio(portfolio,{query="",repo="",project="",limit=8,includeArchived=false,includeCandidates=false,summary=false,capabilityId,expectedRevision}={},rank,observations){
  check(str(query,1000)&&str(repo,256)&&str(project,256)&&Number.isInteger(limit)&&limit>=1&&limit<=20&&typeof includeArchived==="boolean"&&typeof includeCandidates==="boolean"&&typeof summary==="boolean","invalid query");
  if(capabilityId!==undefined||expectedRevision!==undefined){
    check(!query&&!project&&!includeArchived&&!includeCandidates&&!summary&&limit===8,"exact lookup cannot combine search options");
    return exactCapability(portfolio,{capabilityId,repo,expectedRevision},observations);
  }
  check(query.trim()||repo||project,"explicit query or scope required");check(!repo||name(repo),"invalid repository scope");
  const visible=portfolio.records.filter(x=>includeArchived||!x.archived);
  const pool=visible.filter(x=>(!repo||x.repo.toLowerCase()===repo.toLowerCase())&&(!project||x.project.id===project));
  const reviewsFor=x=>x.reviews.filter(y=>includeCandidates||y.disposition==="merged");
  const byId=new Map(pool.map(x=>[x.repositoryId,x]));
  let ids=pool.map(x=>x.repositoryId),answer={};
  const matching=new Map(); // repository ID to its rows that answer the question, best first
  if(query.trim()&&rank===portfolioAnswers){
    const rows=answerRows(visible,reviewsFor),ranked=rank(query,rows,i=>byId.has(rows[i].repositoryId));
    const show=({row,score,missing})=>{
      const {repositoryId,kind,id,repo,path,shown}=rows[row];
      return {kind,id,repo,path,text:shown,evidence:answerEvidence(rows[row],byId.get(repositoryId),observations),score,missing};
    };
    const covered=ranked.filter(r=>r.covered);
    for(const r of covered)matching.set(rows[r.row].repositoryId,[...(matching.get(rows[r.row].repositoryId)??[]),rows[r.row]]);
    ids=[...matching.keys()];
    answer=covered.length?{matched:true,answers:covered.slice(0,limit).map(show)}
      :{matched:false,note:NO_ANSWER,answers:[],nearest:ranked.slice(0,Math.min(limit,NEAREST)).map(show)};
  }else if(query.trim()){
    ids=checkedRank(rank,query,pool.map(x=>({id:x.repositoryId,text:[x.repo,x.project.id,x.project.name,x.project.summary,
      ...x.sources.flatMap(s=>[s.path,...s.declaredIds,...s.declaredTexts]),...reviewsFor(x).flatMap(y=>[y.capabilityId,y.description])].join(" ")})));
  }
  const hits=ids.slice(0,limit).map(id=>{
    const row=byId.get(id),mine=matching.get(id)?.filter(r=>r.kind!=="repository");
    // Show matching source pointers ahead of generic README/AGENTS pointers.
    // Stable fallback preserves all metadata in the in-memory projection.
    const matched=mine?[...new Set(mine.map(r=>row.sources.findIndex(s=>s.path===r.path)).filter(i=>i>=0))]
      :query.trim()?checkedRank(rank,query,row.sources.map((v,i)=>({id:String(i),text:[v.path,...v.declaredIds,...v.declaredTexts].join(" ")}))).map(Number):[];
    let hitSources=[...new Set([...matched,...row.sources.map((_,i)=>i)])].map(i=>row.sources[i]).slice(0,24);
    let hitReviews=reviewsFor(row);
    if(mine){
      const pos=new Map(mine.map((r,i)=>[r.id,i]).reverse());
      const rankOf=c=>pos.get(c)??Number.MAX_SAFE_INTEGER;
      hitSources=hitSources.map(s=>reorderSource(s,rankOf));
      hitReviews=[...hitReviews].sort((a,b)=>rankOf(a.capabilityId)-rankOf(b.capabilityId));
    }
    const hit={...row,sources:hitSources,sourceCount:row.sources.length,matchingSourceCount:matched.length,omittedSourceCount:Math.max(0,row.sources.length-24),reviews:hitReviews.slice(0,16),reviewCount:reviewsFor(row).length,capabilityVerification:hitVerification(row,observations)};
    return summary?summarizeHit(hit,mine&&[...new Set(mine.flatMap(r=>r.id??[]))]):hit;
  });
  const vcov=verificationCoverage(portfolio,observations);
  // The answer comes first: a reader that cuts long output still gets it.
  return {...answer,advisoryOnly:true,productionEligible:false,currentStateVerified:vcov.allVerified,verificationCoverage:vcov,catalogObservedAt:portfolio.catalogObservedAt,reviewObservedAt:portfolio.reviewObservedAt,coverage:portfolio.coverage,...(summary?{summary:true}:{}),hits};
}

export { buildPortfolio, searchPortfolio, verificationState, verificationCoverage, indexCapabilityObservations };
