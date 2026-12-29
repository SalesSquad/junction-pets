import {parsePortfolioCommand} from '../research/portfolioCommand.mjs';
export const TOOL='butler_plan_portfolio_command';
export function preview(input){
  const result={schema:'butler.portfolio-command/v1',scope:'read-only-preview',invoked:false};
  const shape=input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length===1&&Object.hasOwn(input,'command');
  if(!shape) return {...result,error:'invalid_arguments'};
  try{return {...result,intent:parsePortfolioCommand(input.command)};}catch{return {...result,error:'invalid_arguments'};}
}
export function attach(modelContext){
  let active=null;
  return {
    async start(){
      if(active)return 'already-started';
      if(typeof modelContext?.registerTool!=='function')return 'unsupported';
      const ctrl=new AbortController();
      let armed=false;
      active=ctrl;
      const tool={name:TOOL,
        description:'Preview a Butler portfolio command without reading private data, executing it, or contacting a provider.',
        inputSchema:{type:'object',properties:{command:{type:'string',minLength:1,maxLength:240}},required:['command'],additionalProperties:false},
        execute:(input)=>({content:[{type:'text',text:JSON.stringify(armed&&!ctrl.signal.aborted?
          preview(input):{error:'not_enabled',invoked:false})}]})};
      try{await modelContext.registerTool(tool,{signal:ctrl.signal});}
      catch{ctrl.abort();if(active===ctrl)active=null;return 'registration-failed';}
      if(active!==ctrl)return 'stopped';
      armed=true;
      return 'enabled';
    },
    stop(){
      if(!active)return 'stopped';
      active.abort();
      active=null;
      // Legacy Chromium used unregisterTool before registration accepted AbortSignal.
      try{modelContext.unregisterTool?.(TOOL);}catch{}
      return 'stopped';
    }
  };
}
export function mount(root, document, navigator){
  if(!root)return;
  const session=attach(document.modelContext??navigator?.modelContext);
  const control=root.querySelector('input[type=checkbox]');
  const command=root.querySelector('input[type=text]');
  const output=root.querySelector('output');
  const status=root.querySelector('[data-status]');
  root.querySelector('form').addEventListener('submit',e=>{
    e.preventDefault();
    output.textContent=JSON.stringify(preview({command:command.value}),null,2);
  });
  control.addEventListener('change',async()=>{
    control.disabled=true;
    try{
      const state=control.checked?await session.start():session.stop();
      status.textContent=state;
      control.checked=state==='enabled'||state==='already-started';
    }finally{control.disabled=false;}
  });
  document.defaultView?.addEventListener('pagehide',()=>{
    session.stop();
    control.checked=false;
    status.textContent='stopped';
  });
}
