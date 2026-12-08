#!/usr/bin/env node
import {auditLocalSources,replayLocalSourceAudit} from "../src/research/localSourceAudit.mjs";
try{
 let size=0;const parts=[];
 for await(const part of process.stdin){size+=part.length;if(size>16*1024*1024)throw Error("input byte limit");parts.push(part);}
 const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));
 if(!value||Object.keys(value).sort().join(",")!==(value.mode==="audit"?"input,mode":"audit,input,mode"))throw Error("request shape");
 if(value.mode!=="audit"&&value.mode!=="replay")throw Error("invalid mode");
 const result=value.mode==="audit"?await auditLocalSources(value.input):await replayLocalSourceAudit(value.input,value.audit);
 const output=JSON.stringify(result)+"\n";if(Buffer.byteLength(output)>15*1024*1024)throw Error("output byte limit");
 process.stdout.write(output);
}catch{process.stderr.write("Butler local source audit refused invalid or inconsistent input.\n");process.exitCode=2;}
