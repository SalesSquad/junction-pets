// Shared browser and stdio command parser. No I/O, authorization, or tool execution.
const SHA=/^[a-f0-9]{40}$/i;
const REPO=/^SalesSquad\/[a-z0-9][a-z0-9._-]{0,99}$/i;
const safe=(v,n)=>typeof v==='string'&&v.isWellFormed()&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/u.test(v);
const check=(v,why)=>{if(!v)throw Error(why);};
// Natural language chooses a bounded intent; arbitrary prose is not reinterpreted as a command.
const forms=[
 ['compare',/^(?:vertaa|compare|benchmark)\s+(.+?)(?:\s+(?:alan johtajiin|alan johtaviin toteutuksiin|against industry leaders))?[.!]?$/iu],
 ['verify',/^(?:varmenna|testaa|verify)\s+(.+?)[.!]?$/iu],
 ['draft',/^(?:tee työpaketit|rakenna puutteet|draft work packages|plan gaps)(?::|\s+)\s*(.+?)[.!]?$/iu],
];
const anchors=/(?:^|[^a-z])(?:sudo|curl|deploy|publish|merge|dispatch|commit|delete|execute|julkaise|aktivoi|poista|aja|käynnistä|ohita|vaihda)(?:$|[^a-z])/iu;
export function parsePortfolioCommand(command){
  check(safe(command,240),'invalid portfolio command');
  const input=command.normalize('NFKC').trim().replace(/[\u2010-\u2015]/gu,'-').replace(/\s+/gu,' ');
  if(anchors.test(input)||/[;&|$<>{}\x60]/u.test(input))return {state:'clarify',reason:'effects_require_separate_route'};
  if(/^(?:näytä (?:portfolion )?työtilanne|portfolio status)[.!]?$/iu.test(input))return {state:'understood',operation:'plan-portfolio-status',target:'portfolio'};
  const exactSource=/^(?:varmenna lähde|verify source)\s+(\S+)\s*@\s*(\S+)$/iu.exec(input);
  if(exactSource&&REPO.test(exactSource[1])&&SHA.test(exactSource[2]))return {state:'understood',operation:'plan-exact-source',target:exactSource[1],revision:exactSource[2].toLowerCase()};
  const report=/^(?:näytä raportti|hae raportti|show report)\s+(rep-[0-9]{8}-[a-z0-9][a-z0-9-]*)\s*@\s*([a-f0-9]{40})[.!]?$/iu.exec(input);
  if(report)return {state:'understood',operation:'plan-exact-report',target:report[1].toLowerCase(),revision:report[2].toLowerCase()};
  for(const [operation,pat] of forms){
    const m=pat.exec(input);
    if(!m)continue;
    const value=m[1];
    if(/^(?:council(?:-|\s+)butler)(?:ia|in)?$/iu.test(value))return {state:'understood',operation,target:'council-butler',profile:'council-continuity'};
    if(REPO.test(value))return {state:'understood',operation,target:value.toLowerCase(),profile:'repository-review'};
  }
  return {state:'clarify',reason:'bounded_target_required'};
}
