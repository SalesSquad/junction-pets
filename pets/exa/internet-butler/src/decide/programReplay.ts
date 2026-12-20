/** Offline pairing for a compiled program. A verdict here is a benchmark prediction, never authority. */
import { canonicalJson, sha256Hex } from "../lib/council.ts";
import type { JudgmentReceipt } from "./decide.ts";
import type { ShadowDecisionResult } from "./localShadow.ts";
import { decisionAt, programQuestions, type Program } from "./program.ts";

type Interval = readonly [number, number];
type Sample = { excerpt: string; hosted: readonly JudgmentReceipt[]; local: ShadowDecisionResult };
type Pins = { provider: string; hostedModel: string; localModelSha256: string };
type Arm = {
  prediction: "yes" | "no" | "review";
  scoreBounds: Interval;
  unresolved: string[];
};
const prob = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;
const unknown: Interval = [0, 1];
const digest = (x: unknown) => sha256Hex(canonicalJson(x));

/** Reuses the AST's min/max/NOT semantics; the bounds are not calibrated probabilities. */
function arm(program: Program, atoms: Map<string, Interval>, unresolved: string[], threshold: number): Arm {
  const walk = (expr: Program["ast"]): Interval => {
    if (expr.kind === "atom") return atoms.get(expr.name) ?? unknown;
    if (expr.kind === "not") {
      const [lo, hi] = walk(expr.expr);
      return [1 - hi, 1 - lo];
    }
    const a = walk(expr.left), b = walk(expr.right);
    const combine = expr.kind === "and" ? Math.min : Math.max;
    return [combine(a[0], b[0]), combine(a[1], b[1])];
  };
  const bounds = walk(program.ast);
  const a = decisionAt(bounds[0], threshold), b = decisionAt(bounds[1], threshold);
  return { prediction: a === b ? a : "review", scoreBounds: bounds, unresolved };
}

/** For trusted captures from the existing adapters. Digests bind identity, not authenticity. */
export async function replayProgramPair(program: Program, sample: Sample, pins: Pins, threshold: number) {
  if (!prob(threshold) || threshold <= .5 || !pins.provider || !pins.hostedModel ||
      !/^[0-9a-f]{64}$/.test(pins.localModelSha256) || typeof sample.excerpt !== "string" ||
      !sample.excerpt.trim() || sample.excerpt.length > 24000) throw Error("invalid replay inputs");

  const questions = programQuestions(program);
  const state = { excerpt: sample.excerpt };
  const [stateDigest, requestDigest, programDigest, questionDigests] = await Promise.all([
    digest(state),
    digest({ schema: "butler.typed-shadow/v1", mode: "shadow", source: sample.excerpt, questions }),
    digest({ task: program.task, formula: program.formula, questions }),
    Promise.all(questions.map(digest)),
  ]);
  if (!Array.isArray(sample.hosted) || sample.hosted.length !== questions.length) throw Error("incomplete hosted receipts");
  const receipts = new Map(sample.hosted.map(r => [r.question.name, r]));
  if (receipts.size !== questions.length) throw Error("duplicate hosted question");
  const local = sample.local;
  if (local?.schema !== "butler.typed-shadow/v1" || local.provider !== "own-decisions-shadow" ||
      local.advisoryOnly !== true || local.productionEligible !== false || local.requestDigest !== requestDigest ||
      !Array.isArray(local.answers) || local.answers.length !== questions.length ||
      !Array.isArray(local.reports) || local.reports.length !== 1) throw Error("invalid shadow envelope");
  const report = local.reports[0];
  if (!report || report.modelSha256 !== pins.localModelSha256 ||
      !Array.isArray(report.diagnostics) || (report.error ? report.diagnostics.length !== 0 :
        report.diagnostics.length !== questions.length)) throw Error("invalid shadow model receipt");

  const h = new Map<string, Interval>(), s = new Map<string, Interval>();
  const missingH: string[] = [], missingS: string[] = [];
  for (const [i, q] of questions.entries()) {
    const row = receipts.get(q.name);
    if (!row || row.provider !== pins.provider || row.model !== pins.hostedModel ||
        row.stateDigest !== stateDigest || canonicalJson(row.state) !== canonicalJson(state) ||
        row.questionDigest !== questionDigests[i] || canonicalJson(row.question) !== canonicalJson(q) ||
        row.answer?.name !== q.name || row.answer.kind !== "yesno") throw Error("hosted evidence mismatch");
    if (row.answer.refused === true) missingH.push(q.name);
    else if (!prob(row.answer.p) || (row.answer.refused !== undefined && row.answer.refused !== false)) {
      throw Error("invalid hosted probability");
    } else h.set(q.name, [row.answer.p, row.answer.p]);

    const refusal = local.answers[i];
    if (!refusal || refusal.name !== q.name || refusal.kind !== "yesno" || refusal.refused !== true ||
        Object.keys(refusal).sort().join(",") !== "kind,name,refused") throw Error("shadow answer must stay refused");
    if (report.error) { missingS.push(q.name); continue; }
    const d = report.diagnostics[i];
    if (!d || d.name !== q.name || d.kind !== "yesno" || typeof d.wouldAbstain !== "boolean" ||
        !d.probabilities || Object.keys(d.probabilities).sort().join(",") !== "no,yes") {
      throw Error("shadow question mismatch");
    }
    const { yes, no } = d.probabilities;
    if (!prob(yes) || !prob(no) || !prob(d.unknownProbability) || !prob(d.p) || !prob(d.confidence) ||
        Math.abs(d.p - yes) > 1e-6 || Math.abs(yes + no + d.unknownProbability - 1) > 1e-6 ||
        Math.abs(Math.max(yes, no, d.unknownProbability) - d.confidence) > 1e-6) {
      throw Error("invalid shadow probabilities");
    }
    if (d.wouldAbstain) missingS.push(q.name);
    else s.set(q.name, [yes, Math.max(yes, 1 - no)]);
  }

  return {
    schema: "butler.program-paired-replay/v1" as const, advisoryOnly: true as const,
    productionEligible: false as const, programDigest, stateDigest, requestDigest,
    pins: { ...pins }, threshold,
    hosted: arm(program, h, missingH, threshold),
    local: arm(program, s, missingS, threshold),
  };
}
