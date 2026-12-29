#!/usr/bin/env node
/** Existing scheduler can invoke one explicit run. No scheduler installation or delivery. */
import {createOwnedMonitorLedger} from "../src/research/ownedMonitorLedger.mjs";
import {readOwnedPortfolioSnapshot} from "../src/research/ownedPortfolioSnapshot.mjs";
const [op,dbPath,id,...a]=process.argv.slice(2);
const fail=()=>{throw Error("usage: status <private-db> <monitor-id> | observe <private-db> <monitor-id> <expected-head-or-none> <snapshot-file> <sha256> <rules-json> | tick <private-db> <monitor-id> <expected-head-or-none> <plan-json> <rules-json> | drafts <private-db> <monitor-id> <expected-head> <offset> <limit>");};
if(!["status","observe","tick","drafts"].includes(op)||!dbPath||!id)fail();
const ledger=createOwnedMonitorLedger(dbPath),head=x=>x==="none"?null:x,parse=x=>{if(typeof x!=="string"||x.length>16384)fail();return JSON.parse(x);};
try{
 let r;
 if(op==="status"&&a.length===0)r=await ledger.status(id);
 else if(op==="observe"&&a.length===4)r=await ledger.observe(id,head(a[0]),await readOwnedPortfolioSnapshot(a[1],a[2]),parse(a[3]));
 else if(op==="tick"&&a.length===3)r=await ledger.tick(id,head(a[0]),parse(a[1]),parse(a[2]));
 else if(op==="drafts"&&a.length===3)r=await ledger.draftPage(id,a[0],Number(a[1]),Number(a[2]));
 else fail();
 process.stdout.write(JSON.stringify(r)+"\n");
}finally{ledger.close();}
