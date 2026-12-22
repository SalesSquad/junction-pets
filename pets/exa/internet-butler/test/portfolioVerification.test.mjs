import test from "node:test";
import assert from "node:assert/strict";
import {buildPortfolio,searchPortfolio,verificationState,verificationCoverage} from "../src/memory/portfolio.mjs";
import {lexicalRank} from "../src/memory/ranking.ts";
const sha="a".repeat(40),other="b".repeat(40);
function fixture(){
 const reg={schema_version:1,projects:[{id:"kernel",name:"Kernel",summary:"Rust solver"}],github_inventory:[{name:"SalesSquad/Solver",provider_repository_id:"1",project_id:"kernel",archived:false,default_branch:"main"}]};
 const cap={schema:"sales-squad.github-capability-source/v1",observed_at:"2026-12-04T23:19:05Z",repositories:[{repo:"SalesSquad/Solver",id:1,default_branch:"main",archived:false,head:sha,tree_sha:sha,source_refs:[{path:"src/lib.rs",blob_sha:sha,bytes:100,declared_ids:["exact-geometry"]}]}]};
 const review={schema:"knowledge-os.repository-capability-review/v1",observedDate:"2026-12-05",rows:[]};
 return [reg,cap,review];
}
const now=Date.now();
const freshObs=new Map([["exact-geometry",{observedAt:new Date(now-3600e3).toISOString(),sha,repo:"SalesSquad/Solver",verified:true,exitCode:0,evidence:"flowd-receipt:x.json"}]]);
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
