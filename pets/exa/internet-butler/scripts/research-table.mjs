#!/usr/bin/env node
import {projectResearchTable} from "../relay/research-table.mjs";
try{
 let size=0;const chunks=[];
 for await(const chunk of process.stdin){size+=chunk.length;if(size>8*1024*1024)throw Error("input exceeds 8 MiB");chunks.push(chunk);}
 const input=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(!input||Object.keys(input).sort().join(",")!=="collection,plan")throw Error("expected collection and plan");
 const result=await projectResearchTable(input.collection,input.plan);
 process.stdout.write(JSON.stringify(result)+"\n");
}catch(error){process.stderr.write("research table refused: "+String(error.message)+"\n");process.exitCode=2;}
