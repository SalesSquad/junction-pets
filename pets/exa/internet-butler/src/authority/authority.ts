/**
 * Independent action authority for agent errands, after BankMatch ADR-002 and Kättely.
 *
 *  evidence.read   search and read public sources
 *  claim.propose   compile a claim into a versioned proposal
 *  claim.approve   a person approves one proposal digest for one executor (device-signed proof)
 *  claim.execute   submit the approved proposal to the receiver
 *  mandate.revoke  withdraw a grant
 *
 * None implies another. Unmapped tools fail closed. Approval binds to the proposal digest, so any
 * change after approval invalidates it. Everything is rechecked at execution. Retries with the same
 * idempotency key return the original attempt and receipt; an unknown outcome stays unknown.
 * Every write appends a receipt to a hash-chained ledger.
 */
import { canonicalJson, sha256Hex } from "../lib/council.ts";

export type Action = "evidence.read" | "claim.propose" | "claim.approve" | "claim.execute" | "mandate.revoke";

export interface OperationSpec {
  action: Action;
  effect: "none" | "local" | "external";
  reversal: "not_applicable" | "reversible" | "irreversible";
  risk: "low" | "medium" | "high";
  idempotent: boolean;
  /** Output contains third-party text that must be treated as data, never as instructions. */
  untrustedContent: boolean;
}

/** The tool-to-action contract. It maps tools; it grants nothing. */
export const OPERATIONS: Readonly<Record<string, OperationSpec>> = Object.freeze({
  "exa.search": { action: "evidence.read", effect: "external", reversal: "not_applicable", risk: "low", idempotent: true, untrustedContent: true },
  "exa.contents": { action: "evidence.read", effect: "external", reversal: "not_applicable", risk: "low", idempotent: true, untrustedContent: true },
  "typesafe.judge": { action: "evidence.read", effect: "external", reversal: "not_applicable", risk: "low", idempotent: true, untrustedContent: false },
  "warrant.compile": { action: "claim.propose", effect: "local", reversal: "reversible", risk: "low", idempotent: true, untrustedContent: true },
  "warrant.approve": { action: "claim.approve", effect: "local", reversal: "reversible", risk: "medium", idempotent: true, untrustedContent: false },
  "warrant.send": { action: "claim.execute", effect: "external", reversal: "irreversible", risk: "high", idempotent: true, untrustedContent: false },
  "mandate.revoke": { action: "mandate.revoke", effect: "local", reversal: "irreversible", risk: "low", idempotent: true, untrustedContent: false },
});

export class AuthorityError extends Error {}

/** Fail closed: a tool without an explicit mapping cannot be dispatched. */
export function actionFor(tool: string): OperationSpec {
  const op = OPERATIONS[tool];
  if (!op) throw new AuthorityError(`tool "${tool}" has no action mapping; refused before dispatch`);
  return op;
}

// ---------- records ----------

/** RFC 9396-style authorization detail: what, for whom, why. */
export interface AuthorizationDetail {
  type: "warrant_claim";
  actions: Action[];
  locations: string[]; // the audience: receivers this grant may submit to
  purpose: string;
}

export interface AgentGrant {
  jti: string;
  principal: string; // pseudonymous person reference
  authorization_details: AuthorizationDetail[];
  notBefore: string;
  expiresAt: string;
  limits: { maxExecutions: number };
}

export interface Proposal {
  id: string;
  version: number;
  receiver: string;
  /** The claim's content (e.g. the signed Warrant artifact or its core). */
  body: unknown;
  createdAt: string;
  expiresAt: string;
}

export interface Authorization {
  proposalId: string;
  principal: string;
  grantId: string;
  grantDigest: string;
  proposalDigest: string;
  executor: string;
  approvedAt: string;
  expiresAt: string;
  /** Device-signed approval over the digest; stands in for a WebAuthn assertion with user verification. */
  proof: { alg: "Ed25519" | "ECDSA-P256"; publicKey: JsonWebKey; signature: string; userVerified: boolean };
}

export type AttemptStatus = "accepted" | "rejected" | "unknown";

export interface ExecutionAttempt {
  idempotencyKey: string;
  proposalDigest: string;
  authorizationDigest: string;
  status: AttemptStatus;
  receiverReference?: string;
  receiptSeq: number;
}

