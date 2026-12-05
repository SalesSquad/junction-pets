import test from "node:test";
import assert from "node:assert/strict";
import {buildPortfolio,searchPortfolio} from "../src/memory/portfolio.mjs";
import {lexicalRank} from "../src/memory/ranking.ts";
const sha="a".repeat(40),other="b".repeat(40);
function fixture(){
 const reg={schema_version:1,projects:[{id:"kernel",name:"Kernel",summary:"Rust solver"},{id:"archive",name:"Archive"}],github_inventory:[{name:"SalesSquad/Solver",provider_repository_id:"1",project_id:"kernel",archived:false,default_branch:"main"},{name:"SalesSquad/Old",provider_repository_id:"2",project_id:"archive",archived:true,default_branch:"main"}]};
 const cap={schema:"sales-squad.github-capability-source/v1",observed_at:"2026-12-04T23:19:05Z",repositories:[{repo:"SalesSquad/Solver",id:1,default_branch:"main",archived:false,head:sha,tree_sha:sha,source_refs:[{path:"src/lib.rs",blob_sha:sha,bytes:100,declared_ids:["exact-geometry"]}]},{repo:"SalesSquad/Old",id:2,default_branch:"main",archived:true,head:other,tree_sha:other,source_refs:[]}]};
 const review={schema:"knowledge-os.repository-capability-review/v1",observedDate:"2026-12-05",rows:[{repo:"SalesSquad/Solver",repoId:1,disposition:"candidate_only",revision:other,observedDefault:sha,implementation:{path:"src/candidate.rs",blob:other},capabilityId:"draft",capability:"quantum-candidate",evidence:"not accepted"}]};
 return [reg,cap,review];
}
test("exact identity, archive controls and historical scope",()=>{const p=buildPortfolio(...fixture());const r=searchPortfolio(p,{repo:"salessquad/solver"},lexicalRank);assert.equal(r.hits[0].revision,sha);assert.equal(r.hits[0].sourceCount,1);assert.equal(r.hits[0].reviews.length,0);assert.equal(r.currentStateVerified,false);assert.equal(r.productionEligible,false);assert.equal(searchPortfolio(p,{repo:"SalesSquad/Old"},lexicalRank).hits.length,0);assert.equal(searchPortfolio(p,{repo:"SalesSquad/Old",includeArchived:true},lexicalRank).hits.length,1);});
test("BM25 finds declared capability but never turns it into authority",()=>{const p=buildPortfolio(...fixture());assert.equal(searchPortfolio(p,{query:"geometry"},lexicalRank).hits[0].repo,"SalesSquad/Solver");assert.equal(searchPortfolio(p,{query:"geometry",project:"archive"},lexicalRank).hits.length,0);assert.equal(searchPortfolio(p,{query:"quantum"},lexicalRank).hits.length,0);const h=searchPortfolio(p,{query:"quantum",includeCandidates:true},lexicalRank).hits[0];assert.equal(h.reviews[0].disposition,"candidate_only");assert.equal(h.reviews[0].revision,other);assert.equal(h.revision,sha);});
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
