#!/usr/bin/env node
import {acquirePublicReleaseCorpus,releaseSourceIDs} from "../src/research/ownedReleaseSources.mjs";
const args=process.argv.slice(2);
if(args.length===1&&args[0]==="--list"){process.stdout.write(JSON.stringify(releaseSourceIDs())+"\n");}
else{const corpus=await acquirePublicReleaseCorpus(args);process.stdout.write(JSON.stringify(corpus)+"\n");}
