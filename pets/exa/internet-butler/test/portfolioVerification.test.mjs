import test from "node:test";
import assert from "node:assert/strict";
import {buildPortfolio,searchPortfolio,verificationState,verificationCoverage,indexCapabilityObservations} from "../src/memory/portfolio.mjs";
import {lexicalRank} from "../src/memory/ranking.ts";
const sha="a".repeat(40),other="b".repeat(40);
function fixture(){
 const reg={schema_version:1,projects:[{id:"kernel",name:"Kernel",summary:"Rust solver"}],github_inventory:[{name:"SalesSquad/Solver",provider_repository_id:"1",project_id:"kernel",archived:false,default_branch:"main"}]};
 const cap={schema:"sales-squad.github-capability-source/v1",observed_at:"2026-12-04T23:19:05Z",repositories:[{repo:"SalesSquad/Solver",id:1,default_branch:"main",archived:false,head:sha,tree_sha:sha,source_refs:[{path:"src/lib.rs",blob_sha:sha,bytes:100,declared_ids:["exact-geometry"]}]}]};
 const review={schema:"knowledge-os.repository-capability-review/v1",observedDate:"2026-12-05",rows:[]};
 return [reg,cap,review];
}
const now=Date.now();
const receipt={capability_id:"exact-geometry",observed_at:new Date(now-3600e3).toISOString(),sha,repo:"SalesSquad/Solver",verified:true,exit_code:0,evidence:"flowd-receipt:x.json"};
const index=(...records)=>indexCapabilityObservations(records.map(x=>JSON.stringify(x)).join("\n"),now);
const freshObs=index(receipt);
const exact=(portfolio,obs,repo=receipt.repo)=>searchPortfolio(portfolio,
 {capabilityId:receipt.capability_id,repo,expectedRevision:sha},undefined,obs);
test("fresh green observation verifies the exact capability",()=>{
 const p=buildPortfolio(...fixture());
 const r=searchPortfolio(p,{capabilityId:"exact-geometry",repo:"SalesSquad/Solver",expectedRevision:sha},undefined,freshObs);
 assert.equal(r.state,"declared_at_revision");
 assert.equal(r.currentStateVerified,true);
 assert.equal(r.verification.state,"verified");
 assert.equal(r.verification.sha,sha);
});
test("without observations the exact capability stays unverified",()=>{
 const p=buildPortfolio(...fixture());
 const r=searchPortfolio(p,{capabilityId:"exact-geometry",repo:"SalesSquad/Solver",expectedRevision:sha});
 assert.equal(r.currentStateVerified,false);
 assert.equal(r.verification.state,"unobserved");
});
test("stale and failed observations never read as verified",()=>{
 const stale=new Map([["exact-geometry",{observedAt:"2026-11-01T00:00:00Z",sha,repo:"SalesSquad/Solver",verified:true,exitCode:0,evidence:null}]]);
 assert.equal(verificationState(stale.get("exact-geometry"),now).state,"stale");
 const failed=new Map([["exact-geometry",{observedAt:new Date(now-3600e3).toISOString(),sha,repo:"SalesSquad/Solver",verified:false,exitCode:1,evidence:null}]]);
 assert.equal(verificationState(failed.get("exact-geometry"),now).state,"failed");
 assert.equal(verificationState(failed.get("exact-geometry"),now).currentStateVerified,false);
});
test("search annotates hits and reports computed coverage",()=>{
 const p=buildPortfolio(...fixture());
 const r=searchPortfolio(p,{repo:"SalesSquad/Solver"},lexicalRank,freshObs);
 assert.equal(r.verificationCoverage.declared,1);
 assert.equal(r.verificationCoverage.verified,1);
 assert.equal(r.currentStateVerified,true);
 assert.deepEqual(r.hits[0].capabilityVerification.verified,["exact-geometry"]);
 const bare=searchPortfolio(p,{repo:"SalesSquad/Solver"},lexicalRank);
 assert.equal(bare.currentStateVerified,false);
 assert.equal(bare.verificationCoverage.unobserved,1);
 assert.equal(bare.hits[0].capabilityVerification,null);
 assert.equal(verificationCoverage(p,undefined,now).allVerified,false);
});
test("previous revision cannot qualify exact lookup, search, or coverage",()=>{
 const p=buildPortfolio(...fixture()), observations=index({...receipt,sha:other});
 const r=exact(p,observations);
 assert.equal(r.state,"declared_at_revision");
 assert.equal(r.verification.reason,"revision_mismatch");
 assert.equal(r.currentStateVerified,false);
 const search=searchPortfolio(p,{repo:receipt.repo,summary:true},undefined,observations);
 assert.deepEqual(search.hits[0].verifiedCapabilityIds,[]);
 assert.deepEqual(search.hits[0].capabilityVerification.stale,["exact-geometry"]);
 assert.equal(search.verificationCoverage.stale,1);
});
test("same ID in two repositories has independent verification and coverage",()=>{
 const [reg,cap,review]=fixture();
 const repo="SalesSquad/SecondSolver";
 reg.github_inventory.push({...reg.github_inventory[0],name:repo,provider_repository_id:"2"});
 cap.repositories.push({...cap.repositories[0],repo,id:2});
 const p=buildPortfolio(reg,cap,review);
 const unrelated={...receipt,repo,observed_at:new Date(now-1000).toISOString(),sha:other};
 const observations=index(receipt,unrelated);
 assert.equal(exact(p,observations,"salessquad/solver").currentStateVerified,true);
 assert.equal(exact(p,observations,repo).verification.reason,"revision_mismatch");
 assert.equal(exact(p,index(unrelated)).verification.state,"unobserved");
 const coverage=verificationCoverage(p,observations,now);
 assert.equal(coverage.declared,2);
 assert.equal(coverage.verified,1);
 assert.equal(coverage.allVerified,false);
});
test("future, conflicting, unsuccessful and missing-receipt rows do not verify",()=>{
 const p=buildPortfolio(...fixture());
 const future={...receipt,sha:other,observed_at:new Date(now+3600e3).toISOString()};
 assert.equal(exact(p,index(future)).verification.state,"unobserved");
 assert.equal(exact(p,index(receipt,future)).currentStateVerified,true);
 assert.equal(exact(p,index(receipt,{...receipt,exit_code:1})).verification.reason,"conflicting_observations");
 for(const observation of [{...receipt,exit_code:1},{...receipt,evidence:""},{...receipt,exit_code:null}])
   assert.equal(exact(p,index(observation)).currentStateVerified,false);
});
test("archived and unlisted capability lookup never discloses a receipt",()=>{
 const [reg,cap,review]=fixture();
 reg.github_inventory[0].archived=true;cap.repositories[0].archived=true;
 const p=buildPortfolio(reg,cap,review);
 assert.equal(exact(p,freshObs).verification.state,"unobserved");
 assert.equal(verificationCoverage(p,freshObs).allVerified,false);
 const active=buildPortfolio(...fixture());
 const noDeclaration=searchPortfolio(active,{capabilityId:"not-declared",repo:receipt.repo,expectedRevision:sha},
   undefined,index({...receipt,capability_id:"not-declared"}));
 assert.equal(noDeclaration.verification.state,"unobserved");
 assert.equal(noDeclaration.state,"not_found");
});
