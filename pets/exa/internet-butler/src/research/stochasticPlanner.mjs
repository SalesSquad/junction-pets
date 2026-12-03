/** Exact finite-horizon research recommendation under explicit uncertainty.
 * Hypothetical tool coverage and success probabilities are caller-supplied
 * planning assumptions, not facts, calibrated provider statistics or authority.
 * No network, scheduler, task mutation, model promotion or external actions.
 */
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.split(',').sort().join(',');
const int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
const probability=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const str=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(x);
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const EPS=1e-12;
export function planResearch(input){
 if(!exact(input,'schema,requiredMask,observedMask,tokenBudget,timeBudget,remainingSteps,tools,verification,costWeight')||input.schema!=='butler.stochastic-plan/v1'||!int(input.requiredMask,1,255)||!int(input.observedMask,0,255)||(input.observedMask&~input.requiredMask)!==0||!int(input.tokenBudget,0,10000)||!int(input.timeBudget,0,10000)||!int(input.remainingSteps,0,9)||!probability(input.costWeight)||!Array.isArray(input.tools)||input.tools.length>8)throw Error('invalid bounded research planning input');
 const cost=x=>int(x,1,10000);
 const v=input.verification;
 if(!exact(v,'probability,tokenCost,timeCost')||!probability(v.probability)||!cost(v.tokenCost)||!cost(v.timeCost))throw Error('invalid verification assumptions');
 const ids=new Set(),tools=input.tools.map(t=>{
  if(!exact(t,'id,hypotheticalMask,probability,tokenCost,timeCost')||!str(t.id)||ids.has(t.id)||!int(t.hypotheticalMask,1,255)||!probability(t.probability)||!cost(t.tokenCost)||!cost(t.timeCost))throw Error('invalid read-tool assumptions');
  ids.add(t.id);return {...t};
 }).sort(byId);
 const required=input.requiredMask,weight=input.costWeight,memo=new Map();
 const hold=()=>({kind:'hold',toolId:null,expectedUtility:0,expectedSuccess:0,expectedTokens:0,expectedTime:0});
 const better=(a,b)=>a.expectedUtility>b.expectedUtility+EPS||(a.expectedUtility>EPS&&Math.abs(a.expectedUtility-b.expectedUtility)<=EPS&&(a.expectedTokens+a.expectedTime<b.expectedTokens+b.expectedTime-EPS));
 function solve(left,seen,t,b,h,root=false){
  const key=[left,seen,t,b,h].join(':');if(!root&&memo.has(key))return memo.get(key);
  if(memo.size>65536)throw Error('planner state bound');
  let best=hold();const options=[best];
  const consider=x=>{options.push(x);if(better(x,best))best=x};
  if(h>0&&seen===required&&t>=v.tokenCost&&b>=v.timeCost){
   consider({kind:'verify',toolId:null,expectedUtility:v.probability-weight*(v.tokenCost+v.timeCost),expectedSuccess:v.probability,expectedTokens:v.tokenCost,expectedTime:v.timeCost});
  }else if(h>0&&seen!==required){
   for(let i=0;i<tools.length;i++){
    const a=tools[i],bit=1<<i,mask=a.hypotheticalMask&required,next=seen|mask;
    if(!(left&bit)||next===seen||a.tokenCost>t||a.timeCost>b)continue;
    const rem=left&~bit,rt=t-a.tokenCost,rb=b-a.timeCost,p=a.probability;
    const yes=p>0?solve(rem,next,rt,rb,h-1):hold();const no=p<1?solve(rem,seen,rt,rb,h-1):hold();
    const mean=k=>p*yes[k]+(1-p)*no[k];
    consider({kind:'read',toolId:a.id,expectedUtility:mean('expectedUtility')-weight*(a.tokenCost+a.timeCost),expectedSuccess:mean('expectedSuccess'),expectedTokens:a.tokenCost+mean('expectedTokens'),expectedTime:a.timeCost+mean('expectedTime')});
   }
  }
  memo.set(key,best);return root?{best,options}:best;
 }
 const {best,options}=solve((1<<tools.length)-1,input.observedMask,input.tokenBudget,input.timeBudget,input.remainingSteps,true);
 return {schema:'butler.stochastic-plan-result/v1',recommendation:best,options,states:memo.size,assumptionsOnly:true,executionAuthorized:false,evidenceVerified:false};
}
