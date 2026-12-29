import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {auditDelta} from '../src/research/auditCoverage.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const config={schema:'butler.audit-runtime/v1',dataScope:'public',target:'https://example.com/',allowedHosts:['example.com'],cycle:'sqlite-v1',ttlMinutes:60,maxRounds:4,maxFollowups:2};
// Actual SQLite and HTTP transport, synthetic research-task contract fixture.
test('CLI loopback with SQLite reopen, missing frontier and exact graph replay',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'butler-runtime-sqlite-')),path=join(dir,'config.json'),dbPath=join(dir,'tasks.db'),token='synthetic-runtime-test-token-1234567890';
 const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));writeFileSync(path,JSON.stringify(config));let db,server,advances=0;
 function open(){db=new DatabaseSync(dbPath);db.exec('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, body TEXT NOT NULL)');}open();
 t.after(async()=>{if(server)await new Promise(r=>server.close(r));if(db)db.close();rmSync(dir,{recursive:true,force:true});});
 const save=j=>db.prepare('INSERT OR REPLACE INTO jobs VALUES (?,?)').run(j.id,JSON.stringify(j));
 const get=id=>{const r=db.prepare('SELECT body FROM jobs WHERE id=?').get(id);return r?JSON.parse(r.body):null;};
 const call=b=>{
  if(b.op==='create'){const j=get(b.requestKey);if(j)return j;const fresh={id:b.requestKey,schema:'butler.research-task/v1',requestKey:b.requestKey,spec:{input:b.input,maxRuns:b.maxRuns,intervalMinutes:b.intervalMinutes,ttlMinutes:b.ttlMinutes},rev:1,state:'queued',expired:false,externalActionExecuted:false};save(fresh);return fresh;}
  const j=get(b.id);assert.ok(j);
  if(b.op==='get')return j;
  if(b.op==='verify')return {id:j.id,revision:j.rev,observationPresent:!!j.observation,observationIntegrity:'verified'};
  if(b.op==='export'){assert.equal(b.expectedRevision,j.rev);assert.equal(b.observationDigest,j.observation.evidenceDigest);return {schema:'butler.research-dataset/v1',taskId:j.id,revision:j.rev,evidenceDigest:j.observation.evidenceDigest,resultDigest:j.observation.resultDigest,taskState:j.state,observationalStatus:'last_verified',lastAttemptOutcome:'verified_advisory',authority:'advisory-only',humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,dataset:{sources:j.observation.body.sources}};}
  assert.equal(b.op,'advance');assert.equal(b.expectedRevision,j.rev);assert.equal(j.state,'queued');advances++;
  const q=j.spec.input.question,url=q.includes('about this URL: https://example.com/a.')?'https://example.com/b':q.includes('about this URL: https://example.com/b.')?'https://example.com/':'https://example.com/a';
  const source={id:'s',url,sourceSha256:sha(url)};j.rev++;j.state='completed';j.observation={resultDigest:sha(j.id),evidenceDigest:sha(j.id+'e'),body:{schema:'butler.public-research/v1',status:'research_ready',authority:'advisory-only',externalActionExecuted:false,sources:[source],claims:[{sourceId:'s',verdict:'supported',needsReview:false,evidence:{sourceSha256:source.sourceSha256}}]}};save(j);return j;
 };
 server=createServer(async(req,res)=>{try{assert.equal(req.method,'POST');assert.equal(req.url,'/api/agent/tasks');assert.equal(req.headers.authorization,'Bearer '+token);const chunks=[];for await(const chunk of req)chunks.push(chunk);const result=call(JSON.parse(Buffer.concat(chunks).toString()));res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(result));}catch{res.writeHead(409);res.end('{}');}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const run=budget=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,[cli,'--audit-runtime='+path,'--data-scope=public','--execute='+budget],{env:{...process.env,BUTLER_PUBLIC_RESEARCH_TOKEN:token,RELAY_PORT:String(server.address().port)}});let out='',err='';p.stdout.on('data',v=>out+=v);p.stderr.on('data',v=>err+=v);p.once('error',reject);p.once('close',code=>{try{assert.equal(code,2,err);resolve(JSON.parse(out));}catch(e){reject(e);}});});
 const first=await run(3);assert.equal(first.advanceAttempts,3);assert.equal(first.stopReason,'budget_exhausted');assert.equal(first.coverage.frontier.length,4);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n,6);
 db.close();open();const second=await run(5);assert.equal(second.advanceAttempts,5);assert.equal(second.stopReason,'observed_frontier_exhausted');assert.equal(second.coverage.frontier.length,0);assert.equal(second.coverage.reportedFacetMask,0);assert.equal(second.rounds.flatMap(r=>r.exports).length,8);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n,8);assert.equal(auditDelta(first.auditCapture,second.auditCapture).added.length>0,true);
 db.close();open();const third=await run(8);assert.equal(third.advanceAttempts,0);assert.equal(third.coverage.captureSha256,second.coverage.captureSha256);assert.deepEqual(auditDelta(second.auditCapture,third.auditCapture).impacted,[]);assert.equal(advances,8);assert.equal(third.sourceTruthVerified,false);
});
