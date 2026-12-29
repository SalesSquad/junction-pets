import assert from "node:assert/strict";
import { test } from "node:test";

// Run the relay without keys: it must report that and refuse to forward anything.
delete process.env.EXA_API_KEY;
delete process.env.TYPESAFE_API_KEY;
process.env.EXA_API_KEY = "";
process.env.TYPESAFE_API_KEY = "";
process.env.EXA_MCP_FALLBACK = "0";
process.env.OPENAI_API_KEY = "";
process.env.OPENAI_ENV_FILE = "/nonexistent/openai.env";
process.env.TYPESAFE_ENV_FILE = "/nonexistent/typesafe.env";
process.env.VERDA_INFERENCE_KEY = "";
// This solution is a standalone workspace with its own dependencies
// (solutions/exa-then-now-next/package.json). Under the repo-wide `npm test`
// they are not installed, so skip instead of failing the root gate.
const depsInstalled = await import("@typesafe-ai/sdk").then(() => true, () => false);
const skip = depsInstalled ? false : "run `npm ci` in solutions/exa-then-now-next to execute the relay test";
const { createRelay } = depsInstalled ? await import("../relay/server.mjs") : {};

test("relay without keys: health reports missing services and endpoints return 503", { skip }, async () => {
  const server = createRelay().listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { exa: false, typesafe: false, decisions: [], panel: [], monitor: false });
    const post = (p, b) => fetch(`${base}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    // What the agent knows and what it is, for other agents: served without any key.
    const knowledge = await (await fetch(`${base}/api/knowledge`)).json();
    assert.ok(knowledge.collected.some((k) => k.id === "catalog" && k.count > 0) && knowledge.live.length === 2);
    const card = await (await fetch(`${base}/api/agent/card`)).json();
    assert.equal(card.ask.path, "/api/agent/ask");
    assert.deepEqual(card.ask.readiness, {hostedConfigured:false,privateConfigured:false,providerLivenessVerified:false,scope:"configuration-only"});
    for(const priv of [false,true]){
      const ask = await post("/api/agent/ask", {question:"What was the Exampleton parking fee on 2026-06-01?",date:"2026-06-01",private:priv,steps:false});
      assert.equal(ask.status,200);const result=await ask.json();
      assert.equal(result.covered,false);assert.equal(result.decisionStatus,"provider_unavailable");assert.equal(result.downstreamStatus,503);assert.equal(result.reviewNeeded,true);assert.equal(result.private,priv);assert.equal(Object.hasOwn(result,"answer"),false);assert.equal(Object.hasOwn(result,"evidence"),false);
      assert.doesNotMatch(result.suggestion,/search the live web|api\/exa\/search/i);
      if(priv)assert.match(result.suggestion,/keep this request private/i);
    }
    const invalid=await post("/api/agent/ask",{question:"Synthetic question only",date:"2026-02-30",steps:false});assert.equal(invalid.status,400);assert.equal((await invalid.json()).decisionStatus,"invalid_request");
    assert.equal((await post("/api/exa/search", { query: "x" })).status, 503);
    assert.equal((await post("/api/typesafe/judge", { state: "x", questions: { a: { type: "noul", instructions: "?" } } })).status, 503);
    assert.equal((await post("/api/decide", { provider: "openai", state: {}, questions: [{ kind: "yesno", name: "a", instructions: "?" }] })).status, 503);
    assert.equal((await post("/api/timetravel", { question: "bumped flight", eventDate: "2021-06-10" })).status, 503);
    assert.equal((await post("/api/announced", { title: "14 CFR 250.5 — denied boarding compensation (US)" })).status, 503);
    assert.equal((await post("/api/catalog/search", { query: "bumped flight" })).status, 503);
    // A provision reference from the browser must have one of the three known shapes.
    assert.equal((await post("/api/timetravel", { question: "bumped flight", eventDate: "2021-06-10", ref: { source: "ecfr", title: 14, part: "../250", section: "250.5" } })).status, 400);
    assert.equal((await post("/api/timetravel", { question: "bumped flight", eventDate: "2021-06-10", ref: { source: "file", path: "/etc/passwd" } })).status, 400);
    assert.equal((await post("/api/official", { url: "https://example.com/law" })).status, 400);
    assert.equal((await post("/api/radar/monitor", { topic: "denied boarding" })).status, 503);
    assert.equal((await post("/api/nope", {})).status, 404);
    const big = await fetch(`${base}/api/exa/search`, { method: "POST", body: "x".repeat(300 * 1024) }).catch(() => null);
    assert.ok(!big || big.status === 413 || big.status === 503);
  } finally {
    server.close();
  }
});

test("parses keyless MCP search blocks and keeps highlights verbatim", async () => {
  const { parseMcpResults } = await import("../relay/exa-mcp.mjs");
  const text = [
    "Title: Rent rules | Example Gov",
    "URL: https://gov.example/rent",
    "Published: 2025-05-18T02:23:53.000Z",
    "Author: Housing Office",
    "Highlights:",
    "## When rent can be increased",
    "",
    "A landlord must give 60 days' written notice.",
    "...",
    "| a | b |",
    "| --- | --- |",
    "",
    "---",
    "",
    "Title: Tenant guide",
    "URL: https://tenants.example/guide",
    "Published: N/A",
    "Author: N/A",
    "Highlights:",
    "Notice periods depend on the lease term.",
  ].join("\n");
  const r = parseMcpResults(text);
  assert.equal(r.length, 2);
  assert.equal(r[0].url, "https://gov.example/rent");
  assert.equal(r[0].publishedDate, "2025-05-18T02:23:53.000Z");
  assert.equal(r[0].highlights.length, 2);
  assert.match(r[0].highlights[0], /60 days' written notice\.$/);
  assert.equal(r[1].publishedDate, undefined);
  assert.equal(r[1].highlights[0], "Notice periods depend on the lease term.");
});

test("Exa webhook signatures: valid accepted, tampered rejected", { skip }, async () => {
  const { verifyExaSignature } = await import("../relay/server.mjs");
  const { createHmac } = await import("node:crypto");
  const raw = JSON.stringify({ monitorId: "m1", items: [] });
  const sig = createHmac("sha256", "s3cret").update(`1700000000.${raw}`).digest("hex");
  assert.equal(verifyExaSignature(`t=1700000000,v1=${sig}`, raw, "s3cret"), true);
  assert.equal(verifyExaSignature(`t=1700000000,v1=${sig}`, raw + " ", "s3cret"), false);
  assert.equal(verifyExaSignature(undefined, raw, "s3cret"), false);
});
