/** Bounded GitHub receipt locators, verified against original Conductor output.
 * Comments never establish authority, and this module makes no network calls,
 * ingests no commands, and never starts, polls, retries or promotes jobs.
 */
const require=(ok,label)=>{if(!ok)throw Error(label);};
const repoOK=x=>typeof x==="string"&&x.length<140&&/^[\w.-]+\/[\w.-]+$/u.test(x);
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/u.test(x);
const idOK=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,39}$/u.test(x);
const label=x=>typeof x==="string"&&x.isWellFormed()&&x.length>=1&&x.length<240&&
 !/[\u0000-\u001f#]/u.test(x);
const uniq=vals=>[...new Set(vals)];
const pathOK=x=>typeof x==="string"&&x.length<320&&/^[\w./-]+$/u.test(x)&&
 !x.split("/").some(y=>["",".",".."].includes(y));

function checkRequest(r){
 require(r&&repoOK(r.repository)&&Number.isSafeInteger(r.number)&&r.number>0&&
  idOK(r.sourceOwner)&&label(r.testName)&&pathOK(r.testPath),"invalid receipt selection");
}
function checkPr(r,p){
 require(p&&p.repository===r.repository&&p.number===r.number&&p.author===r.sourceOwner&&
  p.merged===true&&hex(p.head,40)&&hex(p.merge,40),"wrong owner, unmerged or unpinned PR");
}
export function planOriginalTestReceipt(r,p,discussion){
 checkRequest(r);checkPr(r,p);
 require(discussion?.complete===true&&Array.isArray(discussion.comments)&&
  discussion.comments.length<=30&&discussion.comments.every(c=>Number.isSafeInteger(c?.id)&&
  c.id>0&&idOK(c.author)&&typeof c.body==="string"&&Buffer.byteLength(c.body)<=16000),"incomplete discussion scope");
 const hits=new Map();
 for(const c of discussion.comments){
  if(c.author!==r.sourceOwner)continue;
  // Only process a paragraph naming the exact tested head. Ignore commands,
  // URLs, arbitrary host names and unrelated SHA paragraphs completely.
  for(const para of c.body.split(/\r?\n\s*\r?\n/u)){
   if(!para.includes("`"+p.head+"`"))continue;
   for(const k of para.matchAll(/\bCI(0[1-6]) `([a-f0-9]{16})`/gu)){
    const locator={host:"conductor-rust-ci-"+k[1],job:k[2],commentId:c.id};
    hits.set(locator.host+"/"+locator.job,locator);
   }
  }
 }
 if(hits.size>8)return {state:"held_ambiguous_locators",lookups:[]};
 return {state:hits.size?"authorized_reader_lookup_required":"held_no_locator",
  repository:r.repository,number:r.number,testedHead:p.head,mergedHead:p.merge,
  lookups:[...hits.values()]};
}

function directReceipt(r,p,d,locator){
 require(d?.host===locator.host&&d.job===locator.job&&d.terminal===true&&
   d.job_state==="terminal"&&Number.isInteger(d.job_exit_code)&&
   ["original_dispatch","caller_must_match_original_dispatch"].includes(d.execution_next?.source_binding)&&
   d.execution_next.host===locator.host&&d.execution_next.job===locator.job&&
   d.execution_next.workload_exit_code===d.job_exit_code,"missing original terminal binding");
 const stdout=d.output_tail;
 require(typeof stdout==="string"&&stdout.isWellFormed()&&Buffer.byteLength(stdout)<256*1024,"terminal output limit");
 const lines=stdout.split(/\r?\n/u);
 const binds=lines.filter(x=>x.startsWith("[upcloud_run] "));
 require(binds.length===1&&(binds[0]==="[upcloud_run] "+r.repository+"@"+p.head||
  binds[0].startsWith("[upcloud_run] "+r.repository+"@"+p.head+" in ")),"wrong provider source pin");
 // The existing test process lists its exact test files. Matching title alone
 // does not suffice, since a different suite could contain the same title.
 if(!lines.includes(r.testPath))return {state:"held_test_path_unobserved"};
 const pass=lines.filter(x=>x.startsWith("✔ "+r.testName+" (")&&/\(\d+(?:\.\d+)?ms\)$/u.test(x));
 const skip=lines.some(x=>x.includes(r.testName)&&/#\s*SKIP\b/iu.test(x));
 if(skip)return {state:"held_named_test_skipped"};
 if(d.job_exit_code!==0)return {state:"held_test_failed"};
 if(pass.length!==1||!lines.includes("ℹ fail 0"))return {state:"held_named_test_unconfirmed"};
 function count(key){
   const f=lines.filter(x=>x.startsWith("ℹ "+key+" "));
   const v=f.length===1&&/^\d{1,5}$/u.test(f[0].slice(("ℹ "+key+" ").length))?Number(f[0].slice(("ℹ "+key+" ").length)):null;
   require(v!==null,"unreconciled result counts");
   return v;
 }
 const skipped=count("skipped"),passed=count("pass"),total=count("tests");
 require(passed>=1&&total===passed+skipped&&count("cancelled")===0&&count("todo")===0,"nonterminal or inconsistent test summary");
 return {state:"matched_named_case",passed,skipped,total};
}

export function reviewOriginalTestReceipt({request,pr,discussion,testedCommit,mergedCommit,receipts,target}){
 const plan=planOriginalTestReceipt(request,pr,discussion);
 if(target!==undefined)require(target&&target.commit?.sha===target.expectedRevision&&
  target.repository===request.repository&&hex(target.expectedRevision,40)&&hex(target.commit.tree,40),"missing exact independent target source");
 const base={repository:request.repository,testName:request.testName,testPath:request.testPath,
  finderEstablishesProviderAuth:false,semanticSupportEstablished:false,productionVerified:false,actionAuthorized:false};
 if(plan.state!=="authorized_reader_lookup_required")return {...base,state:plan.state};
 require(testedCommit?.sha===pr.head&&mergedCommit?.sha===pr.merge&&
  hex(testedCommit.tree,40)&&hex(mergedCommit.tree,40),"missing exact tested and merged source");
 if(testedCommit.tree!==mergedCommit.tree)return {...base,state:"held_merge_tree_changed"};
 require(Array.isArray(receipts)&&receipts.length<=8,"receipt batch limit");
 const byKey=new Map();
 for(const d of receipts){
  const k=d?.host+"/"+d?.job;
  require(plan.lookups.some(c=>c.host+"/"+c.job===k)&&!byKey.has(k),"unexpected or duplicate receipt");
  byKey.set(k,d);
 }
 const rows=plan.lookups.map(locator=>{
  const d=byKey.get(locator.host+"/"+locator.job);
  if(!d)return {...locator,state:"held_provider_read_unavailable"};
  try{return {...locator,...directReceipt(request,pr,d,locator)};}
  catch{return {...locator,state:"held_provider_binding_or_summary"};}
 });
 const matched=rows.filter(x=>x.state==="matched_named_case");
 const applicability=target===undefined?undefined:{
  revision:target.expectedRevision,tree:target.commit.tree,
  state:!matched.length?"held_no_original_named_case":target.commit.tree===testedCommit.tree?
   "matched_exact_tree":"held_target_tree_changed",
  comparison:"whole_git_tree",dependencyReuseAcrossChangedTrees:"not_qualified"
 };
 const originalState=matched.length?"matched_original_named_case":"held_no_verified_named_case";
 return {...base,state:applicability?.state==="held_target_tree_changed"?applicability.state:originalState,
  testedHead:pr.head,mergedHead:pr.merge,tree:testedCommit.tree,
  coverage:{suiteCompletion:"recorded_cases_only",externalPaymentTimeout:"not_established",
  liveCalendar:"not_established",dependencyReuseAcrossChangedTrees:"not_qualified"},
  ...(applicability?{originalState,targetApplicability:applicability}:{}),matches:matched,observations:rows};
}
