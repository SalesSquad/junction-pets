import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {spawnSync} from "node:child_process";
import {buildPortfolio, indexCapabilityObservations, searchPortfolio} from "../src/memory/portfolio.mjs";
import {portfolioAnswers} from "../src/memory/portfolioAnswers.ts";
import {lexicalRank} from "../src/memory/ranking.ts";

// The declared texts are the real ones from 24 December 2026, shortened.
const sha = "a".repeat(40), MANIFEST = "docs/agent/capabilities.json";
const repositories = {
  agents: {
    "agents.mac-dispatch": "Dispatch repo jobs (test / MLX / ANE classes) to the Mac fleet: MBP is the primary heavy host, per-host GPU lock, warm caches, JSON receipts.",
    "agents.nexus-mail-router": "Own mail router: the portfolio's SMTP router on conductor since the cutover, no paid relays.",
    "agents.artifact-registry": "Critical single-copy artifacts and their sole or primary locations. Read before asking the owner where an artifact lives.",
    "agents.openwa-health": "Health check of the messaging gateway that sends WhatsApp messages.",
  },
  "icloud-agent": {"icloud-agent.apple-connector": "Read-only connector to the owner's iCloud Drive."},
  conductor: {"conductor.axiom-gateway": "One address for our own model servers: OpenAI-compatible chat and embeddings gateway with failover."},
  "council-room-dashboard": {},
};
function documents() {
  const names = Object.keys(repositories);
  return [
    {schema_version: 1,
      projects: [{id: "infra", name: "Infrastructure", summary: "Machines and services"},
        {id: "unclassified", name: "Unclassified repository mappings", summary: "Repository identities observed in an inventory. A routing bucket, not a product."}],
      github_inventory: names.map((name, i) => ({name: "SalesSquad/" + name, provider_repository_id: String(i + 1),
        project_id: name === "council-room-dashboard" ? "unclassified" : "infra",
        mapping_status: name === "council-room-dashboard" ? "unclassified" : "source_document", archived: false, default_branch: "main"}))},
    {schema: "sales-squad.github-capability-source/v1", observed_at: "2026-12-24T08:00:00Z", repositories: names.map((name, i) => ({
      repo: "SalesSquad/" + name, id: i + 1, default_branch: "main", archived: false, head: sha, tree_sha: sha,
      source_refs: [{path: "README.md", blob_sha: sha}, ...(Object.keys(repositories[name]).length ? [{path: MANIFEST, blob_sha: sha,
        declared_ids: Object.keys(repositories[name]),
        declared_texts: Object.entries(repositories[name]).map(([id, text]) => `${id}: ${text}`),
        ...(name === "agents" ? {declared_evidence: {"agents.mac-dispatch": {level: "E2", observed_at: "2026-12-24T01:16:04.550759Z"},
          "agents.nowhere": {level: "E3", observed_at: null}}} : {})}] : [])]}))},
    {schema: "knowledge-os.repository-capability-review/v1", observedDate: "2026-12-24", rows: []},
  ];
}
const portfolio = buildPortfolio(...documents());
const ask = (query, options = {}, observations) => searchPortfolio(portfolio, {query, ...options}, portfolioAnswers, observations);

test("a question about something nobody has is answered with no, and the nearest rows stand apart", () => {
  for (const query of ["SAP S4HANA connector", "fax gateway for sending faxes"]) {
    const r = ask(query);
    assert.equal(r.matched, false, query);
    assert.deepEqual([r.answers, r.hits], [[], []]);
    assert.ok(r.nearest.length > 0 && r.nearest.length <= 5);
  }
  assert.deepEqual(ask("SAP S4HANA connector").nearest[0].missing, ["sap", "s4hana"]);
  assert.equal(ask("SAP S4HANA connector").nearest[0].id, "icloud-agent.apple-connector");
  const nothing = ask("zzqxv florbnitz");
  assert.deepEqual([nothing.matched, nothing.answers, nothing.nearest, nothing.hits], [false, [], [], []]);
});

test("an answer is a capability with its repository, manifest, text, evidence and score", () => {
  const observations = indexCapabilityObservations(JSON.stringify({repo: "SalesSquad/agents", capability_id: "agents.mac-dispatch",
    sha, observed_at: new Date(Date.now() - 1000).toISOString(), verified: true, exit_code: 0, evidence: "own check"}));
  const r = ask("how do we run tests on the Mac fleet", {}, observations);
  assert.equal(r.matched, true);
  const {score, evidence, ...row} = r.answers[0];
  assert.deepEqual(row, {kind: "capability", id: "agents.mac-dispatch", repo: "SalesSquad/agents", path: MANIFEST,
    text: repositories.agents["agents.mac-dispatch"], missing: ["run"]});
  assert.ok(score > 0.5 && score <= 1);
  assert.deepEqual([evidence.level, evidence.measuredAt, evidence.state, evidence.sha],
    ["E2", "2026-12-24T01:16:04.550759Z", "verified", sha]);
  assert.equal(ask("mail router").answers[0].evidence, null, "no evidence is not a weak kind of evidence");
  // Consumers of the repository view keep it, with the matching repository first.
  assert.equal(r.hits[0].repo, "SalesSquad/agents");
  assert.equal(r.hits[0].matchingSourceCount, 1);
  assert.equal(ask("Mac fleet tests", {summary: true}).hits[0].capabilityIds[0], "agents.mac-dispatch");
});

