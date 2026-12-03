export const initial=(taskId,steps)=>({taskId,revision:0,status:'active',steps:steps.map(stepId=>({stepId,userConfirmed:false})),evidence:[],proposal:null});
export function transition(state,command,{authority='ui'}={}){
 const s=structuredClone(state), fail=code=>({error:true,code,state:structuredClone(state)});
 if(!command||command.taskId!==s.taskId)return fail('WRONG_TASK');
 if(command.expectedRevision!==s.revision)return fail('REVISION_CONFLICT');
 if(authority!=='ui'&&!(authority==='webmcp'&&command.operation==='resume'))return fail('AUTHORITY_REQUIRED');
 const i=s.steps.findIndex(x=>x.stepId===command.payload?.stepId), next=s.steps.findIndex(x=>!x.userConfirmed);
 if(command.operation==='confirmStep'){if(i<0)return fail('UNKNOWN_STEP');if(s.status!=='active'||i!==next)return fail('STEP_ORDER');s.steps[i].userConfirmed=true;s.status=s.steps.every(x=>x.userConfirmed)?'completed':'active';}
 else if(command.operation==='correctStep'){if(i<0)return fail('UNKNOWN_STEP');s.steps.slice(i).forEach(x=>x.userConfirmed=false);s.status='active';s.proposal=null;}
 else if(command.operation==='interrupt'){if(s.status!=='active')return fail('WRONG_STATUS');s.status='interrupted';s.proposal=null;}
 else if(command.operation==='resume'){if(s.status!=='interrupted')return fail('WRONG_STATUS');s.status=next<0?'completed':'active';s.proposal=next<0?null:{stepId:s.steps[next].stepId,evidenceIds:[...(command.payload.evidenceIds||[])],basedOnRevision:s.revision};}
 else return fail('INVALID_COMMAND');
 s.revision++;return s;
}
