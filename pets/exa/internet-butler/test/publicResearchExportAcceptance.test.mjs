import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { projectResearchTable } from "../relay/research-table.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalJson } from "../src/lib/council.ts";
import { restoreDataset } from "../../../../services/evidence-kit/src/dataset.mjs";

// Entirely invented public research fixtures. No website, provider or browser calls.
Object.assign(process.env, {
  EXA_API_KEY:"", EXA_MCP_FALLBACK:"0", TYPESAFE_API_KEY:"",
  TYPESAFE_ENV_FILE:"/nonexistent/typesafe.env", OPENAI_API_KEY:"",
  OPENAI_ENV_FILE:"/nonexistent/openai.env", VERDA_INFERENCE_KEY:"",
  LOCAL_JUDGE_URL:"", CATALOG_URL:"", BUTLER_PUBLIC_RESEARCH_TOKEN:"", JUNCTION_COUNCIL_HUB_ENABLED:"0"
});
const { createRelay } = await import("../relay/server.mjs");
const token = "fixture-export-test-token-00000000000000";
const hash = x => createHash("sha256").update(x).digest("hex");
const sources = [
  { question:"Find publicly listed museum opening hours", id:"museum", url:"https://museum.example.org/hours", title:"Museum hours", highlights:["The fictional museum opens at 10 AM every weekday."] },
  { question:"Find publicly listed library opening hours", id:"library", url:"https://library.example.org/hours", title:"Library hours", highlights:["The fictional library opens at 9 AM every weekday."] }
];

function assertAdvisory(body) {
  assert.equal(body.authority,"advisory-only");
  assert.equal(body.humanReviewRequired,true);
  assert.equal(body.externalActionExecuted,false);
}

function assertCitations(body, fixture) {
  assertAdvisory(body);
  assert.equal(body.captureMode,"injected-transport-unattested");
  assert.equal(body.status,"research_ready");
  assert.equal(body.receiptChainVerified,true);
  assert.equal(body.claims.length,1);
  assert.equal(body.sources.length,1);
  const c = body.claims[0], s = body.sources[0];
  assert.equal(c.sourceId,fixture.id);
  assert.equal(s.url,fixture.url);
  assert.equal(c.evidence.url,fixture.url);
  assert.deepEqual(s.highlights,fixture.highlights);
  assert.equal(c.evidence.highlight,s.highlights[c.evidence.highlightIndex]);
  assert.ok(c.evidence.highlight.includes(c.quote));
  assert.equal(c.evidence.quoteSha256,hash(c.quote));
  assert.equal(c.evidence.highlightSha256,hash(c.evidence.highlight));
  assert.equal(c.evidence.sourceSha256,hash(canonicalJson({url:s.url,title:s.title,highlights:s.highlights,publishedDate:s.publishedDate})));
  assert.equal(c.evidence.sourceSha256,s.sourceSha256);
  assert.equal(body.proposal.recipient,null);
  assert.equal(body.proposal.executed,false);
}

