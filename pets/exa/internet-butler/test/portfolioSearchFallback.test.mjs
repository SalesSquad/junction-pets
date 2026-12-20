import test from "node:test";
import assert from "node:assert/strict";
import {expandPortfolioQuery, portfolioEvidenceRank, portfolioSearchRank} from "../src/memory/ranking.ts";

const doc = (id, text, declared = []) => ({
  id, text,
  portfolioFields: {repoAliases: [], projectAliases: [], declared, metadata: text, evidence: text},
});
const docs = [
  doc("SalesSquad/agents", "report registry for work reports; compute lane routes jobs; lip sync archive for talking heads", ["agents.report-registry", "agents.compute-vayla", "agents.lipsync-openweights"]),
  doc("SalesSquad/other", "unrelated solver geometry notes"),
];

test("exact queries keep the exact ranker result untouched", () => {
  assert.ok(portfolioEvidenceRank("report registry", docs).length > 0);
  assert.deepEqual(portfolioSearchRank("report registry", docs), portfolioEvidenceRank("report registry", docs));
  assert.equal(expandPortfolioQuery("compute", docs), "compute");
  assert.deepEqual(portfolioSearchRank("compute", docs), portfolioEvidenceRank("compute", docs));
});

test("zero-hit compound query is segmented against the corpus vocabulary", () => {
  assert.deepEqual(portfolioEvidenceRank("lipsync", docs), []);
  assert.equal(expandPortfolioQuery("lipsync", docs), "lip sync");
  assert.deepEqual(portfolioSearchRank("lipsync", docs), ["SalesSquad/agents"]);
});

test("zero-hit Finnish compounds use the curated synonym lane", () => {
  assert.deepEqual(portfolioEvidenceRank("raporttirekisteri", docs), []);
  assert.equal(expandPortfolioQuery("raporttirekisteri", docs), "report registry");
  assert.deepEqual(portfolioSearchRank("raporttirekisteri", docs), ["SalesSquad/agents"]);
  assert.equal(expandPortfolioQuery("laskentaväylä", docs), "compute lane");
  assert.deepEqual(portfolioSearchRank("laskentaväylä", docs), ["SalesSquad/agents"]);
});

test("unexpandable zero-hit query stays zero-hit", () => {
  assert.equal(expandPortfolioQuery("olemassaolematonxyz", docs), "olemassaolematonxyz");
  assert.deepEqual(portfolioSearchRank("olemassaolematonxyz", docs), []);
});

test("empty corpus never expands", () => {
  assert.deepEqual(portfolioSearchRank("lipsync", []), []);
});
