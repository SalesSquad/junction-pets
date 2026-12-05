import { openDB, type IDBPDatabase } from "idb";
import type { OutcomeLedger } from "./butler.ts";
import { MemoryCouncilStore, type CouncilStore, type Receipt } from "./council.ts";
import type { Capability, GrantMode } from "./types.ts";

/**
 * Local-first persistence: grants, the receipt chain and learned source outcomes live in
 * IndexedDB on this device. Nothing here is synced anywhere.
 */

interface Outcome {
  domain: string;
  approved: number;
  rejected: number;
}

const DB_NAME = "internet-butler";

async function open(): Promise<IDBPDatabase | null> {
  if (typeof indexedDB === "undefined") return null;
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore("kv");
      db.createObjectStore("receipts", { keyPath: "seq" });
      db.createObjectStore("outcomes", { keyPath: "domain" });
    },
  });
}

class IdbCouncilStore implements CouncilStore {
  private db: IDBPDatabase;
  constructor(db: IDBPDatabase) {
    this.db = db;
  }
  async loadState() {
    const tx = this.db.transaction(["kv", "receipts"], "readonly");
    const [grants, receipts] = await Promise.all([
      tx.objectStore("kv").get("grants"),
      tx.objectStore("receipts").getAll(),
      tx.done,
    ]);
    return { grants: (grants ?? {}) as Partial<Record<Capability, GrantMode>>, receipts: receipts as Receipt[] };
  }
  async commitGrant(grants: Record<Capability, GrantMode>, receipt: Receipt) {
    await this.writeReceipt(receipt, grants);
  }
  async appendReceipt(receipt: Receipt) {
    await this.writeReceipt(receipt);
  }
  private async writeReceipt(receipt: Receipt, grants?: Record<Capability, GrantMode>) {
    // All writers serialize against the persisted receipt tail, including
    // separate tabs. A stale snapshot cannot append at a newer sequence.
    const tx = this.db.transaction(["kv", "receipts"], "readwrite");
    const done = tx.done;
    void done.catch(() => undefined);
    try {
      const receipts = tx.objectStore("receipts");
      const cursor = await receipts.openCursor(null, "prev");
      const previous = cursor?.value as Receipt | undefined;
      if (receipt.seq !== (previous?.seq ?? 0) + 1 || receipt.prevHash !== (previous?.hash ?? "0".repeat(64))) {
        throw new Error("stale council receipt tail");
      }
      const add = receipts.add(receipt);
      void add.catch(() => undefined);
      // A synchronous clone failure in put must also roll back queued add.
      if (grants) await Promise.all([add, tx.objectStore("kv").put(grants, "grants"), done]);
      else await Promise.all([add, done]);
    } catch (error) {
      try { tx.abort(); } catch { /* transaction may already have aborted */ }
      await done.catch(() => undefined);
      throw error;
    }
  }
}

class IdbOutcomeLedger implements OutcomeLedger {
  private cache = new Map<string, Outcome>();
  private db: IDBPDatabase | null;
  constructor(db: IDBPDatabase | null) {
    this.db = db;
  }
  async init() {
    if (!this.db) return;
    for (const o of (await this.db.getAll("outcomes")) as Outcome[]) this.cache.set(o.domain, o);
  }
  /** Small, bounded ranking bonus from sources the user approved before. */
  bonus(domain: string): number {
    const o = this.cache.get(domain);
    if (!o) return 0;
    return Math.max(-0.1, Math.min(0.1, 0.02 * (o.approved - o.rejected)));
  }
  async record(domains: string[], approved: boolean) {
    for (const domain of domains) {
      const o = this.cache.get(domain) ?? { domain, approved: 0, rejected: 0 };
      const next = { ...o, approved: o.approved + (approved ? 1 : 0), rejected: o.rejected + (approved ? 0 : 1) };
      this.cache.set(domain, next);
      await this.db?.put("outcomes", next);
    }
  }
}

export async function openLocalStores(): Promise<{ councilStore: CouncilStore; outcomes: IdbOutcomeLedger; persistent: boolean }> {
  const db = await open().catch(() => null);
  const outcomes = new IdbOutcomeLedger(db);
  await outcomes.init();
  return { councilStore: db ? new IdbCouncilStore(db) : new MemoryCouncilStore(), outcomes, persistent: !!db };
}

export async function wipeLocalData(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
