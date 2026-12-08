import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productDesignReport, renderDesignReport, renderDesignResearchHtml } from '../scripts/design-research-report.mjs';
const source=readFileSync(new URL('../docs/PRODUCT-DESIGN-RESEARCH-EVIDENCE-20261208.md',import.meta.url),'utf8');
test('full original design report',()=>{
  const r=productDesignReport(source);
  assert.equal(r.records.length,10);
  assert.ok(r.references.length>=10);
  assert.match(r.sourceSha256,/^[a-f0-9]{64}$/);
  assert.ok(r.records.every(x=>x.observation&&x.limitation&&x.citations.length));
  assert.equal(productDesignReport(source).sourceSha256,r.sourceSha256);
});
test('explicit topics and limits retain correct original evidence',()=>{
  for(const [topic,n] of Object.entries({design:6,motion:3,documents:1,discovery:1})){
    const r=productDesignReport(source,topic);
    assert.equal(r.records.length,n);
    assert.match(renderDesignReport(r),/No current web retrieval or new observations/);
    assert.ok(r.records.every(x=>renderDesignReport(r).includes(x.limitation)));
  }
});
test('missing or duplicate source row and unknown topic rejected',()=>{
  const row=source.split('\n').find(x=>x.startsWith('| Design extraction |'));
  assert.throws(()=>productDesignReport(source.replace(row,'')),/Incomplete/);
  assert.throws(()=>productDesignReport(source+'\n'+row),/Invalid/);
  assert.throws(()=>productDesignReport(source,'anything'),/Unknown/);
  assert.throws(()=>productDesignReport('unrelated'),/Expected/);
});
test('missing source citation rejected',()=>{
  assert.throws(()=>productDesignReport(source.replace(/\[[^\]]+\]\(https:\/\/github\.com\/SalesSquad\/factory\/pull\/288\), \[[^\]]+\]\(https:\/\/github\.com\/SalesSquad\/agents\/pull\/1412\)/,'unattributed')),/Missing/);
});

test('offline HTML view retains citations, uncertainty and exactly ten evidence cards',()=>{
  const r=productDesignReport(source);
  const html=renderDesignResearchHtml(r);
  assert.equal((html.match(/<article>/g)||[]).length,10);
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/<nav aria-label="Research sections">/);
  assert.match(html,/No current web retrieval or new observations/);
  assert.ok(r.references.every(url=>html.includes(url)));
  assert.doesNotMatch(html,/<script|<iframe|<form/i);
  assert.equal((renderDesignResearchHtml(productDesignReport(source,'motion')).match(/<article>/g)||[]).length,3);
});
test('escaped owner observation remains inert in report HTML',()=>{
  const modified=source.replace('64 actual original synthetic','<script>alert(1)</script> 64 actual original synthetic');
  const html=renderDesignResearchHtml(productDesignReport(modified));
  assert.doesNotMatch(html,/<script/i);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
