#!/usr/bin/env node
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pooledFeatures} from "../src/decide/clauseEncoder.mjs";
import {lexical} from "../src/decide/ownEncoder.mjs";
const path=new URL("./situations/pilot.jsonl",import.meta.url),raw=readFileSync(path,"utf8");
const out=process.argv[2];if(!out)throw Error("output path required");
const rows=raw.trim().split("\n").map(JSON.parse).map((r,i)=>({...r,index:i})).filter(r=>r.generatorRecovers===true);
const vectors=[],seen=new Map();
const key=text=>{if(!seen.has(text)){seen.set(text,vectors.length);vectors.push(pooledFeatures(text));}return seen.get(text)};
const records=rows.map(r=>({index:r.index,gid:r.gid,lang:r.lang,jurisdiction:r.jurisdiction,family:r.gid.replace(/-\d{4}-\d{2}-\d{2}$/,""),clauseDigests:r.clauses.map(c=>createHash("sha256").update(c.toLowerCase().replace(/\s+/gu," ").trim()).digest("hex")),gold:r.clauses.flatMap((c,i)=>c===r.clauses[r.target]?[i]:[]),u:key(r.question),v:r.clauses.map(key),lex:r.clauses.map(c=>lexical(r.question,c))}));
writeFileSync(out,JSON.stringify({schema:"butler.clause-inputs/v1",sourceSha256:createHash("sha256").update(raw).digest("hex"),rows:records,vectors}));
