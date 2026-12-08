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
function main(args) {
  if (args.length > 2) throw new Error('Usage: design-research-report.mjs [all|design|motion|documents|discovery] [markdown|json]');
  const [topic='all', format='markdown']=args;
  if (!['markdown','json'].includes(format)) throw new Error('Unknown report format');
  const result=productDesignReport(readFileSync(SOURCE,'utf8'),topic);
  process.stdout.write(format==='json' ? JSON.stringify(result,null,2)+'\n' : renderDesignReport(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
