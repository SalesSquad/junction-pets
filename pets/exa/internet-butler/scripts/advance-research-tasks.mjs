#!/usr/bin/env node
/** One bounded poll of an existing local task service. No scheduler installation,
 * no default execution, no credential output and no retry of uncertain requests.
 */
const args=new Set(process.argv.slice(2));
if([...args].some(x=>x!=="--execute"))throw Error("usage: node scripts/advance-research-tasks.mjs [--execute]");
const token=process.env.BUTLER_PUBLIC_RESEARCH_TOKEN,port=Number(process.env.RELAY_PORT??8787);
if(typeof token!=="string"||!/^[A-Za-z0-9_.~-]{32,256}$/.test(token)||!Number.isInteger(port)||port<1||port>65535)throw Error("existing authorized local task-service configuration required");
async function call(body,timeout){
 const res=await fetch("http://127.0.0.1:"+port+"/api/agent/tasks",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(timeout)});
 if(!res.ok)throw Error("task service HTTP "+res.status+"; no automatic retry");
 return res.json();
}
const due=await call({op:"due",limit:5},10000);
if(due.schema!=="butler.research-tasks-due/v1"||!Array.isArray(due.jobs)||due.jobs.length>5)throw Error("invalid due response");
if(!args.has("--execute")){console.log(JSON.stringify({mode:"inspect",due:due.jobs,providerRequests:0}));process.exit();}
const receipts=[];
for(const j of due.jobs){
 try{const r=await call({op:"advance",id:j.id,expectedRevision:j.rev},540000);receipts.push({id:j.id,state:r.state,revision:r.rev,change:r.observation?.change??null,outcome:r.lastAttempt?.outcome??null});}
 catch(e){receipts.push({id:j.id,state:"unknown_or_denied",message:String(e.message).slice(0,150)});break;}
}
console.log(JSON.stringify({mode:"execute-due-public-research",receipts,externalActionAuthorized:false}));
if(receipts.some(r=>r.state==="unknown_or_denied"))process.exitCode=2;
