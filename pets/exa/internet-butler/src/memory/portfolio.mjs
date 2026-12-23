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
      return {path:s.path,blob:s.blob_sha,revision:r.head,declaredIds:[...ids],declaredTexts:[...texts]};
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
// the capability IDs declared by the shown sources/reviews (aggregated once
// at hit level instead of repeated per source), source pointers as paths
// with per-source declared ID/text counts, slim review rows and the hit
// counts. Drops the heavy payload: full declaredIds/declaredTexts lists per
// source, blob/revision/tree hashes and observation timestamps. The hit
// set, ordering and counts are exactly the full mode's. When a capability
// order is supplied (query-ranked), the aggregated IDs follow it instead
// of source/catalog order, so the first ID is the hit's best capability.
function summarizeHit(hit,order){
  const capabilityIds=[...new Set([...hit.sources.flatMap(s=>s.declaredIds),...hit.reviews.map(r=>r.capabilityId)])];
  if(order){
    const pos=new Map(order.map((c,i)=>[c,i]));
    capabilityIds.sort((a,b)=>(pos.get(a)??Number.MAX_SAFE_INTEGER)-(pos.get(b)??Number.MAX_SAFE_INTEGER));
  }
  return {repositoryId:hit.repositoryId,repo:hit.repo,branch:hit.branch,archived:hit.archived,project:hit.project,capabilityIds,...(hit.capabilityVerification?{verifiedCapabilityIds:capabilityIds.filter(id=>hit.capabilityVerification.verified.includes(id)),capabilityVerification:hit.capabilityVerification}:{}),sources:hit.sources.map(s=>({path:s.path,declaredIdCount:s.declaredIds.length,declaredTextCount:s.declaredTexts.length})),sourceCount:hit.sourceCount,matchingSourceCount:hit.matchingSourceCount,omittedSourceCount:hit.omittedSourceCount,reviews:hit.reviews.map(r=>({capabilityId:r.capabilityId,description:r.description,disposition:r.disposition,path:r.path})),reviewCount:hit.reviewCount};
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
  const pool=portfolio.records.filter(x=>(includeArchived||!x.archived)&&(!repo||x.repo.toLowerCase()===repo.toLowerCase())&&(!project||x.project.id===project));
  const reviewsFor=x=>x.reviews.filter(y=>includeCandidates||y.disposition==="merged");
  const docs=pool.map(x=>{
    const metadata=[x.repo,x.project.id,x.project.name,x.project.summary].join(" ");
    const declared=[...x.sources.flatMap(s=>s.declaredIds),...reviewsFor(x).map(y=>y.capabilityId)];
    const evidence=[...x.sources.flatMap(s=>[s.path,...s.declaredIds,...s.declaredTexts]),...reviewsFor(x).flatMap(y=>[y.capabilityId,y.description])].join(" ");
    // Per-capability fields for source-level ranking: each capability's own
    // declared texts (paired by the "id: " prefix) plus merged reviews.
    const capabilities=[];
    for(const s of x.sources)for(const id of s.declaredIds){
      const texts=s.declaredTexts.filter(t=>t.startsWith(id+": "));
      capabilities.push({id,text:texts.length?texts.join(" "):id});
    }
    for(const y of reviewsFor(x))capabilities.push({id:y.capabilityId,text:y.capabilityId+" "+y.description});
    return {id:x.repositoryId,text:[metadata,evidence].join(" "),portfolioFields:{repoAliases:[x.repo,x.repo.split("/")[1]],projectAliases:[x.project.id,x.project.name],declared,metadata,evidence,capabilities}};
  });
  const byId=new Map(pool.map(x=>[x.repositoryId,x]));
  const rankDocs=rank?.portfolioFields===true?docs:docs.map(({id,text})=>({id,text}));
  const ids=query.trim()?checkedRank(rank,query,rankDocs):pool.map(x=>x.repositoryId);
  const capOrder=(query.trim()&&rank?.portfolioFields===true&&typeof rank.capabilityOrder==="function")?rank.capabilityOrder(query,rankDocs):null;
  const hits=ids.slice(0,limit).map(id=>{
    const row=byId.get(id);
    // Show matching source pointers ahead of generic README/AGENTS pointers.
    // Stable fallback preserves all metadata in the in-memory projection.
    const pointerDocs=row.sources.map((v,i)=>({id:String(i),text:[v.path,...v.declaredIds,...v.declaredTexts].join(" ")}));
    const matched=query.trim()?checkedRank(rank,query,pointerDocs).map(Number):[];
    const ordered=[...new Set([...matched,...row.sources.map((_,i)=>i)])].map(i=>row.sources[i]);
    let hitSources=ordered.slice(0,24);
    let hitReviews=reviewsFor(row);
    const order=capOrder?.get(id);
    if(order){
      const pos=new Map(order.map((c,i)=>[c,i]));
      const rankOf=c=>pos.has(c)?pos.get(c):Number.MAX_SAFE_INTEGER;
      hitSources=hitSources.map(s=>reorderSource(s,rankOf));
      hitReviews=[...hitReviews].sort((a,b)=>rankOf(a.capabilityId)-rankOf(b.capabilityId));
    }
    return {...row,sources:hitSources,sourceCount:row.sources.length,matchingSourceCount:matched.length,omittedSourceCount:Math.max(0,row.sources.length-24),reviews:hitReviews.slice(0,16),reviewCount:reviewsFor(row).length,capabilityVerification:hitVerification(row,observations)};
  });
  const vcov=verificationCoverage(portfolio,observations);
  return {advisoryOnly:true,productionEligible:false,currentStateVerified:vcov.allVerified,verificationCoverage:vcov,catalogObservedAt:portfolio.catalogObservedAt,reviewObservedAt:portfolio.reviewObservedAt,coverage:portfolio.coverage,...(summary?{summary:true}:{}),hits:summary?hits.map(h=>summarizeHit(h,capOrder?.get(h.repositoryId))):hits};
}

export { buildPortfolio, searchPortfolio, verificationState, verificationCoverage, indexCapabilityObservations };
