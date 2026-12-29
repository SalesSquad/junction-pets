/** Read-only pairing of immutable source excerpts and an original named TAP run.
 * All pins are from a caller's separately trusted record. Structural match is
 * not provider authentication, semantic proof, permission, or deployment.
 */
import {createHash} from "node:crypto";
import {canonicalJson} from "../lib/council.ts";
const sha=(x,alg="sha256")=>createHash(alg).update(x).digest("hex");
const isHex=(s,n)=>typeof s==="string"&&s.length===n&&/^[0-9a-f]+$/.test(s);
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&
 Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const require=(ok,label)=>{if(!ok)throw Error(label);};
const simple=(x,limit=200)=>typeof x==="string"&&x.isWellFormed()&&x.length>0&&x.length<=limit&&!/[\u0000-\u001f\u007f]/u.test(x);
const safePath=x=>simple(x,320)&&/^[A-Za-z0-9_.\/-]+$/u.test(x)&&!x.split("/").some(y=>["",".",".."].includes(y));
const repoOK=x=>simple(x)&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(x);
export const sourceTestDigest=x=>sha(canonicalJson(x));

function pinnedExcerpt(role,spec,input,p){
 require(exact(spec,"path,blobSha,sha256,from,to,anchor")&&safePath(spec.path)&&
   isHex(spec.blobSha,40)&&isHex(spec.sha256,64)&&simple(spec.anchor,320)&&
   Number.isSafeInteger(spec.from)&&Number.isSafeInteger(spec.to)&&0<spec.from&&
   spec.from<=spec.to&&spec.to-spec.from<36,role+" expectation");
 require(exact(input,"repository,revision,path,text")&&input.repository===p.repository&&
   input.revision===p.revision&&input.path===spec.path&&typeof input.text==="string"&&
   input.text.isWellFormed()&&!input.text.includes("\0"),role+" source binding");
 const bytes=Buffer.from(input.text,"utf8");
 require(bytes.length>0&&bytes.length<=256*1024&&sha(bytes)===spec.sha256&&
   sha(Buffer.concat([Buffer.from("blob "+bytes.length+"\0"),bytes]),"sha1")===spec.blobSha,role+" source bytes");
 const lines=input.text.split("\n");
 if(lines.at(-1)==="")lines.pop();
 require(spec.to<=lines.length,role+" source lines");
 const selected=lines.slice(spec.from-1,spec.to);
 require(selected.filter(l=>l.trimStart().startsWith(spec.anchor)).length===1,role+" anchor is not unique in selected range");
 // Normalize neither code nor newlines: split/join retains all inter-line bytes.
 const excerpt=selected.join("\n");
 return {path:spec.path,blobSha:spec.blobSha,from:spec.from,to:spec.to,
   sha256:sha(excerpt),excerpt,url:`https://github.com/${p.repository}/blob/${p.revision}/${spec.path}#L${spec.from}-L${spec.to}`};
}

function tapResult(tap,testName){
 require(typeof tap==="string"&&tap.isWellFormed()&&Buffer.byteLength(tap)<=64*1024&&
   !tap.includes("\0"),"invalid TAP bytes");
 const lines=tap.trimEnd().split(/\r?\n/u);
 require(lines[0]==="TAP version 13"&&lines.filter(l=>l==="1..1").length===1&&
   !lines.some(l=>/^Bail out!/iu.test(l)), "expected one complete TAP plan");
 const tests=lines.filter(l=>/^(?:not )?ok(?: |$)/u.test(l));
 require(tests.length===1&&tests[0]==="ok 1 - "+testName,"named test did not pass");
 for(const [key,n] of [["tests",1],["pass",1],["fail",0],["skipped",0],["todo",0],["cancelled",0]]){
   const summary=lines.filter(x=>x.startsWith("# "+key+" "));
   require(summary.length===1&&summary[0]==="# "+key+" "+n,"incomplete TAP summary: "+key);
 }
}

export function inspectSourceTestEvidence({selection,expectedSelectionSha256,implementation,test,terminal=null}){
 require(exact(selection,"schema,repository,revision,environment,jobId,implementation,test,testName,terminalSha256")&&
   selection.schema==="butler.source-test-selection/v1"&&repoOK(selection.repository)&&
   isHex(selection.revision,40)&&simple(selection.environment,80)&&simple(selection.jobId,100)&&
   simple(selection.testName)&&!selection.testName.includes("#")&&isHex(selection.terminalSha256,64)&&
   isHex(expectedSelectionSha256,64)&&sourceTestDigest(selection)===expectedSelectionSha256,"invalid pinned selection");
 const p=selection;
 require(p.implementation?.path!==p.test?.path,"independent source roles required");
 require(p.test?.anchor==="test("+JSON.stringify(p.testName),"selected named test declaration required");
 const source=pinnedExcerpt("implementation",p.implementation,implementation,p);
 const testSource=pinnedExcerpt("test",p.test,test,p);
 const result={schema:"butler.source-test-evidence/v1",repository:p.repository,revision:p.revision,
   selectionSha256:expectedSelectionSha256,testName:p.testName,implementation:source,test:testSource,
   providerAuthenticated:false,semanticSupportEstablished:false,productionVerified:false,actionAuthorized:false};
 if(terminal===null)return {...result,state:"held_no_terminal_receipt"};
 require(exact(terminal,"schema,repository,revision,environment,jobId,exitCode,testPath,testBlobSha,implementationBlobSha,tap")&&
   terminal.schema==="butler.source-test-terminal/v1"&&terminal.repository===p.repository&&
   terminal.revision===p.revision&&terminal.environment===p.environment&&terminal.jobId===p.jobId&&
   terminal.testPath===p.test.path&&terminal.testBlobSha===p.test.blobSha&&
   terminal.implementationBlobSha===p.implementation.blobSha&&Number.isInteger(terminal.exitCode)&&
   sourceTestDigest(terminal)===p.terminalSha256,"terminal receipt mismatch");
 if(terminal.exitCode!==0)return {...result,state:"held_test_failed",jobId:p.jobId,terminalSha256:p.terminalSha256};
 tapResult(terminal.tap,p.testName);
 return {...result,state:"matched_source_and_named_test",jobId:p.jobId,environment:p.environment,terminalSha256:p.terminalSha256};
}
