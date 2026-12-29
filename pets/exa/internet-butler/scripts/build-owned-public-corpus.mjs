#!/usr/bin/env node
/** Given existing reviewed public-source-excerpt rows, produce a pinned owned corpus. No network. */
import {makeOwnedPublicCorpus} from "../src/research/ownedPublicCorpus.mjs";
let bytes=0;const chunks=[];
for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>16*1024*1024)throw Error("input exceeds corpus budget");chunks.push(chunk);}
const corpus=await makeOwnedPublicCorpus(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))));
process.stdout.write(JSON.stringify(corpus)+"\n");
