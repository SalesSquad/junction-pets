// Read-only consumer of the existing Knowledge OS latest pointer.
// Caller supplies an already-authorized local checkout; never an HTTP request.
import {openSync,readSync,closeSync,fstatSync,constants,realpathSync} from "node:fs";
import {createHash} from "node:crypto";
import {join,resolve,relative,isAbsolute} from "node:path";
import {buildPortfolio,searchPortfolio} from "./portfolio.mjs";
import {lexicalRank} from "./ranking.ts";

const MAX=16*1024*1024, POINTER="system/portfolio/source-projections/latest.json";
const SHA=/^[0-9a-f]{40}$/;
const patterns={
 registry:/^system\/portfolio\/registries\/projects\.json$/,
 catalog:/^system\/portfolio\/source-projections\/github-capability-source-[0-9]{8}\.json$/,
 reviews:/^system\/portfolio\/source-projections\/repository-capability-review-[0-9]{8}\.json$/
};
const keys=Object.keys(patterns);
function fail(){throw Error("portfolio generation unavailable");}
function readBounded(path,max){
 if(typeof path!=="string"||!path)fail();
 const fd=openSync(path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
 try{
  const st=fstatSync(fd);
  if(!st.isFile()||st.size>max)fail();
  const bytes=Buffer.alloc(max+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got;}
  if(n>max)fail();
  return bytes.subarray(0,n);
 }finally{closeSync(fd);}
}
function parse(raw){return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));}
export function readPinned(path,pin){
 if(typeof pin!=="string"||!SHA.test(pin))throw Error("explicit Git blob pin required");
 const raw=readBounded(path,MAX);
 if(createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex")!==pin)throw Error("portfolio Git blob mismatch");
 return parse(raw);
}
function confined(root,path){
 const target=realpathSync(join(root,path)),rel=relative(root,target);
 if(!rel||rel===".."||rel.startsWith("../")||rel.startsWith("..\\")||isAbsolute(rel))fail();
 return target;
}
function exactKeys(v,w){return v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===w.length&&w.every(k=>Object.hasOwn(v,k));}
function validateOptions(input){
 const allowed=["query","repo","project","limit","includeArchived","includeCandidates"];
 if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!allowed.includes(k)))throw Error("invalid portfolio query");
 return input;
}
export function createPortfolioRuntime(notesRoot){
 if(typeof notesRoot!=="string"||!notesRoot)fail();
 const root=realpathSync(resolve(notesRoot));
 return Object.freeze({query(input){
  validateOptions(input);
  const raw=readBounded(confined(root,POINTER),65536), pointer=parse(raw);
  if(pointer?.schema!=="sales-squad.portfolio-source-projection-pointer/v1")fail();
  const g=pointer.capability_discovery_projection;
  if(!exactKeys(g,["schema","source_revision","registry","catalog","reviews"])||
     g.schema!=="sales-squad.portfolio-capability-discovery-pointer/v1"||
     typeof g.source_revision!=="string"||!SHA.test(g.source_revision))fail();
  const sourceBlobs={};
  const docs=keys.map(k=>{
    const ref=g[k];
    if(!exactKeys(ref,["path","blob_sha"])||typeof ref.path!=="string"||!patterns[k].test(ref.path)||typeof ref.blob_sha!=="string"||!SHA.test(ref.blob_sha))fail();
    sourceBlobs[k]=ref.blob_sha;
    return readPinned(confined(root,ref.path),ref.blob_sha);
  });
  const result=searchPortfolio(buildPortfolio(...docs),input,lexicalRank);
  return {...result,sourceBlobs,sourceRevision:g.source_revision,generationSha256:createHash("sha256").update(raw).digest("hex")};
 }});
}
