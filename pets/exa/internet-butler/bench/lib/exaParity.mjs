// Exa Decisions parity: transport-neutral, public-only, no dependencies.
// Search-wide Exa answers are not source-verification receipts.
export function validProbability(x){return typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1}

const isRecord = value => value !== null && typeof value === "object" &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const invalidAnswer = q => ({name:q.name,kind:q.kind,status:"invalid"});

export function validateQuestions(qs) {
  if (!Array.isArray(qs) || qs.length < 1 || qs.length > 100) throw Error("Expected 1–100 questions");
  const seen = new Set();
  for (const q of qs) {
    if (!isRecord(q) || typeof q.name !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(q.name) ||
        seen.has(q.name) || typeof q.instructions !== "string" || !q.instructions.trim())
      throw Error("Invalid or duplicate question");
    seen.add(q.name);
    if (q.kind === "yesno" && [q.yes,q.no].every(v => v === undefined || typeof v === "string")) continue;
    if (q.kind === "choice" && isRecord(q.options) && Object.keys(q.options).length >= 2 &&
        Object.keys(q.options).length <= 255 && Object.values(q.options).every(v => typeof v === "string")) continue;
    if (q.kind === "score" && Array.isArray(q.levels) && q.levels.length >= 2 &&
        q.levels.length <= 10 && Array.from(q.levels).every(v => typeof v === "string")) continue;
    throw Error("Unsupported question");
  }
  return qs;
}

export function normalize(q,a,format="butler"){const fail=reason=>({name:q.name,kind:q.kind,status:reason});if(a==null)return fail("missing");if(!isRecord(a))return fail("invalid");if(a.missing===true)return fail("missing");if(a.refused||a.refusal||a.type==="refusal")return fail("refused");if(format==="exa"?a.type!==(q.kind==="yesno"?"noul":q.kind):a.kind!==q.kind)return fail("invalid");if(q.kind==="yesno"){const p=format==="exa"?a.noul:a.p;return validProbability(p)?{name:q.name,kind:q.kind,status:"ok",p}:fail("invalid")}const keys=q.kind==="choice"?Object.keys(q.options):q.levels.map((_,i)=>String(i));const d=a.probabilities;if(!isRecord(d)||Object.keys(d).length!==keys.length||keys.some(k=>!Object.hasOwn(d,k)||!validProbability(d[k]))||Math.abs(keys.reduce((s,k)=>s+d[k],0)-1)>0.01)return fail("invalid");const pick=keys.reduce((best,k)=>d[k]>d[best]?k:best,keys[0]);if(q.kind==="choice"&&(!keys.includes(a.choice)||d[a.choice]+1e-9<d[pick]))return fail("invalid");const score=keys.reduce((s,k,i)=>s+i*d[k],0);if(q.kind==="score"&&(!Number.isFinite(a.score)||Math.abs(a.score-score)>0.03))return fail("invalid");return {name:q.name,kind:q.kind,status:"ok",probabilities:Object.fromEntries(keys.map(k=>[k,d[k]])),...(q.kind==="choice"?{choice:a.choice}:{score:a.score})}}

export function normalizeButler(qs, answers) {
  validateQuestions(qs);
  if (answers != null && !Array.isArray(answers)) return qs.map(invalidAnswer);
  const by = new Map(), dup = new Set();
  for (const a of answers ?? []) {
    if (!isRecord(a) || typeof a.name !== "string") continue;
    if (by.has(a.name)) dup.add(a.name);
    by.set(a.name,a);
  }
  return qs.map(q => dup.has(q.name) ? invalidAnswer(q) : normalize(q,by.get(q.name)));
}

export function normalizeExa(qs, body) {
  validateQuestions(qs);
  if (body != null && !isRecord(body)) return qs.map(invalidAnswer);
  const decisions = body?.decisions;
  if (decisions != null && !isRecord(decisions)) return qs.map(invalidAnswer);
  const answers = decisions?.answers;
  if (answers != null && !isRecord(answers)) return qs.map(invalidAnswer);
  return qs.map(q => normalize(q,answers && Object.hasOwn(answers,q.name) ? answers[q.name] : undefined,"exa"));
}

