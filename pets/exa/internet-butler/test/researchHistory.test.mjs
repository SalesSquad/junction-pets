import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createResearchTasks } from "../relay/research-tasks.mjs";
import { createPublicResearch } from "../relay/public-research.mjs";
import { projectResearchHistory } from "../src/memory/researchHistory.mjs";
import { createDataset } from "../../../../services/evidence-kit/src/dataset.mjs";
const token="synthetic-history-test-token-000000000000";
const req={socket:{remoteAddress:"127.0.0.1",localPort:8787},headers:{authorization:"Bearer "+token}};
async function fixture(t, suppliedTexts){
 const dir=mkdtempSync(join(realpathSync(tmpdir()),"butler-history-projection-"));
 let current="Museum opens at 10 AM every weekday.",calls=0,now=Date.parse("2026-12-03T08:00:00Z");
 const fetchRelay=async(path,init)=>{
  calls++;const b=JSON.parse(init.body);
  if(path==="/api/exa/search")return Response.json({results:[{id:"museum",url:"https://museum.example.org/hours",title:"Museum hours",highlights:[current]}]});
  assert.equal(path,"/api/typesafe/judge");
  const answers={};
  for(const [k,q] of Object.entries(b.questions)){
   if(q.type==="noul")answers[k]={type:"noul",noul:k.endsWith("injection")?.02:.95};
   else if(q.type==="choice"){
    const selected=k==="handler"?"general_errand":"supports", keys=Object.keys(q.criteria);
    answers[k]={type:"choice",choice:selected,confidence:.96,probabilities:Object.fromEntries(keys.map(x=>[x,x===selected?.96:.04/(keys.length-1)]))};
   }else answers[k]={type:"score",score:1,confidence:.9,probabilities:{}};
  }
  return Response.json({answers});
 };
 const research=createPublicResearch({token,health:{exa:true,typesafe:true,writer:false},fetchRelay});
 const task=createResearchTasks({research,path:join(dir,"tasks.sqlite"),clock:()=>now});
 t.after(()=>{task.close();rmSync(dir,{recursive:true,force:true});});
 const run=async b=>{const r=await task.run(req,b);assert.ok([200,201].includes(r.status),JSON.stringify(r));return r.body;};
 const texts=suppliedTexts??[current,current,"Museum opens at 11 AM every weekday.",current];
 let j=await run({op:"create",requestKey:"synthetic-history-001",input:{dataScope:"public",question:"Find the public opening hours for a museum"},maxRuns:texts.length,intervalMinutes:60,ttlMinutes:Math.max(360,texts.length*60+60)});
 const bound=(op,extra={})=>({op,id:j.id,expectedRevision:j.rev,...extra});
 for(const text of texts){
  current=text;j=await run(bound("advance"));now+=60*60000;
 }
 const before=calls, history=await run(bound("history"));
 const snapshots=await Promise.all(history.snapshots.map(s=>run(bound("snapshot",{snapshotDigest:s.snapshotDigest}))));
 const diffs=await Promise.all(history.snapshots.slice(1).map((s,i)=>run(bound("diff",{fromDigest:history.snapshots[i].snapshotDigest,toDigest:s.snapshotDigest}))));
 assert.equal(calls,before);
 return {history,snapshots,diffs,calls:()=>calls,before};
}
test("actual owner history/diff output projects deterministic captured-citation trajectories",async t=>{
 const f=await fixture(t),p=await projectResearchHistory(f.history,f.snapshots);
 assert.equal(f.calls(),f.before);
 assert.equal(p.retainedSnapshotCount,4);
 assert.deepEqual(p.points.map(x=>[x.added,x.removed,x.unchanged]),[[null,null,null],...f.diffs.map(d=>[d.added.length,d.removed.length,d.unchanged])]);
 assert.deepEqual(p.citations.map(x=>x.sequences).sort((a,b)=>a.length-b.length),[[3],[1,2,4]]);
 assert.deepEqual(p,await projectResearchHistory(f.history,[...f.snapshots].reverse()));
 assert.equal(p.trainingEligible,false);assert.equal(p.sourceAuthentication,false);
 assert.equal(p.fullAttemptHistoryVerified,false);
 assert.ok(!JSON.stringify(p).includes("Museum"));
 assert.ok(!JSON.stringify(p).includes("museum.example.org"));
 const cli=spawnSync(process.execPath,["--experimental-strip-types",fileURLToPath(new URL("../scripts/research-history.mjs",import.meta.url))],{input:JSON.stringify({history:f.history,snapshots:f.snapshots}),encoding:"utf8"});
 assert.equal(cli.status,0,cli.stderr);
 assert.deepEqual(JSON.parse(cli.stdout),p);
});
test("missing, foreign, duplicated, replaced, or tampered owner captures refuse",async t=>{
 const {history,snapshots}=await fixture(t);
 await assert.rejects(projectResearchHistory(history,snapshots.slice(0,-1)));
 await assert.rejects(projectResearchHistory(history,[snapshots[0],...snapshots.slice(0,-1)]));
 for(const mutate of [
  s=>{s[0].taskId="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";},
  s=>{s[0].revision++;},
  s=>{s[0].trainingEligible=true;},
  s=>{s[0].dataset.entities[0].locator.quoteSha256="1".repeat(64);},
  s=>{s[0].snapshot.observedAt++;},
 ]){const a=structuredClone(snapshots);mutate(a);await assert.rejects(projectResearchHistory(history,a));}
 const altered=structuredClone(snapshots);
 const row=structuredClone(altered[0].dataset.entities[0]);row.locator.quoteSha256="1".repeat(64);
 altered[0].dataset=(await createDataset(altered[0].dataset.manifest.source,[row])).snapshot();
 await assert.rejects(projectResearchHistory(history,altered),/evidence-digest/);
 const h=structuredClone(history);h.snapshots[1].prevDigest="1".repeat(64);
 await assert.rejects(projectResearchHistory(h,snapshots),/snapshot-chain/);
});
test("legacy absence is explicit; clock regression never reorders retained evidence",async t=>{
 const {history,snapshots}=await fixture(t);
 const absent={...history,retention:"legacy_not_retained",snapshots:[]};
 const empty=await projectResearchHistory(absent,[]);
 assert.equal(empty.retainedSnapshotCount,0);assert.equal(empty.fullAttemptHistoryVerified,false);
 const h=structuredClone(history),s=structuredClone(snapshots);
 h.snapshots[1].observedAt=h.snapshots[0].observedAt-1;s[1].snapshot.observedAt=h.snapshots[1].observedAt;
 const p=await projectResearchHistory(h,s);
 assert.equal(p.observedClockRegressions,1);
 assert.deepEqual(p.points.map(x=>x.sequence),[1,2,3,4]);
 assert.equal(p.sourceAuthentication,false);
 const forged={...absent,retention:"legacy_not_retained",snapshots:history.snapshots};
 await assert.rejects(projectResearchHistory(forged,snapshots));
});
test("full 30-observation bound is retained and reconciled with every owner diff",async t=>{
 const texts=Array.from({length:30},(_,i)=>i%3===2?"Museum opens at 11 AM every weekday.":"Museum opens at 10 AM every weekday.");
 const {history,snapshots,diffs}=await fixture(t,texts);
 const p=await projectResearchHistory(history,snapshots);
 assert.equal(p.retainedSnapshotCount,30);
 assert.deepEqual(p.points.slice(1).map(x=>[x.added,x.removed,x.unchanged]),diffs.map(d=>[d.added.length,d.removed.length,d.unchanged]));
 assert.equal(p.citations.reduce((n,x)=>n+x.sequences.length,0),30);
 await assert.rejects(projectResearchHistory({...history,snapshots:[...history.snapshots,history.snapshots[0]]},[...snapshots,snapshots[0]]),/history-shape/);
});
