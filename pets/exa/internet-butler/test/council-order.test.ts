import assert from "node:assert/strict";
import { test } from "node:test";
import { Council, MemoryCouncilStore, sha256Hex, canonicalJson, type Receipt } from "../src/lib/council.ts";
import type { Capability, GrantMode } from "../src/lib/types.ts";

test("concurrent grants, revocation and subsequent decisions retain invocation order", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  class Delayed extends MemoryCouncilStore {
    override async commitGrant(grants: Record<Capability, GrantMode>, receipt: Receipt) {
      if (grants["exa.search"] === "allow") await gate;
      await super.commitGrant(grants, receipt);
    }
  }
  const store = new Delayed();
  const council = new Council(store);
  await council.init();
  const allow = council.setGrant("exa.search", "allow");
  const revoke = council.setGrant("exa.search", "deny");
  const search = council.checkEgress("exa.search", "request", { query: "public" });
  release();
  const [a, b, d] = await Promise.all([allow, revoke, search]);
  assert.equal(d.allowed, false);
  assert.deepEqual([a.kind, b.kind, d.receipt.kind], ["grant", "revoke", "denied"]);
  assert.deepEqual(council.getReceipts().map((r) => r.seq), [1, 2, 3]);
  assert.equal(await council.verifyChain(), null);
  const reloaded = new Council(store);
  await reloaded.init();
  assert.equal(reloaded.getGrants()["exa.search"], "deny");
  assert.equal((await reloaded.checkEgress("exa.search", "after reload", {})).allowed, false);
});

test("action grant is read in queue order and hash binds invocation payload", async () => {
  const c = new Council(new MemoryCouncilStore());
  await c.init();
  const revoke = c.setGrant("action.send", "deny");
  const payload = { body: "before" };
  const action = c.checkAction("action.send", "action", true, payload);
  payload.body = "after";
  await revoke;
  const result = await action;
  assert.equal(result.allowed, false);
  assert.equal(result.receipt.payloadHash, await sha256Hex(canonicalJson({ body: "before" })));
  assert.equal(await c.verifyChain(), null);
});

test("failed grant persistence is fail-closed in the current Council and queue recovers", async () => {
  class Faulty extends MemoryCouncilStore {
    override async commitGrant(grants: Record<Capability, GrantMode>, receipt: Receipt) {
      if (grants["action.send"] === "allow") throw new Error("storage failed");
      await super.commitGrant(grants, receipt);
    }
  }
  const c = new Council(new Faulty());
  await c.init();
  await assert.rejects(c.setGrant("action.send", "allow"), /storage failed/);
  assert.equal((await c.checkAction("action.send", "action", true)).allowed, false);
  await c.setGrant("action.send", "ask");
  assert.equal((await c.checkAction("action.send", "action", false)).allowed, false);
  assert.equal((await c.checkAction("action.send", "action", true)).allowed, true);
  assert.equal(await c.verifyChain(), null);
});

test("unknown persisted action grant is never authorization", async () => {
  const store = new MemoryCouncilStore();
  store.grants["action.send"] = "unexpected" as GrantMode;
  const c = new Council(store);
  await c.init();
  assert.equal((await c.checkAction("action.send", "action", true)).allowed, false);
});

test("failed escalation does not persist grant or orphan receipt across reload", async () => {
  class Faulty extends MemoryCouncilStore {
    override async commitGrant(grants: Record<Capability, GrantMode>, receipt: Receipt) {
      if (grants["action.send"] === "allow") throw new Error("transaction aborted");
      await super.commitGrant(grants, receipt);
    }
  }
  const store = new Faulty();
  const c = new Council(store);
  await c.init();
  await c.setGrant("action.send", "deny");
  await assert.rejects(c.setGrant("action.send", "allow"), /transaction aborted/);
  const reopened = new Council(store);
  await reopened.init();
  assert.equal(reopened.getGrants()["action.send"], "deny");
  assert.equal(reopened.getReceipts().length, 1);
  assert.equal((await reopened.checkAction("action.send", "action", true)).allowed, false);
});

test("stale Council cannot persist permission state or authorize a later action", async () => {
  const store = new MemoryCouncilStore();
  const one = new Council(store), stale = new Council(store);
  await Promise.all([one.init(), stale.init()]);
  await one.setGrant("action.send", "deny");
  await assert.rejects(stale.setGrant("action.send", "allow"), /stale council receipt tail/);
  await assert.rejects(stale.checkAction("action.send", "stale", true), /stale council receipt tail/);
  const fresh = new Council(store);
  await fresh.init();
  assert.equal(fresh.getGrants()["action.send"], "deny");
  assert.equal(fresh.getReceipts().length, 1);
  assert.equal(await fresh.verifyChain(), null);
});

test("listener failure cannot invalidate a committed grant", async () => {
  const store = new MemoryCouncilStore(), c = new Council(store);
  await c.init();
  const remove = c.onChange(() => { throw new Error("UI failure"); });
  const result = await c.setGrant("action.send", "deny");
  remove();
  assert.equal(result.kind, "revoke");
  assert.equal(c.getGrants()["action.send"], "deny");
  assert.equal((await store.loadState()).grants["action.send"], "deny");
  assert.equal(await c.verifyChain(), null);
});

test("failed local revoke is not silently persisted by another grant", async () => {
  class Faulty extends MemoryCouncilStore {
    override async commitGrant(grants: Record<Capability, GrantMode>, receipt: Receipt) {
      if (receipt.capability === "action.send") throw new Error("transaction aborted");
      await super.commitGrant(grants, receipt);
    }
  }
  const store = new Faulty(), c = new Council(store);
  await c.init();
  await assert.rejects(c.setGrant("action.send", "deny"), /transaction aborted/);
  assert.equal(c.getGrants()["action.send"], "deny");
  await c.setGrant("exa.search", "deny");
  assert.equal((await store.loadState()).grants["action.send"], "ask");
  assert.equal(c.getGrants()["action.send"], "deny");
  assert.equal((await c.checkAction("action.send", "local hold", true)).allowed, false);
});

