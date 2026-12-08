#!/usr/bin/env node
// Private source replay only. Never fetch, invoke model providers, or export source bodies.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runOwnerReceiptDiagnostic} from "./train_owner_receipt_scope.mjs";
const digest=s=>createHash("sha256").update(s,"utf8").digest("hex");
if(process.argv.length!==3)throw Error("usage: node run_owner_receipt_scope.mjs PRIVATE_SOURCE_TEXTS.json");
const privateSources=JSON.parse(readFileSync(process.argv[2],"utf8"));
const pointerText=readFileSync(new URL("./owner-receipt-scope-pointers-20261206.json",import.meta.url),"utf8");
const existingTrainer=readFileSync(new URL("./train_confer_conditional.mjs",import.meta.url),"utf8");
console.log(JSON.stringify(runOwnerReceiptDiagnostic(pointerText,privateSources,existingTrainer,digest),null,2));
