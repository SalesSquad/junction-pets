#!/usr/bin/env node
// Offline replay of the incumbent answer leg. Missing/error rows never disappear.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { analyseTiers, extractPremises, extractQuantities, sameQuantity } from "../src/warrant/lanes.ts";
const sha = x => createHash("sha256").update(x).digest("hex");
const pin = x => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
function need(ok,msg) { if (!ok) throw Error(msg); }
const refs = (e) => { const aq = e.anchors.flat().flatMap((a) => extractQuantities(a)); return extractQuantities(e.premise).filter((p) => aq.some((a) => sameQuantity(a, p)) || e.anchors.flat().some((a) => p.text.includes(a))); };
const wilson = (k, n, z = 1.96) => { if (!n) return [0, 1]; const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - m) / d, (c + m) / d]; };

export function evaluate(spec, run) {
  need(Array.isArray(spec?.errands) && spec.errands.length > 0 && Array.isArray(run?.rows), "invalid cohort/run");
  const expected=new Map();
  for (const e of spec.errands) {
    need(typeof e?.id==="string" && e.id && !expected.has(e.id) && typeof e.premise==="string" &&
      typeof e.question==="string" && Array.isArray(e.anchors) && e.anchors.every(a=>Array.isArray(a)&&a.every(x=>typeof x==="string")), "invalid/duplicate errand");
    expected.set(e.id,e);
  }
  const observed=new Map();
  for (const r of run.rows) {
    if(r?.arm!=="question") continue;
    need(expected.has(r.errand) && !observed.has(r.errand), "foreign/duplicate question observation");
    observed.set(r.errand,r);
  }
  const rows=[];
  for(const e of expected.values()) {
    const row=observed.get(e.id), ref=refs(e);
    const transport=!row?"missing":row.error?"transport-error":!Array.isArray(row.top)||row.top.some(t=>!t||typeof t.url!=="string"||!Array.isArray(t.highlights)||t.highlights.some(h=>typeof h!=="string"))?"invalid":"observed";
    let state=!ref.length?"no-reference":transport;
    if(ref.length && transport==="observed"){
      try {
        const lane=row.top.map(t=>({url:t.url,title:t.title,highlights:t.highlights}));
        const ps=extractPremises(lane,e.question);
        const known=ps.filter(p=>p.role==="threshold").map(p=>p.quantity);
        const outcomes=ps.filter(p=>p.role==="outcome");
        let ambiguousAll=outcomes.length>0;
        for(const p of outcomes){
          const t=analyseTiers(lane,p,e.question,known);
          if(t?.resolved)p.quantity=t.resolved.value;
          if(!t?.clarify)ambiguousAll=false;
        }
        const answered=ps.length>0&&!ambiguousAll;
        const correct=answered&&ps.some(p=>ref.some(r=>sameQuantity(r,p.quantity)));
        state=!answered?"abstained":correct?"answered-matched":"answered-unmatched";
      } catch { state="extraction-error"; }
    }
    rows.push({id:e.id,kind:ref[0]?.kind??null,eligible:ref.length>0,transport,state});
  }
  return rows;
}
export function summarize(rows) {
  need(Array.isArray(rows)&&rows.length>0&&new Set(rows.map(r=>r.id)).size===rows.length,"invalid evaluated rows");
  const cohort=rows.length,eligible=rows.filter(r=>r.eligible),answered=eligible.filter(r=>r.state.startsWith("answered-")),matched=answered.filter(r=>r.state==="answered-matched");
  const metric=(n,d)=>({numerator:n,denominator:d,rate:d?n/d:null,wilson95:d?wilson(n,d):null});
  return {cohort,eligible:eligible.length,noReference:cohort-eligible.length,transport:Object.fromEntries(["observed","missing","transport-error","invalid"].map(x=>[x,rows.filter(r=>r.transport===x).length])),
    outcomes:Object.fromEntries(["no-reference","missing","transport-error","invalid","extraction-error","abstained","answered-matched","answered-unmatched"].map(x=>[x,rows.filter(r=>r.state===x).length])),
    eligibleCoverage:metric(answered.length,eligible.length),matchedWhenAnswered:metric(matched.length,answered.length),eligibleMatchYield:metric(matched.length,eligible.length),registeredMatchYield:metric(matched.length,cohort),
    byKind:Object.fromEntries([...new Set(eligible.map(r=>r.kind))].map(k=>{const rk=eligible.filter(r=>r.kind===k);return[k,metric(rk.filter(r=>r.state==="answered-matched").length,rk.length)];})),
    interpretAs:"quantity match only; no legal answer, applicability, authority or verified action",promotionEligible:false};
}
export function receipt(specBytes,runBytes,expectedSpec,expectedRun) {
  need(pin(expectedSpec)&&sha(specBytes)===expectedSpec&&pin(expectedRun)&&sha(runBytes)===expectedRun,"input pins");
  const rows=evaluate(JSON.parse(specBytes),JSON.parse(runBytes));
  const result={schema:"butler.abstention-replay/v1",inputPins:{errandsSha256:expectedSpec,runSha256:expectedRun},replay:"retained-owner-observations",currentProviderCalls:0,externalActions:0,summary:summarize(rows),rows};
  return {...result,receiptSha256:sha(JSON.stringify(result))};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  need(process.argv.length===6,"usage: node bench/eval_abstention.mjs ERRANDS.json RUN.json ERRANDS_SHA256 RUN_SHA256");
  console.log(JSON.stringify(receipt(readFileSync(process.argv[2]),readFileSync(process.argv[3]),process.argv[4],process.argv[5]),null,2));
}
