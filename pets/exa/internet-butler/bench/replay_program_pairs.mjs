#!/usr/bin/env node
// Offline replay of authorized captures; does not collect, disclose or authenticate raw evidence.
import { createHash } from "node:crypto";
import { openSync, fstatSync, readFileSync, closeSync } from "node:fs";
import { compileDecisionProgram } from "../src/decide/program.ts";
import { replayProgramPair } from "../src/decide/programReplay.ts";

const [path, expectedSha, ...rest] = process.argv.slice(2);
if (!path || !/^[a-f0-9]{64}$/.test(expectedSha ?? "") || rest.length) {
  console.error("usage: node bench/replay_program_pairs.mjs PACKET.json SHA256");
  process.exit(2);
}
try {
  const fd = openSync(path, "r");
  let bytes;
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw Error();
    bytes = readFileSync(fd);
  } finally { closeSync(fd); }
  if (bytes.length > 16 * 1024 * 1024 || createHash("sha256").update(bytes).digest("hex") !== expectedSha) throw Error();
  const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (data.schema !== "butler.program-paired-input/v1" || !Array.isArray(data.records) ||
      !data.records.length || data.records.length > 4096) throw Error();
  const stats = () => ({ yes: { answered: 0, correct: 0 }, no: { answered: 0, correct: 0 },
    review: 0, falseDecisiveOnUnknown: 0, correctOnKnown: 0, brierNotEstimated: true });
  const result = { schema: "butler.program-paired-summary/v1", inputSha256: expectedSha,
    advisoryOnly: true, productionEligible: false, cases: data.records.length, known: 0,
    hosted: stats(), local: stats(), pairedKnown: { hostedOnlyCorrect: 0, localOnlyCorrect: 0 } };
  const seen = new Set();
  for (const record of data.records) {
    if (!["yes", "no", "unknown"].includes(record.gold)) throw Error();
    const pair = await replayProgramPair(compileDecisionProgram(record.program), record.sample, data.pins, data.threshold);
    const key = pair.stateDigest + ":" + pair.programDigest;
    if (seen.has(key)) throw Error();
    seen.add(key);
    if (record.gold !== "unknown") result.known++;
    for (const name of ["hosted", "local"]) {
      const { prediction } = pair[name];
      const s = result[name];
      if (prediction === "review") { s.review++; continue; }
      s[prediction].answered++;
      if (record.gold === "unknown") s.falseDecisiveOnUnknown++;
      if (prediction === record.gold) { s[prediction].correct++; s.correctOnKnown++; }
    }
    const a = pair.hosted.prediction === record.gold;
    const b = pair.local.prediction === record.gold;
    if (a && !b) result.pairedKnown.hostedOnlyCorrect++;
    if (b && !a) result.pairedKnown.localOnlyCorrect++;
  }
  for (const name of ["hosted", "local"]) {
    const s = result[name];
    const total = s.yes.answered + s.no.answered;
    s.decisivePrecision = total ? s.correctOnKnown / total : null;
    s.knownCoverage = result.known ? (total - s.falseDecisiveOnUnknown) / result.known : null;
    s.yes.precision = s.yes.answered ? s.yes.correct / s.yes.answered : null;
    s.no.precision = s.no.answered ? s.no.correct / s.no.answered : null;
  }
  console.log(JSON.stringify(result, null, 2));
} catch {
  // Do not leak excerpts, source identity or paths through diagnostics.
  console.error("paired packet rejected: verify the hash, schema, unique cases and captured identities");
  process.exitCode = 2;
}
