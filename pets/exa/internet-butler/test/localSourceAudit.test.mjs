import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {auditLocalSources,replayLocalSourceAudit} from "../src/research/localSourceAudit.mjs";
const root=fileURLToPath(new URL("../../../../",import.meta.url));
const current="cd3f68492c5fc59cf8403a1f3e879779959766df",past="a566364dc5078e8d6e54e4858dbbffe34d2e037d";
const sha=b=>createHash("sha256").update(b).digest("hex");
const pins=[
 ["overview",current,"README.md","9dc62cfeaf4f3dcc6b546446cafe7e1e321264ab","ef78f5696969f519c9b358d4500055b22a88f94399731863319f0f86ec3fb58b"],
 ["companions",current,"docs/COMPANIONS.md","b99f5c737edadad89bf8c7eadfe86c04ae64f72a","6770698e478e1ca25f0caf88a6f2b5e28b2ed1cebd23f884903b12040120ba82"],
 ["event",current,"docs/EVENT_GUIDE.md","7c70ba819f18be54feb48a4a88ffc93970efdff5","5bc2af5070f44cbb06a12c247a7043db3655e4f8feaf147389e2f028ac80b547"],
 ["integration",current,"docs/CHIBI_INTEGRATION.md","c50eee67e953ad38ae12a111bbc2fd57ec4d35b8","adb77fd9846b18ae47e0ff5c61a7f74460b8c93b9255f76e32aafcbfc5f0136b"],
 ["exa-current",current,"pets/exa/pet.json","ac0d9ead4796656d78fdb3fc22b2327c710006f5","2c066fd33def4d42f492dd6e6032b90c04bb8ef90c43c96ae8850d74f40fc001"],
 ["exa-historical",past,"pets/exa/pet.json","1788c3c0a8c8efb180132a70bc6db0a2eb69aeff","ba1449eaa6c623ac19883483478a150f16432fae6657c4387474ae8fb8e530fd"]
];
function fixture(){
 const sources=pins.map(([id,revision,path,blobSha,expected])=>{
  const bytes=execFileSync("git",["-C",root,"show",revision+":"+path]);
  assert.equal(sha(bytes),expected);assert.equal(execFileSync("git",["-C",root,"rev-parse",revision+":"+path],{encoding:"utf8"}).trim(),blobSha);
  return {id,repository:"SalesSquad/junction-pets",revision,path,blobSha,sha256:expected,text:new TextDecoder("utf-8",{fatal:true}).decode(bytes)};
 });
 function select(sourceId,context,literal){
  const b=Buffer.from(sources.find(s=>s.id===sourceId).text),c=Buffer.from(context),l=Buffer.from(literal);
  const contextStart=b.indexOf(c),start=contextStart+c.indexOf(l);
  assert.ok(contextStart>=0&&c.indexOf(l)>=0);assert.equal(b.indexOf(c,contextStart+1),-1);
  return {sourceId,start,end:start+l.length,sha256:sha(l),contextStart,contextEnd:contextStart+c.length,contextSha256:sha(c)};
 }
 const fields=[
  {id:"companion-count",question:"How many independently authored companions are documented?",language:"en",query:"company companions",type:"integer",selections:[
   select("overview","34 independently authored, versioned company companions","34"),select("companions","# 34 yrityskohtaista kumppania","34")]},
  {id:"trial-max",question:"Mikä on lähteissä dokumentoitu kokeilun enimmäiskesto päivinä?",language:"fi",query:"kokeilun kesto",type:"integer",selections:[
   select("event","jonka kesto on 1–90 päivää","90"),select("integration","1–90 päivän kokeilutarjousta","90")]},
  {id:"behavior-cases",question:"Montako käyttäytymistapausta oppaassa on dokumentoitu?",language:"fi",query:"käyttäytymistapausta",type:"integer",selections:[
   select("event","204 kirjoitettua käyttäytymistapausta","204")]},
  {id:"exa-version",question:"Which package version is recorded when revision is unspecified?",language:"en",query:"Exa version",type:"text",selections:[
   select("exa-current",'"version": "0.1.2"',"0.1.2"),select("exa-historical",'"version": "0.1.3"',"0.1.3")]},
  {id:"live-count",question:"Montako todellista live-adoptiota lähteet varmentavat?",language:"fi",query:"tiedosto",type:"integer",selections:[]}
 ];
 return {sources,fields,challenger:"fi-nominal-research"};
}
function cli(value){
 const path=fileURLToPath(new URL("../scripts/local-source-audit.mjs",import.meta.url));
 const out=spawnSync(process.execPath,["--experimental-strip-types",path],{input:JSON.stringify(value),encoding:"utf8",maxBuffer:16*1024*1024,env:{PATH:process.env.PATH??""}});
 return {status:out.status,body:out.stdout?JSON.parse(out.stdout):null,stderr:out.stderr};
}
test("actual pinned English and Finnish owner docs to Evidence Kit literal answer, conflict, unknown and offline replay CLI",async()=>{
 const input=fixture(),audit=await auditLocalSources(input);
 assert.deepEqual(audit.coverage,{captured:3,unknown:1,conflict:1});
 // Independent owner source literals: assertions not derived from ranker/projector.
 assert.deepEqual(audit.rows.map(r=>[r.id,r.status,r.choices.map(x=>x.value)]),[
  ["companion-count","captured",[34]],["trial-max","captured",[90]],["behavior-cases","captured",[204]],
  ["exa-version","conflict",["0.1.2","0.1.3"]],["live-count","unknown",[]]]);
 assert.equal(audit.rows[0].choices[0].refs.length,2);assert.equal(audit.rows[1].choices[0].refs.length,2);
 assert.deepEqual(audit.rows[4].discovery.baselineRankedSourceIds,[]);
 assert.ok(audit.rows[4].discovery.challenger.rankedSourceIds.includes("companions"));
 assert.equal(audit.rows[4].status,"unknown");
 assert.equal(audit.rows[0].discovery.challenger,null);assert.equal(audit.humanReviewRequired,true);
 assert.equal(audit.sourceCurrentStateVerified,false);assert.equal(audit.semanticSupportEstablished,false);
 for(const row of audit.rows){
  const packet=row.packet;
  assert.equal(packet.payload.claim.status,row.status==="captured"?"supported":"abstained");
  assert.equal(packet.payload.review.current,null);assert.equal(packet.payload.review.events.length,0);
  assert.equal(packet.integrity.signed,false);
  for(const c of row.choices)for(const ref of c.refs){
   const entity=packet.payload.dataset.entities.find(x=>x.id===ref.id);
   const source=input.sources.find(s=>s.id===entity.locator.sourceId),b=Buffer.from(source.text),l=entity.locator;
   assert.equal(sha(b.subarray(l.start,l.end)),l.sha256);assert.equal(sha(b.subarray(l.contextStart,l.contextEnd)),l.contextSha256);
   assert.equal(entity.data.literal,b.subarray(l.start,l.end).toString("utf8"));assert.equal(String(c.value),entity.data.literal);
   assert.equal(l.blobSha,source.blobSha);
  }
 }
 const actual=cli({mode:"audit",input});assert.equal(actual.status,0,actual.stderr);assert.deepEqual(actual.body,audit);
 const repeated=cli({mode:"audit",input});assert.deepEqual(repeated.body,audit);
 const replay=cli({mode:"replay",input,audit});assert.equal(replay.status,0,replay.stderr);assert.deepEqual(replay.body,await replayLocalSourceAudit(input,audit));
 console.log("owner-source audit receipt",audit.auditDigest,replay.body.replayDigest);
 assert.equal(replay.body.results.length,5);assert.ok(replay.body.results.every(x=>x.status==="replayed"&&!x.humanReviewPerformed));
 const noChallenger=await auditLocalSources({...input,challenger:"none"});
 assert.deepEqual(noChallenger.rows.map(x=>[x.status,x.choices.map(c=>c.value)]),audit.rows.map(x=>[x.status,x.choices.map(c=>c.value)]));
});
test("tampered source, stale pin, mismatched selection, malformed UTF8 context, duplicate and replay mutations refuse",async()=>{
 const original=fixture();
 for(const mutate of [
  x=>x.sources[0].text+="x",x=>x.sources[0].blobSha="0".repeat(40),
  x=>x.fields[0].selections[0].sha256="0".repeat(64),
  x=>x.fields[0].selections.push(x.fields[0].selections[0]),
  x=>{const s=x.fields[1].selections[0],b=Buffer.from(x.sources.find(y=>y.id===s.sourceId).text);const a=b.indexOf(Buffer.from("ä"),s.contextEnd);assert.ok(a>=0);s.contextEnd=a+1;s.contextSha256=sha(b.subarray(s.contextStart,s.contextEnd));},
  x=>x.fields[0].selections[0].contextEnd=x.fields[0].selections[0].start,
  x=>x.sources[0].path="../unexpected",
  x=>x.sources.push({...x.sources[0],id:"same-source-other-id"}),
 ]){
  const x=structuredClone(original);mutate(x);await assert.rejects(auditLocalSources(x));
 }
 const audit=await auditLocalSources(original),tampered=structuredClone(audit);tampered.rows[0].packet.payload.claim.value="35";
 await assert.rejects(replayLocalSourceAudit(original,tampered));
 const failed=cli({mode:"replay",input:original,audit:tampered});assert.equal(failed.status,2);assert.equal(failed.body,null);
});
