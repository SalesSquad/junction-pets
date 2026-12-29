/** Exact incumbent BM25 + independent char TF-IDF and fixed RRF.
 * Public human evidence annotations; rank and abstention are separate claims.
 */
import {bm25, reciprocalRankFusion} from "../src/memory/ranking.ts";
import {readFileSync} from "node:fs";
const input=JSON.parse(readFileSync(0,"utf8"));
const rank=(scores)=>[...scores].filter(([,v])=>v>0).sort(([a,x],[b,y])=>y-x||(a<b?-1:a>b?1:0));
const grams=s=>{const c=new Map();for(const w of (s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[])){const x=" "+w+" ";for(const n of [2,3,4])for(let i=0;i+n<=x.length;i++){const g=x.slice(i,i+n);c.set(g,1+(c.get(g)??0));}}return c;};
function charScores(q,docs){
 const vectors=docs.map(d=>grams(d.text)),query=grams(q),df=new Map();
 for(const v of vectors)for(const k of v.keys())df.set(k,(df.get(k)??0)+1);
 const weight=(k,n)=>(1+Math.log(n))*(1+Math.log((1+docs.length)/(1+(df.get(k)??0))));
 const qv=new Map([...query].map(([k,n])=>[k,weight(k,n)])),qn=Math.hypot(...qv.values());
 return new Map(vectors.map((v,i)=>{let dot=0,sq=0;for(const [k,n] of v){const w=weight(k,n);dot+=w*(qv.get(k)??0);sq+=w*w;}return [docs[i].id,qn&&sq?dot/(qn*Math.sqrt(sq)):0];}));
}
function score(r){
 const b=rank(bm25(r.query,r.docs)),c=rank(charScores(r.query,r.docs));
 const f=reciprocalRankFusion([b.map(x=>x[0]),c.map(x=>x[0])]);
 const margin=(a)=>a.length?(a[0][1]-(a[1]?.[1]??0))/a[0][1]:0;
 const cols={bm25:b,char:c,rrf:f},confidence={bm25:margin(b),char:margin(c),rrf:Math.min(margin(b),margin(c))};
 return Object.fromEntries(Object.entries(cols).map(([k,a])=>{
  const gold=new Set(r.gold),first=a.find(x=>gold.has(x[0])),position=first?a.filter(x=>x[1]>=first[1]).length:Infinity;
  return [k,{negative:r.negative,family:r.family,position,confidence:confidence[k],nonempty:a.length>0}];
 }));
}
const data=Object.fromEntries(Object.entries(input).map(([s,rows])=>[s,rows.map(score)]));
function summary(rows,t){
 const pos=rows.filter(x=>!x.negative),neg=rows.filter(x=>x.negative),admit=x=>x.nonempty&&x.confidence>=t;
 const accepted=pos.filter(admit),falseAccepted=neg.filter(admit),badFamilies=new Set([...falseAccepted,...accepted.filter(r=>r.position!==1)].map(r=>r.family));
 const acceptedFamilies=new Set([...accepted,...falseAccepted].map(r=>r.family));
 return {positive:pos.length,negative:neg.length,hit1:pos.filter(r=>r.position===1).length,hit5:pos.filter(r=>r.position<=5).length,mrr:pos.reduce((a,r)=>a+(1/r.position),0)/pos.length,acceptedPositive:accepted.length,falseAcceptedNegative:falseAccepted.length,acceptedIncorrectTop1:accepted.filter(r=>r.position!==1).length,acceptedFamilies:acceptedFamilies.size,incorrectAcceptedFamilies:badFamilies.size};
}
const results={};
for(const arm of ["bm25","char","rrf"]){
 const dev=data.dev.map(r=>r[arm]),test=data.test.map(r=>r[arm]);
 // Predeclared fixed grid. Optimize ONLY development false-positive control.
 const grid=[0,.05,.1,.2,.3,.4,.5,.75,1,Infinity];
 const eligible=grid.map(t=>({t,m:summary(dev,t)})).filter(o=>o.m.falseAcceptedNegative<=.1*o.m.negative).sort((a,b)=>b.m.acceptedPositive-a.m.acceptedPositive||b.t-a.t);
 const {t,m}=eligible[0];
 results[arm]={threshold:t===Infinity?"always-abstain":t,dev:m,test:summary(test,t),unfilteredTest:summary(test,0)};
}
console.log(JSON.stringify({runtime:process.version,thresholdSelection:"dev only; maximum positive acceptance with <=10% dev negatives falsely accepted; conservative tie rank",results,training:false,productionEligible:false}));
