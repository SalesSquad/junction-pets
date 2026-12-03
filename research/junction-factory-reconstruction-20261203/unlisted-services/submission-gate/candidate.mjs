import {createHash} from 'node:crypto';
export const sha256=b=>createHash('sha256').update(b).digest('hex');
export function assertSafePath(path){if(typeof path!=='string'||!path||path.startsWith('/')||path.includes('\\')||path.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Unsafe path');return path;}
export function isHardDenied(path,{directory=false}={}){assertSafePath(path);const p=path.toLowerCase(),parts=p.split('/');return parts.some(x=>['.git','node_modules','.env','secrets','credentials'].includes(x))||(!directory&&/(^|\/)(?:\.env(?:\..*)?|.*\.(?:pem|key|p12))$/.test(p));}
export function inspectText(bytes,path){assertSafePath(path);const text=Buffer.from(bytes).toString('utf8');if(/(?:sk-[A-Za-z0-9_-]{16,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|authorization\s*:\s*bearer)/i.test(text))throw Error('Sensitive content');return true;}
