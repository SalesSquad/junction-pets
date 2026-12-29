/** Advisory source-citation history projection over explicitly supplied Butler captures. */
import { createHash } from "node:crypto";
import { canonicalJson } from "../lib/council.ts";
import { restoreDataset } from "../../../../../services/evidence-kit/src/dataset.mjs";

const ZERO = "0".repeat(64);
const hash = value => createHash("sha256").update(canonicalJson(value)).digest("hex");
const hex = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const integer = (v, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max;
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const exact = (v, keys) => object(v) && Object.keys(v).sort().join(",") === [...keys].sort().join(",");
const fail = code => { throw new Error(code); };
const require = (condition, code) => { if (!condition) fail(code); };
const authority = Object.freeze({authority:"advisory-only", humanReviewRequired:true,
  trainingEligible:false, publicationEligible:false, externalActionExecuted:false});
const commonFields = ["schema", "taskId", "revision", "taskState", "retention", ...Object.keys(authority)];
const metaFields = ["sequence","prevDigest","committedRevision","observedAt","evidenceDigest","resultDigest","receiptRoot","captureMode","snapshotDigest"];
const retentions = new Set(["legacy_not_retained","legacy_prefix_unavailable","retained_since_creation"]);
const states = new Set(["queued","waiting","completed","cancelled","expired","review_required","unknown"]);
function validCommon(value, schema, extras) {
  return exact(value, [...commonFields,...extras]) && value.schema === schema &&
    typeof value.taskId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.taskId) &&
    integer(value.revision,1) && states.has(value.taskState) && retentions.has(value.retention) &&
    Object.entries(authority).every(([key,v]) => value[key] === v);
}
function validMeta(m, history, index, previous) {
  return exact(m,metaFields) && m.sequence === index + 1 &&
    m.prevDigest === (previous?.snapshotDigest ?? ZERO) &&
    (m.committedRevision === null ? index === 0 && history.retention === "legacy_prefix_unavailable" :
      integer(m.committedRevision,2,history.revision) &&
      (previous?.committedRevision == null || m.committedRevision > previous.committedRevision)) &&
    integer(m.observedAt,0) && ["local-relay-provider-path","injected-transport-unattested"].includes(m.captureMode) &&
    ["snapshotDigest","evidenceDigest","resultDigest","receiptRoot"].every(k=>hex(m[k]));
}
function publicLocator(row) {
  const l = row.locator;
  require(row.kind === "advisory_claim" &&
    exact(l,["url","sourceSha256","quoteSha256","highlightSha256","highlightIndex"]) &&
    exact(row.data,["text","confidence","verdict"]) &&
    row.data.verdict === "supported" && typeof row.data.text === "string" &&
    row.data.text.length > 0 && row.data.text.length <= 16000 &&
    typeof row.data.confidence === "number" && row.data.confidence >= 0 && row.data.confidence <= 1 &&
    typeof l.url === "string" && l.url.length <= 4096 &&
    ["sourceSha256","quoteSha256","highlightSha256"].every(k=>hex(l[k])) &&
    integer(l.highlightIndex,0,1000),"citation-shape");
  let u; try { u = new URL(l.url); } catch { fail("citation-url"); }
  require(u.protocol === "https:" && !u.username && !u.password && !u.port,"citation-url");
  return {url:l.url,quoteSha256:l.quoteSha256,highlightSha256:l.highlightSha256};
}
/**
 * Consume the existing history response plus every exact pinned snapshot response.
 * No raw document, claim text, external URL, or rights promotion leaves the result.
 * Snapshot chain links are checked; producer authentication or snapshotDigest
 * recomputation (requires original specHash) is deliberately not inferred.
 */
export async function projectResearchHistory(history, snapshots) {
  require(validCommon(history,"butler.research-history/v1",["snapshots"]) &&
    Array.isArray(history.snapshots) && history.snapshots.length <= 30 &&
    Array.isArray(snapshots) && snapshots.length === history.snapshots.length &&
    (history.retention !== "legacy_not_retained" || history.snapshots.length === 0),"history-shape");
  const entries = new Map();
  for (const receipt of snapshots) {
    require(validCommon(receipt,"butler.research-historical-dataset/v1",["snapshot","dataset"]) &&
      ["taskId","revision","taskState","retention"].every(k=>receipt[k] === history[k]) &&
      object(receipt.snapshot) && hex(receipt.snapshot.snapshotDigest) &&
      !entries.has(receipt.snapshot.snapshotDigest),"snapshot-binding");
    require(object(receipt.dataset) && Array.isArray(receipt.dataset.entities) &&
      receipt.dataset.entities.length >= 1 && receipt.dataset.entities.length <= 16,"dataset-size");
    entries.set(receipt.snapshot.snapshotDigest,receipt);
  }
  const points=[], tracks=new Map(), seen=new Set();
  let priorMeta=null, priorKeys=new Set(), clockRegressions=0;
  for (const [index,meta] of history.snapshots.entries()) {
    require(validMeta(meta,history,index,priorMeta) && !seen.has(meta.snapshotDigest),"snapshot-chain");
    seen.add(meta.snapshotDigest);
    if (priorMeta && meta.observedAt < priorMeta.observedAt) clockRegressions++;
    const receipt=entries.get(meta.snapshotDigest);
    require(receipt && canonicalJson(receipt.snapshot) === canonicalJson(meta),"snapshot-metadata");
    const dataset=await restoreDataset(receipt.dataset);
    const source=dataset.manifest().source;
    require(source.sha256 === meta.resultDigest && source.mediaType === "application/json" &&
      source.adapter.id === "butler.research-task" && source.adapter.version === "1" &&
      source.rights.kind === "unknown" && source.units === null && source.frame === null,"dataset-source");
    const bindings=new Map();
    for(const row of dataset.entities()){
      const value=publicLocator(row);
      bindings.set(canonicalJson(value),value);
    }
    const keys=new Set([...bindings.keys()].sort());
    require(hash([...keys]) === meta.evidenceDigest,"evidence-digest");
    const added=index===0?null:[...keys].filter(k=>!priorKeys.has(k)).length;
    const removed=index===0?null:[...priorKeys].filter(k=>!keys.has(k)).length;
    const unchanged=index===0?null:[...keys].filter(k=>priorKeys.has(k)).length;
    points.push({sequence:meta.sequence,snapshotDigest:meta.snapshotDigest,
      resultDigest:meta.resultDigest,evidenceDigest:meta.evidenceDigest,
      generation:dataset.manifest().generation,observedAt:meta.observedAt,
      citationCount:keys.size,added,removed,unchanged,
      status:index===0?"first_retained_observation":added||removed?"captured_citation_change":"same_captured_citations"});
    for(const [key,value] of bindings) {
      const track=tracks.get(key)??{bindingSha256:hash(value),urlSha256:createHash("sha256").update(value.url).digest("hex"),
        quoteSha256:value.quoteSha256,highlightSha256:value.highlightSha256,sequences:[]};
      track.sequences.push(meta.sequence); tracks.set(key,track);
    }
    priorMeta=meta;priorKeys=keys;
  }
  const citations=[...tracks.values()].sort((a,b)=>a.bindingSha256.localeCompare(b.bindingSha256));
  return {schema:"butler.research-history-projection/v1",taskId:history.taskId,revision:history.revision,
    taskState:history.taskState,retention:history.retention,retainedSnapshotCount:points.length,
    observedClockRegressions:clockRegressions,points,citations,rights:"unknown",
    applicability:"captured_citations_only_not_real_world_change",sourceAuthentication:false,
    fullAttemptHistoryVerified:false, ...authority};
}