export interface LedgerReceipt {
  seq: number;
  at: string;
  kind: "proposed" | "approved" | "executed" | "denied" | "revoked";
  subject: string;
  digest?: string;
  prevHash: string;
  hash: string;
}

// ---------- helpers ----------

const b64u = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const enc = (s: string) => new TextEncoder().encode(s);
const signAlg = (alg: Authorization["proof"]["alg"]) => (alg === "Ed25519" ? { name: "Ed25519" } : { name: "ECDSA", hash: "SHA-256" });
const keyAlg = (alg: Authorization["proof"]["alg"]) => (alg === "Ed25519" ? { name: "Ed25519" } : { name: "ECDSA", namedCurve: "P-256" });

export const proposalDigest = (p: Proposal) => sha256Hex(canonicalJson(p));
const approvalMessage = (a: Omit<Authorization, "proof">) => canonicalJson(a);
const grantDigest = (g: AgentGrant) => sha256Hex(canonicalJson(g));
const authDigest = (a: Authorization) => sha256Hex(canonicalJson(a));
function validInstant(x: unknown): x is string {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)) return false;
  const d = new Date(x);
  return Number.isFinite(d.getTime()) && d.toISOString() === (x.includes(".") ? x : x.replace(/Z$/, ".000Z"));
}
function invalidProposal(p: Proposal, now: Date): string | null {
  if (!p || typeof p.id !== "string" || !p.id || typeof p.receiver !== "string" || !p.receiver ||
      !Number.isSafeInteger(p.version) || p.version < 1 || !validInstant(p.createdAt) || !validInstant(p.expiresAt)) return "invalid proposal";
  if (new Date(p.createdAt) > now || new Date(p.createdAt) >= new Date(p.expiresAt)) return "invalid proposal validity";
  if (now >= new Date(p.expiresAt)) return "proposal expired";
  return null;
}

// ---------- the authority ----------

export interface SendFn {
  (proposal: Proposal, idempotencyKey: string): Promise<{ status: AttemptStatus; reference?: string }>;
}

export class Authority {
  private receipts: LedgerReceipt[] = [];
  private attempts = new Map<string, ExecutionAttempt>();
  private executions = new Map<string, number>(); // grant jti -> count
  private revoked = new Set<string>();
  private readonly now: () => Date;
  // This is a trusted in-process prototype. A valid self-supplied public key
  // is NOT a registered device. Only locally issued approvals can execute.
  private issuedApprovals = new Set<string>();
  private usedApprovals = new Set<string>();
  private attemptGrants = new Map<string, string>();
  private receiptQueue: Promise<unknown> = Promise.resolve();
  private executionQueue: Promise<unknown> = Promise.resolve();

  constructor(now: () => Date = () => new Date()) {
    this.now = now;
  }

  ledger(): readonly LedgerReceipt[] {
    return structuredClone(this.receipts);
  }

  private async append(kind: LedgerReceipt["kind"], subject: string, digest?: string): Promise<LedgerReceipt> {
    const next = this.receiptQueue.then(async () => {
      const last = this.receipts.at(-1);
      const unsigned = { seq: (last?.seq ?? 0) + 1, at: this.now().toISOString(), kind, subject, digest, prevHash: last?.hash ?? "0".repeat(64) };
      const r = { ...unsigned, hash: await sha256Hex(canonicalJson(unsigned)) };
      this.receipts.push(r);
      return structuredClone(r);
    });
    this.receiptQueue = next.catch(() => undefined);
    return next;
  }

