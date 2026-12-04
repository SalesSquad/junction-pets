// Source-pinned own encoder experiment. No external inference, no network, no production authority.
export function decode64(s){const abc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";let a=0,b=0,out=[];for(const c of s){if(c==="=")break;const x=abc.indexOf(c);if(x<0)throw Error("bad tensor encoding");a=(a<<6)|x;b+=6;if(b>=8){b-=8;out.push((a>>>b)&255)}}return Uint8Array.from(out)}

export function prepare(a){if(a?.schema!=="butler.warpfield-encoder/v1"||a.featureDim!==1024||a.stateDim!==12)throw Error("bad encoder");return Object.fromEntries(Object.entries({e1:[1036,128],e2:[128,96]}).map(([k,[input,output]])=>{const l=a.layers[k],b=decode64(l.weight);if(l.input!==input||l.output!==output||b.length!==input*output||l.bias.length!==output||!l.bias.every(Number.isFinite)||!Number.isFinite(l.scale)||l.scale<=0)throw Error("invalid encoder");return[k,{input,output,bias:l.bias,w:Float32Array.from(b,v=>(v>127?v-256:v)*l.scale)}]}))}

export function features(t){const x=new Float32Array(1036);for(const word of t.toLowerCase().replace(/\s+/gu," ").trim().slice(0,140).match(/[\p{L}\p{N}]+/gu)??[]){const w=Array.from("^"+word+"$");for(const n of [2,3,4])for(let j=0;j+n<=w.length;j++){let h=2166136261;for(let k=j;k<j+n;k++)h=Math.imul(h^w[k].charCodeAt(0),16777619)>>>0;x[h%1024]+=h>>>31===0?1:-1}}const norm=Math.sqrt(x.reduce((s,v)=>s+v*v,0));if(norm)for(let i=0;i<1024;i++)x[i]/=norm;return x}

export function dense(l,x){const y=new Float32Array(l.output);for(let j=0;j<y.length;j++){let s=l.bias[j];for(let i=0;i<x.length;i++)s+=l.w[j*x.length+i]*x[i];y[j]=Math.max(0,s)}return y}

export function chunks(s){if(typeof s!=="string"||!s.trim()||s.length>24000)throw Error("evidence text out of bounds");const out=[];let cur="";for(const word of s.match(/\S+/gu)??[]){if(word.length>140){if(cur){out.push(cur);cur=""}for(let i=0;i<word.length;i+=140)out.push(word.slice(i,i+140));continue}if(cur.length+word.length+1>140){out.push(cur);cur=""}cur+=(cur?" ":"")+word}if(cur)out.push(cur);if(out.length>256)throw Error("too many chunks");return out}

export function words(s){return s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]}

export function lexical(claim,evidence){const a=words(claim),b=words(evidence),bs=new Set(b),as=new Set(a),shared=[...as].filter(x=>bs.has(x)).length;const nums=x=>x.filter(w=>/^\d+$/.test(w)),an=nums(a),bn=nums(b);const neg=x=>x.filter(w=>["not","no","never","ei","nicht","inte","without","kein"].includes(w)).length;const big=x=>new Set(x.slice(1).map((w,i)=>x[i]+" "+w));const ab=big(a),bb=big(b),m=[...ab].filter(x=>bb.has(x)).length;return [shared/Math.max(1,as.size),shared/Math.max(1,bs.size),shared/Math.max(1,as.size+bs.size-shared),m/Math.max(1,ab.size),Number(an.length>0),an.filter(x=>bn.includes(x)).length/Math.max(1,an.length),Number(an.some(x=>!bn.includes(x))),Number(neg(a)!==neg(b)),Number(evidence.toLowerCase().includes(claim.toLowerCase())),Math.min(1,a.length/Math.max(1,b.length)),Math.min(1,b.length/100),Number(bn.length>0)]}

export function makeFeaturizer(backbone,cacheLimit=8192){const enc=prepare(backbone),cache=new Map();const embed=t=>{if(cache.has(t))return cache.get(t);const z=new Float32Array(96),ss=chunks(t);for(const s of ss){const v=dense(enc.e2,dense(enc.e1,features(s)));for(let i=0;i<96;i++)z[i]+=v[i]/ss.length}const norm=Math.sqrt(z.reduce((s,v)=>s+v*v,0));if(norm)for(let i=0;i<96;i++)z[i]/=norm;if(cache.size<cacheLimit)cache.set(t,z);return z};return (claim,evidence,mode)=>{const lex=lexical(claim,evidence);if(mode==="lexical")return lex;const u=embed(claim),v=embed(evidence),pair=[];for(let i=0;i<96;i++)pair.push(u[i],v[i],Math.abs(u[i]-v[i]),u[i]*v[i]);return mode==="encoder"?pair:[...lex,...pair]}}

