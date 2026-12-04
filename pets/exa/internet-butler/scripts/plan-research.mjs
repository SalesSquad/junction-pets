#!/usr/bin/env node
import {readFileSync,statSync} from 'node:fs';
import {planResearch} from '../src/research/stochasticPlanner.mjs';
const args=process.argv.slice(2);
if(args.length!==1||!args[0].startsWith('--input='))throw Error('usage: node scripts/plan-research.mjs --input=assumptions.json');
const path=args[0].slice(8);const st=statSync(path);if(!st.isFile()||st.size>65536)throw Error('bounded assumptions file required');
console.log(JSON.stringify(planResearch(JSON.parse(readFileSync(path,'utf8'))),null,2));
