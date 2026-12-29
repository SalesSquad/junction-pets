import test from "node:test";
import assert from "node:assert/strict";
import {buildPortfolio,searchPortfolio} from "../src/memory/portfolio.mjs";
import {lexicalRank} from "../src/memory/ranking.ts";
import {portfolioAnswers} from "../src/memory/portfolioAnswers.ts";
const sha="a".repeat(40),other="b".repeat(40);
function fixture(){
 const reg={schema_version:1,projects:[{id:"kernel",name:"Kernel",summary:"Rust solver"},{id:"archive",name:"Archive"}],github_inventory:[{name:"SalesSquad/Solver",provider_repository_id:"1",project_id:"kernel",archived:false,default_branch:"main"},{name:"SalesSquad/Old",provider_repository_id:"2",project_id:"archive",archived:true,default_branch:"main"}]};
 const cap={schema:"sales-squad.github-capability-source/v1",observed_at:"2026-12-04T23:19:05Z",repositories:[{repo:"SalesSquad/Solver",id:1,default_branch:"main",archived:false,head:sha,tree_sha:sha,source_refs:[{path:"src/lib.rs",blob_sha:sha,bytes:100,declared_ids:["exact-geometry"]}]},{repo:"SalesSquad/Old",id:2,default_branch:"main",archived:true,head:other,tree_sha:other,source_refs:[]}]};
 const review={schema:"knowledge-os.repository-capability-review/v1",observedDate:"2026-12-05",rows:[{repo:"SalesSquad/Solver",repoId:1,disposition:"candidate_only",revision:other,observedDefault:sha,implementation:{path:"src/candidate.rs",blob:other},capabilityId:"draft",capability:"quantum-candidate",evidence:"not accepted"}]};
 return [reg,cap,review];
}
test("exact identity, archive controls and historical scope",()=>{const p=buildPortfolio(...fixture());const r=searchPortfolio(p,{repo:"salessquad/solver"},lexicalRank);assert.equal(r.hits[0].revision,sha);assert.equal(r.hits[0].sourceCount,1);assert.equal(r.hits[0].reviews.length,0);assert.equal(r.currentStateVerified,false);assert.equal(r.productionEligible,false);assert.equal(searchPortfolio(p,{repo:"SalesSquad/Old"},lexicalRank).hits.length,0);assert.equal(searchPortfolio(p,{repo:"SalesSquad/Old",includeArchived:true},lexicalRank).hits.length,1);});
test("BM25 finds declared capability but never turns it into authority",()=>{const p=buildPortfolio(...fixture());assert.equal(searchPortfolio(p,{query:"geometry"},lexicalRank).hits[0].repo,"SalesSquad/Solver");assert.equal(searchPortfolio(p,{query:"geometry",project:"archive"},lexicalRank).hits.length,0);assert.equal(searchPortfolio(p,{query:"quantum"},lexicalRank).hits.length,0);const h=searchPortfolio(p,{query:"quantum",includeCandidates:true},lexicalRank).hits[0];assert.equal(h.reviews[0].disposition,"candidate_only");assert.equal(h.reviews[0].revision,other);assert.equal(h.revision,sha);});
test("declared manifest text is indexed: a term living only in declared_texts is findable",()=>{
 const a=fixture();
 a[1].repositories[0].source_refs[0].declared_texts=["tuike.companion-sade: Säde valon ja varjon kumppani"];
 const p=buildPortfolio(...a);
 assert.equal(p.records[0].sources[0].declaredTexts.length,1);
 assert.equal(searchPortfolio(p,{query:"Säde"},lexicalRank).hits[0].repo,"SalesSquad/Solver");
 assert.equal(searchPortfolio(p,{query:"valon"},lexicalRank).hits[0].repo,"SalesSquad/Solver");
 assert.equal(searchPortfolio(p,{query:"Säde"},portfolioAnswers).hits[0].repo,"SalesSquad/Solver");
 const h=searchPortfolio(p,{query:"Säde"},lexicalRank).hits[0];
 assert.equal(h.matchingSourceCount,1);
 assert.equal(h.sources[0].declaredTexts[0].includes("Säde"),true);
 for(const bad of ["text",[42],[""],["x".repeat(1025)]]){const b=fixture();b[1].repositories[0].source_refs[0].declared_texts=bad;assert.throws(()=>buildPortfolio(...b),/invalid declared texts/);}
});
test("reject mismatched provider identities, partial membership and duplicate paths",()=>{for(const modify of [a=>a[1].repositories[0].id=2,a=>a[1].repositories.pop(),a=>a[1].repositories[0].repo="SalesSquad/Other",a=>a[1].repositories[0].source_refs.push(a[1].repositories[0].source_refs[0]),a=>a[1].repositories[0].source_refs[0].path="../secret",a=>a[0].github_inventory[0].project_id="missing",a=>a[2].rows[0].repoId=2,a=>a[2].rows[0].disposition="merged"]){const a=fixture();modify(a);assert.throws(()=>buildPortfolio(...a));}});
test("bounded explicit query and no cross-project matches",()=>{const p=buildPortfolio(...fixture());for(const opts of [{},{query:"a",limit:21},{repo:"Other/Solver"},{query:"x".repeat(1001)}])assert.throws(()=>searchPortfolio(p,opts,lexicalRank));assert.equal(searchPortfolio(p,{query:"nonexistentxyz"},lexicalRank).hits.length,0);});
test("relevant source survives output bound",()=>{const a=fixture();const refs=a[1].repositories[0].source_refs;for(let i=0;i<30;i++)refs.push({path:"docs/ref-"+i+".md",blob_sha:sha});refs.push({path:"catalog/cap.json",blob_sha:other,declared_ids:["rare-collision-resolver"]});const p=buildPortfolio(...a);const h=searchPortfolio(p,{query:"rare collision resolver"},lexicalRank).hits[0];assert.equal(h.sources[0].path,"catalog/cap.json");assert.equal(h.sources.length,24);assert.equal(h.sourceCount,32);assert.equal(h.omittedSourceCount,8);assert.equal(h.matchingSourceCount,1);});
test("ranker output must contain only unique exact scoped repository IDs",()=>{
 const p=buildPortfolio(...fixture());
 for(const ids of [["2"],["1","1"],[1],"1",null,new Array(1),["1","bad"]]){
  assert.throws(()=>searchPortfolio(p,{query:"geometry"},()=>ids),/invalid ranked IDs/);
 }
 assert.equal(searchPortfolio(p,{query:"geometry"},()=>[]).hits.length,0);
});
test("ranker output must contain only unique exact source pointer IDs",()=>{
 const p=buildPortfolio(...fixture());
 for(const ids of [["01"],[0],["-1"],["1"],["0","0"],new Array(1),null]){
  let calls=0;
  assert.throws(()=>searchPortfolio(p,{query:"geometry"},()=>++calls===1?["1"]:ids),/invalid ranked IDs/);
 }
 let calls=0;
 const h=searchPortfolio(p,{query:"geometry"},()=>++calls===1?["1"]:[]).hits[0];
 assert.equal(h.matchingSourceCount,0);assert.equal(h.sources[0].path,"src/lib.rs");
});

