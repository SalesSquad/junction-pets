#!/usr/bin/env node
import {readOwnedPublicCorpus,compareOwnedPublicCorpora} from "../src/research/ownedPublicCorpus.mjs";
const [before,beforeSha,after,afterSha,...rest]=process.argv.slice(2);
if(!before||!beforeSha||!after||!afterSha||rest.length)throw Error("usage: compare-owned-public-corpus.mjs <before file> <before SHA256> <after file> <after SHA256>");
const [a,b]=await Promise.all([readOwnedPublicCorpus(before,beforeSha),readOwnedPublicCorpus(after,afterSha)]);
process.stdout.write(JSON.stringify(await compareOwnedPublicCorpora(a,b))+"\n");
