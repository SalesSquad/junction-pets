// Independent offline contract reconstruction: bounded request validation and receipt-safe comparison.
import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex');
export function validateRequest(r){
 if(!r||Object.getPrototypeOf(r)!==Object.prototype||Object.keys(r).sort().join(',')!=='benchmarkRows,images,question'||typeof r.question!=='string'||!r.question.trim()||r.question.length>2000||!Array.isArray(r.images)||r.images.length<1||r.images.length>2||!Array.isArray(r.benchmarkRows)||r.benchmarkRows.length<2||r.benchmarkRows.length>4)throw Error('invalid-input');
 for(const u of r.images){const m=typeof u==='string'&&/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(u);if(!m)throw Error('invalid-image');const b=Buffer.from(m[2],'base64');if(b.length>1048576||b.toString('base64')!==m[2])throw Error('invalid-image');if(m[1]==='png'&& (b.length<33||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.toString('ascii',12,16)!=='IHDR'))throw Error('invalid-image');}
 const ids=new Set();for(const x of r.benchmarkRows){if(!x||! /^[a-z][a-z0-9_-]{0,31}$/.test(x.id)||ids.has(x.id)||!x.record||typeof x.record!=='object')throw Error('invalid-benchmark');ids.add(x.id)}
 if(Buffer.byteLength(JSON.stringify(r))>2900000)throw Error('input-too-large');return structuredClone(r)
}
export function inputDigest(r){return sha(JSON.stringify(validateRequest(r)))}