test("public fixture end-to-end: two retained tasks, exact cited datasets, collection and typed projection CLI replay across relay restart", async t => {
  const start=performance.now();
  const dir = await mkdtemp(join(tmpdir(),"butler-public-export-"));
  let relay, searches=0, judgments=0;
  const transport = async (path, init) => {
    const body=JSON.parse(init.body);
    if(path==="/api/exa/search") {
      const source=sources.find(s=>body.query.toLowerCase().includes(s.id));
      assert.ok(source,"an invented fixture query must name its fixture");
      searches++;
      const {question,...result}=source;
      return Response.json({results:[result]});
    }
    assert.equal(path,"/api/typesafe/judge");
    judgments++;
    const answers={};
    for(const [k,q] of Object.entries(body.questions)) {
      if(q.type==="noul") answers[k]={type:"noul",noul:k.endsWith("injection")?.02:.95};
      else if(q.type==="choice") {
        const c=k==="handler"?"general_errand":"supports", keys=Object.keys(q.criteria);
        answers[k]={type:"choice",choice:c,confidence:.96,probabilities:Object.fromEntries(keys.map(x=>[x,x===c?.96:.04/(keys.length-1)]))};
      } else answers[k]={type:"score",score:1,confidence:.9,probabilities:{}};
    }
    return Response.json({answers});
  };
  async function open() {
    relay=createRelay({publicResearch:{token,health:{exa:true,typesafe:true},writer:false,fetchRelay:transport},researchTasks:{path:join(dir,"tasks.sqlite")}});
    await new Promise((resolve,reject)=>{relay.once("error",reject);relay.listen(0,"127.0.0.1",resolve)});
  }
  async function close() {
    if(relay){const s=relay; relay=null; await new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()));}
  }
  async function post(path, input, expected=200) {
    const response=await fetch("http://127.0.0.1:"+relay.address().port+path,{
      method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify(input)
    });
    const body=await response.json();
    assert.equal(response.status,expected,JSON.stringify(body));
    return body;
  }
  const task = (input,expected)=>post("/api/agent/tasks",input,expected);
  try {
    await open();
    const direct=await post("/api/agent/research",{question:sources[0].question,dataScope:"public"});
    assertCitations(direct,sources[0]);
    const selected=[];
    for(const fixture of sources) {
      const job=await task({op:"create",requestKey:"fixture-export-"+fixture.id,input:{question:fixture.question,dataScope:"public"},maxRuns:1,intervalMinutes:0,ttlMinutes:60},201);
      const done=await task({op:"advance",id:job.id,expectedRevision:job.rev});
      assert.equal(done.state,"completed");
      assertCitations(done.observation.body,fixture);
      const binding={id:done.id,expectedRevision:done.rev};
      const history=await task({op:"history",...binding});
      assert.equal(history.snapshots.length,1);
      const snapshotDigest=history.snapshots[0].snapshotDigest;
      const historical=await task({op:"snapshot",...binding,snapshotDigest});
      const current=await task({op:"export",...binding,observationDigest:done.observation.evidenceDigest});
      assert.deepEqual(historical.dataset,current.dataset);
      assert.equal(current.dataset.manifest.source.sha256,hash(canonicalJson(done.observation.body)));
      assert.equal(current.dataset.manifest.source.rights.kind,"unknown");
      assert.equal(current.trainingEligible,false);
      assert.equal(current.publicationEligible,false);
      const recovered=await restoreDataset(current.dataset);
      assert.equal(recovered.manifest().entityCount,1);
      const row=recovered.resolve(recovered.ref("claim-1"));
      const c=done.observation.body.claims[0];
      assert.deepEqual(row.locator,{url:fixture.url,sourceSha256:c.evidence.sourceSha256,quoteSha256:c.evidence.quoteSha256,highlightSha256:c.evidence.highlightSha256,highlightIndex:c.evidence.highlightIndex});
      assert.equal(row.data.text,c.text);
      selected.push({binding,snapshotDigest,historical,current,done});
    }
    assert.equal(searches,3);
    assert.ok(judgments>0);
    const before={searches,judgments};
    const items=selected.map(({binding,snapshotDigest})=>({...binding,snapshotDigest}));
    const collection=await task({op:"collect",items});
    assert.equal(collection.schema,"butler.research-collection/v1");
    assertAdvisory(collection);
    assert.equal(collection.trainingEligible,false);
    assert.equal(collection.publicationEligible,false);
    assert.equal(collection.items.length,2);
    assert.match(collection.collectionDigest,/^[0-9a-f]{64}$/);
    for(const item of collection.items) {
      const entry=selected.find(s=>s.done.id===item.taskId);
      assert.ok(entry);
      assert.equal(item.revision,entry.done.rev);
      assert.equal(item.snapshot.snapshotDigest,entry.snapshotDigest);
      assert.deepEqual(item.dataset,entry.historical.dataset);
      const restored=await restoreDataset(item.dataset);
      assert.deepEqual(restored.resolve(restored.ref("claim-1")),item.dataset.entities[0]);
    }
    assert.deepEqual(await task({op:"collect",items:[...items].reverse()}),collection);
    const plan={columns:[{key:"openingHour",type:"integer"},{key:"statement",type:"text"},{key:"saturday",type:"boolean"}],
      rows:sources.map((fixture,i)=>{
        const entry=selected[i], claim=entry.historical.dataset.entities[0], phrase=i===0?"10":"9";
        const start=claim.data.text.indexOf(phrase);
        assert.ok(start>=0);
        const sel=(a,z)=>({taskId:entry.done.id,claimId:claim.id,start:a,end:z});
        return {key:fixture.id,cells:[
          {column:"openingHour",selections:[sel(start,start+phrase.length)]},
          {column:"statement",selections:[sel(0,claim.data.text.length)]}
        ]};
      })};
    const table=await projectResearchTable(collection,plan);
    assert.equal(table.schema,"butler.research-table/v1");
    assertAdvisory(table);
    assert.equal(table.trainingEligible,false);
    assert.equal(table.publicationEligible,false);
    assert.equal(table.collectionDigest,collection.collectionDigest);
    const {projectionDigest,...unsigned}=table;
    assert.equal(projectionDigest,hash(canonicalJson(unsigned)));
    for(const [i,row] of table.rows.entries()){
      assert.equal(row.key,sources[i].id);
      const hour=row.cells.find(c=>c.column==="openingHour");
      assert.equal(hour.status,"captured");
      assert.equal(hour.choices[0].value,i===0?10:9);
      const ev=hour.choices[0].evidence[0];
      assert.equal(ev.snapshotDigest,selected[i].snapshotDigest);
      const dataset=await restoreDataset(selected[i].historical.dataset);
      const claim=dataset.resolve(ev.reference);
      assert.equal(ev.excerptSha256,hash(claim.data.text.slice(ev.start,ev.end)));
      assert.equal(row.cells.find(c=>c.column==="statement").choices[0].value,claim.data.text);
      assert.deepEqual(row.cells.find(c=>c.column==="saturday"),{column:"saturday",status:"unknown",choices:[]});
    }
    const cli=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/research-table.mjs",import.meta.url))],{input:JSON.stringify({collection,plan}),encoding:"utf8",timeout:5000}));
    assert.deepEqual(cli,table);
    await close();
    await open();
    assert.deepEqual(await task({op:"collect",items}),collection);
    for(const saved of selected) assert.deepEqual(await task({op:"get",id:saved.done.id}),saved.done);
    assert.deepEqual({searches,judgments},before);
    t.diagnostic(JSON.stringify({fixture:true, directResearchRuns:1, retainedTaskRuns:2, restoredDatasetRows:2, collectionItems:collection.items.length, projectedRows:table.rows.length, unknownCells:2, projectionCliExactMatch:true, providerFixtureSearches:searches, providerFixtureJudgments:judgments, additionalExportProviderCalls:0, elapsedMs:Math.round(performance.now()-start)}));
  } finally {
    await close();
    await rm(dir,{recursive:true,force:true});
  }
});

