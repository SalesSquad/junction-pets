import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {canonicalJson,sha256Hex} from "../src/lib/council.ts";
import {makeOwnedPublicCorpus,createOwnedPublicSearch} from "../src/research/ownedPublicCorpus.mjs";
import {projectPublicFieldDataset} from "../src/research/publicFieldProposals.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const source=async(url,title,excerpt)=>{
 const body={schema:"butler.public-source-excerpt/v1",scope:"public",url,title,excerpt,publishedDate:"2026-12-29"};
 return {...body,captureDigest:await sha256Hex(canonicalJson(body))};
};
const a="https://example.org/a",b="https://example.org/b",c="https://example.org/c";
async function fixture(){
 const sources=await Promise.all([source(a,"Ceramic A","ceramic catalog quantity 12 availability true label =fixture"),source(b,"Ceramic B","ceramic catalog quantity 15 availability false"),source(c,"Other","unrelated source")]);
 const corpus=await makeOwnedPublicCorpus(sources),service=await createOwnedPublicSearch(corpus);
 const query={scope:"public",query:"ceramic catalog",limit:3},research=await service.researchBrief(query);
 const select=(url,literal)=>{const row=research.brief.rows.find(x=>x.url===url);assert.ok(row);const start=row.exactProviderExcerpt.indexOf(literal);assert.ok(start>=0);return {url,excerptSha256:row.excerptSha256,start,end:start+literal.length};};
 const plan={columns:[{key:"quantity",type:"integer"},{key:"available",type:"boolean"},{key:"label",type:"text"}],rows:[
  {key:"=fictional-a",cells:[{column:"quantity",selections:[select(a,"12"),select(b,"15")]},{column:"available",selections:[select(a,"true")]},{column:"label",selections:[select(a,"=fixture")]}]},
  {key:"fictional-b",cells:[{column:"quantity",selections:[select(b,"15")]},{column:"label",selections:[]}]}
 ]};
 return {sources,corpus,service,research,select,args:{...query,expectedCorpusDigest:corpus.corpusDigest,expectedBriefDigest:research.brief.briefDigest,plan}};
}
const datasetOf=bundle=>JSON.parse(bundle.files.find(f=>f.name==="dataset.json").content);
test("owned multirow dataset preserves exact citations, unknowns, conflicts and formula-inert export",async()=>{
 const {sources,corpus,service,research,args}=await fixture(),bundle=await service.publicDataset(args),dataset=datasetOf(bundle);
 assert.equal(bundle.schema,"butler.public-field-dataset-bundle/v1");assert.equal(dataset.schema,"butler.public-field-dataset/v1");
 assert.equal(bundle.corpusDigest,corpus.corpusDigest);assert.equal(bundle.briefDigest,research.brief.briefDigest);
 assert.equal(bundle.searchCaptureDigest,research.searchCapture.captureDigest);assert.equal(bundle.fetchCaptureDigest,research.fetchCapture.captureDigest);
 assert.equal(bundle.datasetDigest,dataset.datasetDigest);
 assert.equal(dataset.entityMatchEstablished,false);assert.equal(dataset.rowIdentityEstablished,false);
 assert.deepEqual(dataset.counts,{captured:3,unknown:2,conflict:1});
 const first=dataset.rows.find(x=>x.key==="=fictional-a"),second=dataset.rows.find(x=>x.key==="fictional-b");
 assert.deepEqual(first.cells.find(x=>x.column==="quantity").choices.map(v=>v.value),[12,15]);
 assert.equal(first.cells.find(x=>x.column==="quantity").status,"conflict");
 assert.equal(second.cells.find(x=>x.column==="available").status,"unknown");
 assert.equal(second.cells.find(x=>x.column==="label").status,"unknown");
 for(const row of dataset.rows)for(const cell of row.cells)for(const choice of cell.choices)for(const p of choice.evidence){
  const original=sources.find(x=>x.captureDigest===p.captureDigest);assert.equal(original.url,p.url);
  assert.equal(original.excerpt.slice(p.start,p.end),p.exactProviderLiteral);
  assert.equal(hash(p.exactProviderLiteral),p.literalSha256);
  assert.equal(hash(original.excerpt.slice(p.sourceExcerptStart,p.sourceExcerptEnd)),p.sourceExcerptSha256);
 }
 for(const body of [dataset,bundle]){
  assert.equal(body.humanReviewRequired,true);assert.equal(body.authority,"discovery-only");
  for(const flag of ["publisherBytesAuthenticated","semanticSupportEstablished","entityMatchEstablished","rowIdentityEstablished","realWorldCompletenessEstablished","trainingEligible","publicationEligible","externalActionExecuted"])assert.equal(body[flag],false,flag);
  for(const count of ["networkCalls","providerCalls","modelCalls"])assert.equal(body[count],0,count);
 }
 for(const f of bundle.files){assert.equal(f.sha256,hash(f.content));assert.equal(f.byteLength,Buffer.byteLength(f.content));}
 const {datasetDigest,...datasetBody}=dataset,{bundleDigest,...bundleBody}=bundle;
 assert.equal(datasetDigest,hash(canonicalJson(datasetBody)));assert.equal(bundleDigest,hash(canonicalJson(bundleBody)));
 assert.deepEqual(bundle.files.map(f=>f.name),["dataset.json","evidence.csv"]);
 const csv=bundle.files[1].content;assert.ok(csv.includes("\"'=fictional-a\""));assert.ok(!csv.includes("\"=fictional-a\""));
 assert.ok(csv.includes("exactProviderLiteral"));assert.ok(csv.includes("conflict"));assert.ok(csv.includes("unknown"));
 assert.deepEqual(await service.publicDataset(args),bundle);
 const permuted=structuredClone(args);permuted.plan.rows.reverse();permuted.plan.columns.reverse();
 for(const row of permuted.plan.rows){row.cells.reverse();for(const cell of row.cells)cell.selections.reverse();}
 assert.deepEqual(await service.publicDataset(permuted),bundle);
});
test("owned dataset rejects stale corpus/brief, foreign/partial selections and malformed plans",async()=>{
 const {service,args,select}=await fixture(),saved=structuredClone(args);
 const reject=async edit=>{const x=structuredClone(args);edit(x);await assert.rejects(service.publicDataset(x));};
 await reject(x=>x.expectedCorpusDigest="0".repeat(64));await reject(x=>x.expectedBriefDigest="0".repeat(64));
 await reject(x=>x.query="unrelated");await reject(x=>x.scope="private");await reject(x=>x.limit=4);
 await reject(x=>x.sourcePath="other.json");await reject(x=>x.publicSources=[]);
 await reject(x=>x.plan.rows.push(x.plan.rows[0]));await reject(x=>x.plan.columns.push(x.plan.columns[0]));
 await reject(x=>x.plan.rows[0].cells.push(x.plan.rows[0].cells[0]));
 await reject(x=>x.plan.rows[0].cells[0].column="unknown_column");
 await reject(x=>x.plan.rows[0].cells[0].selections=[{...select(a,"12"),url:c}]);
 await reject(x=>x.plan.rows[0].cells[0].selections=[{...select(a,"12"),excerptSha256:"0".repeat(64)}]);
 await reject(x=>x.plan.rows[0].cells[0].selections=[select(a,"2")]);
 await reject(x=>x.plan.rows[0].key="x".repeat(121));
 await reject(x=>x.plan.rows[0].key="row\nother");
 await reject(x=>x.plan.rows=Array.from({length:13},(_,i)=>({key:"row"+i,cells:[]})));
 await reject(x=>x.plan.columns=Array.from({length:11},(_,i)=>({key:"col"+i,type:"text"})));
 await reject(x=>x.plan.rows[0].cells[0].selections=Array(9).fill(select(a,"12")));
 assert.deepEqual(args,saved);
 assert.equal(datasetOf(await service.publicDataset(args)).counts.conflict,1);
});
test("real owned stdio MCP offers dataset only with pinned corpus and rejects invalid requests",async()=>{
 const {corpus,args}=await fixture(),dir=mkdtempSync(join(tmpdir(),"owned-dataset-mcp-"));
 try{
  const path=join(dir,"corpus.json"),bytes=JSON.stringify(corpus);writeFileSync(path,bytes);
  const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
  const rpc=(id,method,params)=>({jsonrpc:"2.0",id,method,params}),call=(id,arguments_)=>rpc(id,"tools/call",{name:"butler_owned_public_dataset",arguments:arguments_});
  const base=[rpc(1,"initialize",{protocolVersion:"2025-03-26"}),{jsonrpc:"2.0",method:"notifications/initialized"},rpc(2,"tools/list",{})];
  const frames=[...base,call(3,args),call(4,{...args,expectedCorpusDigest:"0".repeat(64)}),call(5,{...args,scope:"private"}),call(6,{...args,query:"nonesuch"}),call(7,{...args,urls:[a]})];
  const run=(argv,steps)=>spawnSync(process.execPath,[script,...argv],{input:steps.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,env:{...process.env,EXA_API_KEY:"must-not-use",EXA_MCP_URL:"https://invalid.invalid"}});
  const response=run(["--owned-corpus",path,"--owned-corpus-sha256",hash(bytes)],frames);
  assert.equal(response.status,0,response.stderr);
  const rows=Object.fromEntries(response.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x]));
  const tool=rows[2].result.tools.find(x=>x.name==="butler_owned_public_dataset");
  assert.deepEqual(tool.annotations,{readOnlyHint:true,destructiveHint:false,openWorldHint:false});
  assert.equal(rows[3].result.isError,false);
  const b=JSON.parse(rows[3].result.content[0].text);assert.equal(datasetOf(b).rows.length,2);
  assert.equal(b.networkCalls,0);assert.equal(b.providerCalls,0);
  for(const id of [4,5,6,7])assert.equal(rows[id].result.isError,true);
  const normal=run([],base);assert.equal(normal.status,0,normal.stderr);
  assert.ok(!JSON.parse(normal.stdout.trim().split("\n").at(-1)).result.tools.some(x=>x.name==="butler_owned_public_dataset"));
  assert.notEqual(run(["--owned-corpus",path,"--owned-corpus-sha256","0".repeat(64)],base).status,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});


