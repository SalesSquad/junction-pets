'use strict';
// Source-bound read-only development fixture. Inputs are captured from the
// existing authorized GitHub connector, not fetched or authenticated here.
const crypto=require('node:crypto');
const REPO='SalesSquad/sites-sync-bridge';
const REFS=Object.freeze({
  before:'97b8172b4202bc4c490562564591c8a6345bc020',
  repaired:'d136f513a2b9e38dfafe5ed31c4eb38fde495c02',
  candidate:'d9d4924460bc4d2a1536745aba363b449225c15c',
  landed:'17d0a9e030822dbf6666605273e34a9a4bc8c149'
});
const FILES=Object.freeze([
 ['fleet/catalog_reconciliation.py','f681b6e1752961c6384b9bf882e8dccbdf2e6b16','d6432df12d8c3f02b9a6df35343d506c94d8bb03',3],
 ['fleet/test_catalog_reconciliation.py','9f26dba0d06dd10969648f7b639d4f47c057c8fc','1ff26c2357b38678e88de0403b2739a5792f5130',4],
 ['fleet/fleet_audit.py','340a615adfa47120b383ffd50d9105beb790a22c','340a615adfa47120b383ffd50d9105beb790a22c',0]
].map(Object.freeze));
const TREE='7e7fef8a41fb250513a2f3e60d69bda983a38674';
const BASE='15add1d9336d56f66756c0935e5b90c8d41c9f53';
function check(ok,error){if(!ok)throw Error(error);}
function bytes(text){
  let size=0;
  for(const c of text){const n=c.codePointAt(0);size+=n<128?1:n<2048?2:n<65536?3:4;}
  return size;
}
function verifyBlob(obj){
  check(typeof obj?.content==='string','missing blob bytes');
  const raw=Buffer.from(obj.content,'utf8');
  check(raw.toString('utf8')===obj.content,'invalid UTF-8 source text');
  const git=crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
  check(git===obj.sha,'local Git blob hash mismatch');
}
function verify(capture){
  check(capture?.repo===REPO,'source owner mismatch');
  const review=capture.review;
  check(review?.id===7435531160&&review.author_association==='OWNER'&&
        review.updated_at==='2026-12-05T09:17:08Z'&&typeof review.body==='string'&&
        bytes(review.body)<=20000,'review identity mismatch');
  for(const phrase of [REFS.before,...FILES.flatMap(a=>[a[1],a[2]]),
                        'both fail Python compilation','7/7 both','py_compile','Python 3.13.5'])
    check(review.body.includes(phrase),'review receipt mismatch');
  const stages=Object.fromEntries(Object.entries(REFS).map(([k,v])=>[k,capture.refs?.[v]]));
  check(Object.values(stages).every(Boolean),'missing stage');
  check(stages.candidate.tree===TREE&&stages.landed.tree===TREE&&
        stages.landed.parents?.length===2&&stages.landed.parents[0]===BASE&&
        stages.landed.parents[1]===REFS.candidate,'merge tree/parent mismatch');
  const files=[];
  for(const [path,originalPin,repairPin,count] of FILES){
    const read=Object.fromEntries(Object.entries(stages).map(([name,stage])=>[name,stage.files?.[path]]));
    for(const [name,obj] of Object.entries(read)){
      check(obj?.sha===(name==='before'?originalPin:repairPin)&&
            typeof obj.content==='string'&&bytes(obj.content)<=100000,'blob pin or bytes mismatch: '+path);
      verifyBlob(obj);
    }
    const original=read.before.content,fixed=read.repaired.content;
    const positions=Array.from(original.matchAll(/\\n {8}/g),m=>m.index);
    check(positions.length===count&&original.replace(/\\n {8}/g,'\n        ')===fixed,
          'not exact reviewed correction: '+path);
    check(read.candidate.content===fixed&&read.landed.content===fixed,'accepted bytes mismatch: '+path);
    files.push({path,beforeBlob:originalPin,acceptedBlob:repairPin,
                replacements:count,offsetEncoding:'UTF-16',offsets:positions,
                beforeBytes:bytes(original),acceptedBytes:bytes(fixed)});
  }
  const compact={repo:REPO,refs:REFS,reviewComment:review.id,files,
                 landedTree:TREE,landedParents:[BASE,REFS.candidate]};
  return {schema:'butler.reviewed-repair-trajectory-source-proof/v1',
          compact,sourceProof:'exact reviewed textual repair and accepted blob/tree continuity',
          observedReview:{compilerBefore:'failed',compilerAfter:'passed',normalTests:'7/7',
                          optimizedTests:'7/7',runtime:'Python 3.13.5',
                          qualification:'owner-associated historical review report; not rerun here'},
          observedContextBytes:{compact:bytes(JSON.stringify(compact)),
            expandedBeforeAndAcceptedFiles:files.reduce((s,f)=>s+f.beforeBytes+f.acceptedBytes,0),
            reviewBody:bytes(review.body)},
          contextLimit:'Byte counts are actual serialized/source bytes; no matched token, latency, cost, or retrieval-quality result. Compact pointers cannot independently replace full source.',
          trainingAdmitted:false,independentGold:false,productionEligible:false,
          trajectoryLabel:'development example; independently adjudicated holdout not established',
          noLiveSyncClaim:true};
}
module.exports={verify};
if(typeof require!=='undefined'&&require.main===module){
  const fs=require('node:fs');
  check(process.argv.length===3,'usage: node verify-reviewed-trajectory.cjs PRIVATE_CAPTURE.json');
  const path=process.argv[2];
  check(fs.statSync(path).size<=1048576,'capture budget');
  const input=JSON.parse(fs.readFileSync(path,'utf8'));
  for(const stage of Object.values(input.refs??{}))for(const obj of Object.values(stage.files??{})){
    verifyBlob(obj);
  }
  process.stdout.write(JSON.stringify(verify(input),null,2)+'\n');
}
