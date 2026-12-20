#!/usr/bin/env node
// Existing model and HTTP server, public-shape fictional inputs, no hosted provider.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileDecisionProgram, programQuestions } from "../src/decide/program.ts";
import { localShadowClient } from "../src/decide/localShadow.ts";
import { receiptsFor } from "../src/decide/decide.ts";
import { replayProgramPair } from "../src/decide/programReplay.ts";
const inputs = JSON.parse(readFileSync(new URL("grounding/cnli_programs.json", import.meta.url))).programs.map(compileDecisionProgram);
const pins = { provider: "synthetic-control", hostedModel: "fixed-.7",
  localModelSha256: "2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f" };
const client = localShadowClient({ baseUrl: process.env.BUTLER_SHADOW_LOOPBACK ?? "http://127.0.0.1:8792",
  token: process.env.BUTLER_SHADOW_TOKEN ?? "", expectedModels: [pins.localModelSha256] });
let n = 0, atoms = 0, refused = 0;
const local = { yes: 0, no: 0, review: 0 };
for (const program of inputs) for (const excerpt of [
  "The receiving party shall not publish the existence of this agreement. This obligation survives termination. Affiliates are not permitted to disclose confidential information.",
  "The parties may publicly disclose the existence of their agreement. Written records may be kept; no statement here governs oral communications.",
]) {
  const q = programQuestions(program);
  const x = await client.shadow(excerpt, q);
  const hosted = await receiptsFor("synthetic-control", { excerpt }, q, {
    provider: pins.provider, model: pins.hostedModel, answers: q.map(({ name, kind }) => ({ name, kind, p: .7 })),
    usage: { inputTokens: 0, cachedTokens: 0 }, ms: 0,
  });
  const result = await replayProgramPair(program, { excerpt, hosted, local: x }, pins, .8);
  assert.equal(result.productionEligible, false);
  assert.equal(x.reports[0].error, undefined);
  assert.equal(x.reports[0].diagnostics.length, q.length);
  n++; atoms += q.length; refused += x.answers.filter(a => a.refused).length; local[result.local.prediction]++;
}
assert.equal(n, 28);
assert.equal(refused, atoms);
console.log(JSON.stringify({ programs: inputs.length, actualLocalHttpBatches: n, scoredPredicates: atoms,
  publicAuthoritativeAnswers: atoms - refused, advisoryOnlyLocal: local, hostedCalls: 0, fixtureControl: true, accuracyClaim: false }));
