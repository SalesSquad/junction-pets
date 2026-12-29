/** Local adapter to the existing Agents pr-rust-surface binary. No target execution. */
import {createHash} from 'node:crypto';
import {openSync,fstatSync,readSync,closeSync,constants,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const need=(v,m='invalid Rust projection')=>{if(!v)throw Error(m);};
const sha=b=>createHash('sha256').update(b).digest('hex');
const count=s=>{need(/^(0|[1-9][0-9]{0,8})$/.test(s));return Number(s);};
const label=s=>typeof s==='string'&&s.length>0&&s.length<=4096&&s.isWellFormed()&&!/[\x00-\x1f\x7f]/.test(s);
function verifiedBytes(path,pin){
 need(typeof path==='string'&&isAbsolute(path)&&typeof pin==='string'&&/^[a-f0-9]{64}$/.test(pin),'explicit absolute trusted parser and SHA-256 required');
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const s=fstatSync(fd,{bigint:true});need(s.isFile()&&s.size>0n&&s.size<=64n*1024n*1024n,'bounded parser executable required');
  const b=Buffer.alloc(Number(s.size));let off=0;while(off<b.length){const n=readSync(fd,b,off,b.length-off,null);need(n>0,'parser changed during read');off+=n;}
  const end=fstatSync(fd,{bigint:true});need(!readSync(fd,Buffer.alloc(1),0,1,null)&&s.size===end.size&&s.ctimeNs===end.ctimeNs&&s.mtimeNs===end.mtimeNs&&sha(b)===pin,'parser SHA-256 mismatch');return b;
 }finally{closeSync(fd);}
}
export function withRustSurface(path,pin,fn){
 const bytes=verifiedBytes(path,pin),dir=mkdtempSync(join(tmpdir(),'butler-rust-surface-')),exe=join(dir,'parser');
 try{
  writeFileSync(exe,bytes,{mode:0o500,flag:'wx'});
  function call(args,a,b){
   const r=spawnSync(exe,args,{input:Buffer.concat([Buffer.from(a.length+'\n'),a,b]),encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024,env:{PATH:'/usr/bin:/bin',LANG:'C',LC_ALL:'C'},cwd:dir});
   need(!r.error&&r.status===0&&typeof r.stdout==='string'&&r.stdout.endsWith('\n'),'Rust parser refused input or failed');return r.stdout.slice(0,-1).split('\n').map(l=>l.split('\t'));
  }
  return fn({sha256:pin,project(source,root){
   const rows=call([],Buffer.alloc(0),source),head=rows.shift();need(head.length===3&&head[0]==='opaque'&&head[1]==='0');const opaque=count(head[2]),keys=new Set(),symbols=[];
   for(const row of rows){const [state,key]=row;need(row.length===2&&['added','ambiguous'].includes(state)&&/^(?:[a-f0-9]{2}){1,4096}$/.test(key));const name=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(key,'hex'));need(label(name)&&!keys.has(name));keys.add(name);symbols.push({name,state});}
   if(!root)return {symbols,opaque,moduleContext:null};
   let moduleContext=null;
   try{
    const edges=call(['module-edges'],root,source),header=edges.shift(),meta=edges.shift();need(header.length===2&&header[0]==='module-edges'&&header[1]==='1'&&meta.length===2&&meta[0]==='opaque');
    const declarations=[],references=[],seen=new Set();for(const row of edges){const [kind,name]=row;need(row.length===2&&['external','opaque','edge','opaque-edge','unresolved-root'].includes(kind)&&label(name)&&!seen.has(kind+'\0'+name));seen.add(kind+'\0'+name);(['external','opaque'].includes(kind)?declarations:references).push({kind,name});}
    moduleContext={opaque:count(meta[1]),declarations,references};
   }catch{/* Structural projection remains valid; unavailable module context stays explicit. */}
   return {symbols,opaque,moduleContext};
  }});
 }finally{rmSync(dir,{recursive:true,force:true});}
}
