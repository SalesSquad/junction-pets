// Reproduce the frozen Core comparison in an authorized owner checkout, with Node >=22.
// No source acquisition, model download, training, calibration or runtime activation.
import { readFileSync, openSync, fstatSync, closeSync, constants } from "node:fs";
import { createHash } from "node:crypto";
import { validateEvidenceDatasets } from "./validate_evidence_datasets.mjs";
import { compileCases, summarize } from "./evidence_shift_shadow_core.mjs";
import { ARMS, compare, predict, selectDev } from "./core_candidate.mjs";
import { readWeights, scores } from "./core_reference_scores.mjs";
const BLOB={
 "core_candidate.mjs":"8d1b01da9b9e57a4ce9065237a1242c3eb805080",
 "core_reference_scores.mjs":"a4af50f0081a6bbe24b9af89a9e85aa8f404fcec",
 "evidence_shift_shadow_core.mjs":"058af1374c2598e81f5309a832b1ce52dd93eeb9",
 "validate_evidence_datasets.mjs":"75d91f3d007a8638b119c6d4e82dfe7307cd9d93",
 "datasets/evidence-shift-v1.json":"8b860c7e80e4ae026e8c8bc9cc43aa9b27a6eee5",
 "models/typed-encoder-v2.json":"7d13e16cf1dd313b55c5f7cb07ad693cb3c316b4",
 "models/contractnli-scratch.json":"d8f435bd72fc5c0101a0c87dc4ab31c38254cc92",
 "models/contractnli-transfer.json":"22dba0cfa60739a347e5c7c3d9e68b02e20c2454",
 "receipts/core-dev-lock-20261216.json":"28693bda26e3046fba18012b4c23e16ea09112ed",
 "receipts/core-challenger-lock-20261216.json":"72dd0f6b22e88b33fd572134cf37dee8eb6f4da7",
 "datasets/core-fresh-synthetic-20261216.json":"0fd54a5b508891e4b558007eee270b669bef4715"
};
const SHA={
 "datasets/evidence-shift-v1.json":"6917d075dcc38bc67a489a9e5b31f3d80d3115342251a19de0e510d8b4aca373",
 "models/typed-encoder-v2.json":"2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f",
 "models/contractnli-scratch.json":"f4e8d139bffe4ed9a19ed4079328388c5131d6f21c25eeb73d8bac82c5c77591",
 "models/contractnli-transfer.json":"a34f1fd47b0032af3e09902e7a2cf7d91f3dcc26ee2074bd59aad7a5b2285dba"
};
const load=(path)=>{
 if(!Object.hasOwn(BLOB,path))throw Error("unregistered artifact");
 const fd=openSync(new URL("./"+path,import.meta.url),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const a=fstatSync(fd,{bigint:true});
  if(!a.isFile()||a.size<1n||a.size>4194304n)throw Error("artifact bounds");
  const bytes=readFileSync(fd),z=fstatSync(fd,{bigint:true});
  if(BigInt(bytes.length)!==a.size||a.size!==z.size||a.mtimeNs!==z.mtimeNs||a.ctimeNs!==z.ctimeNs)throw Error("artifact changed");
  const blob=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  if(blob!==BLOB[path]||(SHA[path]&&createHash("sha256").update(bytes).digest("hex")!==SHA[path]))throw Error("artifact pin mismatch: "+path);
  return bytes;
 }finally{closeSync(fd);}
};
const parse=path=>JSON.parse(load(path).toString("utf8"));
const paths={nano:"models/typed-encoder-v2.json",scratch:"models/contractnli-scratch.json",transfer:"models/contractnli-transfer.json"};
const options={supported:"The observed values consistently establish the asserted exact value.",refuted:"The observed values consistently establish a different exact value.",conflict:"The observed values contain both the asserted value and a different value."};
function evaluate(cases,models,arms){
 const rows=cases.map(c=>({id:c.id,...Object.fromEntries(Object.entries(models).map(([k,p])=>[k,scores(c.source,c.question,p)]))}));
 const reports=compare(cases,rows,summarize,arms);
 return {reports,rows};
}
function paired(cases,rows,challenger){
 const out={corrected:0,regressed:0,bothCorrect:0,bothWrong:0};
 for(let i=0;i<cases.length;i++){const a=predict("nano",rows[i]).label===cases[i].gold,b=predict(challenger,rows[i]).label===cases[i].gold;out[a?(b?"bothCorrect":"regressed"):(b?"corrected":"bothWrong")]++;}
 return out;
}
const phase=process.argv[2];
if(process.argv.length!==3||!["dev","test"].includes(phase))throw Error("usage: node bench/core_transfer_eval.mjs dev|test");
for(const path of ["core_candidate.mjs","core_reference_scores.mjs","evidence_shift_shadow_core.mjs","validate_evidence_datasets.mjs"])load(path);
const bytes=load("datasets/evidence-shift-v1.json");
const validated=validateEvidenceDatasets([{schema:"butler.evidence-shift/v1",bytes,expectedSha256:SHA["datasets/evidence-shift-v1.json"]}]);
if(validated.structuralValidation!=="passed"||validated.trainingAdmitted!==false||validated.productionEligible!==false)throw Error("dataset validation");
const data=JSON.parse(bytes.toString("utf8"));
const report={schema:"butler.core-transfer-replay/v1",phase,execution:"independent FP32 reference, not native numerical parity",independentGoldCount:0,trainingAdmitted:false,productionEligible:false,activation:false};
if(phase==="dev"){
 const models=Object.fromEntries(Object.entries(paths).map(([k,p])=>[k,readWeights(parse(p))]));
 const {reports}=evaluate(compileCases(data,"dev"),models,ARMS);
 Object.assign(report,{reports,selection:selectDev(reports),testEvaluated:false});
}else{
 const dev=parse("receipts/core-dev-lock-20261216.json"),lock=parse("receipts/core-challenger-lock-20261216.json");
 if(dev.testEvaluated!==false||lock.chosenWithoutTest!==true||lock.devReceiptBlob!==BLOB["receipts/core-dev-lock-20261216.json"]||lock.incumbent!=="nano"||lock.challenger!=="scratch"||lock.productionEligible!==false||lock.threshold!==1.01)throw Error("lock contract");
 const models={nano:readWeights(parse(paths.nano)),scratch:readWeights(parse(paths.scratch))};
 const historic=compileCases(data,"test"),fixture=parse("datasets/core-fresh-synthetic-20261216.json");
 if(fixture.schema!=="butler.core-fresh-synthetic/v1"||fixture.lockCommit!=="f78e5b949ca4644445884e5deba34104158e6285"||fixture.productionEligible!==false||fixture.trainingAdmitted!==false||fixture.families.length!==12||new Set(fixture.families.map(f=>f.family)).size!==12)throw Error("fixture contract");
 const fresh=fixture.families.flatMap(f=>[["supported",f.yes],["refuted",f.no],["unknown",f.unknown],["conflict",f.yes+" "+f.no]].map(([gold,source])=>({id:f.family+":"+gold,family:"synthetic:"+f.family,pair:f.family,variant:gold,gold,source,question:{name:"verdict",kind:"choice",instructions:"Does the supplied evidence establish the following assertion: "+f.claim+" Use only the supplied evidence. Missing evidence is insufficient. Conflicting evidence must not be resolved by guessing.",options}})));
 const summarizeSet=(cases,label)=>{const {reports,rows}=evaluate(cases,models,["nano","scratch"]);return {label,reports,changes:paired(cases,rows,lock.challenger)};};
 Object.assign(report,{historical:summarizeSet(historic,"previously exposed test, family disjoint from development, not independent gold"),freshSynthetic:summarizeSet(fresh,"new controlled synthetic examples, not independent human gold"),selection:lock});
}
process.stdout.write(JSON.stringify(report,null,2)+"\n");
