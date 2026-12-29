import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parsePortfolioCommand,portfolioFrontier} from '../src/research/portfolioFrontier.mjs';

const compare='Vertaa Council–Butleria alan johtajiin';
const rev='a'.repeat(40), stale='b'.repeat(40), dig='d'.repeat(64);
const packet=()=>({target:'council-butler',owners:[{lane:'permission',repository:'SalesSquad/mail-engine',revision:rev}],observations:[],references:[],replicateReceipts:[]});
const receipt=(patch={})=>({lane:'permission',control:'revoked-subject',revision:rev,environment:'isolated',outcome:'pass',receipt:'fixture-1',digest:dig,...patch});
const ctrl=r=>r.rows.find(x=>x.id==='permission').controls.find(x=>x.id==='revoked-subject');

test('Finnish/English comparison, verification and draft commands resolve to the existing scope',()=>{
  for(const [command,target,op] of [
    [compare,'council-butler','compare'],['Compare SalesSquad/Factory against industry leaders','salessquad/factory','compare'],
    ['Testaa Council-Butler','council-butler','verify'],['Verify SalesSquad/LoOM.','salessquad/loom','verify'],
    ['Rakenna puutteet Council-Butler','council-butler','draft'],['Tee työpaketit: SalesSquad/Agents','salessquad/agents','draft'],
  ]){
    const r=parsePortfolioCommand(command);assert.equal(r.state,'understood');assert.equal(r.target,target);assert.equal(r.operation,op);
  }
  for(const command of ['Aktivoi kaikki','Compare SalesSquad/agents; deploy', 'vertailu', 'Vertaa kilpailijoita yleisesti','Vertaa Council-Butler ja julkaise']){
    const r=portfolioFrontier({command});assert.equal(r.intent.state,'clarify');assert.equal(r.externalActionExecuted,false);
  }
});

test('exact reports translate to the existing Knowledge OS tool, not a call or a fallback',()=>{
  const r=portfolioFrontier({command:'Näytä raportti rep-20261219-sample @ '+rev});
  assert.deepEqual(r.existingRoute,{surface:'knowledge-os',tool:'project_report_lookup',
    arguments:{kind:'report',key:'rep-20261219-sample',revision:rev},invoke:false,requiresExistingAuthorization:true});
  assert.equal(portfolioFrontier({command:'Show report rep-20261219-sample @ main'}).intent.state,'clarify');
  assert.equal(r.providerCalls,0);
});
test('missing, old, local, hosted and contradictory evidence stay distinct',()=>{
  for(const [items,state,count] of [[[],'not-observed',0],[[receipt({revision:stale})],'stale-or-unavailable',1],
    [[receipt()],'local-or-isolated-only',0],[[receipt({environment:'hosted'})],'hosted-receipt-reported',0],
    [[receipt({environment:'hosted'}),receipt({receipt:'fixture-2',outcome:'fail'})],'contradiction',0]]){
    const p=packet();p.observations=items;const r=portfolioFrontier({command:compare,packet:p});
    assert.equal(ctrl(r).state,state);assert.equal(ctrl(r).staleReceiptCount,count);
    assert.equal(r.independentlyVerified,false);assert.equal(r.publicationEligible,false);assert.equal(r.providerCalls,0);
    assert.ok(r.workDrafts.every(x=>x.mayDispatch===false));
  }
});

test('fields retain public capture digests and pinned Replicate package metadata never fills a control',()=>{
  const p=packet();
  p.references=[{lane:'permission',control:'revoked-subject',url:'https://docs.glean.com/administration/search/access-verification',captureDigest:dig}];
  p.replicateReceipts=[{id:'p1',model:'test/model',version:dig,inputDigest:dig,outputDigest:dig}];
  const r=portfolioFrontier({command:compare,packet:p});
  assert.equal(ctrl(r).state,'not-observed');assert.equal(ctrl(r).captures[0].captureDigest,dig);
  assert.equal(r.replicateReceipts[0].version,dig);assert.equal(r.investigation.schema,'butler.investigation/v1');assert.equal(r.investigation.facets.length,6);
  assert.equal(r.missing.length,14);
});

test('fail closed on foreign pins, duplicates, unsafe capture URLs and mutable or unauthenticated receipt shapes',()=>{
  const edits=[
    p=>p.observations.push(receipt(),receipt()), p=>p.observations.push(receipt({digest:1234})),
    p=>p.owners[0].revision='main', p=>p.owners[0].repository='Other/mail-engine',
    p=>p.references.push({lane:'permission',control:'revoked-subject',url:'https://user:pass@docs.glean.com/',captureDigest:dig}),
    p=>p.references.push({lane:'permission',control:'revoked-subject',url:'https://docs.glean.com/?secret=1',captureDigest:dig}),
    p=>p.references.push({lane:'permission',control:'revoked-subject',url:'https://127.0.0.1/',captureDigest:dig}),
    p=>p.replicateReceipts.push({id:'i',model:'x/y',version:'latest',inputDigest:dig,outputDigest:dig}),
  ];
  for(const edit of edits){const p=packet();edit(p);assert.throws(()=>portfolioFrontier({command:compare,packet:p}));}
});

test('input order does not change standard comparison digest; target revisions do',()=>{
  const p=packet();
  p.observations.push(receipt({receipt:'one'}),receipt({receipt:'two',environment:'local'}));
  const r=portfolioFrontier({command:compare,packet:p});p.observations.reverse();
  assert.equal(portfolioFrontier({command:compare,packet:p}).comparisonDigest,r.comparisonDigest);
  p.owners[0].revision=stale;
  assert.notEqual(portfolioFrontier({command:compare,packet:p}).comparisonDigest,r.comparisonDigest);
});

test('original Butler MCP exposes the read-only tool and serves all supported intents',()=>{
  const tool='butler_portfolio_frontier';
  let i=0;
  const frame=(method,params)=>({jsonrpc:'2.0',id:++i,method,params});
  const requests=[frame('initialize',{protocolVersion:'2025-03-26'}),{jsonrpc:'2.0',method:'notifications/initialized'},
    frame('tools/list',{}),...['Vertaa Council-Butler','Varmenna SalesSquad/Agents','Tee työpaketit: SalesSquad/Factory','Julkaise Factory'].map(command=>
      frame('tools/call',{name:tool,arguments:{command}})),
    frame('tools/call',{name:tool,arguments:{command:compare,unexpected:true}})];
  const p=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/butler-mcp.mjs',import.meta.url))],{
    input:requests.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:15000});
  assert.equal(p.status,0,p.stderr);const rows=p.stdout.trimEnd().split('\n').map(l=>JSON.parse(l).result);
  assert.equal(rows[1].tools.find(x=>x.name===tool).annotations.readOnlyHint,true);
  const output=rows.slice(2,6).map(r=>JSON.parse(r.content[0].text));assert.deepEqual(output.map(x=>x.intent.operation??null),['compare','verify','draft',null]);
  assert.ok(output.every(x=>x.providerCalls===0&&x.externalActionExecuted===false));
  assert.equal(rows[6].isError,true);
});
