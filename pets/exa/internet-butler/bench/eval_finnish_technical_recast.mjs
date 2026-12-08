/** Frozen five-page comparison, no default activation or provider calls. */
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {technicalDocumentRank} from "../src/memory/ranking.ts";
import {finnishTechnicalRecast} from "../src/memory/finnishTechnicalRecast.ts";

const [fixturePath,corpusPath]=process.argv.slice(2);
const raw=fs.readFileSync(fixturePath),f=JSON.parse(raw),corpus=JSON.parse(fs.readFileSync(corpusPath));
assert.equal(createHash("sha256").update(raw).digest("hex"),corpus.fixtureSha256);
assert.equal(execFileSync("git",["hash-object","src/memory/ranking.ts"],{encoding:"utf8"}).trim(),
 "eb953797563514f5b34250e1fe3033c3d113dd99");
assert.equal(corpus.docs.length,5);
const rows=f.cases.map(c=>{
 const a=technicalDocumentRank(c.query,corpus.docs,c.locale);
 const b=finnishTechnicalRecast(c.query,corpus.docs,c.locale);
 assert.deepEqual(b.rankedIds.slice(0,a.rankedIds.length),a.rankedIds);
 assert.deepEqual(b.lexicalIds,a.lexicalIds);
 assert.deepEqual(b.discovery,a.discovery);
 assert.equal(b.semanticSupportEstablished,false);
 assert.equal(b.recast.defaultActivated,false);
 assert.equal(b.recast.evidenceEstablished,false);
 assert.equal(new Set(b.rankedIds).size,b.rankedIds.length);
 const positive=c.source!==null;
 return {id:c.id,locale:c.locale,source:c.source,positive,baselineRank:a.rankedIds,candidateRank:b.rankedIds,
  baselineDiscovery:a.discovery,candidateDiscovery:b.discovery,recast:b.recast,
  baselineAt1:positive?a.rankedIds[0]===c.source:null,candidateAt1:positive?b.rankedIds[0]===c.source:null,
  baselineAt3:positive?a.rankedIds.slice(0,3).includes(c.source):null,
  candidateAt3:positive?b.rankedIds.slice(0,3).includes(c.source):null,
  baselineAtAny:positive?a.rankedIds.includes(c.source):null,candidateAtAny:positive?b.rankedIds.includes(c.source):null,
  supplementalRelevant:positive?b.recast.supplementalIds.includes(c.source):null,
  supplementalNonPrimary:positive?b.recast.supplementalIds.filter(id=>id!==c.source).length:null};
});
function metrics(x){
 const p=x.filter(r=>r.positive),u=x.filter(r=>!r.positive);
 const count=k=>p.filter(r=>r[k]).length;
 return {positive:p.length,unknown:u.length,baselineTop1:count("baselineAt1"),candidateTop1:count("candidateAt1"),
  baselineTop3:count("baselineAt3"),candidateTop3:count("candidateAt3"),
  baselineAny:count("baselineAtAny"),candidateAny:count("candidateAtAny"),
  supplementedPrimary:count("supplementalRelevant"),
  supplementalNonPrimary:p.reduce((n,r)=>n+r.supplementalNonPrimary,0),
  unknownWithSupplementalHints:u.filter(r=>r.recast.supplementalIds.length>0).length,
  unknownDecisionChanged:u.filter(r=>JSON.stringify(r.baselineDiscovery)!==JSON.stringify(r.candidateDiscovery)).length};
}
console.log(JSON.stringify({schema:"butler.finnish-technical-recast-evidence/v1",fixtureSha256:corpus.fixtureSha256,
 baselineSource:f.baselineRevision,candidateFrozenAt:f.candidateFrozenAt,sourceObservations:corpus.sources,
 metrics:metrics(rows),byLocale:Object.fromEntries(["en","fi"].map(l=>[l,metrics(rows.filter(r=>r.locale===l))])),
 exactIncumbentPrefixPreserved:rows.length,discoveryDecisionsPreserved:rows.length,providerCalls:0,
 defaultActivated:false,semanticSupportEstablished:false,trainingEligible:false,rows},null,2));
