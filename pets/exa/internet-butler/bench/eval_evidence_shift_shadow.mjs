// Explicit local-only research replay using the existing Butler client.
import { readFileSync, openSync, closeSync, fstatSync, constants } from "node:fs";
import { createHash } from "node:crypto";
import { validateEvidenceDatasets } from "./validate_evidence_datasets.mjs";
import { localShadowClient } from "../src/decide/localShadow.ts";
import { compileCases, summarize, diagnosticPrediction } from "./evidence_shift_shadow_core.mjs";

const sha = x => createHash("sha256").update(x).digest("hex");
const hex = x => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
function pinnedBytes(path, pin) {
  if (!hex(pin)) throw Error("explicit dataset digest required");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size < 1 || stat.size > 2 * 1024 * 1024) throw Error("dataset bounds");
    const buf = Buffer.alloc(stat.size + 1);
    let at = 0;
    while (at < buf.length) {
      const n = readSyncBound(fd, buf, at);
      if (!n) break;
      at += n;
    }
    const bytes = buf.subarray(0, at);
    if (at !== stat.size || sha(bytes) !== pin) throw Error("dataset identity");
    return bytes;
  } finally { closeSync(fd); }
}
import { readSync } from "node:fs";
function readSyncBound(fd, buffer, at) { return readSync(fd, buffer, at, buffer.length-at, null); }

export async function replay({ bytes, datasetSha256, modelSha256, split, client }) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 2 * 1024 * 1024 || !hex(datasetSha256) || sha(bytes) !== datasetSha256 || !hex(modelSha256)) throw Error("pinned input required");
  if (split !== "dev" && split !== "test") throw Error("explicit evaluation split required");
  const validation = validateEvidenceDatasets([{schema:"butler.evidence-shift/v1",bytes,expectedSha256:datasetSha256}]);
  if (validation.structuralValidation !== "passed" || validation.productionEligible !== false || validation.trainingAdmitted !== false) throw Error("dataset validation");
  const cases = compileCases(JSON.parse(bytes.toString("utf8")),split);
  const predictions = [];
  for (const c of cases) {
    try {
      // Only source and question cross the existing loopback boundary, never labels, case IDs or variants.
      predictions.push(diagnosticPrediction(c,await client.shadow(c.source,[c.question]),modelSha256));
    } catch { predictions.push({id:c.id,label:"error",abstain:true}); }
  }
  return {schema:"butler.evidence-shift-shadow-replay/v1",datasetSha256,modelSha256,split,
    ...summarize(cases,predictions),sourceAuthentication:false,independentGoldCount:0,
    trainingAdmitted:false,productionEligible:false,activation:false,
    qualification:"closed-world historical and counterfactual diagnostic; not independent semantic gold"};
}

import { pathToFileURL } from "node:url";
async function cli() {
  const [file,datasetSha256,modelSha256,split,baseUrl,...extra] = process.argv.slice(2);
  if (extra.length || !file || !baseUrl || !hex(modelSha256) || !["dev","test"].includes(split)) throw Error("explicit input required");
  const bytes = pinnedBytes(file,datasetSha256);
  const client = localShadowClient({baseUrl,token:process.env.BUTLER_SHADOW_TOKEN??"",expectedModels:[modelSha256]});
  const result = await replay({bytes,datasetSha256,modelSha256,split,client});
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
  if (result.errors) process.exitCode = 2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await cli(); } catch { process.stderr.write("Evidence-shift shadow replay refused\n"); process.exitCode=2; }
}
