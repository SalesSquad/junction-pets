const choices = new Set(['pause', 'movement', 'contact', 'outdoors']);
const energies = new Set(['lower', 'steady', 'higher', 'prefer-not-to-say']);
export const create = () => ({version:'wellbeing-local-v1', checkin:null, chosen:null, draft:null, erased:false});
const usable = s => s?.version === 'wellbeing-local-v1' && !s.erased;
export function transition(s, operation, input={}) {
  if (!usable(s)) return {ok:false, reason:'NO_ACTIVE_SESSION'};
  const n = structuredClone(s);
  if (operation === 'checkIn') {
    if (!energies.has(input.energy) || !choices.has(input.wish)) return {ok:false, reason:'INVALID_USER_CHOICE'};
    n.checkin={energy:input.energy,wish:input.wish}; n.chosen=null; n.draft=null; return {ok:true,state:n};
  }
  if (operation === 'choose') {
    if (!s.checkin) return {ok:false,reason:'CHECK_IN_REQUIRED'};
    if (input.confirmed !== true) return {ok:false,reason:'EXPLICIT_CHOICE_REQUIRED'};
    n.chosen=s.checkin.wish; n.draft=null; return {ok:true,state:n};
  }
  if (operation === 'draft') {
    if (!s.checkin || !s.chosen) return {ok:false,reason:'USER_ACTION_REQUIRED'};
    const allowed=new Set(['energy','chosenAction']);
    if (!Array.isArray(input.fields)||!input.fields.length||new Set(input.fields).size!==input.fields.length||input.fields.some(x=>!allowed.has(x))) return {ok:false,reason:'UNSAFE_SHARE_SCOPE'};
    if (input.explicitConsent!==true) return {ok:false,reason:'EXPLICIT_CONSENT_REQUIRED'};
    n.draft={recipientLabel:String(input.recipient??'').trim(),fields:[...input.fields],effect:'UNSENT_LOCAL_DRAFT'};
    if (!/^[\p{L}\p{N} .'-]{1,60}$/u.test(n.draft.recipientLabel)) return {ok:false,reason:'INVALID_LOCAL_RECIPIENT_LABEL'};
    return {ok:true,state:n};
  }
  if (operation === 'revoke') { n.draft=null; return {ok:true,state:n}; }
  if (operation === 'clear') { n.checkin=n.chosen=n.draft=null;n.erased=true;return {ok:true,state:n}; }
  return {ok:false,reason:'UNKNOWN_OPERATION'};
}