export function exaRequest(query,qs,classification,decisionPrompt){if(classification!=="public")throw Error("External Decisions requires public-only input");validateQuestions(qs);if(decisionPrompt!==undefined&&(typeof decisionPrompt!=="string"||decisionPrompt.length>5000))throw Error("Invalid decision prompt");const questions=Object.fromEntries(qs.map(q=>[q.name,q.kind==="yesno"?{type:"noul",instructions:[q.instructions,q.yes&&"Yes if: "+q.yes,q.no&&"No if: "+q.no].filter(Boolean).join("\n")}:q.kind==="choice"?{type:"choice",instructions:q.instructions,criteria:q.options}:{type:"score",instructions:q.instructions,criteria:q.levels}]));const sizes=Object.entries(questions).map(([k,v])=>k.length+v.instructions.length+(Array.isArray(v.criteria)?v.criteria.reduce((n,x)=>n+x.length,0):Object.entries(v.criteria??{}).reduce((n,[a,b])=>n+a.length+b.length,0)));if(sizes.some(n=>n>5000)||sizes.reduce((a,b)=>a+b,0)>15000)throw Error("Exa question character limit exceeded");return {query,type:"auto",numResults:5,contents:{highlights:true},decisions:{questions,...(decisionPrompt===undefined?{}:{decisionPrompt})}}}

export function metrics(rows) {
  const counts={ok:0,missing:0,refused:0,invalid:0};
  let brier=0,log=0,correct=0,scoreMAE=0,scoreN=0;
  const bins=Array.from({length:10},()=>({n:0,p:0,y:0}));
  for (const {question:q,answer:a,truth} of rows) {
    validateQuestions([q]);
    const keys=q.kind==="yesno"?["false","true"]:q.kind==="choice"?Object.keys(q.options):q.levels.map((_,i)=>String(i));
    // Validate labels and alignment even when the provider abstains.
    const labelType=q.kind==="yesno"?typeof truth==="boolean":q.kind==="choice"?typeof truth==="string":Number.isInteger(truth);
    const actual=String(truth);
    if (!labelType || !keys.includes(actual)) throw Error("Invalid ground truth");
    if (!isRecord(a) || a.name!==q.name || a.kind!==q.kind || typeof a.status!=="string" || !Object.hasOwn(counts,a.status))
      throw Error("Invalid evaluation answer identity or status");
    counts[a.status]++;
    if (a.status!=="ok") continue;
    if (normalize(q,a).status!=="ok") throw Error("Invalid evaluation answer payload");
    const d=q.kind==="yesno"?{false:1-a.p,true:a.p}:a.probabilities;
    const pick=q.kind==="choice"?a.choice:keys.reduce((best,k)=>d[k]>d[best]?k:best,keys[0]);
    const p=d[pick],hit=Number(pick===actual);
    correct+=hit;
    brier+=keys.reduce((s,k)=>s+(d[k]-Number(k===actual))**2,0)/2;
    log-=Math.log(Math.max(1e-15,d[actual]));
    const bin=bins[Math.min(9,Math.floor(p*10))];
    bin.n++;bin.p+=p;bin.y+=hit;
    if(q.kind==="score"){scoreN++;scoreMAE+=Math.abs(a.score-Number(truth));}
  }
  const n=counts.ok;
  return {total:rows.length,...counts,coverage:rows.length?n/rows.length:null,accuracy:n?correct/n:null,accuracyAll:rows.length?correct/rows.length:null,brier:n?brier/n:null,logLoss:n?log/n:null,ece:n?bins.reduce((s,b)=>s+Math.abs(b.p-b.y),0)/n:null,scoreMAE:scoreN?scoreMAE/scoreN:null};
}

export function percentile(xs,p){if(!xs.length)return null;return [...xs].sort((a,b)=>a-b)[Math.max(0,Math.ceil(p*xs.length)-1)]}

export function costSummary(values){return {known:values.filter(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0).length,total:values.every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0)?values.reduce((a,b)=>a+b,0):null}}

export async function judgeSources(provider,sources,questionsFor,classification) {
  if (classification!=="public") throw Error("Private source cannot use external judge");
  if (!Array.isArray(sources)) throw Error("Expected source array");
  const ids=new Set();
  // Preflight and snapshot the complete batch before the first potentially paid request.
  const jobs=Array.from(sources,s=>{
    if (!isRecord(s) || typeof s.id!=="string" || !s.id || ids.has(s.id)) throw Error("Missing or duplicate source id");
    ids.add(s.id);
    const id=s.id,state=structuredClone({url:s.url,title:s.title,highlights:s.highlights});
    const qs=structuredClone(validateQuestions(questionsFor(s)));
    return {id,state,qs};
  });
  const results=[];
  for (const {id,state,qs} of jobs) {
    const start=Date.now();
    try {
      const r=await provider.decide(state,structuredClone(qs));
      results.push({id,answers:normalizeButler(qs,r.answers),ms:Date.now()-start,usage:r.usage,provider:r.provider,model:r.model});
    } catch {
      results.push({id,answers:normalizeButler(qs,[]),ms:Date.now()-start,error:"provider_failure"});
    }
  }
  return results;
}

