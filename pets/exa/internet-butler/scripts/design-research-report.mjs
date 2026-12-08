// Offline report over this repository's original product-design dossier only.
// No requests, model calls, browser automation, credentials or external writes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const SOURCE = new URL('../docs/PRODUCT-DESIGN-RESEARCH-EVIDENCE-20261208.md', import.meta.url);
const TITLES = Object.freeze([
  'Design extraction','Native reference apps','Actual web usability','Motion craft',
  'Typography, tokens, materials','Icon recognition','Editable document recovery',
  'Native-rendered media','Motion interruption','Bilingual source search'
]);
const TOPICS = Object.freeze({
  all: TITLES,
  design: TITLES.slice(0, 6),
  motion: [TITLES[3], TITLES[7], TITLES[8]],
  documents: [TITLES[6]],
  discovery: [TITLES[9]]
});
export function productDesignReport(text, topic = 'all') {
  if (!Object.hasOwn(TOPICS, topic)) throw new Error('Unknown product-design topic');
  if (typeof text !== 'string' || text.length > 32768 ||
      !text.startsWith('# Butler product-design research evidence — 8 December 2026\n'))
    throw new Error('Expected the dated original design evidence dossier');
  const rows = [];
  const seen = new Set();
  for (const line of text.split('\n')) {
    if (!line.startsWith('| ') || line.startsWith('| Topic |')) continue;
    const columns = line.slice(2, -1).split(' | ').map(x => x.trim());
    if (columns.length !== 3 || !TITLES.includes(columns[0])) continue;
    const [subject, observation, limitation] = columns;
    if (seen.has(subject) || !observation || !limitation) throw new Error('Invalid dossier row');
    const citations = [...observation.matchAll(/\[[^\]]+\]\((https:\/\/github\.com\/SalesSquad\/[A-Za-z0-9._/#-]+)\)/g)].map(m => m[1]);
    if (!citations.length) throw new Error('Missing original owner citation');
    seen.add(subject);
    rows.push({subject, observation, limitation, citations});
  }
  if (rows.length !== TITLES.length) throw new Error('Incomplete original design dossier');
  const selected = TOPICS[topic].map(subject => rows.find(row => row.subject === subject));
  return {
    schema:'butler.product-design-dossier/v1', topic, sourceDate:'2026-12-08',
    sourceSha256:createHash('sha256').update(text).digest('hex'),
    knownScope:'owner-original product-design evidence only',
    records:selected, references:[...new Set(selected.flatMap(r => r.citations))],
    limitations:['No current web retrieval or new observations', 'Source-reported observations are not independent visual approval', 'No model training, release or general tool execution']
  };
}
export function renderDesignReport(report) {
  const lines = ['# Product-design research: '+report.topic, '',
    'Source snapshot: '+report.sourceDate+' · '+report.sourceSha256, '',
    'Coverage: '+report.records.length+' original evidence topics, '+report.references.length+' source references.', '',
    '## Observations and remaining gaps', ''];
  for (const [i, row] of report.records.entries()) {
    lines.push('### '+(i+1)+'. '+row.subject, '', '**Observed:** '+row.observation,
      '', '**Boundary:** '+row.limitation, '');
  }
  lines.push('## Scope and uncertainty','', ...report.limitations.map(x=>'- '+x),'');
  return lines.join('\n');
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
function sourceText(value) {
  // Only exact existing owner source links from the dated dossier become anchors.
  let out='', at=0;
  const re=/\[([^\]]+)\]\((https:\/\/github\.com\/SalesSquad\/[A-Za-z0-9._/#-]+)\)/g;
  for (const m of value.matchAll(re)) {
    out+=escapeHtml(value.slice(at,m.index))+'<a href="'+escapeHtml(m[2])+'">'+escapeHtml(m[1])+'</a>';
    at=m.index+m[0].length;
  }
  return out+escapeHtml(value.slice(at));
}
export function renderDesignResearchHtml(report, bibliography = null, navigation = null) {
  const grouped=Object.entries(TOPICS).filter(([k])=>k!=='all')
    .map(([key,subjects])=>[key,report.records.filter(r=>subjects.includes(r.subject))])
    .filter(([,rows])=>rows.length);
  // Motion and design overlap intentionally. Render each record only once.
  const emitted=new Set();
  const sections=grouped.map(([key,rows])=>{
    const cards=rows.filter(r=>!emitted.has(r.subject)).map(r=>{
      emitted.add(r.subject);
      return '<article><h3>'+escapeHtml(r.subject)+'</h3><p><strong>Observed</strong> '+sourceText(r.observation)+
        '</p><p class="boundary"><strong>Remaining evidence</strong> '+sourceText(r.limitation)+'</p></article>';
    });
    return cards.length?'<section id="'+key+'"><h2>'+escapeHtml(key[0].toUpperCase()+key.slice(1))+'</h2>'+cards.join('')+'</section>':'';
  }).filter(Boolean);
  const nav=grouped.filter(([key])=>sections.some(s=>s.includes('id="'+key+'"')))
    .map(([key])=>'<a href="#'+key+'">'+escapeHtml(key)+'</a>').join('');
  const bibliographyHtml = bibliography ? '<section><h2>Public scholarly metadata</h2><p>Fixed public bibliography reads only. These records identify possible sources; their full text and support for any claim have not been reviewed.</p>'+bibliography.sources.map(s=>'<h3>'+escapeHtml(s.provider)+'</h3><p class="meta">'+escapeHtml(s.status)+' · '+escapeHtml(s.observedAt)+'</p>'+s.records.map(r=>{const url=r.sourceUrl;const safe=/^https:\/\/(doi\.org\/10\.\d{4,9}\/|finna\.fi\/Record\/)/.test(url);return '<article><h3>'+(safe?'<a href="'+escapeHtml(url)+'">'+escapeHtml(r.title)+'</a>':escapeHtml(r.title))+'</h3><p class="meta">'+escapeHtml(r.id)+' · '+escapeHtml(r.year??'Date not supplied')+'</p></article>';}).join('')).join('')+'</section>':'';
  const ownerHtml = navigation ? '<section><h2>Existing portfolio research references</h2><p>'+navigation.matched+' metadata matches, not visual approval or asset rights. Hold entries stay visibly held.</p>'+navigation.records.map(r=>'<article><h3>'+escapeHtml(r.title)+'</h3><p class="meta">'+escapeHtml(r.category)+' · '+escapeHtml(r.policy)+' · '+escapeHtml(r.evidence)+'</p><p><a href="https://github.com/'+escapeHtml(r.ownerSource.repo)+'/blob/'+escapeHtml(r.ownerSource.revision)+'/'+escapeHtml(r.ownerSource.path)+'">Original owner catalog</a></p></article>').join('')+'</section>':'';
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>Butler · Design research</title><style>'+
    '*{box-sizing:border-box}body{margin:0;background:#f4f1eb;color:#202722;font:17px/1.6 system-ui,sans-serif}'+
    'main{max-width:880px;padding:clamp(20px,5vw,64px);margin:auto}header{border-bottom:1px solid #b5b9aa;padding-bottom:1.5rem}'+
    'h1{font:600 clamp(2rem,6vw,3.7rem)/1.04 Georgia,serif;letter-spacing:-.035em;margin:.4em 0}'+
    'h2{font:600 1.65rem/1.2 Georgia,serif;margin:2rem 0 1rem}h3{font-size:1.1rem;margin:0 0 .75rem}'+
    'nav{display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0}nav a{display:inline-flex;align-items:center;min-height:44px;padding:.2rem .8rem;border:1px solid #728374;border-radius:6px}'+
    'a{color:#185741;text-underline-offset:3px}a:focus-visible{outline:3px solid #914c15;outline-offset:3px}article{background:#fffdf8;border:1px solid #cbd1c4;padding:1.2rem;margin-bottom:1rem;border-radius:10px}'+
    '.boundary{border-left:3px solid #977545;padding-left:1rem;color:#494132;margin-bottom:0}strong{color:#202722}.meta{overflow-wrap:anywhere;color:#47544a;font-size:.9rem}'+
    '</style><main><header><div class="meta">BUTLER / ORIGINAL DESIGN EVIDENCE</div><h1>Research, with its limits visible.</h1>'+
    '<p>'+report.records.length+' research topics · '+report.references.length+' source references · '+escapeHtml(report.sourceDate)+'</p>'+
    '<p class="meta">Offline source snapshot, SHA-256 '+escapeHtml(report.sourceSha256)+'</p></header>'+
    '<nav aria-label="Research sections">'+nav+'</nav>'+sections.join('')+bibliographyHtml+ownerHtml+
    '<section><h2>Scope and uncertainty</h2><ul>'+report.limitations.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul></section></main></html>';
}

function main(args) {
  if (args.length > 2) throw new Error('Usage: design-research-report.mjs [all|design|motion|documents|discovery] [markdown|json|html]');
  const [topic='all', format='markdown']=args;
  if (!['markdown','json','html'].includes(format)) throw new Error('Unknown report format');
  const result=productDesignReport(readFileSync(SOURCE,'utf8'),topic);
  process.stdout.write(format==='json' ? JSON.stringify(result,null,2)+'\n' : format==='html' ? renderDesignResearchHtml(result) : renderDesignReport(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
