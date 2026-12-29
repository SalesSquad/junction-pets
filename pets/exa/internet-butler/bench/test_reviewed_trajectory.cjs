'use strict';
function run(verify,capture){
  let assertions=0;
  function check(ok){if(!ok)throw Error('assert failed');assertions++;}
  const result=verify(capture);
  check(result.compact.files.map(f=>f.replacements).join(',')==='3,4,0');
  check(result.compact.landedTree==='7e7fef8a41fb250513a2f3e60d69bda983a38674');
  check(!result.trainingAdmitted&&!result.independentGold&&!result.productionEligible);
  check(result.observedContextBytes.compact===1246);
  check(result.observedContextBytes.expandedBeforeAndAcceptedFiles===51477);
  const [before,repaired,candidate,landed]=Object.values(result.compact.refs);
  const path=result.compact.files[0].path, dependency=result.compact.files[2].path;
  const changes=[
    c=>c.repo='another/project',
    c=>c.review.id++,
    c=>c.review.author_association='NONE',
    c=>c.review.updated_at='2026-12-05T09:18:00Z',
    c=>c.review.body=c.review.body.replace('7/7 both','6/7 both'),
    c=>delete c.refs[before],
    c=>c.refs[before].files[path].sha='a'.repeat(40),
    c=>c.refs[before].files[path].content+=' ',
    c=>c.refs[repaired].files[path].content+=' ',
    c=>c.refs[candidate].files[dependency].content+=' ',
    c=>c.refs[landed].files[path].content+=' ',
    c=>c.refs[landed].tree='a'.repeat(40),
    c=>c.refs[landed].parents.reverse(),
    // Coherent substitutions preserve the repair relation but falsify every blob.
    c=>{for(const r of Object.values(c.refs))r.files[path].content+=' ';},
    c=>{for(const r of Object.values(c.refs))r.files[dependency].content+=' ';},
    c=>{for(const r of Object.values(c.refs))r.files[dependency].content+='\ud800';},
  ];
  for(const corrupt of changes){
    const bad=JSON.parse(JSON.stringify(capture));
    corrupt(bad);
    let rejected=false;
    try{verify(bad)}catch{rejected=true;}
    check(rejected);
  }
  return {assertions,refusals:changes.length};
}
module.exports={run};
if(typeof require!=='undefined'&&require.main===module){
  const fs=require('node:fs');
  if(process.argv.length!==3)throw Error('usage: node test_reviewed_trajectory.cjs PRIVATE_CAPTURE.json');
  console.log(JSON.stringify(run(require('./verify-reviewed-trajectory.cjs').verify,
                                JSON.parse(fs.readFileSync(process.argv[2],'utf8')))));
}