test("lost HTTP response after durable commit: reconcile original task and evidence without another provider attempt", async t => {
  const dir=await mkdtemp(join(tmpdir(),"butler-public-lost-response-"));
  const fixture=sources[0], lost=[];
  let relay, searches=0, judgments=0;
  const transport=async(path,init)=>{
    const body=JSON.parse(init.body);
    if(path==="/api/exa/search") {
      searches++;
      assert.ok(body.query.toLowerCase().includes(fixture.id));
      const {question,...result}=fixture;
      return Response.json({results:[result]});
    }
    assert.equal(path,"/api/typesafe/judge");
    judgments++;
    const answers={};
    for(const [k,q] of Object.entries(body.questions)) {
      if(q.type==="noul")answers[k]={type:"noul",noul:k.endsWith("injection")?.02:.95};
      else if(q.type==="choice") {
        const selected=k==="handler"?"general_errand":"supports";
        answers[k]={type:"choice",choice:selected,confidence:.96,probabilities:Object.fromEntries(Object.keys(q.criteria).map(x=>[x,x===selected?.96:.04/(Object.keys(q.criteria).length-1)]))};
      } else answers[k]={type:"score",score:1,confidence:.9,probabilities:{}};
    }
    return Response.json({answers});
  };
  async function open() {
    relay=createRelay({publicResearch:{token,health:{exa:true,typesafe:true},writer:false,fetchRelay:transport},researchTasks:{path:join(dir,"tasks.sqlite")}});
    // Test-only loss boundary on the real relay: discard the response at send,
    // after the normal product handler has committed it. Do not retry on the wire.
    relay.prependListener("request",(req,res)=>{
      if(req.method!=="POST"||req.url!=="/api/agent/tasks"||req.headers["x-fixture-drop-response"]!=="1")return;
      res.end=function(chunk){
        lost.push({status:this.statusCode,body:JSON.parse(chunk)});
        this.destroy();
        return this;
      };
    });
    await new Promise((resolve,reject)=>{relay.once("error",reject);relay.listen(0,"127.0.0.1",resolve)});
  }
  async function close() {
    if(relay){const s=relay;relay=null;await new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()));}
  }
  async function post(input,{expected=200,drop=false}={}) {
    const response=await fetch("http://127.0.0.1:"+relay.address().port+"/api/agent/tasks",{
      method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token,...(drop?{"x-fixture-drop-response":"1"}:{})},
      body:JSON.stringify(input),signal:AbortSignal.timeout(5000)
    });
    const body=await response.json();
    assert.equal(response.status,expected,JSON.stringify(body));
    return body;
  }
  const create={op:"create",requestKey:"fixture-ambiguous-commit-001",input:{question:fixture.question,dataScope:"public"},maxRuns:1,intervalMinutes:0,ttlMinutes:60};
  try {
    await open();
    await assert.rejects(post(create,{drop:true,expected:201}));
    assert.equal(lost.length,1);
    assert.equal(lost[0].status,201);
    const queued=await post(create); // identical key and terms only
    assert.deepEqual(queued,lost[0].body);
    assert.equal(searches+judgments,0);
    const advance={op:"advance",id:queued.id,expectedRevision:queued.rev};
    await assert.rejects(post(advance,{drop:true}));
    assert.equal(lost.length,2);
    assert.equal(lost[1].status,200);
    const committed=lost[1].body;
    assert.equal(committed.state,"completed");
    assert.equal(committed.attempts,1);
    assertCitations(committed.observation.body,fixture);
    assert.equal(searches,1);
    assert.ok(judgments>0);
    const before={searches,judgments};
    await close();
    await open();
    const recovered=await post({op:"get",id:queued.id});
    assert.deepEqual(recovered,committed);
    assert.deepEqual(await post(create),recovered);
    assert.equal((await post({op:"list",after:null,limit:10})).jobs.length,1);
    assert.equal((await post({op:"verify",id:queued.id})).observationIntegrity,"verified");
    await post(advance,{expected:409}); // stale original attempt is never replayed
    await post({op:"resume",id:queued.id,expectedRevision:recovered.rev},{expected:409});
    await post({...create,ttlMinutes:120},{expected:409});
    const binding={id:queued.id,expectedRevision:recovered.rev};
    const history=await post({op:"history",...binding});
    assert.equal(history.snapshots.length,1);
    const exported=await post({op:"export",...binding,observationDigest:recovered.observation.evidenceDigest});
    const snapshot=await post({op:"snapshot",...binding,snapshotDigest:history.snapshots[0].snapshotDigest});
    assert.deepEqual(exported.dataset,snapshot.dataset);
    assertAdvisory(exported);
    assert.equal(exported.trainingEligible,false);
    assert.equal(exported.publicationEligible,false);
    const recipient=await restoreDataset(exported.dataset);
    const entity=exported.dataset.entities[0];
    assert.deepEqual(recipient.resolve(recipient.ref(entity.id)),entity);
    assert.equal(exported.dataset.manifest.source.sha256,recovered.observation.resultDigest);
    assert.deepEqual({searches,judgments},before);
    t.diagnostic(JSON.stringify({fixture:true,discardedResponses:lost.length,retainedTasks:1,attempts:recovered.attempts,verifiedSnapshots:history.snapshots.length,retainedEvidenceDigest:recovered.observation.evidenceDigest,providerFixtureSearches:searches,providerFixtureJudgments:judgments,additionalRecoveryProviderCalls:0,staleRetryRefused:true,restoredRecipientRows:exported.dataset.entities.length}));
  } finally {
    await close();
    await rm(dir,{recursive:true,force:true});
  }
});
