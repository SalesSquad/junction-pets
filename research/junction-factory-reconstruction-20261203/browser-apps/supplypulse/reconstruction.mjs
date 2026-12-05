const hosts=new Set(['www.gigantti.fi','gigantti.fi','www.proshop.fi','proshop.fi','www.verkkokauppa.com','verkkokauppa.com']);
export function admit(data){if(data?.schemaVersion!==1||!data.product||!Array.isArray(data.offers)||data.offers.length!==2)throw Error('EVIDENCE_INVALID');return structuredClone(data)}
export function safeRetailer(url){try{const u=new URL(url);return u.protocol==='https:'&&hosts.has(u.hostname)&&!u.username&&!u.password?u.href:null}catch{return null}}
export const money=cents=>Number.isSafeInteger(cents)&&cents>=0?new Intl.NumberFormat('fi-FI',{style:'currency',currency:'EUR'}).format(cents/100):'Ei tiedossa';