  /** Check that the grant permits `action` towards `receiver` right now. Returns the reason when it does not. */
  check(grant: AgentGrant, action: Action, receiver?: string): string | null {
    const t = this.now();
    if (!grant || typeof grant.jti !== "string" || !grant.jti || typeof grant.principal !== "string" || !grant.principal ||
        !validInstant(grant.notBefore) || !validInstant(grant.expiresAt) || new Date(grant.notBefore) >= new Date(grant.expiresAt) ||
        !Number.isSafeInteger(grant.limits?.maxExecutions) || grant.limits.maxExecutions < 1 ||
        !Array.isArray(grant.authorization_details) || grant.authorization_details.some(d => !d || d.type !== "warrant_claim" ||
          !Array.isArray(d.actions) || !Array.isArray(d.locations) || d.locations.some(x => typeof x !== "string" || !x) ||
          typeof d.purpose !== "string" || !d.purpose)) return "invalid grant";
    if (this.revoked.has(grant.jti)) return `grant ${grant.jti} is revoked`;
    if (t < new Date(grant.notBefore)) return "grant not yet valid";
    if (t >= new Date(grant.expiresAt)) return "grant expired";
    const detail = grant.authorization_details.find((d) => d.actions.includes(action) && (!receiver || d.locations.includes(receiver)));
    if (!detail) return `grant does not include ${action}${receiver ? ` for ${receiver}` : ""}`;
    return null;
  }

  async propose(grant: AgentGrant, p: Proposal): Promise<{ proposal: Proposal; digest: string }> {
    grant = structuredClone(grant); p = structuredClone(p);
    const why = invalidProposal(p, this.now()) ?? this.check(grant, "claim.propose", p.receiver);
    if (why) {
      await this.append("denied", `propose ${p.id}: ${why}`);
      throw new AuthorityError(why);
    }
    const digest = await proposalDigest(p);
    await this.append("proposed", `${p.id} v${p.version} for ${p.receiver}`, digest);
    return { proposal: p, digest };
  }

  /** The person approves exactly this proposal version for this executor; the device key signs the digest. */
  async approve(grant: AgentGrant, p: Proposal, device: { keyPair: CryptoKeyPair; alg: Authorization["proof"]["alg"] }, userVerified: boolean, ttlMinutes = 60): Promise<Authorization> {
    grant = structuredClone(grant); p = structuredClone(p);
    const why = invalidProposal(p, this.now()) ?? this.check(grant, "claim.approve", p.receiver) ??
      (userVerified === true ? null : "approval requires user verification") ??
      (Number.isSafeInteger(ttlMinutes) && ttlMinutes > 0 && ttlMinutes <= 1440 ? null : "invalid approval TTL");
    if (why) {
      await this.append("denied", `approve ${p.id}: ${why}`);
      throw new AuthorityError(why);
    }
    const t = this.now();
    const core = { proposalId: p.id, principal: grant.principal, grantId: grant.jti, grantDigest: await grantDigest(grant),
      proposalDigest: await proposalDigest(p), executor: p.receiver, approvedAt: t.toISOString(),
      expiresAt: new Date(Math.min(t.getTime() + ttlMinutes * 60_000, new Date(grant.expiresAt).getTime(), new Date(p.expiresAt).getTime())).toISOString() };
    const signature = b64u(await crypto.subtle.sign(signAlg(device.alg), device.keyPair.privateKey, enc(approvalMessage(core))));
    const publicKey = await crypto.subtle.exportKey("jwk", device.keyPair.publicKey);
    const auth: Authorization = { ...core, proof: { alg: device.alg, publicKey, signature, userVerified } };
    const digest = await authDigest(auth);
    // Re-check after asynchronous signature generation; no approval may be
    // introduced after a grant was revoked while signing.
    const recheck = this.check(grant, "claim.approve", p.receiver) ?? invalidProposal(p, this.now());
    if (recheck || this.now() >= new Date(core.expiresAt)) {
      await this.append("denied", `approve ${p.id}: ${recheck ?? "approval expired"}`);
      throw new AuthorityError(recheck ?? "approval expired");
    }
    await this.append("approved", `${p.id} v${p.version}`, core.proposalDigest);
    this.issuedApprovals.add(digest);
    return structuredClone(auth);
  }

  /** In-process serialization: no duplicate send, grant oversubscription or
   * receipt fork even when requests arrive concurrently. Not a durable
   * distributed executor: do not expose this prototype to untrusted clients.
   */
  execute(grant: AgentGrant, p: Proposal, auth: Authorization, idempotencyKey: string, send: SendFn): Promise<ExecutionAttempt> {
    const g = structuredClone(grant), proposed = structuredClone(p), approval = structuredClone(auth);
    const result = this.executionQueue.then(() => this.executeOne(g, proposed, approval, idempotencyKey, send));
    this.executionQueue = result.catch(() => undefined);
    return result;
  }

