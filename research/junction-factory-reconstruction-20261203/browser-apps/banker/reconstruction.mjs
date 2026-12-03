export const initial=()=>({dialogOpen:false,message:'',summary:''});
export function request(s,{recipient,amount}){const name=String(recipient??'').trim(),value=Number(amount);if(!name||!Number.isFinite(value)||value<=0)return {...s,message:'Anna saaja ja nollaa suurempi summa.'};return {...s,dialogOpen:true,message:'',recipient:name,cents:Math.round(value*100)}}
export const cancel=s=>({...s,dialogOpen:false,message:'Demopyyntö hylätty.'});
export const approve=s=>({...s,dialogOpen:false,message:'Hyväksyntää kokeiltu. Maksua ei lähetetty, ja demosaldo on edelleen 0,00 €.'});