export function seeded(seed){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}}

export function softmax(z,t=1){const max=Math.max(...z),a=z.map(x=>Math.exp((x-max)/t)),sum=a.reduce((s,v)=>s+v,0);return a.map(v=>v/sum)}

export function vector(row,h){return row.map((v,i)=>(v-h.mean[i])*h.inv[i])}

export function logits(row,h){const x=vector(row,h);return h.w.map((w,k)=>w.reduce((s,v,i)=>s+v*x[i],h.b[k]))}

export function fitHead(rows,y,seed=20261204){const n=rows.length,d=rows[0].length,mean=Array(d).fill(0),inv=Array(d).fill(0);for(const x of rows)for(let i=0;i<d;i++)mean[i]+=x[i]/n;for(const x of rows)for(let i=0;i<d;i++)inv[i]+=(x[i]-mean[i])**2/n;for(let i=0;i<d;i++)inv[i]=1/Math.max(.02,Math.sqrt(inv[i]));const h={mean,inv,w:Array.from({length:3},()=>Array(d).fill(0)),b:[0,0,0],temperature:1};const xs=rows.map(x=>vector(x,h)),rng=seeded(seed),idx=Array.from({length:n},(_,i)=>i);for(let epoch=0;epoch<24;epoch++){for(let i=n-1;i>0;i--){const j=Math.floor(rng()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}const lr=.035/Math.sqrt(1+epoch/4);for(const i of idx){const x=xs[i],p=softmax(h.w.map((w,k)=>w.reduce((s,v,j)=>s+v*x[j],h.b[k])));for(let k=0;k<3;k++){const e=p[k]-Number(y[i]===k);h.b[k]-=lr*e;for(let j=0;j<d;j++)h.w[k][j]-=lr*(e*x[j]+.001*h.w[k][j])}}}return h}

export function argmax(a){return a.indexOf(Math.max(...a))}

export function grade(ps,ys,threshold=0){let correct=0,covered=0,good=0,loss=0,brier=0;const classes=[0,0,0],hits=[0,0,0],bins=Array.from({length:10},()=>({n:0,p:0,y:0}));for(let i=0;i<ys.length;i++){const p=ps[i],y=ys[i],k=argmax(p),hit=Number(k===y);correct+=hit;classes[y]++;hits[y]+=hit;loss-=Math.log(Math.max(1e-15,p[y]));brier+=p.reduce((s,v,j)=>s+(v-Number(j===y))**2,0)/2;const bin=bins[Math.min(9,Math.floor(p[k]*10))];bin.n++;bin.p+=p[k];bin.y+=hit;if(p[k]>=threshold){covered++;good+=hit}}const n=ys.length;return {n,accuracy:correct/n,balancedAccuracy:hits.reduce((s,v,k)=>s+(classes[k]?v/classes[k]:0),0)/classes.filter(x=>x>0).length,brier:brier/n,logLoss:loss/n,ece:bins.reduce((s,b)=>s+Math.abs(b.p-b.y),0)/n,coverage:covered/n,selectiveAccuracy:covered?good/covered:null,covered,classes,hits}}

export function calibrate(h,rows,y){const z=rows.map(x=>logits(x,h));let best={nll:Infinity,t:1};for(const t of [.5,.75,1,1.5,2,3,4,6,8]){const nll=grade(z.map(x=>softmax(x,t)),y).logLoss;if(nll<best.nll)best={nll,t}}h.temperature=best.t;const p=z.map(x=>softmax(x,best.t));const candidates=[.6,.7,.8,.85,.9,.95,.98].map(t=>({t,...grade(p,y,t)})).filter(x=>x.covered>=30&&x.selectiveAccuracy>=.95);h.threshold=candidates.length?candidates[0].t:1.01;return {...grade(p,y,h.threshold),temperature:h.temperature,threshold:h.threshold}}

export function corpus(){
 const families=[
 ["train","rail","A rail voucher is worth {v} credits.","The rail voucher is worth {v} credits.","Rail timetable information is available at the station."],
 ["train","library","Library loans last {v} days.","A library loan lasts {v} days.","The library publishes its opening hours."],
 ["train","factory","Machine inspections occur every {v} weeks.","The machine inspection interval is {v} weeks.","Operators receive a training handbook."],
 ["train","warehouse","Each storage bin holds {v} boxes.","A storage bin holds {v} boxes.","Bins have an identification label."],
 ["train","aviation","The runway lamp is tested every {v} hours.","The runway lamp is tested every {v} hours.","The airfield has a control tower."],
 ["train","school","The course lasts {v} months.","The course lasts {v} months.","The school offers optional workshops."],
 ["train","clinic","Appointments require {v} days of notice.","An appointment requires {v} days of notice.","The clinic has a reception desk."],
 ["train","energy","The inverter is rated at {v} watts.","The inverter is rated at {v} watts.","The inverter is mounted in a cabinet."],
 ["train","fi","Huoltoväli on {v} päivää.","Laite huolletaan {v} päivän välein.","Laitteella on sarjanumero."],
 ["train","de","Die Prüfung erfolgt alle {v} Tage.","Die Prüfung erfolgt alle {v} Tage.","Das Gerät ist im Register erfasst."],
 ["valid","museum","The exhibit is open for {v} weeks.","The exhibition lasts {v} weeks.","The museum has a café."],
 ["valid","port","The berth accepts vessels up to {v} metres.","The berth length limit is {v} metres.","The port publishes a map."],
 ["valid","sv","Lagringstiden är {v} dagar.","Materialet lagras i {v} dagar.","Lagret har en ingång."],
 ["test","garden","Seedlings are watered every {v} hours.","Watering occurs every {v} hours.","Seedlings grow under lamps."],
 ["test","survey","Survey responses are due within {v} days.","Participants have {v} days to respond.","The survey contains several questions."],
 ["test","satellite","The satellite completes an orbit in {v} minutes.","An orbit takes {v} minutes.","The satellite transmits telemetry."],
 ["test","fi-test","Sopimuksen tarkastusväli on {v} kuukautta.","Sopimus tarkastetaan {v} kuukauden välein.","Sopimus on kirjattu arkistoon."],
 ["test","de-test","Die Lieferung erfolgt binnen {v} Stunden.","Die Lieferfrist beträgt {v} Stunden.","Der Lieferant hat eine Webseite."]];
 const out={train:[],valid:[],test:[]};for(const [split,id,claim,para,irrelevant] of families)for(let i=0;i<20;i++){const v=11+((i*17+id.length*7)%89),wrong=v+1+i%7,q=claim.replace("{v}",String(v)),prefix=i%2?"Record: ":"";for(const [label,evidence] of [[0,para.replace("{v}",String(v))],[1,para.replace("{v}",String(wrong))],[2,irrelevant]])out[split].push({family:id,claim:q,evidence:prefix+evidence,label})}return out
}

export function predict(h,f,claim,evidence){const p=softmax(logits(f(claim,evidence,h.mode),h),h.temperature);return {probabilities:{supports:p[0],contradicts:p[1],unknown:p[2]},confidence:Math.max(...p),refused:Math.max(...p)<h.threshold,choice:["supports","contradicts","unknown"][argmax(p)]}}

export function ownEncoderProvider(backbone,h){if(h?.schema!=="butler.encoder-head/v1"||!["hybrid","encoder","lexical"].includes(h.mode)||!Number.isFinite(h.temperature)||h.temperature<=0||!Number.isFinite(h.threshold)||h.threshold<0||h.threshold>1.01)throw Error("bad head");const d=h.mode==="lexical"?12:h.mode==="encoder"?384:396;if(h.mean.length!==d||h.inv.length!==d||h.w.length!==3||h.b.length!==3||h.w.some(w=>w.length!==d)||![...h.mean,...h.inv,...h.b,...h.w.flat()].every(Number.isFinite))throw Error("bad tensors");const f=makeFeaturizer(backbone,0);return {id:"own-encoder-experimental",async decide(state,questions,assets){const start=Date.now();if(!Array.isArray(questions)||questions.length<1||questions.length>100||new Set(questions.map(q=>q.name)).size!==questions.length)throw Error("invalid batch");const refuse=q=>({name:q.name,kind:q.kind,refused:true});let result;if(state?.task==="evidence-relation/v1"&&Object.keys(state).sort().join(",")==="claim,evidence,task"&&typeof state.claim==="string"&&typeof state.evidence==="string"&&!assets){try{result=predict(h,f,state.claim,state.evidence)}catch{}}const answers=questions.map(q=>{if(!result||result.refused)return refuse(q);const p=result.probabilities;if(q.kind==="yesno"&&q.name==="evidence_support"&&q.instructions==="Does the evidence support the claim?"&&q.yes===undefined&&q.no===undefined)return {name:q.name,kind:q.kind,p:p.supports};if(q.kind==="choice"&&q.name==="evidence_relation"&&q.instructions==="What is the relation between the evidence and claim?"&&Object.keys(q.options??{}).length===3&&q.options.supports==="Supports"&&q.options.contradicts==="Contradicts"&&q.options.unknown==="Insufficient evidence")return {name:q.name,kind:q.kind,choice:result.choice,probabilities:p,confidence:result.confidence};return refuse(q)});return {provider:"own-encoder-experimental",model:"warpfield-v2-evidence-head-v1",answers,usage:{inputTokens:0,cachedTokens:0},ms:Date.now()-start}}}}
