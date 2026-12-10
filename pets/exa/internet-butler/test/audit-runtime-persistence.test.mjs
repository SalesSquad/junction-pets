import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
const hash=x=>createHash('sha256').update(x).digest('hex');
const token='synthetic-runtime-test-token-00000000',target='https://example.com/',a='https://example.com/a',b='https://example.com/b',h='a'.repeat(64);
const cli=fileURLToPath(new URL('../scripts/investigate.mjs',import.meta.url));
// Actual HTTP/SQLite transport for an independent protocol fixture, not the product relay.
async function open(path){
 const db=new DatabaseSync(path);db.exec('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY)');
 const get=id=>JSON.parse(db.prepare('SELECT body FROM jobs WHERE id=?').get(id)?.body??'null');
 const save=j=>db.prepare('INSERT INTO jobs(id,body) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(j.id,JSON.stringify(j));
 const server=createServer(async(req,res)=>{
  const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body));};
  if(req.method!=='POST'||req.url!=='/api/agent/tasks'||req.headers.authorization!=='Bearer '+token)return send(401,{error:'fixture auth'});
  try{
   let raw='';for await(const x of req)raw+=x;const x=JSON.parse(raw);let j=get(x.id??x.requestKey);
   if(x.op==='create'){
    const spec={input:x.input,maxRuns:x.maxRuns,intervalMinutes:x.intervalMinutes,ttlMinutes:x.ttlMinutes};
    if(!j){j={schema:'butler.research-task/v1',id:x.requestKey,requestKey:x.requestKey,spec,rev:1,state:'queued',expired:false,externalActionExecuted:false,observation:null};save(j);}else assert.deepEqual(j.spec,spec);
    return send(200,j);
   }
   assert.ok(j);
   if(x.op==='get')return send(200,j);
   if(x.op==='verify')return send(200,{id:j.id,revision:j.rev,observationPresent:!!j.observation,observationIntegrity:'verified'});
   assert.equal(x.expectedRevision,j.rev);
   if(x.op==='export'){assert.equal(x.observationDigest,j.observation.evidenceDigest);return send(200,{schema:'butler.research-dataset/v1',taskId:j.id,revision:j.rev,evidenceDigest:h,resultDigest:j.observation.resultDigest,captureMode:'injected-transport-unattested',taskState:j.state,observationalStatus:'last_verified',lastAttemptOutcome:'verified_advisory',authority:'advisory-only',humanReviewRequired:true,trainingEligible:false,publicationEligible:false,externalActionExecuted:false,dataset:{fixture:j.id}});}
   assert.equal(x.op,'advance');assert.equal(j.state,'queued');
   db.exec('BEGIN IMMEDIATE');try{
    db.prepare('INSERT INTO attempts(id) VALUES(?)').run(j.id);j.state='completed';j.rev+=2;
    const q=j.spec.input.question,source=q.includes('about this URL: '+a+'.')?b:q.includes('about this URL: '+b+'.')?target:a;
    j.observation={resultDigest:hash(j.id),evidenceDigest:h,body:{schema:'butler.public-research/v1',status:'research_ready',authority:'advisory-only',externalActionExecuted:false,sources:[{id:'s',url:source,sourceSha256:h}],claims:[{sourceId:'s',verdict:'supported',needsReview:false,evidence:{sourceSha256:h}}]}};
    save(j);db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   return send(200,j);
  }catch(e){return send(409,{error:String(e)});}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return {port:server.address().port,count:()=>db.prepare('SELECT count(*) AS n FROM attempts').get().n,close:async()=>{await new Promise(resolve=>server.close(resolve));db.close();}};
}
function run(port,config,budget){return new Promise((resolve,reject)=>{
 const p=spawn(process.execPath,[cli,'--audit-runtime='+config,'--data-scope=public',...(budget===0?['--prepare']:['--execute='+budget])],{env:{...process.env,BUTLER_PUBLIC_RESEARCH_TOKEN:token,RELAY_PORT:String(port)},stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',code=>{try{assert.equal(code,2,err);resolve(JSON.parse(out));}catch(e){reject(e);}});
});}
test('real loopback HTTP and SQLite fixture across three separate CLI processes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'butler-runtime-sqlite-')),path=join(dir,'fixture.sqlite'),config=join(dir,'config.json');let service;
 try{
  writeFileSync(config,JSON.stringify({schema:'butler.audit-runtime/v1',dataScope:'public',target,cycle:'fixture-v1',allowedHosts:['example.com'],maxRounds:3,maxFollowups:2,ttlMinutes:60}));
  service=await open(path);const first=await run(service.port,config,3);assert.equal(first.advanceAttempts,3);assert.equal(service.count(),3);await service.close();service=null;
  service=await open(path);const second=await run(service.port,config,7);assert.equal(second.advanceAttempts,5);assert.equal(service.count(),8);assert.equal(second.runtimeId,first.runtimeId);assert.deepEqual(second.observedFollowups,[a,b]);assert.equal(second.stopReason,'observed_frontier_exhausted');await service.close();service=null;
  service=await open(path);const third=await run(service.port,config,0);assert.equal(third.advanceAttempts,0);assert.equal(service.count(),8);assert.equal(third.stopReason,second.stopReason);assert.deepEqual(third.observedFollowups,second.observedFollowups);assert.deepEqual(third.rounds.map(x=>x.missionId),second.rounds.map(x=>x.missionId));assert.equal(third.trainingEligible,false);
 }finally{if(service)await service.close();rmSync(dir,{recursive:true,force:true});}
});