export async function syntheticSuite(){let checks=0;const check=(x,msg)=>{if(!x)throw Error(msg);checks++};const throws=(f,msg)=>{try{f()}catch{checks++;return}throw Error(msg)};const y={kind:"yesno",name:"y",instructions:"Evidence supports claim?"},c={kind:"choice",name:"c",instructions:"Class?",options:{a:"A",b:"B"}},s={kind:"score",name:"s",instructions:"Strength?",levels:["low","high"]};const qs=[y,c,s];const body={decisions:{answers:{y:{type:"noul",noul:0.8},c:{type:"choice",choice:"b",probabilities:{a:0.1,b:0.9}},s:{type:"score",score:0.75,probabilities:{"0":0.25,"1":0.75}}}}};const a=normalizeExa(qs,body);check(a.every(x=>x.status==="ok"),"typed mapping");check(normalizeExa(qs,{}).every(x=>x.status==="missing"),"missing");check(normalizeExa([y],{decisions:{answers:{y:{type:"refusal"}}}})[0].status==="refused","refusal");for(const p of [-1,2,NaN,null,"0.8"])check(normalize(y,{kind:"yesno",p}).status==="invalid","invalid probability");check(normalizeButler([y],[{...y,p:0.8},{...y,p:0.9}])[0].status==="invalid","duplicate response");check(normalize(c,{kind:"choice",choice:"a",probabilities:{a:0.1,b:0.9}}).status==="invalid","choice mismatch");check(normalize(s,{kind:"score",score:0.1,probabilities:{"0":0.1,"1":0.9}}).status==="invalid","score mismatch");for(const size of [1,64,99,100]){const batch=Array.from({length:size},(_,i)=>({...qs[i%3],name:"q"+i}));check(Object.keys(exaRequest("public test",batch,"public").decisions.questions).length===size,"batch count");check(normalizeExa(batch,{}).length===size,"batch missing coverage")}throws(()=>exaRequest("public",Array.from({length:101},(_,i)=>({...y,name:"q"+i})),"public"),"101 allowed");throws(()=>validateQuestions([y,y]),"duplicate request");throws(()=>exaRequest("private",qs,"private"),"privacy");throws(()=>validateQuestions([{kind:"box",name:"x",instructions:"box"}]),"box");const m=metrics(qs.map((question,i)=>({question,answer:a[i],truth:[true,"b",1][i]})));check(Math.abs(m.brier-(0.04+0.01+0.0625)/3)<1e-12,"Brier oracle");check(m.accuracy===1&&m.coverage===1,"accuracy");const empty=metrics([{question:y,answer:normalize(y,null),truth:true}]);check(empty.brier===null&&empty.accuracyAll===0&&empty.coverage===0,"missing denominator");check(costSummary([0,0.005]).total===0.005&&costSummary([0,undefined]).total===null,"unknown cost");check(percentile([3,1,2,4,5],0.95)===5,"latency");let calls=0;const provider={id:"mock",decide:async(state,questions)=>{calls++;return {provider:"mock",model:"fixture",answers:questions.map(q=>({name:q.name,kind:"yesno",p:state.highlights[0]==="yes"?0.9:0.1})),usage:{inputTokens:0,cachedTokens:0}}}};const src=[{id:"a",url:"https://example.com/a",title:"A",highlights:["yes"]},{id:"b",url:"https://example.com/b",title:"B",highlights:["no"]}];const out=await judgeSources(provider,src,()=>[y],"public");check(calls===2&&out[0].answers[0].p===0.9&&out[1].answers[0].p===0.1,"source isolation");try{await judgeSources(provider,src,()=>[y],"private");throw Error("privacy allowed")}catch(e){check(calls===2&&e.message.includes("Private"),"private no calls")}const bad=await judgeSources({id:"mock",decide:async()=>{throw Error("secret")}},src,()=>[y],"public");check(bad.every(x=>x.error==="provider_failure"&&x.answers[0].status==="missing"),"failure closed");return {checks,fixtureMetrics:m,isolatedRequests:calls,liveRequests:0,synthetic:true}}
