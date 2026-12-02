import assert from "node:assert/strict";
import {test} from "node:test";
import {eurlexUrlOn,lawOn,validLawDate,sameCellarVersion,officialFetch} from "../src/warrant/pointInTime.ts";
import {buildArtifact,generateDeviceKey,verifyArtifact} from "../src/warrant/artifact.ts";
import type {TwoLaneResult} from "../src/warrant/compile.ts";
const CELEX="32004R0261", root="https://publications.europa.eu/resource/celex/";
const old=root+"02004R0261-20100101", current=root+"02004R0261-20200101";
const cell=(value:string)=>({value}),version=(id:string)=>({celex:cell(id)});
const v=(entry="2005-02-17",end="9999-12-31",inForce="true",changed="true")=>({entry:cell(entry),end:cell(end),inForce:cell(inForce),changed:cell(changed)});
const reply=(rows:unknown[])=>Response.json({results:{bindings:rows}});
const calls:string[]=[];
function fake(versions:unknown[]=[version("02004R0261-20100101"),version("02004R0261-20200101")], validity:unknown[]=[v()],status=200){
 return async(url:string)=>{
   calls.push(url);
   if(url.includes("/sparql?"))return decodeURIComponent(url).includes("SELECT DISTINCT ?celex ?date")?reply(versions):reply(validity);
   return new Response("Article 7 Right to compensation. Passengers shall receive EUR 250 for flights of 1500 kilometres or less.",{status});
 };
}
test("strict Gregorian dates and version identity",()=>{
 for(const s of ["2024-02-29","2025-01-01"])assert.equal(validLawDate(s),true);
 for(const s of ["2023-02-29","2026-02-30","2026-13-01","0000-01-01","2026-1-01",null])assert.equal(validLawDate(s),false);
 assert.equal(sameCellarVersion(old,old.replace("https:","http:")),true);
 assert.equal(sameCellarVersion(old,current),false);
 assert.equal(sameCellarVersion(old,"https://evil.example/"+old),false);
});
test("latest applicable consolidation, pre-force, expiry, staged and future dates",async()=>{
 assert.equal(await eurlexUrlOn(CELEX,"2015-01-01",fake()),old);
 assert.equal(await eurlexUrlOn(CELEX,"2024-01-01",fake()),current);
 await assert.rejects(eurlexUrlOn(CELEX,"2004-04-01",fake()),/not in force/);
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",fake([], [v("2005-02-17","2023-12-31","false","false")])),/not in force/);
 await assert.rejects(eurlexUrlOn(CELEX,"2006-01-01",fake([], [v(),v("2007-01-01")])),/not in force/);
 await assert.rejects(eurlexUrlOn(CELEX,"9999-01-01",fake()),/future/);
});
test("metadata outage, absent consolidation, invalid version and missing validity fail closed",async()=>{
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",async()=>new Response("",{status:503})),/unavailable/);
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",fake([],[])),/incomplete/);
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",fake([], [v()])),/no proven applicable/);
 await assert.rejects(eurlexUrlOn(CELEX,"2006-01-01",fake()),/no proven applicable/);
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",fake([version("02021R0782-20200101")])),/foreign/);
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",fake([{...version("02004R0261-20200101"),date:cell("2020-01-02")}])),/conflicting/);
 await assert.rejects(eurlexUrlOn(CELEX,"2024-01-01",fake([], [v("2005-02-17","9999-12-31","false","false")])),/not established/);
 assert.equal(await eurlexUrlOn(CELEX,"2024-01-01",fake([], [v("2005-02-17","9999-12-31","true","false")])),root+CELEX);
});
test("missing consolidated text and article do not substitute other text",async()=>{
 calls.length=0;
 await assert.rejects(lawOn({source:"eurlex",celex:CELEX,article:"7"},"2024-01-01",fake(undefined,undefined,404)),/404/);
 assert.ok(calls.every(u=>u!==root+CELEX));
 await assert.rejects(lawOn({source:"eurlex",celex:CELEX,article:"9"},"2024-01-01",fake()),/article not found/);
 assert.match((await lawOn({source:"eurlex",celex:CELEX,article:"7"},"2024-01-01",fake())).text,/Article 7/);
});
const quote="Passengers shall receive compensation of EUR 250 for all flights of 1500 kilometres or less.";
async function signed(url:string,date:string|undefined="2024-01-01"){
 const quantity={kind:"money",value:250,unit:"EUR",text:"EUR 250"};
 const r={question:"Compensation for short flights",lawAsOf:date,outcome:"GROUNDED",answerLane:[],authorityLane:[],
   premises:[{premise:{role:"outcome",quantity,sourceUrl:"https://example.org",sentence:quote},triangulation:{status:"agree",url,quote},status:"confirmed"}]} as unknown as TwoLaneResult;
 const now=new Date("2026-11-14T10:00:00Z");
 return buildArtifact(r,{subject:"test",recipient:"receiver.example",purpose:"test",notBefore:"2026-11-14T00:00:00Z",expiresAt:"2026-12-14T00:00:00Z",jti:"test"},await generateDeviceKey(),now);
}
test("signed stale/base/lookalike sources and unavailable resolver fail before fetching",async()=>{
 let count=0; const policy={recipient:"receiver.example",revoked:new Set<string>(),now:new Date("2026-11-14T10:00:00Z"),fetch:async()=>{count++;return quote},resolveEurlex:async()=>current};
 for(const url of [old,root+CELEX,"https://evil.example/"+current])assert.equal((await verifyArtifact(await signed(url),policy)).decision,"REJECT");
 assert.equal(count,0);
 assert.equal((await verifyArtifact(await signed(current),{...policy,resolveEurlex:undefined})).decision,"REJECT");
 assert.equal((await verifyArtifact(await signed(current),{...policy,resolveEurlex:async()=>{throw Error("offline")}})).decision,"REJECT");
 assert.equal(count,0);
 const good=await verifyArtifact(await signed(current),policy);
 assert.equal(good.decision,"ACCEPT",good.reasons.join(";"));
 assert.equal(count,1);
});

test("legacy HTTP CELLAR identifier is fetched over HTTPS only",async()=>{
 const seen:string[]=[];await officialFetch(async u=>{seen.push(u);return new Response("Article 7 Right to compensation")})(old.replace("https:","http:"));
 assert.deepEqual(seen,[old]);
});