test("a Finnish question finds the English declaration", () => {
  assert.equal(ask("onko meillä oma sähköpostireititin eli SMTP-palvelin").answers[0].id, "agents.nexus-mail-router");
  assert.equal(ask("missä kriittiset yksittäiskappaleena olevat artefaktit sijaitsevat").answers[0].id, "agents.artifact-registry");
  const none = ask("kvanttiannealing-aikatauluttaja tekstiviestien lähetykseen");
  assert.equal(none.matched, false);
  assert.ok(none.nearest[0].missing.includes("kvanttiannealing"), "the caller reads its own words back");
});

test("a repository without a manifest is found by its name, not by its routing bucket", () => {
  const r = ask("council room dashboard");
  assert.deepEqual([r.matched, r.answers[0].kind, r.answers[0].repo, r.answers[0].id, r.answers[0].path],
    [true, "repository", "SalesSquad/council-room-dashboard", null, "README.md"]);
  assert.equal(ask("routing bucket inventory").matched, false);
});

test("an exact name wins over rows that only mention it", () => {
  assert.equal(ask("conductor").answers[0].repo, "SalesSquad/conductor");
  assert.equal(ask("agents.artifact-registry").answers[0].id, "agents.artifact-registry");
  assert.equal(ask("agents.artifact-registry").answers[0].score, 1);
});

test("one capability with all the words beats a repository that has them scattered", () => {
  const rows = [
    {names: ["iddy.apple-media"], text: "media bridge"}, {names: ["iddy.neural-routes"], text: "reuse routes"},
    {names: ["iddy.engine-intake"], text: "intake"}, {names: ["texty.coreml-ane"], text: "runs ops on the Apple Neural Engine"},
  ];
  assert.deepEqual(portfolioAnswers("apple neural engine", rows).filter(r => r.covered).map(r => r.row), [3]);
  assert.equal(portfolioAnswers("A-Solver", [{names: ["Solver"], text: "a solver"}, {names: ["A-Solver"], text: ""}])[0].row, 1);
});

test("a joined word is found where the parts stand apart, and only where both do", () => {
  const rows = [{names: ["agents.lip-sync"], text: "talking heads"}, {names: ["x.sync"], text: "file copies"}, {names: ["x.report-registry"], text: "report registry"},
    {names: ["x.compute-lane"], text: "lane that routes jobs"}, {names: ["x.review"], text: "bar chart"}, {names: ["x.lint"], text: "code style"}];
  const covered = q => portfolioAnswers(q, rows).filter(r => r.covered).map(r => r.row);
  assert.deepEqual(covered("lipsync"), [0]);
  assert.deepEqual(covered("barcode"), []);
  assert.deepEqual([covered("raporttirekisteri"), covered("laskentaväylä")], [[2], [3]]);
  assert.deepEqual([covered("olemassaolematonxyz"), covered("what do we have"), portfolioAnswers("lipsync", [])], [[], [], []]);
});

test("a hit names the capabilities that match; the full view keeps every declaration, the best first", () => {
  const summary = ask("critical artifact locations", {summary: true}).hits[0];
  assert.deepEqual([summary.capabilityIds, summary.capabilityCount], [["agents.artifact-registry"], 4]);
  const source = ask("critical artifact locations").hits[0].sources[0];
  assert.deepEqual([source.path, source.declaredIds.length, source.declaredIds[0]], [MANIFEST, 4, "agents.artifact-registry"]);
  assert.match(source.declaredTexts[0], /^agents\.artifact-registry: /);
  // A caller's own ranker orders repositories and says nothing about a match.
  const other = searchPortfolio(portfolio, {query: "critical artifact locations", summary: true}, lexicalRank);
  assert.deepEqual([other.hits[0].capabilityIds.length, "matched" in other], [4, false]);
});

test("asking inside one repository does not change what counts as covered", () => {
  assert.equal(ask("SAP S4HANA connector", {repo: "SalesSquad/icloud-agent"}).matched, false);
  assert.deepEqual(ask("mail router", {repo: "SalesSquad/conductor"}).hits, []);
  // Without words there is no question: the caller asked for a listing.
  const listing = searchPortfolio(portfolio, {repo: "SalesSquad/agents"}, portfolioAnswers);
  assert.deepEqual([listing.hits.length, "matched" in listing], [1, false]);
});

test("the command line prints the answer first, so a cut output still holds it", t => {
  const root = mkdtempSync(join(tmpdir(), "butler-answers-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const dir = "system/portfolio/", files = [dir + "registries/projects.json", dir + "source-projections/github-capability-source-20261224.json",
    dir + "source-projections/repository-capability-review-20261213.json"];
  const refs = documents().map((doc, i) => {
    const raw = Buffer.from(JSON.stringify(doc)), path = join(root, files[i]);
    mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, raw);
    return {path: files[i], blob_sha: createHash("sha1").update(`blob ${raw.length}\0`).update(raw).digest("hex")};
  });
  writeFileSync(join(root, dir, "source-projections/latest.json"), JSON.stringify({schema: "sales-squad.portfolio-source-projection-pointer/v1",
    capability_discovery_projection: {schema: "sales-squad.portfolio-capability-discovery-pointer/v1", source_revision: sha,
      registry: refs[0], catalog: refs[1], reviews: refs[2]}}));
  const run = query => spawnSync(process.execPath, ["--experimental-strip-types", new URL("../scripts/portfolio-knowledge.mjs", import.meta.url).pathname,
    "--notes-root", root, "--query", query, "--summary"], {encoding: "utf8"}).stdout;
  assert.match(run("mail router"), /^\{\s*"matched": true,\s*"answers": \[\s*\{\s*"kind": "capability",\s*"id": "agents\.nexus-mail-router"/);
  assert.match(run("SAP S4HANA connector"), /^\{\s*"matched": false,\s*"note": "No row covers [^"]*",\s*"answers": \[\],\s*"nearest": \[/);
});