// 80 identical 20-token chunks identify one selected excerpt but 80 distinct
// original-offset witnesses. Large row/cell combinations must not expand the
// complete oversized bundle before refusing. No live sources are used.
async function repeatedWitnessFixture(){
 const phrase=["rust",...Array.from({length:19},(_,i)=>"word"+i)].join(" ");
 const body={schema:"butler.public-source-excerpt/v1",scope:"public",url:"https://example.org/repeated",
  title:"Repeated rust",excerpt:Array(80).fill(phrase).join(" "),publishedDate:null};
 const src={...body,captureDigest:await sha256Hex(canonicalJson(body))},corpus=await makeOwnedPublicCorpus([src]),
  service=await createOwnedPublicSearch(corpus),query={scope:"public",query:"rust",limit:1},
  research=await service.researchBrief(query);
 const row=research.brief.rows[0];assert.equal(row.pins.length,80);
 const sel={url:row.url,excerptSha256:row.excerptSha256,start:0,end:4};
 const columns=Array.from({length:10},(_,i)=>({key:"col"+i,type:"text"}));
 const plan=(nr,max,repeats=1)=>({columns,rows:Array.from({length:nr},(_,i)=>({key:"row"+i,cells:columns.map((c,j)=>({column:c.key,selections:i*10+j<max?Array(repeats).fill(sel):[]}))}))});
 const sourceBinding={corpusDigest:corpus.corpusDigest,briefDigest:research.brief.briefDigest,
  searchCaptureDigest:research.searchCapture.captureDigest,fetchCaptureDigest:research.fetchCapture.captureDigest};
 const captureInput={query:query.query,searchCaptures:[],fetchCaptures:[],publicSources:research.fetchCapture.publicSources,limit:query.limit};
 const args=p=>({...query,expectedCorpusDigest:corpus.corpusDigest,expectedBriefDigest:research.brief.briefDigest,plan:p});
 return {service,corpus,plan,args,sourceBinding,captureInput};
}
test("near-limit canonical dataset bundle remains exact; repeated selections do not consume additional witness budget",async()=>{
 const {service,plan,args}=await repeatedWitnessFixture();
 const near=await service.publicDataset(args(plan(2,19)));
 assert.equal(Buffer.byteLength(canonicalJson(near)),1995366);
 assert.equal(near.bundleDigest,"30040729c50ff8fb372428b1cf1f19c71802620327974950a5e403fb45c9c935");
 assert.equal(near.datasetDigest,"7acb43a6cd4d699fdb12c966aea1791837ca4ff0fc1edc0ef6be6bea312039f0");
 assert.deepEqual(await service.publicDataset(args(plan(2,19,8))),near);
 // This one exceeds the final escaped size despite its witness lower bound
 // fitting, so the existing complete-bundle check remains necessary.
 await assert.rejects(service.publicDataset(args(plan(2,20))),/exceeds export budget/);
});
test("bundle witness lower bound refuses the actual oversized expansion while standalone semantics stay unchanged",async()=>{
 const {service,plan,args,sourceBinding,captureInput}=await repeatedWitnessFixture(),p=plan(12,120);
 const input={captureInput,plan:p,sourceBinding};
 // The existing standalone dataset contract is not the transport envelope.
 const original=await projectPublicFieldDataset(input);
 let witnesses=0,witnessBytes=0;
 for(const row of original.rows)for(const cell of row.cells)for(const choice of cell.choices)for(const w of choice.evidence){
  witnesses++;witnessBytes+=Buffer.byteLength(canonicalJson(w),"utf8");
 }
 assert.equal(witnesses,9600);assert.equal(witnessBytes,4527360);
 // Every emitted witness appears in JSON AND evidence CSV, so this is a
 // necessary lower bound derived from the existing 2 MiB escaped bundle cap.
 await assert.rejects(projectPublicFieldDataset(input,{witnessByteLimit:1024*1024}),/exceeds export budget/);
 await assert.rejects(service.publicDataset(args(p)),/exceeds export budget/);
});

