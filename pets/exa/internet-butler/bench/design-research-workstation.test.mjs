import test from 'node:test';import assert from 'node:assert/strict';
import {designWorkstation} from '../scripts/design-research-workstation.mjs';
import {renderDesignResearchHtml} from '../scripts/design-research-report.mjs';
test('one original product report plus fixed public source outcomes',async()=>{
 const r=await designWorkstation('motion',async u=>u.hostname==='api.crossref.org'?new Response(JSON.stringify({message:{items:[{DOI:'10.1000/example',title:['Original fictional paper']}]}})):new Response('unavailable',{status:429}));
 const html=renderDesignResearchHtml(r.report,r.bibliography,r.ownerReferenceNavigation);
 assert.ok(r.ownerReferenceNavigation.matched>=10);assert.match(html,/Existing portfolio research references/);assert.match(html,/Original owner catalog/);
 assert.equal(r.report.records.length,3);assert.equal(r.bibliography.sources[0].records.length,1);
 assert.match(html,/Public scholarly metadata/);assert.match(html,/Original fictional paper/);
 assert.match(html,/unavailable/);assert.match(html,/full text and support for any claim have not been reviewed/);
 assert.doesNotMatch(html,/<script|<iframe|<form/i);
 await assert.rejects(()=>designWorkstation('unknown'),/Choose/);
});