  private async executeOne(grant: AgentGrant, p: Proposal, auth: Authorization, idempotencyKey: string, send: SendFn): Promise<ExecutionAttempt> {
    if (typeof idempotencyKey !== "string" || !idempotencyKey || idempotencyKey.length > 256) throw new AuthorityError("invalid idempotency key");
    const digest = await proposalDigest(p), ad = await authDigest(auth), gd = await grantDigest(grant);
    const prior = this.attempts.get(idempotencyKey);
    if (prior) {
      if (prior.proposalDigest !== digest || prior.authorizationDigest !== ad || this.attemptGrants.get(idempotencyKey) !== gd)
        throw new AuthorityError("idempotency key reused for different proposal, grant or approval");
      return structuredClone(prior);
    }
    const proofValid = await this.verifyApproval(auth);
    // All checks below are synchronous until the attempt is reserved and
    // send is invoked. Revocation can happen during verification, not after
    // the final check and before invocation.
    const t = this.now();
    const reasons = [
      this.check(grant, "claim.execute", p.receiver),
      invalidProposal(p, t),
      auth.proposalDigest !== digest ? "proposal changed after approval; approval no longer applies" : null,
      auth.proposalId !== p.id || auth.executor !== p.receiver ? "approval is for another proposal or executor" : null,
      auth.principal !== grant.principal || auth.grantId !== grant.jti || auth.grantDigest !== gd ? "approval is for another principal or grant" : null,
      !validInstant(auth.approvedAt) || !validInstant(auth.expiresAt) || new Date(auth.approvedAt) > t || new Date(auth.approvedAt) >= new Date(auth.expiresAt) ? "invalid approval validity" : null,
      t >= new Date(auth.expiresAt) ? "approval expired" : null,
      (this.executions.get(grant.jti) ?? 0) >= grant.limits.maxExecutions ? "grant execution limit reached" : null,
      auth.proof?.userVerified !== true ? "approval lacks user verification" : null,
      proofValid ? null : "approval proof does not verify",
      this.issuedApprovals.has(ad) ? null : "approval not issued by this trusted local authority",
      this.usedApprovals.has(ad) ? "approval already used; reconcile original attempt" : null,
    ].filter((x): x is string => !!x);
    if (reasons.length) {
      await this.append("denied", `execute ${p.id}: ${reasons.join("; ")}`, digest);
      throw new AuthorityError(reasons.join("; "));
    }
    this.executions.set(grant.jti, (this.executions.get(grant.jti) ?? 0) + 1);
    this.usedApprovals.add(ad);
    let outcome: { status: AttemptStatus; reference?: string };
    try {
      const reply = await send(structuredClone(p), idempotencyKey);
      outcome = reply && ["accepted", "rejected", "unknown"].includes(reply.status) &&
        (reply.reference === undefined || (typeof reply.reference === "string" && reply.reference.length <= 512))
        ? reply : { status: "unknown" };
    } catch {
      outcome = { status: "unknown" };
    }
    const receipt = await this.append("executed", `${p.id} -> ${p.receiver}: ${outcome.status}`, digest);
    const attempt: ExecutionAttempt = { idempotencyKey, proposalDigest: digest, authorizationDigest: ad, status: outcome.status, receiverReference: outcome.reference, receiptSeq: receipt.seq };
    this.attempts.set(idempotencyKey, attempt);
    this.attemptGrants.set(idempotencyKey, gd);
    return structuredClone(attempt);
  }

  async revoke(grant: AgentGrant): Promise<LedgerReceipt> {
    this.revoked.add(grant.jti);
    return this.append("revoked", `grant ${grant.jti}`);
  }

  private async verifyApproval(auth: Authorization): Promise<boolean> {
    try {
      const { proof, ...core } = auth;
      const key = await crypto.subtle.importKey("jwk", proof.publicKey, keyAlg(proof.alg), false, ["verify"]);
      return await crypto.subtle.verify(signAlg(proof.alg), key, unb64u(proof.signature), enc(approvalMessage(core)));
    } catch {
      return false;
    }
  }
}
