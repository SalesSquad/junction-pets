import test from "node:test";
import assert from "node:assert/strict";
import { typesafeJev, receiptsFor } from "../src/decide/decide.ts";
import { localShadowClient } from "../src/decide/localShadow.ts";
import { compileDecisionProgram, programQuestions } from "../src/decide/program.ts";
import { replayProgramPair } from "../src/decide/programReplay.ts";
import { canonicalJson, sha256Hex } from "../src/lib/council.ts";

const pins = { provider: "typesafe-jev", hostedModel: "fixture-jev", localModelSha256: "a".repeat(64) };
const excerpt = "The notice was received. No later revision was recorded.";
async function captures(formula = "received AND NOT superseded", a = [0.91, 0.06, 0.03], b = [0.2, 0.21, 0.59]) {
  const program = compileDecisionProgram({ task: "notice", formula, questions: [
    { name: "received", question: "Was the notice received in the excerpt?" },
    { name: "superseded", question: "Was there a later revision in the excerpt?" },
  ] });
  const questions = programQuestions(program);
  const state = { excerpt };
  const hosted = typesafeJev({ model: pins.hostedModel, systemOne: async (req) => {
    assert.deepEqual(req.state, state);
    assert.deepEqual(Object.keys(req.questions), ["received", "superseded"]);
    return { model: pins.hostedModel, answers: { received: { noul: .95 }, superseded: { noul: .1 } } };
  } });
  const local = localShadowClient({ baseUrl: "http://127.0.0.1:8792", token: "x".repeat(32),
    expectedModels: [pins.localModelSha256], fetchImpl: async (_, init) => {
      const req = JSON.parse(init.body);
      assert.equal(req.source, excerpt);
      assert.deepEqual(req.questions, questions);
      return Response.json({
        schema: "butler.typed-shadow/v1", provider: "own-decisions-shadow", model: "fixture-local",
        advisoryOnly: true, productionEligible: false, requestDigest: await sha256Hex(canonicalJson(req)), ms: 1,
        answers: questions.map(({ name, kind }) => ({ name, kind, refused: true })),
        reports: [{ backend: "fixture", modelSha256: pins.localModelSha256, ms: 1,
          diagnostics: questions.map(({ name, kind }, i) => {
            const [yes, no, unknownProbability] = i ? b : a;
            return { name, kind, probabilities: { yes, no }, p: yes, unknownProbability,
              confidence: Math.max(yes, no, unknownProbability), wouldAbstain: unknownProbability > .5,
              abstentionReason: unknownProbability > .5 ? "unknown" : null };
          }) }],
      });
    } });
  return { program, sample: { excerpt, hosted: await receiptsFor("research", state, questions,
    await hosted.decide(state, questions)), local: await local.shadow(excerpt, questions) } };
}

test("same-state provider fixtures run through both existing adapters; local unknown isn't false under NOT", async () => {
  const { program, sample } = await captures();
  const r = await replayProgramPair(program, sample, pins, .8);
  assert.deepEqual(r.hosted, { prediction: "yes", scoreBounds: [.9, .9], unresolved: [] });
  assert.deepEqual(r.local, { prediction: "review", scoreBounds: [0, .94], unresolved: ["superseded"] });
  assert.equal(r.productionEligible, false);
  assert.equal(r.advisoryOnly, true);
  assert.ok(sample.local.answers.every(a => a.refused));
  assert.ok(!JSON.stringify(r).includes(excerpt));
});

test("known disjunct resolves without turning an unknown sibling into evidence", async () => {
  const { program, sample } = await captures("received OR superseded");
  const r = await replayProgramPair(program, sample, pins, .8);
  assert.deepEqual(r.local, { prediction: "yes", scoreBounds: [.91, 1], unresolved: ["superseded"] });
});

test("unconditional unknown mass is preserved even if the local adapter proposes an answer", async () => {
  const { program, sample } = await captures("NOT received AND NOT superseded", [.1, .55, .35], [.01, .98, .01]);
  const r = await replayProgramPair(program, sample, pins, .8);
  assert.equal(r.local.prediction, "review");
  assert.ok(r.local.scoreBounds[0] < .8 && r.local.scoreBounds[1] > .8);
});

test("receipt pairing rejects mismatched scope, predicate, provider, model and incomplete telemetry", async () => {
  const { program, sample } = await captures();
  for (const tamper of [
    x => { x.excerpt += " Different."; },
    x => { x.hosted[0].state.excerpt += " Different."; },
    x => { x.hosted[0].question.instructions += " Different."; },
    x => { x.hosted.reverse(); x.hosted[1] = x.hosted[0]; },
    x => { x.hosted[0].provider = "different"; },
    x => { x.hosted[0].model = "different"; },
    x => { x.hosted[0].answer.p = NaN; },
    x => { x.local.answers[0].refused = false; },
    x => { x.local.reports[0].modelSha256 = "b".repeat(64); },
    x => { x.local.reports[0].diagnostics[0].confidence = .99; },
    x => { x.local.reports[0].diagnostics.pop(); },
  ]) {
    const copy = structuredClone(sample);
    tamper(copy);
    await assert.rejects(replayProgramPair(program, copy, pins, .8));
  }
});

test("model error remains visible as unresolved; hosted refusal cannot be read as no", async () => {
  const { program, sample } = await captures();
  sample.local.reports[0].error = "fixture error";
  sample.local.reports[0].diagnostics = [];
  sample.hosted[1].answer.refused = true;
  const r = await replayProgramPair(program, sample, pins, .8);
  assert.deepEqual(r.local, { prediction: "review", scoreBounds: [0, 1], unresolved: ["received", "superseded"] });
  assert.equal(r.hosted.prediction, "review");
  assert.deepEqual(r.hosted.unresolved, ["superseded"]);
});

test("CLI separates answerable coverage from unsupported decisive answers and rejects duplicate cases", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { createHash } = await import("node:crypto");
  const { program, sample } = await captures();
  const { program: other, sample: another } = await captures("received OR superseded");
  const serialize = ({ task, formula, questions }) => ({ task, formula, questions });
  const dir = mkdtempSync(join(tmpdir(), "butler-paired-test-"));
  const file = join(dir, "packet.json");
  const packet = { schema: "butler.program-paired-input/v1", pins, threshold: .8,
    records: [{ program: serialize(program), sample, gold: "yes" },
      { program: serialize(other), sample: another, gold: "unknown" }] };
  const script = new URL("../bench/replay_program_pairs.mjs", import.meta.url);
  const run = (wrongPin = false) => {
    const bytes = JSON.stringify(packet); writeFileSync(file, bytes);
    const sha = createHash("sha256").update(bytes).digest("hex");
    return spawnSync(process.execPath, [script.pathname, file, wrongPin ? "0".repeat(64) : sha], { encoding: "utf8" });
  };
  try {
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    const output = JSON.parse(r.stdout);
    assert.deepEqual([output.hosted.knownCoverage, output.hosted.decisivePrecision,
      output.local.knownCoverage, output.local.falseDecisiveOnUnknown], [1, .5, 0, 1]);
    assert.ok(!r.stdout.includes(excerpt));
    assert.equal(run(true).status, 2);
    packet.records.push(packet.records[0]);
    assert.equal(run().status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
