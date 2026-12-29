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
 require(r.runner===undefined||r.runner==="cargo-libtest","unsupported receipt runner");
 if(r.runner==="cargo-libtest")require(/^(?:[\w.-]+\/)*tests\/[\w-]+\.rs$/u.test(r.testPath)&&/^[A-Za-z0-9_:]+$/u.test(r.testName),"invalid Cargo integration target");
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


function cargoNamedCase(request,lines,exitCode){
 const marker=request.testPath.lastIndexOf("/tests/");
 const packageRoot=marker<0?"":request.testPath.slice(0,marker+1);
 const relative=request.testPath.slice(packageRoot.length);
 const targetStem=relative.slice("tests/".length,-3).replaceAll("-","_");
 const expectedStem=relative.slice("tests/".length,-3);
 const headers=[];
 for(let i=0;i<lines.length;i++){
  const m=/^\s*Running (tests\/[\w-]+\.rs)(?: \(([^()\r\n]+)\))?\s*$/u.exec(lines[i]);
  if(m?.[1]===relative)headers.push({i,binary:m[2]});
 }
 if(headers.length!==1)return {state:headers.length?"held_ambiguous_test_target":"held_test_path_unobserved"};
 const {i,binary}=headers[0];
 if(!binary||!pathOK(binary.replace(/^\//u,"")))return {state:"held_cargo_target_binding"};
 const parts=binary.split("/"),leaf=parts.at(-1),suffix=leaf?.match(/^(.*)-([a-f0-9]{16})$/u);
 // A non-root package must report its exact relative package target. Root
 // packages can report their relative target or the actual named CI cache.
 const acceptedRoot=binary.startsWith("target/")||
  (parts[0]===""&&parts.slice(1,5).join("/")==="mnt/conductor-ci-build/dot/dot-work"&&
   parts[5]?.startsWith(request.repository.split("/")[1]+"-")&&
   /^[a-f0-9]{12}-[0-9]+$/u.test(parts[5].slice(request.repository.split("/")[1].length+1))&&parts[6]==="target");
 if(!suffix||![targetStem,expectedStem].includes(suffix[1])||
   (packageRoot?!binary.startsWith(packageRoot+"target/"):!acceptedRoot))return {state:"held_cargo_target_binding"};
 const end=lines.findIndex((x,j)=>j>i&&/^\s*Running\b/u.test(x));
 const segment=lines.slice(i+1,end<0?undefined:end);
 const tests=segment.filter(x=>/^test \S+ \.\.\. /u.test(x));
 if(tests.some(x=>x.startsWith("test "+request.testName+" ... ignored")))return {state:"held_named_test_skipped"};
 if(exitCode!==0)return {state:"held_test_failed"};
 const start=segment.flatMap((x,j)=>/^running \d+ tests?$/u.test(x)?[j]:[]);
 const summary=segment.flatMap((x,j)=>/^test result:/u.test(x)?[j]:[]);
 if(start.length!==1||summary.length!==1||summary[0]<=start[0]||
    segment[start[0]]!=="running 1 test"||tests.length!==1||
    segment.indexOf(tests[0])<=start[0]||segment.indexOf(tests[0])>=summary[0]||
    tests[0]!=="test "+request.testName+" ... ok"||
    !/^test result: ok\. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in \d+(?:\.\d+)?s$/u.test(segment[summary[0]]))
  return {state:"held_named_test_unconfirmed"};
 return {state:"matched_named_case",passed:1,skipped:0,total:1,runner:"cargo-libtest",countsScope:"selected_target_only"};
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
 if(r.runner==="cargo-libtest")return cargoNamedCase(r,lines,d.job_exit_code);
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
