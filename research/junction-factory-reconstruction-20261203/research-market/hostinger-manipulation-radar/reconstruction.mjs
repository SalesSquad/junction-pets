// Independent, contract-driven reconstruction of the bounded radar-v1 detector.
export const POLICY = Object.freeze({version:'radar-v1',threshold:65,windowSeconds:60,maxEvents:400,maxBytes:524288});
const scrub=(value,limit=600)=>String(value??'').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,limit);
export const clean=scrub;
export function canonicalURL(value){
  try { const parsed=new URL(scrub(value,300)); return /^(http|https):$/.test(parsed.protocol)?parsed.hostname.toLowerCase()+parsed.pathname.replace(/\/$/,''):''; }
  catch { return ''; }
}
const words=value=>new Set(scrub(value).toLowerCase().replace(/https?:\/\/\S+/g,'').replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(Boolean));
const likeness=(left,right)=>{const a=words(left),b=words(right);if(a.size<4||b.size<4)return 0;const overlap=[...a].filter(x=>b.has(x)).length;return overlap/(a.size+b.size-overlap);};
const mode=items=>{const frequency=new Map;for(const item of items)if(item)frequency.set(item,(frequency.get(item)||0)+1);return [...frequency].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]||['',0];};
export function validate(input){
  if(!Array.isArray(input))throw Error('Events must be an array.');
  if(input.length>POLICY.maxEvents)throw Error('Limit: 400 events.');
  if(new TextEncoder().encode(JSON.stringify(input)).length>POLICY.maxBytes)throw Error('Limit: 512 KiB of event data.');
  const observed=new Set;
  return input.map((raw,index)=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error(`Invalid event ${index+1}.`);
    const id=scrub(raw.id,60),account=scrub(raw.account,60),ms=Date.parse(raw.time);
    if(!id||!account||!Number.isFinite(ms)||observed.has(id))throw Error(`Invalid or duplicate event ${index+1}.`);observed.add(id);
    const age=typeof raw.accountAgeDays==='number'&&Number.isFinite(raw.accountAgeDays)&&raw.accountAgeDays>=0?Math.min(50000,raw.accountAgeDays):null;
    return {id,account,time:new Date(ms).toISOString(),ms,text:scrub(raw.text),url:canonicalURL(raw.url),amplifies:scrub(raw.amplifies,60),accountAgeDays:age,attribution:scrub(raw.attribution,100)};
  }).sort((a,b)=>a.ms-b.ms||a.id.localeCompare(b.id));
}
export function analyze(input,{omit=[]}={}){
  const events=validate(input),leader=events.map((_,i)=>i),root=i=>{while(leader[i]!==i)i=leader[i];return i;},links=[];
  for(let i=0;i<events.length;i++)for(let j=i+1;j<events.length;j++){
    if(events[j].ms-events[i].ms>86400000)break;
    const sim=likeness(events[i].text,events[j].text),types=[];
    if(events[i].url&&events[i].url===events[j].url)types.push('url');if(sim>=.72)types.push('text');if(events[i].amplifies&&events[i].amplifies===events[j].amplifies)types.push('amplification');
    if(types.length){leader[root(j)]=root(i);links.push({a:events[i].id,b:events[j].id,types,similarity:Math.round(sim*100)});}
  }
  const components=new Map;events.forEach((event,i)=>{const key=root(i);components.set(key,[...(components.get(key)||[]),event]);});
  const findings=[...components.values()].map(group=>{
    const accounts=[...new Map(group.map(e=>[e.account,e])).values()];let peak=[];
    for(let i=0;i<group.length;i++){const candidate=group.slice(i).filter(e=>e.ms-group[i].ms<=60000);if(new Set(candidate.map(e=>e.account)).size>new Set(peak.map(e=>e.account)).size)peak=candidate;}
    const ids=new Set(group.map(e=>e.id)),edges=links.filter(e=>ids.has(e.a)&&ids.has(e.b)),cross=edges.filter(e=>group.find(x=>x.id===e.a).account!==group.find(x=>x.id===e.b).account);
    const copied=new Set(cross.filter(e=>e.types.includes('text')).flatMap(e=>[e.a,e.b]));const [url,urlCount]=mode(group.map(e=>e.url));const [target,targetCount]=mode(group.map(e=>e.amplifies));
    const stems=accounts.map(e=>e.account.toLowerCase().replace(/[\d_-]+/g,'')),[stem,stemCount]=mode(stems),known=accounts.filter(e=>e.accountAgeDays!==null),young=known.filter(e=>e.accountAgeDays<=14),attributed=group.filter(e=>e.attribution).length;
    const organic=accounts.length>=4&&known.length===accounts.length&&known.every(e=>e.accountAgeDays>180)&&copied.size/group.length<.5&&stemCount/accounts.length<.5;
    const rows=[
      ['timing','Synchronized window',new Set(peak.map(e=>e.account)).size>=4?25:0,`${new Set(peak.map(e=>e.account)).size} distinct accounts within 60 seconds`,peak.map(e=>e.id)],
      ['text','Text reuse',accounts.length>=3&&copied.size/group.length>=.6?20:0,`${copied.size}/${group.length} events share ≥72% token overlap (4+ tokens)`,[...copied]],
      ['url','Destination concentration',accounts.length>=3&&urlCount/group.length>=.7?10:0,`${urlCount}/${group.length} events share ${url||'no destination'}`,group.filter(e=>e.url===url&&url).map(e=>e.id)],
      ['names','Account naming pattern',accounts.length>=4&&stemCount/accounts.length>=.7?15:0,`${stemCount}/${accounts.length} account IDs share a digit-stripped stem; weak, spoofable evidence`,accounts.filter(e=>e.account.toLowerCase().replace(/[\d_-]+/g,'')===stem).map(e=>e.id)],
      ['age','Recent account cohort',accounts.length>=4&&young.length/accounts.length>=.75?15:0,`${young.length}/${accounts.length} accounts ≤14 days old; ${accounts.length-known.length} unknown`,young.map(e=>e.id)],
      ['amplification','Shared amplification target',accounts.length>=4&&targetCount/group.length>=.7?15:0,`${targetCount}/${group.length} events amplify ${target||'no shared target'}`,group.filter(e=>e.amplifies===target&&target).map(e=>e.id)],
      ['syndication','Attributed syndication',attributed/group.length>=.8&&attributed>=3?-35:0,`${attributed}/${group.length} events declare attribution; supplied provenance is unverified and can be spoofed`,group.filter(e=>e.attribution).map(e=>e.id)],
      ['organic','Organic spread counterevidence',organic?-20:0,'Established, differently named accounts with varied text; does not prove authenticity',organic?group.map(e=>e.id):[]]
    ];
    const signals=rows.map(([key,label,points,detail,eventIds])=>({key,label,points:omit.includes(key)?0:points,originalPoints:points,detail,eventIds})),score=Math.max(0,Math.min(100,signals.reduce((n,s)=>n+s.points,0))),active=signals.filter(s=>s.points>0),review=score>=65&&active.some(s=>s.key==='timing')&&active.length>=3;
    return {id:group[0].id,score,review,status:review?'Analyst review':accounts.length<4?'Insufficient evidence':score>=65?'Review gate not met':'Below review threshold',events:group,accountCount:accounts.length,peak:peak.map(e=>e.id),signals,links:edges.slice(0,100),start:group[0].time,end:group.at(-1).time,uncertainty:[accounts.length<4?'Too few distinct accounts for a coordination finding.':'Coordination does not establish deception, intent or automation.',known.length<accounts.length?'Missing account ages are unknown, never treated as new.':'Account metadata is supplied, not independently verified.','Disconnected or delayed campaigns can evade this 24-hour linkage model.']};
  }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  return {mode:'SYNTHETIC / OFFLINE_DETERMINISTIC',policy:POLICY,eventCount:events.length,findings,limits:'Review aid only. Scores are rule points, not probabilities. No political, identity or protected-trait inference.'};
}
