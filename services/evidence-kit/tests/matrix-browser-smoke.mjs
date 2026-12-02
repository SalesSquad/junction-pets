import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import {createDemoServer} from '../examples/serve.mjs';
const binary=process.env.CHROME_BIN;
if(!binary)throw Error('Set CHROME_BIN to an installed Chrome/Chromium executable.');
const profile=await mkdtemp(join(tmpdir(),'evidence-chrome-'));
const server=createDemoServer();let chrome,ws;
async function until(fn){for(let i=0;i<200;i++){try{const x=await fn();if(x)return x;}catch{}await delay(100);}throw Error('Timed out waiting for browser state');}
try{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 chrome=spawn(binary,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 const port=await until(async()=>Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]));
 const target=await until(async()=>(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page'));
 ws=new WebSocket(target.webSocketDebuggerUrl);await once(ws,'open');let seq=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(!pending.has(m.id))return;const {resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(m.error.message)):resolve(m.result);});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=expression=>until(()=>ev(expression));
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/examples/matrix-review.html'});
 await wait("document.querySelectorAll('#matrix tbody tr').length===5 && !document.getElementById('run').disabled");
 assert.equal(await ev("document.querySelectorAll('#matrix [data-status=contradicted]').length"),1);
 assert.equal(await ev("document.querySelectorAll('#matrix [data-status=unknown]').length"),2);
 for(const index of [0,2]){
   await ev("document.querySelectorAll('[data-cell-index]')["+index+"].click()");
   await wait("!!document.querySelector('evidence-review').context");
   await ev("(()=>{const s=document.querySelector('evidence-review').shadowRoot;s.querySelector('input[name=reviewer]').value='Synthetic reviewer';[...s.querySelectorAll('button')].find(x=>x.textContent.trim()==='Confirm engine answer').click()})()");
   await wait("document.querySelector('evidence-review').context.review.snapshot().current?.value==='30 days'");
 }
 await ev("document.getElementById('learn').click()");
 await wait("document.getElementById('playbook-status').textContent.includes('30 days') && document.getElementById('playbook-status').textContent.includes('Not an approved policy')");
 await ev("document.getElementById('screen').click()");
 await wait("document.getElementById('playbook-status').textContent.includes('1 outside declared values; 2 unresolved')");
 await ev("document.querySelectorAll('[data-cell-index]')[6].click()");
 await wait("document.querySelectorAll('#claims button').length===2");
 assert.match(await ev("document.getElementById('detail-status').textContent"),/does not approve/);
 console.log('PASS browser: corpus matrix, missing/conflicting cells, two evidence confirmations, playbook candidates, exception screening, conflict inspection');
}finally{
 ws?.close();if(chrome){chrome.kill();await Promise.race([once(chrome,'exit').catch(()=>{}),delay(3000)]);}
 await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true});
}