import {createPortfolioRuntime,portfolioGenerationDiagnostic} from "../src/memory/portfolio-runtime.mjs";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,renameSync,symlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
function ownerFixture(t){
 const root=mkdtempSync(join(tmpdir(),"butler-owner-"));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const files=["system/portfolio/registries/projects.json","system/portfolio/source-projections/github-capability-source-20261204.json","system/portfolio/source-projections/repository-capability-review-20261205.json"];
 const pointer=join(root,"system/portfolio/source-projections/latest.json");
 const data=fixture();
 function publish(revision=sha){
  const refs=data.map((v,i)=>{const raw=Buffer.from(JSON.stringify(v));const path=join(root,files[i]);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,raw);return {path:files[i],blob_sha:createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex")};});
  const p={schema:"sales-squad.portfolio-source-projection-pointer/v1",capability_discovery_projection:{schema:"sales-squad.portfolio-capability-discovery-pointer/v1",source_revision:revision,registry:refs[0],catalog:refs[1],reviews:refs[2]}};
  writeFileSync(pointer+".new",JSON.stringify(p));renameSync(pointer+".new",pointer);
  return p;
 }
 return {root,files,data,pointer,publish};
}
test("owner pointer reloads atomically and refuses partial or mismatched generation",t=>{
 const f=ownerFixture(t);f.publish();const runtime=createPortfolioRuntime(f.root);
 const a=runtime.query({repo:"SalesSquad/Solver"});assert.equal(a.hits[0].revision,sha);
 f.data[1].repositories[0].head=other;
 writeFileSync(join(f.root,f.files[1]),JSON.stringify(f.data[1]));
 assert.throws(()=>runtime.query({repo:"SalesSquad/Solver"}),/Git blob mismatch/);
 f.publish(other);const b=runtime.query({repo:"SalesSquad/Solver"});
 assert.equal(b.hits[0].revision,other);assert.notEqual(b.generationSha256,a.generationSha256);assert.equal(b.sourceRevision,other);assert.equal(b.currentStateVerified,false);
 const p=f.publish();p.capability_discovery_projection.catalog.path="../outside.json";writeFileSync(f.pointer,JSON.stringify(p));
 assert.throws(()=>runtime.query({repo:"SalesSquad/Solver"}));
});
test("reject symlink escape and caller-controlled path arguments",t=>{
 const f=ownerFixture(t);f.publish();const runtime=createPortfolioRuntime(f.root);
 assert.throws(()=>runtime.query({query:"solver",notesRoot:"/tmp"}));
 const outside=mkdtempSync(join(tmpdir(),"butler-outside-"));t.after(()=>rmSync(outside,{recursive:true,force:true}));
 const file=join(f.root,f.files[1]);const p=f.publish();writeFileSync(join(outside,"catalog.json"),JSON.stringify(f.data[1]));
 rmSync(file);symlinkSync(join(outside,"catalog.json"),file);
 assert.throws(()=>runtime.query({query:"solver"}));assert.equal(p.capability_discovery_projection.catalog.path,f.files[1]);
});
test("stdio runtime accepts bounded requests and refuses unexpected fields",t=>{
 const f=ownerFixture(t);f.publish();
 const script=new URL("../scripts/portfolio-knowledge.mjs",import.meta.url);
 const proc=spawnSync(process.execPath,["--experimental-strip-types",script.pathname,"--notes-root",f.root,"--stdio"],{input:JSON.stringify({repo:"SalesSquad/Solver"})+"\n"+JSON.stringify({query:"solver",path:"/private"})+"\n",encoding:"utf8"});
 assert.equal(proc.status,0,proc.stderr);const lines=proc.stdout.trim().split("\n").map(x=>JSON.parse(x));assert.equal(lines[0].result.hits[0].repo,"SalesSquad/Solver");assert.deepEqual(lines[1],{ok:false,error:"portfolio lookup refused"});
 const oversized=spawnSync(process.execPath,["--experimental-strip-types",script.pathname,"--notes-root",f.root,"--stdio"],{input:"x".repeat(8193),encoding:"utf8"});
 assert.notEqual(oversized.status,0);assert.match(oversized.stderr,/request exceeds byte limit/);
});

test("owner stdio does not carry a green observation across a source advance",t=>{
 const f=ownerFixture(t);f.publish();
 const journal=join(f.root,"system/portfolio/observations/capability-observations.jsonl");
 mkdirSync(dirname(journal),{recursive:true});
 const now=Date.now();
 const old={repo:"SalesSquad/Solver",capability_id:"exact-geometry",sha,
   observed_at:new Date(now-60000).toISOString(),verified:true,exit_code:0,evidence:"flowd-receipt:fixture-old.json"};
 writeFileSync(journal,JSON.stringify(old)+"\n");
 const script=new URL("../scripts/portfolio-knowledge.mjs",import.meta.url);
 function lookup(expectedRevision){
  const proc=spawnSync(process.execPath,["--experimental-strip-types",script.pathname,"--notes-root",f.root,"--stdio"],
   {input:JSON.stringify({repo:old.repo,capabilityId:old.capability_id,expectedRevision})+"\n",encoding:"utf8"});
  assert.equal(proc.status,0,proc.stderr);return JSON.parse(proc.stdout).result;
 }
 assert.equal(lookup(sha).currentStateVerified,true);
 f.data[1].repositories[0].head=other;
 f.publish(other);
 const advanced=lookup(other);
 assert.equal(advanced.state,"declared_at_revision");
 assert.equal(advanced.currentStateVerified,false);
 assert.equal(advanced.verification.reason,"revision_mismatch");
 writeFileSync(journal,JSON.stringify(old)+"\n"+JSON.stringify({...old,sha:other,
   observed_at:new Date(now-30000).toISOString(),evidence:"flowd-receipt:fixture-new.json"})+"\n");
 const fresh=lookup(other);
 assert.equal(fresh.currentStateVerified,true);
 assert.equal(fresh.productionEligible,false);
});

test("generation status reports exact pin drift, recovers only after coherent publication",t=>{
 const f=ownerFixture(t),p=f.publish(),runtime=createPortfolioRuntime(f.root);
 const ready=runtime.check();assert.equal(ready.state,"ready");assert.equal(ready.coverage.repositories,2);
 assert.equal(ready.currentStateVerified,false);assert.equal(ready.productionEligible,false);
 const changed=Buffer.from(JSON.stringify({...f.data[0],testMarker:true}));
 writeFileSync(join(f.root,f.files[0]),changed);
 const observed=createHash("sha1").update("blob "+changed.length+"\0").update(changed).digest("hex");
 for(const invoke of [()=>runtime.check(),()=>runtime.query({repo:"SalesSquad/Solver"})]){
  assert.throws(invoke,e=>{const d=portfolioGenerationDiagnostic(e);assert.equal(d.code,"blob_mismatch");assert.equal(d.component,"registry");assert.equal(d.expectedBlob,p.capability_discovery_projection.registry.blob_sha);assert.equal(d.observedBlob,observed);assert.equal(d.sourceRevision,sha);assert.equal(d.productionEligible,false);assert.equal(JSON.stringify(d).includes(f.root),false);return true;});
 }
 f.publish(other);const recovered=runtime.check();assert.equal(recovered.state,"ready");assert.equal(recovered.sourceRevision,other);
 assert.equal(runtime.query({repo:"SalesSquad/Solver"}).hits[0].repo,"SalesSquad/Solver");
});
test("repinning only registry cannot turn incomplete membership into usable evidence",t=>{
 const f=ownerFixture(t);f.publish();
 f.data[0].github_inventory.push({name:"SalesSquad/New",provider_repository_id:"3",project_id:"kernel",archived:false,default_branch:"main"});
 f.publish(other);const runtime=createPortfolioRuntime(f.root);
 assert.throws(()=>runtime.check(),e=>{const d=portfolioGenerationDiagnostic(e);assert.equal(d.code,"membership_mismatch");assert.equal(d.registryRepositories,3);assert.equal(d.catalogRepositories,2);assert.equal(d.productionEligible,false);return true;});
 assert.throws(()=>runtime.query({query:"solver"}));
});
test("CLI preflight and stream expose actionable diagnostics without partial results",t=>{
 const f=ownerFixture(t);f.publish();const script=new URL("../scripts/portfolio-knowledge.mjs",import.meta.url);
 const args=["--experimental-strip-types",script.pathname,"--notes-root",f.root];
 const run=(tail,input)=>spawnSync(process.execPath,[...args,...tail],{input,encoding:"utf8"});
 const okay=run(["--check-generation"]);assert.equal(okay.status,0,okay.stderr);assert.equal(JSON.parse(okay.stdout).state,"ready");
 writeFileSync(join(f.root,f.files[1]),JSON.stringify({...f.data[1],corrupt:true}));
 const blocked=run(["--check-generation"]);assert.equal(blocked.status,2,blocked.stderr);const d=JSON.parse(blocked.stdout);assert.equal(d.code,"blob_mismatch");assert.equal(d.component,"catalog");assert.equal(Object.hasOwn(d,"hits"),false);
 const stream=run(["--stdio"],JSON.stringify({query:"solver"})+"\n"+JSON.stringify({path:"/private"})+"\n");
 assert.equal(stream.status,0,stream.stderr);const [a,b]=stream.stdout.trim().split("\n").map(JSON.parse);assert.equal(a.ok,false);assert.equal(a.diagnostic.component,"catalog");assert.equal(Object.hasOwn(a,"result"),false);assert.deepEqual(b,{ok:false,error:"portfolio lookup refused"});
 assert.notEqual(run(["--check-generation","--query","solver"]).status,0);
});

test("portfolio field ranking prefers exact owner and actual capability evidence",()=>{
 const a=fixture();
 a[0].projects.push({id:"other",name:"Other",summary:"solver exact geometry architecture architecture"});
 a[0].github_inventory.push({name:"SalesSquad/Noise",provider_repository_id:"3",project_id:"other",archived:false,default_branch:"main"});
 a[1].repositories.push({repo:"SalesSquad/Noise",id:3,default_branch:"main",archived:false,head:other,tree_sha:other,source_refs:[{path:"README.md",blob_sha:other}]});
 const p=buildPortfolio(...a);
 assert.equal(searchPortfolio(p,{query:"Solver"},portfolioAnswers).hits[0].repo,"SalesSquad/Solver");
 assert.equal(searchPortfolio(p,{query:"exact geometry"},portfolioAnswers).hits[0].repo,"SalesSquad/Solver");
 assert.equal(searchPortfolio(p,{query:"nonexistentxyz"},portfolioAnswers).hits.length,0);
 assert.equal(searchPortfolio(p,{query:"quantum"},portfolioAnswers).hits.length,0);
 assert.equal(searchPortfolio(p,{query:"quantum",includeCandidates:true},portfolioAnswers).hits[0].reviews[0].disposition,"candidate_only");
 assert.equal(searchPortfolio(p,{repo:"SalesSquad/Noise",query:"solver"},portfolioAnswers).hits[0].matchingSourceCount,0);
});
test("legacy custom portfolio rank receives the exact original id/text shape",()=>{
 const p=buildPortfolio(...fixture());
 let calls=0;
 const rank=(q,docs)=>{calls++;assert.ok(docs.every(d=>Object.keys(d).sort().join(",")==="id,text"));return lexicalRank(q,docs);};
 assert.equal(searchPortfolio(p,{query:"geometry"},rank).hits[0].repo,"SalesSquad/Solver");assert.equal(calls,2);
});

test("portfolio keeps repository and review observation clocks distinct",()=>{
 const a=fixture();
 a[1].observed_at="2026-12-04T23:19:05.983Z";
 a[1].repositories[0].observed_at="2026-12-12T10:00:00.000Z";
 a[1].repositories[1].observed_at="not-a-date";
 a[2].rows[0].observedDate="2026-12-03";
 a[2].rows.push({repo:"SalesSquad/Solver",repoId:1,disposition:"merged",revision:sha,observedDefault:sha,implementation:{path:"src/reviewed.rs",blob:sha},capabilityId:"source-reviewed",capability:"source review navigation",evidence:"source-reviewed row",observedDate:"2026-12-12",reviewKind:"source_review"});
 const p=buildPortfolio(...a);
 assert.equal(p.records.find(x=>x.repo==="SalesSquad/Solver").observedAt,"2026-12-12T10:00:00.000Z");
 assert.equal(p.catalogObservedAt,"2026-12-04T23:19:05.983Z");
 assert.equal(p.records.find(x=>x.repo==="SalesSquad/Old").observedAt,"2026-12-04T23:19:05.983Z");
 assert.equal(p.reviewObservedAt,"2026-12-05");
 const reviewRows=p.records.find(x=>x.repo==="SalesSquad/Solver").reviews;
 assert.equal(reviewRows[0].observedDate,"2026-12-03");
 assert.equal(reviewRows[1].observedDate,"2026-12-12");
 assert.equal(reviewRows[1].reviewKind,"source_review");
 assert.equal(reviewRows[1].revision,sha);assert.equal(reviewRows[1].path,"src/reviewed.rs");assert.equal(reviewRows[1].blob,sha);
 const result=searchPortfolio(p,{repo:"SalesSquad/Solver",includeCandidates:true});
 assert.equal(result.catalogObservedAt,"2026-12-04T23:19:05.983Z");
 assert.equal(result.reviewObservedAt,"2026-12-05");
 assert.equal(result.hits[0].observedAt,"2026-12-12T10:00:00.000Z");
 assert.deepEqual(result.hits[0].reviews.map(x=>x.capabilityId),["draft","source-reviewed"]);
 assert.equal(result.advisoryOnly,true);assert.equal(result.productionEligible,false);assert.equal(result.currentStateVerified,false);
 delete a[1].repositories[0].observed_at;
 delete a[2].rows[0].observedDate;
 const absent=buildPortfolio(...a);
 assert.equal(absent.records.find(x=>x.repo==="SalesSquad/Solver").observedAt,"2026-12-04T23:19:05.983Z");
 assert.equal(absent.records.find(x=>x.repo==="SalesSquad/Solver").revision,sha);
 assert.equal(absent.records.find(x=>x.repo==="SalesSquad/Solver").reviews[0].observedDate,"2026-12-05");
 for(const value of ["2026-02-30","yesterday",42,null]){const bad=fixture();bad[2].rows[0].observedDate=value;assert.throws(()=>buildPortfolio(...bad),/invalid review observation/);}
 const badKind=fixture();badKind[2].rows[0].reviewKind="unknown";assert.throws(()=>buildPortfolio(...badKind),/invalid review kind/);
});

test("summary mode returns the same hits and capability IDs without the heavy source payload",()=>{
 const a=fixture();
 a[1].repositories[0].source_refs[0].declared_texts=["tuike.companion-sade: Säde valon ja varjon kumppani"];
 const p=buildPortfolio(...a);
 const full=searchPortfolio(p,{query:"Säde"},lexicalRank);
 const slim=searchPortfolio(p,{query:"Säde",summary:true},lexicalRank);
 assert.equal(slim.summary,true);
 assert.equal(Object.hasOwn(full,"summary"),false);
 assert.deepEqual(slim.hits.map(h=>h.repo),full.hits.map(h=>h.repo));
 assert.deepEqual(slim.hits.map(h=>h.repositoryId),full.hits.map(h=>h.repositoryId));
 const fh=full.hits[0],sh=slim.hits[0];
 const fullIds=[...new Set([...fh.sources.flatMap(s=>s.declaredIds),...fh.reviews.map(r=>r.capabilityId)])];
 assert.deepEqual(sh.capabilityIds,fullIds);
 assert.ok(sh.capabilityIds.includes("exact-geometry"));
 assert.equal(sh.project.summary,"Rust solver");
 assert.equal(sh.sourceCount,fh.sourceCount);
 assert.equal(sh.matchingSourceCount,fh.matchingSourceCount);
 assert.equal(sh.reviewCount,fh.reviewCount);
 assert.deepEqual(sh.sources.map(s=>s.path),fh.sources.map(s=>s.path));
 assert.equal(sh.sources[0].declaredIdCount,fh.sources[0].declaredIds.length);
 assert.equal(sh.sources[0].declaredTextCount,fh.sources[0].declaredTexts.length);
 const slimJson=JSON.stringify(slim.hits);
 for(const banned of ["declaredTexts","declaredIds","blob","tree","observedAt","revision"])assert.equal(slimJson.includes('"'+banned+'"'),false,"summary leaks "+banned);
 assert.ok(Buffer.byteLength(JSON.stringify(slim))<Buffer.byteLength(JSON.stringify(full)));
 assert.throws(()=>searchPortfolio(p,{query:"Säde",summary:"yes"},lexicalRank),/invalid query/);
});

test("summary mode is reachable through the runtime and the CLI flag",t=>{
 const f=ownerFixture(t);f.publish();const runtime=createPortfolioRuntime(f.root);
 const slim=runtime.query({repo:"SalesSquad/Solver",summary:true});
 assert.equal(slim.summary,true);
 assert.equal(slim.hits[0].repo,"SalesSquad/Solver");
 assert.deepEqual(slim.hits[0].capabilityIds,["exact-geometry"]);
 assert.equal(Object.hasOwn(slim.hits[0],"sources"),true);
 assert.equal(Object.hasOwn(slim.hits[0].sources[0],"declaredIds"),false);
 assert.throws(()=>runtime.query({repo:"SalesSquad/Solver",summary:"yes"}),/invalid query/);
 const script=new URL("../scripts/portfolio-knowledge.mjs",import.meta.url);
 const run=(tail)=>spawnSync(process.execPath,["--experimental-strip-types",script.pathname,"--notes-root",f.root,...tail],{encoding:"utf8"});
 const cli=run(["--query","geometry","--summary"]);
 assert.equal(cli.status,0,cli.stderr);
 const parsed=JSON.parse(cli.stdout);
 assert.equal(parsed.summary,true);
 assert.equal(parsed.hits[0].repo,"SalesSquad/Solver");
 assert.equal(JSON.stringify(parsed).includes("declaredTexts"),false);
 const cliFull=run(["--query","geometry"]);
 assert.equal(JSON.parse(cliFull.stdout).hits[0].sources[0].declaredIds[0],"exact-geometry");
 assert.notEqual(run(["--check-generation","--summary"]).status,0);
});

test("exact lookup returns pinned declaration evidence without leaking neighboring text",t=>{
 const f=ownerFixture(t);f.data[1].repositories[0].source_refs[0].declared_texts=["exact-geometry: First action: Read the original proof.","exact-geometry-extra: unrelated"];f.data[1].repositories[0].source_refs.push({path:"docs/second.json",blob_sha:other,declared_ids:["exact-geometry-extra"],declared_texts:["exact-geometry"]});f.publish();
 const runtime=createPortfolioRuntime(f.root);
 const opts={repo:"salesSquad/solver",capabilityId:"exact-geometry",expectedRevision:sha};
 const result=runtime.query(opts);
 assert.equal(result.state,"declared_at_revision");
 assert.equal(result.sourceRevision,sha);
 assert.deepEqual(result.sourcePointers,[{path:"src/lib.rs",blob:sha,revision:sha,declaredTexts:["exact-geometry: First action: Read the original proof."]}]);
 assert.equal(result.currentStateVerified,false);
 assert.equal(result.productionEligible,false);
 for(const capabilityId of ["exact-geometr","draft","non-existent"]){
  const miss=runtime.query({...opts,capabilityId});
  assert.equal(miss.state,"not_found");
  assert.deepEqual(miss.sourcePointers,[]);
 }
 const stale=runtime.query({...opts,expectedRevision:other});
 assert.equal(stale.state,"revision_mismatch");
 assert.deepEqual(stale.sourcePointers,[]);
 for(const patch of [{repo:""},{query:"geometry"},{summary:true},{expectedRevision:"main"}])assert.throws(()=>runtime.query({...opts,...patch}));
 const cli=spawnSync(process.execPath,["scripts/portfolio-knowledge.mjs","--notes-root",f.root,"--repo","SalesSquad/Solver","--capability-id","exact-geometry","--expected-revision",sha],{cwd:new URL("../",import.meta.url),encoding:"utf8"});
 assert.equal(cli.status,0,cli.stderr);
 assert.deepEqual(JSON.parse(cli.stdout),result);
 const stdio=spawnSync(process.execPath,["scripts/portfolio-knowledge.mjs","--notes-root",f.root,"--stdio"],{cwd:new URL("../",import.meta.url),encoding:"utf8",input:JSON.stringify(opts)+"\n"});
 assert.equal(stdio.status,0,stdio.stderr);
 assert.deepEqual(JSON.parse(stdio.stdout),{ok:true,result});
});

test("owner MCP exact query is identical to incumbent runtime without opening default tools",t=>{
 const f=ownerFixture(t);
 f.data[1].repositories[0].source_refs[0].declared_texts=["exact-geometry: Read the original proof.","other: private neighboring text"];
 f.publish();
 const opts={repo:"SalesSquad/Solver",capabilityId:"exact-geometry",expectedRevision:sha};
 const runtime=createPortfolioRuntime(f.root);
 const script=new URL("../scripts/butler-mcp.mjs",import.meta.url);
 const run=(args,queries)=>{
  const frames=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
   {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list",params:{}},
   ...queries.map((q,i)=>({jsonrpc:"2.0",id:3+i,method:"tools/call",params:{name:"butler_knowledge_lookup",arguments:q}}))];
  const r=spawnSync(process.execPath,[script.pathname,...args],{encoding:"utf8",timeout:10000,input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n"});
  assert.equal(r.status,0,r.stderr);
  return Object.fromEntries(r.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x]));
 };
 const miss={...opts,capabilityId:"unknown"},stale={...opts,expectedRevision:other},lexical={query:"geometry"};
 const q=run(["--notes-root",f.root],[opts,miss,stale,lexical,{...opts,query:""},{...opts,limit:8},{repo:opts.repo,expectedRevision:sha},{...opts,path:"/tmp/denied"}]);
 const tool=q[2].result.tools.find(x=>x.name==="butler_knowledge_lookup");
 assert.equal(tool.annotations.readOnlyHint,true);
 assert.equal(tool.inputSchema.oneOf.length,2);
 for(const [i,input] of [opts,miss,stale,lexical].entries()){
  const out=q[i+3].result;assert.equal(out.isError,false);
  assert.deepEqual(JSON.parse(out.content[0].text),runtime.query(input));
  if(i<3)assert.ok(!out.content[0].text.includes("private neighboring text"));
  assert.ok(!out.content[0].text.includes(f.root));
 }
 for(const i of [7,8,9,10])assert.equal(q[i].result.isError,true);
 const def=run([], [opts]);
 assert.equal(def[2].result.tools.length,9);
 assert.ok(!def[2].result.tools.some(x=>x.name.startsWith("butler_knowledge_")));
 assert.equal(def[3].error.code,-32602);
});
