#!/usr/bin/env node
// Replay public, pinned historical Jev responses only. No hosted inference or private input.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { canonicalJson } from "../src/lib/council.ts";
import { receiptsFor } from "../src/decide/decide.ts";
import { localShadowClient } from "../src/decide/localShadow.ts";
import { compileDecisionProgram, programQuestions } from "../src/decide/program.ts";
import { replayProgramPair } from "../src/decide/programReplay.ts";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const inputs = {
  cassette: "672e3470420aaf3bed23a5c90206cdb8ce622ad9186dc05a714bca7c38b5d142",
  programs: "7a82fe0d9e98ca60182daafe94c25a52edc271c815b09adfa3b256e1e72bdecf",
  labelsAndScores: "b130fb11939392ecf4cdec9f4d297617656dbf048efdddee670e7c28ce2a73b2",
};
const pins = { provider:"typesafe-jev", hostedModel:"jev-1.14.0",
  localModelSha256:"2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f" };
const base = new URL("grounding/", import.meta.url);
function read(path, pin) {
  const b = readFileSync(path);
  if (sha(b) !== pin) throw Error("input pin mismatch");
  return b;
}
const threshold = .8; // Fixed before this paired run; never selected on historical scores.
const programs = new Map(JSON.parse(read(new URL("cnli_programs.json",base),inputs.programs))
  .programs.map(p=>[p.task,compileDecisionProgram(p)]));
const programByQuestions = new Map([...programs.values()].map(p=>[canonicalJson(programQuestions(p)),p.task]));
const gold = JSON.parse(read(new URL("results/cnli-compiled.json",base),inputs.labelsAndScores));
const tape = gunzipSync(read(new URL("cassettes/cnli-compiled.jsonl.gz",base),inputs.cassette))
  .toString("utf8").trimEnd().split("\n").map(line=>JSON.parse(line));
if (gold.length!==1927 || programs.size!==14 || programByQuestions.size!==14 || tape.length!==3854 ||
    new Set(gold.map(r=>r.id)).size!==gold.length) throw Error("unexpected historic corpus");
const matches = new Map(), keys = new Set(), signatures = new Map();
for (const row of tape) {
  if (sha(canonicalJson({kind:row.kind,request:row.request}))!==row.key || keys.has(row.key)) throw Error("bad cassette request identity");
  keys.add(row.key);
  const request = canonicalJson(row.request), bucket = matches.get(request) ?? {};
  const name = {"decide.typesafe-jev":"jev","decide.openai-decisions":"luna"}[row.kind];
  if (!name || bucket[name]) throw Error("bad cassette provider");
  bucket[name]=row; matches.set(request,bucket);
}
function historicScores(answers) {
  if (!Array.isArray(answers) || new Set(answers.map(a=>a.name)).size!==answers.length) throw Error("bad archive answers");
  return Object.fromEntries(answers.map(a=>[a.name,a.p ?? 0]));
}
const keyOf=(task,jev,luna)=>canonicalJson({task,jev,luna});
for (const {jev,luna} of matches.values()) {
  if (!jev || !luna || luna.response.provider!=="openai-decisions" || luna.response.model!=="gpt-6-luna" ||
      jev.response.provider!==pins.provider || jev.response.model!==pins.hostedModel) throw Error("archive arm/model mismatch");
  const task = programByQuestions.get(canonicalJson(jev.request.questions));
  if (!task || !jev.request.state?.excerpt || Object.keys(jev.request.state).join(",")!=="excerpt") throw Error("archive program mismatch");
  const key = keyOf(task,historicScores(jev.response.answers),historicScores(luna.response.answers));
  const arr = signatures.get(key) ?? [];
  arr.push(jev); signatures.set(key,arr);
}
const counts = new Map();
for (const row of gold) {
  if (![0,1].includes(row.label)) throw Error("invalid gold");
  const key=keyOf(row.dataset,row.jev_elements,row.luna_elements);
  counts.set(key,(counts.get(key)??0)+1);
}
if (matches.size!==1927 || [...counts].some(([key,n])=>signatures.get(key)?.length!==n)) throw Error("archive/label join not bijective");
const stats=()=>({answered:0,correct:0,falseYes:0,falseNo:0,review:0});
const out={schema:"butler.historical-jev-paired-replay/v1",inputs,pins,threshold,programs:programs.size,
  historicalBinaryRows:gold.length,paired:0,excludedAmbiguous:0,distinctExactExcerpts:0,
  jev:stats(),local:stats(),hostedCalls:0,noReleaseAuthority:true};
const excerpts=new Set(), t=[];
const client=localShadowClient({baseUrl:process.env.BUTLER_SHADOW_LOOPBACK??"http://127.0.0.1:8792",
  token:process.env.BUTLER_SHADOW_TOKEN??"",expectedModels:[pins.localModelSha256]});
for (const row of gold) {
  const key=keyOf(row.dataset,row.jev_elements,row.luna_elements);
  // Never infer which label belongs to which excerpt for ambiguous joins.
  if (counts.get(key)!==1) {out.excludedAmbiguous++; continue;}
  const j=signatures.get(key)[0], {state,questions}=j.request, program=programs.get(row.dataset);
  const start=performance.now(), local=await client.shadow(state.excerpt,questions);
  t.push(performance.now()-start);
  if (local.reports[0].error) throw Error("model inference failed");
  const hosted=await receiptsFor("historical-replay",state,questions,j.response,new Date(j.at));
  const r=await replayProgramPair(program,{excerpt:state.excerpt,hosted,local},pins,threshold);
  excerpts.add(r.stateDigest);out.paired++;
  for (const [k,pred] of [["jev",r.hosted.prediction],["local",r.local.prediction]]) {
    const s=out[k];
    if (pred==="review") {s.review++; continue;}
    s.answered++;
    if ((pred==="yes")===Boolean(row.label)) s.correct++;
    else if (pred==="yes") s.falseYes++;
    else s.falseNo++;
  }
}
if (!out.paired) throw Error("no uniquely joined pairs");
out.distinctExactExcerpts=excerpts.size;
for (const s of [out.jev,out.local]) {
  s.precision=s.answered?s.correct/s.answered:null;s.coverage=s.answered/out.paired;
}
t.sort((a,b)=>a-b);
out.localLoopbackMs={p50:t[Math.ceil(t.length*.5)-1],p95:t[Math.ceil(t.length*.95)-1]};
console.log(JSON.stringify(out,null,2));
