#!/usr/bin/env node
// Owner-local explicit bounded JSON input only. No provider, filesystem or scheduler access.
import { projectResearchHistory } from "../src/memory/researchHistory.mjs";
const MAX_INPUT=12*1024*1024;
try {
  if(process.argv.length!==2) throw Error("unexpected argument");
  let bytes=0;const parts=[];
  for await(const part of process.stdin){
    bytes+=part.length;if(bytes>MAX_INPUT)throw Error("input budget");parts.push(part);
  }
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));
  if(!value||typeof value!=="object"||Object.keys(value).sort().join(",")!=="history,snapshots")throw Error("input shape");
  const projection=await projectResearchHistory(value.history,value.snapshots);
  console.log(JSON.stringify(projection));
}catch{console.error("Butler research history refused: invalid or incomplete pinned captures.");process.exitCode=2;}