test("actual owned MCP oversize refusal leaves the same pinned receiver usable",async()=>{
 const {corpus,plan,args}=await repeatedWitnessFixture(),dir=mkdtempSync(join(tmpdir(),"owned-dataset-budget-mcp-"));
 try{
  const path=join(dir,"corpus.json"),bytes=JSON.stringify(corpus);writeFileSync(path,bytes);
  const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
  const rpc=(id,method,params)=>({jsonrpc:"2.0",id,method,params});
  const call=(id,a)=>rpc(id,"tools/call",{name:"butler_owned_public_dataset",arguments:a});
  const frames=[rpc(1,"initialize",{protocolVersion:"2025-03-26"}),{jsonrpc:"2.0",method:"notifications/initialized"},
   call(2,args(plan(12,120))),call(3,args(plan(1,1)))];
  const run=spawnSync(process.execPath,[script,"--owned-corpus",path,"--owned-corpus-sha256",hash(bytes)],{
   input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,
   maxBuffer:4*1024*1024,env:{...process.env,EXA_API_KEY:"must-not-use",EXA_MCP_URL:"https://invalid.invalid"}});
  assert.equal(run.status,0,run.stderr);
  const replies=Object.fromEntries(run.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x]));
  assert.equal(replies[2].result.isError,true);
  assert.equal(replies[3].result.isError,false);
  const b=JSON.parse(replies[3].result.content[0].text);
  assert.equal(b.networkCalls,0);assert.equal(b.providerCalls,0);
  assert.deepEqual(datasetOf(b).counts,{captured:1,unknown:9,conflict:0});
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("required evidence distinguishes a missing literal, missing source and conflict",async()=>{
 const {service,args,sources}=await fixture(),other="https://example.net/not-selected";
 const requiredEvidence=[
  {row:"=fictional-a",column:"quantity",urls:[a]},
  {row:"fictional-b",column:"quantity",urls:[other,b]},
  {row:"fictional-b",column:"available",urls:[b]}
 ];
 const output=await service.publicDataset({...args,requiredEvidence}),data=datasetOf(output),receipt=data.requiredEvidenceReceipt;
 assert.equal(output.requiredEvidenceStatus,"conflicted");
 assert.deepEqual(receipt.counts,{met:1,conflict:1,source_not_selected:1,witness_missing:1});
 assert.equal(receipt.cells.find(x=>x.row==="=fictional-a").sources[0].status,"conflict");
 const supported=receipt.cells.find(x=>x.row==="fictional-b"&&x.column==="quantity").sources.find(x=>x.url===b);
 assert.deepEqual(supported.captureDigests,[sources[1].captureDigest]);
 assert.equal(receipt.semanticSupportEstablished,false);
 assert.equal(receipt.sourceIndependenceEstablished,false);
 assert.equal(output.publicationEligible,false);
 const reordered=structuredClone(requiredEvidence).reverse();
 reordered.find(x=>x.urls.length===2).urls.reverse();
 assert.deepEqual(await service.publicDataset({...args,requiredEvidence:reordered}),output);
 const {datasetDigest,...body}=data;
 assert.equal(datasetDigest,hash(canonicalJson(body)));
 assert.deepEqual(output.files.find(x=>x.name==="evidence.csv"),(await service.publicDataset(args)).files.find(x=>x.name==="evidence.csv"));
});

test("incomplete requirement cannot be satisfied by evidence from a different URL",async()=>{
 const {service,args}=await fixture();
 const present={row:"fictional-b",column:"quantity",urls:[b]};
 const missing={row:"=fictional-a",column:"label",urls:[b]};
 assert.equal((await service.publicDataset({...args,requiredEvidence:[present]})).requiredEvidenceStatus,"requirements_met");
 assert.equal((await service.publicDataset({...args,requiredEvidence:[present,missing]})).requiredEvidenceStatus,"incomplete");
 assert.equal((await service.publicDataset(args)).requiredEvidenceStatus,undefined);
 for(const requiredEvidence of [[],[present,present],[{...present,row:"new row"}],[{...present,column:"not mapped"}],
       [{...present,urls:[b,b]}],[{...present,urls:["file:///tmp/foo"]}],[{...present,urls:["https://127.0.0.1/x"]}]])
  await assert.rejects(service.publicDataset({...args,requiredEvidence}),/invalid/);
});

test("existing owned dataset MCP exposes opt-in coverage without remote or write access",async()=>{
 const {corpus,args}=await fixture(),dir=mkdtempSync(join(tmpdir(),"owned-dataset-evidence-"));
 try{
  const path=join(dir,"corpus.json"),bytes=JSON.stringify(corpus);writeFileSync(path,bytes);
  const script=fileURLToPath(new URL("../scripts/butler-mcp.mjs",import.meta.url));
  const call=(id,requiredEvidence)=>({jsonrpc:"2.0",id,method:"tools/call",params:{
   name:"butler_owned_public_dataset",arguments:{...args,requiredEvidence}}});
  const frames=[{jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:"2025-03-26"}},
   {jsonrpc:"2.0",method:"notifications/initialized"},{jsonrpc:"2.0",id:2,method:"tools/list",params:{}},
   call(3,[{row:"fictional-b",column:"quantity",urls:[b]}]),call(4,[{row:"fictional-b",column:"available",urls:[b]}])];
  const r=spawnSync(process.execPath,[script,"--owned-corpus",path,"--owned-corpus-sha256",hash(bytes)],{
   input:frames.map(x=>JSON.stringify(x)).join("\n")+"\n",encoding:"utf8",timeout:10000,
   env:{...process.env,EXA_API_KEY:"must-not-use",EXA_MCP_URL:"https://invalid.invalid"}});
  assert.equal(r.status,0,r.stderr);
  const repl=Object.fromEntries(r.stdout.trim().split("\n").map(x=>JSON.parse(x)).map(x=>[x.id,x]));
  const tool=repl[2].result.tools.find(x=>x.name==="butler_owned_public_dataset");
  assert.ok(tool.annotations.readOnlyHint);
  assert.notEqual(tool.inputSchema.properties.requiredEvidence,undefined);
  for(const [id,expected] of [[3,"requirements_met"],[4,"incomplete"]]){
   assert.equal(repl[id].result.isError,false);
   const payload=JSON.parse(repl[id].result.content[0].text);
   assert.equal(payload.requiredEvidenceStatus,expected);
   assert.equal(payload.networkCalls,0);assert.equal(payload.externalActionExecuted,false);
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});
