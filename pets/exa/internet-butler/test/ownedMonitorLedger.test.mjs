import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {acquireOwnedPortfolioSnapshot} from "../src/research/ownedPortfolioSnapshot.mjs";
import {createOwnedMonitorLedger} from "../src/research/ownedMonitorLedger.mjs";

const PLAN={technical:[],releases:["rust-lang/rust"]},RULES=[{id:"release",query:"Rust"}];
function transport(tag="1.100.0"){
 let calls=0;
 return {get calls(){return calls;},request:async(url,opts)=>{
  calls++;assert.equal(url,"https://api.github.com/repos/rust-lang/rust/releases?per_page=5");assert.equal(opts.redirect,"error");
  return new Response(JSON.stringify([{draft:false,prerelease:false,tag_name:tag,name:"Rust stable release",html_url:"https://github.com/rust-lang/rust/releases/tag/"+tag,published_at:"2026-12-01T10:00:00Z"}]),{headers:{"content-type":"application/json"}});
 }};
}
const take=tag=>acquireOwnedPortfolioSnapshot(PLAN,transport(tag));
function temp(){const dir=mkdtempSync(join(tmpdir(),"owned-monitor-"));return {dir,path:join(dir,"research.sqlite"),cleanup:()=>rmSync(dir,{recursive:true,force:true})};}
test("durable monitor initializes baseline, projects valid advisory Factory Signal command and replays after restart",async()=>{
 const x=temp();let db=createOwnedMonitorLedger(x.path);
 try{
  const a=await take("1.100.0"),b=await take("1.101.0");
  assert.equal((await db.status("rust")).state,"empty");
  const baseline=await db.observe("rust",null,a,RULES);assert.equal(baseline.receipt.baseline,true);assert.equal(baseline.receipt.drafts.length,0);
  const aHead=baseline.receipt.receiptDigest;
  const next=await db.observe("rust",aHead,b,RULES);
  assert.equal(next.disposition,"retained");assert.equal(next.receipt.sequence,2);assert.equal(next.receipt.drafts.length,1);
  const d=next.receipt.drafts[0];
  assert.deepEqual(Object.keys(d.command).sort(),["detail","id","source","title","type","urgency"]);
  assert.equal(d.command.type,"signal.create");assert.match(d.command.id,/^[a-f0-9]{64}$/);assert.equal(d.requestId,d.command.id);
  assert.equal(d.command.urgency,"normal");assert.ok(d.command.title.length<=160&&d.command.detail.length<=4000&&d.command.source.length<=160);
  assert.match(d.command.detail,/rust-lang\/rust\/releases\/tag\/1.101.0/);assert.match(d.command.detail,/no verified chronology/);
  assert.equal(d.requiresEditorAuthorization,true);assert.equal(d.automaticDelivery,false);
  assert.equal(next.receipt.externalActionExecuted,false);
  db.close();db=createOwnedMonitorLedger(x.path);
  const same=await db.observe("rust",aHead,b,RULES);assert.equal(same.disposition,"already_retained");assert.deepEqual(same.receipt,next.receipt);
  const page=await db.draftPage("rust",next.receipt.receiptDigest,0,1);assert.equal(page.total,1);assert.equal(page.drafts[0].requestId,d.requestId);
  await assert.rejects(db.draftPage("rust",aHead,0,1));
  assert.equal((await db.status("rust")).uniqueDraftCount,1);
 }finally{db.close();x.cleanup();}
});
test("same-scope stale writes refused, repeated content transition deduplicated across separate retained runs",async()=>{
 const x=temp();const db=createOwnedMonitorLedger(x.path);
 try{
  const a=await take("1.100.0"),b=await take("1.101.0");
  const r1=(await db.observe("rust",null,a,RULES)).receipt,r2=(await db.observe("rust",r1.receiptDigest,b,RULES)).receipt;
  await assert.rejects(db.observe("rust",r1.receiptDigest,a,RULES));
  await assert.rejects(db.observe("rust",r2.receiptDigest,b,[{id:"different",query:"Rust"}]));
  const r3=(await db.observe("rust",r2.receiptDigest,a,RULES)).receipt;
  const r4=(await db.observe("rust",r3.receiptDigest,b,RULES)).receipt;
  assert.equal(r4.sequence,4);assert.equal(r4.drafts.length,0);assert.deepEqual(r4.suppressedEventIds,[r2.drafts[0].eventId]);
  assert.equal((await db.status("rust")).uniqueDraftCount,2);
  const page=await db.draftPage("rust",r4.receiptDigest,0,1);assert.equal(page.nextOffset,1);
  assert.equal((await db.draftPage("rust",r4.receiptDigest,1,1)).nextOffset,null);
 }finally{db.close();x.cleanup();}
});
test("explicit scheduler tick preflights stale and incompatible scopes before network; partial acquisition does not replace good head",async()=>{
 const x=temp();const db=createOwnedMonitorLedger(x.path);
 try{
  const t=transport(),base=(await db.tick("rust",null,PLAN,RULES,t)).receipt;
  assert.equal(t.calls,1);
  const n=transport("1.101.0");
  await assert.rejects(db.tick("rust",null,PLAN,RULES,n));
  await assert.rejects(db.tick("rust",base.receiptDigest,PLAN,[{id:"different",query:"Rust"}],n));
  assert.equal(n.calls,0);
  await assert.rejects(db.tick("rust",base.receiptDigest,PLAN,RULES,{request:async()=>new Response("bad",{status:503})}));
  assert.equal((await db.status("rust")).head,base.receiptDigest);
  const result=await db.tick("rust",base.receiptDigest,PLAN,RULES,n);assert.equal(n.calls,1);assert.equal(result.receipt.drafts.length,1);
 }finally{db.close();x.cleanup();}
});
test("receipt tampering and missing sequence fail closed; monitor isolation preserved",async()=>{
 const x=temp();let db=createOwnedMonitorLedger(x.path);
 try{
  const a=await take("1.100.0"),b=await take("1.101.0");
  const base=(await db.observe("rust",null,a,RULES)).receipt;
  await db.observe("rust",base.receiptDigest,b,RULES);
  await db.observe("other",null,a,RULES);db.close();
  const raw=new DatabaseSync(x.path);raw.prepare("UPDATE owned_monitor_observations SET receipt=? WHERE monitor_id=? AND seq=?").run("{}", "rust",2);raw.close();
  db=createOwnedMonitorLedger(x.path);
  await assert.rejects(db.status("rust"));assert.equal((await db.status("other")).sequence,1);
 }finally{db.close();x.cleanup();}
});
test("real CLI separate processes retain pinned observations and page Signal drafts; wrong hash refuses",async()=>{
 const x=temp();
 try{
  const a=await take("1.100.0"),b=await take("1.101.0"),one=join(x.dir,"a.json"),two=join(x.dir,"b.json");
  const save=(path,s)=>{const bytes=JSON.stringify(s);writeFileSync(path,bytes);return createHash("sha256").update(bytes).digest("hex");};
  const p1=save(one,a),p2=save(two,b);
  const run=(...args)=>{const r=spawnSync(process.execPath,["scripts/owned-monitor.mjs",...args],{encoding:"utf8",timeout:10000});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  const first=run("observe",x.path,"rust","none",one,p1,JSON.stringify(RULES)).receipt;
  const second=run("observe",x.path,"rust",first.receiptDigest,two,p2,JSON.stringify(RULES)).receipt;
  assert.equal(run("status",x.path,"rust").head,second.receiptDigest);
  assert.equal(run("drafts",x.path,"rust",second.receiptDigest,"0","50").total,1);
  assert.notEqual(spawnSync(process.execPath,["scripts/owned-monitor.mjs","observe",x.path,"rust",second.receiptDigest,two,"0".repeat(64),JSON.stringify(RULES)],{encoding:"utf8"}).status,0);
 }finally{x.cleanup();}
});
