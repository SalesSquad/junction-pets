import {bm25} from "../../src/memory/ranking.ts";
import {readFileSync,writeFileSync} from "node:fs";
const fit=JSON.parse(readFileSync("report.json")).fit;
const pairs=[
["order tracking","parcel location","parcel updates"],
["draft approval","review status","review alerts"],
["profile export","identity lookup","identity recovery"],
["device pairing","browser control","screen mirroring"],
["media download","image editing","media browser"],
["route sharing","street navigation","road disruption"],
["task grouping","calendar window","daily planner"],
["receipt import","invoice scanning","payment catalog"],
["contact sync","address lookup","account fields"],
["studio lighting","scene storage","layout recovery"],
["scope history","identity verification","scope policy"],
["table filtering","spreadsheet storage","file transfer"]
];
const rows=pairs.map(([feature,other1,other2])=>{
 const rank=opposite=>{
  const docs=[{id:"A",text:`The service ${opposite?"denies":"allows"} ${feature} for standard accounts.`},{id:"B",text:`The support documentation describes ${other1}.`},{id:"C",text:`Additional account options include ${other2}.`}];
  const s=[...bm25(feature,docs)].sort((a,b)=>b[1]-a[1]);const score=s[0][1],margin=(score-(s[1]?.[1]??0))/score;
  return {score,margin,admitted:score>=fit.s&&margin>=fit.m&&1>=fit.c};
 };return {feature,affirmation:rank(false),denial:rank(true)};
});
const out={paired:rows.length,scoreIdentical:rows.filter(r=>r.affirmation.score===r.denial.score).length,admittedAffirmation:rows.filter(r=>r.affirmation.admitted).length,falseAcceptDenial:rows.filter(r=>r.denial.admitted).length,rows};
writeFileSync("counterbalanced.json",JSON.stringify(out,null,2)+"\n");
console.log(JSON.stringify(out));
