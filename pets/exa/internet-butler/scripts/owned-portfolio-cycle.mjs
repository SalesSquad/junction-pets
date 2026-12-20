#!/usr/bin/env node
/** Explicit manual acquisition / offline export / review. No scheduler or implicit delivery. */
import {acquireOwnedPortfolioSnapshot,readOwnedPortfolioSnapshot,projectOwnedRadar} from "../src/research/ownedPortfolioSnapshot.mjs";
const args=process.argv.slice(2),[op,...a]=args;
const emit=x=>process.stdout.write(JSON.stringify(x)+"\n");
const fail=()=>{throw Error("usage: capture <plan-json> | export <snapshot-file> <sha256> | radar <before-file> <before-sha256> <after-file> <after-sha256> <rules-json>");};
if(op==="capture"&&a.length===1&&a[0].length<=4096)emit(await acquireOwnedPortfolioSnapshot(JSON.parse(a[0])));
else if(op==="export"&&a.length===2)emit((await readOwnedPortfolioSnapshot(a[0],a[1])).corpus);
else if(op==="radar"&&a.length===5&&a[4].length<=16384)emit(await projectOwnedRadar(await readOwnedPortfolioSnapshot(a[0],a[1]),await readOwnedPortfolioSnapshot(a[2],a[3]),JSON.parse(a[4])));
else fail();
