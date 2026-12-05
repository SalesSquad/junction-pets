// Opt-in local Chromium check: run after root and Butler npm ci.
// Uses a new browser context, synthetic payloads and loopback only.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false, logLevel: "silent",
  server: { host: "127.0.0.1", port: 0 },
  plugins: [{ name: "council-test-page", configureServer(s) {
    s.middlewares.use("/__council_test", (_req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.end("<!doctype html><title>Synthetic council test</title>");
    });
  }}],
});
let browser;
try {
  await server.listen();
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  browser = await chromium.launch({ headless: true, executablePath: process.env.COUNCIL_TEST_BROWSER || undefined });
  const context = await browser.newContext();
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  async function tab() {
    const page = await context.newPage();
    await page.goto(origin + "/__council_test");
    await page.evaluate(async () => {
      const { openLocalStores } = await import("/src/lib/store.ts");
      const { Council } = await import("/src/lib/council.ts");
      const state = await openLocalStores();
      if (!state.persistent) throw new Error("real IndexedDB required");
      window.testStore = state.councilStore;
      window.testCouncil = new Council(state.councilStore);
      await window.testCouncil.init();
    });
    return page;
  }
  const first = await tab(), stale = await tab();
  await first.evaluate(() => window.testCouncil.setGrant("action.send", "deny"));
  const staleResult = await stale.evaluate(async () => {
    let grant = false, action = false;
    try { await window.testCouncil.setGrant("action.send", "allow"); } catch (e) { grant = /stale council receipt tail/.test(String(e)); }
    try { await window.testCouncil.checkAction("action.send", "synthetic stale", true); } catch (e) { action = /stale council receipt tail/.test(String(e)); }
    return { grant, action };
  });
  assert.deepEqual(staleResult, { grant: true, action: true });
  const fresh = await tab();
  const rollback = await fresh.evaluate(async () => {
    const c = window.testCouncil, store = window.testStore, prior = c.getReceipts().at(-1);
    // Queue a valid next receipt, then trigger a synchronous DataCloneError in put.
    // The transaction must abort and retain neither changed grants nor orphan receipt.
    let rejected = false;
    try {
      await store.commitGrant({ ...c.getGrants(), "action.send": () => {} }, {
        ...prior, seq: prior.seq + 1, prevHash: prior.hash, hash: "f".repeat(64),
        kind: "grant", subject: "synthetic fault",
      });
    } catch (e) { rejected = /DataCloneError|could not be cloned/i.test(String(e)); }
    const state = await store.loadState();
    return { rejected, mode: state.grants["action.send"], receipts: state.receipts.length };
  });
  assert.deepEqual(rollback, { rejected: true, mode: "deny", receipts: 1 });
  const reopened = await tab();
  const verified = await reopened.evaluate(async () => {
    const c = window.testCouncil;
    const result = await c.checkAction("action.send", "synthetic reopened", true);
    return { denied: !result.allowed, chain: await c.verifyChain(), count: c.getReceipts().length };
  });
  assert.deepEqual(verified, { denied: true, chain: null, count: 2 });
  console.log(JSON.stringify({ browser: browser.version(), staleResult, rollback, verified, persistent: true }));
  await context.close();
} finally {
  await browser?.close();
  await server.close();
}
