import test from "node:test";
import assert from "node:assert/strict";
import {buildPortfolio, searchPortfolio} from "../src/memory/portfolio.mjs";
import {lexicalRank, portfolioCapabilityOrder, portfolioEvidenceRank, portfolioSearchRank} from "../src/memory/ranking.ts";

// Ranker-level fixtures: a mega-repo doc whose capabilities share one
// record, versus a small repo whose record spreads the same query terms
// across different capabilities.
const megaCaps = [
  {id: "mega.zeta-tool", text: "mega.zeta-tool: Zeta geometry solver notes"},
  {id: "mega.report-registry", text: "mega.report-registry: Register a run report in the shared report registry and read back the index"},
  {id: "mega.alpha-tool", text: "mega.alpha-tool: Alpha widget polishing"},
];
const smallCaps = [
  {id: "small.catalog", text: "small.catalog: Read the registry and write a summary"},
  {id: "small.reporter", text: "small.reporter: Send the report to the owner"},
];
const doc = (id, caps) => {
  const evidence = caps.map(c => c.text).join(" ");
  return {id, text: evidence, portfolioFields: {
    repoAliases: [], projectAliases: [], declared: caps.map(c => c.id),
    metadata: id, evidence, capabilities: caps}};
};
const docs = [doc("mega", megaCaps), doc("small", smallCaps)];

test("capability concentration beats doc-level term spread", () => {
  // Both docs cover both query terms at doc level; only mega concentrates
  // them in one capability whose identifier names the query.
  assert.equal(portfolioEvidenceRank("report registry", docs)[0], "mega");
  assert.equal(portfolioSearchRank("report registry", docs)[0], "mega");
});

test("capability order puts the matching capability first, catalog order last", () => {
  const order = portfolioCapabilityOrder("report registry", docs);
  assert.equal(order.get("mega")[0], "mega.report-registry");
  assert.equal(order.get("mega").length, 3);
  assert.deepEqual(order.get("mega").slice(1), ["mega.zeta-tool", "mega.alpha-tool"]);
});

test("full text coverage in one capability beats single-term identifier matches", () => {
  // "apple neural engine": one capability whose declared text covers all
  // three terms must outrank capabilities that each match a single term
  // only in their identifier (the kb-apple-*/kb-*-neural failure mode).
  const texty = doc("texty", [
    {id: "texty.coreml-ane", text: "texty.coreml-ane: runs ops on the Apple Neural Engine under CPU_AND_NE"},
  ]);
  const iddy = doc("iddy", [
    {id: "iddy.apple-media", text: "iddy.apple-media: media bridge"},
    {id: "iddy.neural-routes", text: "iddy.neural-routes: reuse routes"},
    {id: "iddy.engine-intake", text: "iddy.engine-intake: intake"},
  ]);
  const pair = [iddy, texty];
  assert.equal(portfolioEvidenceRank("apple neural engine", pair)[0], "texty");
  assert.equal(portfolioCapabilityOrder("apple neural engine", pair).get("texty")[0], "texty.coreml-ane");
});

test("capability order follows the zero-hit expansion lane", () => {  assert.deepEqual(portfolioEvidenceRank("raporttirekisteri", docs), []);
  const order = portfolioCapabilityOrder("raporttirekisteri", docs);
  assert.equal(order.get("mega")[0], "mega.report-registry");
});

test("docs without capability fields keep the previous ranking", () => {
  const plain = docs.map(d => ({id: d.id, text: d.text, portfolioFields: {
    repoAliases: [], projectAliases: [], declared: d.portfolioFields.declared,
    metadata: d.portfolioFields.metadata, evidence: d.portfolioFields.evidence}}));
  // No capability lane: both docs still rank (order decided by the old
  // lanes), and the capability order is empty for every doc.
  assert.equal(portfolioEvidenceRank("report registry", plain).length, 2);
  const order = portfolioCapabilityOrder("report registry", plain);
  assert.deepEqual(order.get("mega"), []);
  assert.deepEqual(order.get("small"), []);
});

// Portfolio-level fixture: the same shape as the real catalog — one source
// record declaring many capabilities for the mega repo.
const sha = "a".repeat(40), other = "b".repeat(40);
function fixture() {
  const reg = {schema_version: 1,
    projects: [{id: "kernel", name: "Kernel"}, {id: "archive", name: "Archive"}],
    github_inventory: [
      {name: "SalesSquad/Mega", provider_repository_id: "1", project_id: "kernel", archived: false, default_branch: "main"},
      {name: "SalesSquad/Small", provider_repository_id: "2", project_id: "archive", archived: false, default_branch: "main"}]};
  const cap = {schema: "sales-squad.github-capability-source/v1", observed_at: "2026-12-04T23:19:05Z", repositories: [
    {repo: "SalesSquad/Mega", id: 1, default_branch: "main", archived: false, head: sha, tree_sha: sha,
     source_refs: [
       {path: "docs/filler.md", blob_sha: sha, bytes: 100,
        declared_ids: ["mega.filler-a", "mega.filler-b"],
        declared_texts: ["mega.filler-a: report registry forms", "mega.filler-b: report registry templates"]},
       {path: "docs/agent/capabilities.json", blob_sha: sha, bytes: 100,
        declared_ids: megaCaps.map(c => c.id), declared_texts: megaCaps.map(c => c.text)}]},
    {repo: "SalesSquad/Small", id: 2, default_branch: "main", archived: false, head: other, tree_sha: other,
     source_refs: [{path: "docs/agent/capabilities.json", blob_sha: other, bytes: 100,
       declared_ids: smallCaps.map(c => c.id), declared_texts: smallCaps.map(c => c.text)}]}]};
  const review = {schema: "knowledge-os.repository-capability-review/v1", observedDate: "2026-12-05", rows: []};
  return [reg, cap, review];
}

test("searchPortfolio surfaces the right capability at the top of the mega-repo hit", () => {
  const p = buildPortfolio(...fixture());
  const summary = searchPortfolio(p, {query: "report registry", summary: true}, portfolioSearchRank);
  assert.equal(summary.hits[0].repo, "SalesSquad/Mega");
  // The matching capability is declared in the second source, behind
  // filler capabilities whose texts also mention both terms: only the
  // global capability order can put it first in summary mode.
  assert.equal(summary.hits[0].capabilityIds[0], "mega.report-registry");
  const full = searchPortfolio(p, {query: "report registry"}, portfolioSearchRank);
  const capSource = full.hits[0].sources.find(s => s.declaredIds.includes("mega.report-registry"));
  assert.equal(capSource.declaredIds[0], "mega.report-registry");
  assert.equal(capSource.declaredTexts[0].startsWith("mega.report-registry: "), true);
  // The capability set is unchanged — only the order improved.
  const baseline = searchPortfolio(p, {query: "report registry", summary: true}, lexicalRank);
  const setOf = h => [...h.capabilityIds].sort();
  assert.deepEqual(setOf(summary.hits.find(h => h.repo === "SalesSquad/Mega")),
    setOf(baseline.hits.find(h => h.repo === "SalesSquad/Mega")));
});

test("searchPortfolio without a capability-aware ranker keeps source order", () => {
  const p = buildPortfolio(...fixture());
  const h = searchPortfolio(p, {query: "report registry", summary: true}, lexicalRank).hits
    .find(x => x.repo === "SalesSquad/Mega");
  assert.notEqual(h.capabilityIds[0], "mega.report-registry");
});
