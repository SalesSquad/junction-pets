import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {canonicalJson} from "../src/lib/council.ts";
import {reviewPublicCaptures} from "../src/research/publicCaptureBrief.mjs";
import {reviewPublicFieldProposals} from "../src/research/publicFieldProposals.mjs";
const digest=s=>createHash("sha256").update(s).digest("hex");
const seal=body=>({...body,captureDigest:digest(canonicalJson(body))});
const a="https://example.org/ceramics-a",b="https://example.org/ceramics-b",c="https://example.org/ceramics-c";
const ta="The ceramic catalog lists 12 cups and availability true with 🐟 café art";
const tb="The ceramic catalog lists 15 cups and availability false";
const tc="The ceramic catalog lists 012 cups and 9007199254740992 bowls with xtrue";
const search=(query,sources)=>seal({schema:"butler.public-search-capture/v1",provider:"exa-keyless",scope:"public",query,sources,authority:"discovery-only",trainingEligible:false,publicationEligible:false});
const captureInput=()=>({query:"ceramic catalog",searchCaptures:[
 search("ceramic catalog",[{url:a,title:"A",highlights:[ta]},{url:b,title:"B",highlights:[tb]},{url:c,title:"C",highlights:[tc]}]),
 search("ceramic details",[{url:a,title:"A",highlights:[ta]}])],fetchCaptures:[],limit:3});
async function fixture(){
 const input=captureInput(),brief=await reviewPublicCaptures(input);
 const select=(url,literal)=>{const r=brief.rows.find(x=>x.url===url);assert.ok(r);const start=r.exactProviderExcerpt.indexOf(literal);assert.ok(start>=0);return {url,excerptSha256:r.excerptSha256,start,end:start+literal.length}};
 return {captureInput:input,select,fields:[
  {key:"quantity",type:"integer",selections:[select(a,"12"),select(b,"15")]},
  {key:"available",type:"boolean",selections:[select(a,"true")]},
  {key:"art",type:"text",selections:[select(a,"🐟 café")]},
  {key:"unknown",type:"text",selections:[]}]};
}
test("typed proposals preserve conflict, unknown and exact provider evidence independently",async()=>{
 const {captureInput,fields}=await fixture(),input={captureInput,fields},r=await reviewPublicFieldProposals(input);
 assert.deepEqual(r.counts,{captured:2,unknown:1,conflict:1});
 const q=r.fields.find(f=>f.key==="quantity");assert.equal(q.status,"conflict");assert.deepEqual(q.choices.map(x=>x.value),[12,15]);
 assert.equal(r.fields.find(f=>f.key==="available").choices[0].value,true);
 assert.equal(r.fields.find(f=>f.key==="art").choices[0].value,"🐟 café");
 assert.deepEqual(r.fields.find(f=>f.key==="unknown").choices,[]);
 assert.equal(r.publisherBytesAuthenticated,false);assert.equal(r.semanticSupportEstablished,false);assert.equal(r.entityMatchEstablished,false);assert.equal(r.providerCalls,0);assert.equal(r.modelCalls,0);
 for(const field of r.fields)for(const choice of field.choices)for(const p of choice.evidence){
  const capture=captureInput.searchCaptures.find(x=>x.captureDigest===p.captureDigest);
  const text=capture.sources[p.sourceIndex].highlights[p.highlightIndex];
  assert.equal(capture.sources[p.sourceIndex].url,p.url);
  assert.equal(digest(text.slice(p.sourceExcerptStart,p.sourceExcerptEnd)),p.sourceExcerptSha256);
  const raw=text.slice(p.start,p.end);assert.equal(raw,p.exactProviderLiteral);assert.equal(digest(raw),p.literalSha256);
  if(field.type==="integer")assert.equal(Number(raw),choice.value);
  else if(field.type==="boolean")assert.equal(raw==="true",choice.value);
  else assert.equal(raw,choice.value);
 }
 assert.equal(q.choices[0].evidence.length,2);
 const {proposalDigest,...body}=r;assert.equal(proposalDigest,digest(canonicalJson(body)));
 const permuted={captureInput:{...captureInput,searchCaptures:[...captureInput.searchCaptures].reverse()},fields:[...fields].reverse().map(f=>({...f,selections:[...f.selections].reverse()}))};
 assert.deepEqual(await reviewPublicFieldProposals(permuted),r);
 assert.deepEqual(await reviewPublicFieldProposals({...input,fields:fields.map(f=>({...f,selections:[...f.selections,...f.selections]}))}),r);
});
test("invalid types, stale selections, partial literals and mismatched capture reject without mutation",async()=>{
 const {captureInput,fields,select}=await fixture(),good={captureInput,fields},saved=structuredClone(good);
 const reject=async(type,selection)=>assert.rejects(reviewPublicFieldProposals({captureInput,fields:[{key:"test",type,selections:[selection]}]}));
 await reject("integer",select(a,"2"));await reject("integer",select(c,"012"));await reject("integer",select(c,"9007199254740992"));
 await reject("boolean",select(c,"true"));await reject("text",{...select(a,"🐟"),end:select(a,"🐟").start+1});
 await reject("text",{...select(a,"12"),excerptSha256:"0".repeat(64)});
 await reject("text",{...select(a,"12"),url:"https://example.org/unseen"});
 await reject("text",{...select(a,"12"),start:-1});
 await reject("decimal",select(a,"12"));
 await assert.rejects(reviewPublicFieldProposals({captureInput,fields:[fields[0],fields[0]]}));
 await assert.rejects(reviewPublicFieldProposals({captureInput,fields:[{...fields[0],infer:true}]}));
 const tampered=structuredClone(captureInput);tampered.searchCaptures[0].sources[0].highlights[0]="ceramic catalog changed";
 await assert.rejects(reviewPublicFieldProposals({captureInput:tampered,fields}));
 assert.deepEqual(good,saved);
 assert.equal((await reviewPublicFieldProposals(good)).counts.conflict,1);
});
test("source-bound fetch selection replays original fetch span and independent digest",async()=>{
 const input=captureInput();
 const raw="ceramic catalog detailed availability true and cups 27";
 input.fetchCaptures=[seal({schema:"butler.public-fetch-capture/v1",provider:"exa-keyless",scope:"public",requestedUrls:[a],excerpt:raw,authority:"provider-output-only",trainingEligible:false,publicationEligible:false})];
 input.query="detailed availability";
 const brief=await reviewPublicCaptures(input),row=brief.rows.find(r=>r.url===a);assert.ok(row);
 const start=row.exactProviderExcerpt.indexOf("27");assert.ok(start>=0);
 const r=await reviewPublicFieldProposals({captureInput:input,fields:[{key:"cups",type:"integer",selections:[{url:a,excerptSha256:row.excerptSha256,start,end:start+2}]}]});
 assert.equal(r.fields[0].choices[0].value,27);
 const p=r.fields[0].choices[0].evidence[0];assert.equal(p.sourceType,"provider-fetch-excerpt");assert.equal(raw.slice(p.start,p.end),"27");assert.equal(p.literalSha256,digest("27"));
});
