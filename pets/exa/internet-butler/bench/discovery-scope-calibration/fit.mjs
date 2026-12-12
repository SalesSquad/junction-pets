import {bm25} from '../../src/memory/ranking.ts';
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Authored synthetic capability notes; no existing benchmark, provider or owner content.
const families=[
 ['train','study','assignment deadline','homework due dates','weekly view','visible timetable'],
 ['train','library','document import','file intake','duplicate alert','repeat warning'],
 ['train','inventory','stock count','available items','bin location','shelf marker'],
 ['train','design','theme export','palette download','layout preview','canvas rendering'],
 ['train','habits','routine reminder','habit prompt','daily check','today assessment'],
 ['train','booking','reservation receipt','booking confirmation','time change','reschedule'],
 ['dev','transport','transit alert','service disruption','platform update','station message'],
 ['dev','finance','invoice export','billing download','monthly total','period balance'],
 ['dev','shortcuts','voice command','spoken request','manual trigger','button control'],
 ['test','calendar','time conflict','schedule clash','calendar subscription','external feed'],
 ['test','shopping','shared shopping','collaborative groceries','offline retry','network recovery'],
 ['test','camera','image caption','photo description','archive search','media lookup'],
 ['test','weather','rain forecast','precipitation outlook','local warning','area notice'],
 ['test','records','retention period','deletion window','audit export','history download'],
 ['test','fitness','activity goal','movement target','wearable sync','device integration']
];
const doc=(id,text)=>({id,text});
const rows=families.flatMap(([split,domain,key,alias,other,alt])=>{
 const fixtures=[
  [key,[doc('G',`The ${domain} service supports ${key} for standard accounts.`),doc('D',`The ${domain} guide covers ${other} for standard accounts.`)],'G','literal'],
  [key,[doc('G',`The ${domain} service offers ${key} for standard customers.`),doc('D',`The index describes the feature called ${key.split(' ')[0]}.`)],'G','partial rival'],
  [key,[doc('D',`The demo version exposes the heading ${key.split(' ')[0]} but supplies no configuration.`),doc('X',`The settings page lists ${other}.`)],null,'missing'],
  [key,[doc('D',`The ${domain} navigation includes a menu item called ${key}; implementation has not been verified.`),doc('X',`The guide describes ${alt}.`)],null,'misleading complete phrase'],
  [key,[doc('D',`The ${domain} guide confirms the service does not support ${key}.`),doc('X',`The settings page lists ${other}.`)],null,'explicit denial'],
  [alias,[doc('G',`The supplied app has ${key} for every account.`),doc('D',`The app contains a ${alt} feature.`)],'G','same meaning, no guarantee of overlap'],
  [other,[doc('G',`At launch, ${other} is enabled for verified accounts.`),doc('D',`Today the service supports ${key}.`),doc('X',`Users report that ${alt} is useful.`)],'G','third candidate'],
  [other,[doc('D',`The service pilot described ${other}, which dates to last year.`),doc('X',`The service now lists ${key} and account settings.`)],null,'stale source']
 ];return fixtures.map(([query,docs,gold,condition])=>({split,domain,query,docs,gold,condition}));
});
function terms(s){return new Set(s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]{2,}/gu)??[]);}
const features=rows.map(r=>{
 const scored=[...bm25(r.query,r.docs)].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 if(!scored.length)return {...r,top:null,score:0,margin:0,coverage:0};
 const [top,score]=scored[0],margin=(score-(scored[1]?.[1]??0))/score;
 const query=terms(r.query),d=terms(r.docs.find(x=>x.id===top).text);
 return {...r,top,score,margin,coverage:[...query].filter(t=>d.has(t)).length/query.size};
});
function evaluate(xs, params){
 let correct=0,falseAccept=0,wrongLead=0,abstain=0,miss=0,known=0,missing=0;
 for(const x of xs){const admit=!!x.top&&(!params||(x.score>=params.s&&x.margin>=params.m&&x.coverage>=params.c));
 if(x.gold)known++;else missing++;
 if(!admit){abstain++;miss+=Number(!!x.gold);continue}
 if(!x.gold)falseAccept++;else if(x.gold===x.top)correct++;else wrongLead++;
 }
 return {n:xs.length,known,missing,correct,falseAccept,wrongLead,miss,abstain};
}
const subset=s=>features.filter(x=>x.split===s), cost=x=>x.correct-2*x.falseAccept-3*x.wrongLead;
const grid=[];for(const s of [.0,.2,.4,.6,.8,1,1.3,1.6])for(const m of [.0,.25,.5,.75,1])for(const c of [.0,.5,1])grid.push({s,m,c});
const ordinal=(x,y)=>x.s-y.s||x.m-y.m||x.c-y.c;
const lex=(x,y,part)=>cost(evaluate(subset(part),y))-cost(evaluate(subset(part),x))||ordinal(x,y);
const candidates=grid.sort((a,b)=>lex(a,b,'train')).slice(0,20);
const fit=[...candidates].sort((a,b)=>lex(a,b,'dev'))[0];
const report={schema:'butler.synthetic-public-source-retrieval-calibration/1',source:'070f9e0fbe55ab176cff1ab8369b6b0c47785ebd',rankerGitBlob:'eb953797563514f5b34250e1fe3033c3d113dd99',corpusSha256:hash(rows),productionEligible:false,purpose:'retrieval only; no citation or capability claim',split:{train:6,dev:3,test:6},gridSize:grid.length,fit,metrics:Object.fromEntries(['train','dev','test'].map(s=>[s,{bm25:evaluate(subset(s),null),fit:evaluate(subset(s),fit)}])),testFailureTypes:Object.fromEntries([...new Set(subset('test').map(x=>x.condition))].map(c=>[c,evaluate(subset('test').filter(x=>x.condition===c),fit)]))};
writeFileSync('report.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
