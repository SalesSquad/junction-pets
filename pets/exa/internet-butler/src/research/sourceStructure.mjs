/** Pinned JS/TS structural inventory; does not execute or resolve source code. */
import {createHash} from 'node:crypto';
const hash=(b,alg='sha256')=>createHash(alg).update(b).digest('hex');
const need=(v,m='invalid source identity')=>{if(!v)throw Error(m);};
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
export function inspectTypeScriptSource(bytes,identity,ts){
 need(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=131072);
 need(exact(identity,['schema','repository','revision','path','blobSha','sha256'])&&identity.schema==='butler.source-identity/v1'&&typeof identity.repository==='string'&&/^[\w.-]+\/[\w.-]+$/.test(identity.repository)&&typeof identity.revision==='string'&&/^[a-f0-9]{40}$/.test(identity.revision)&&typeof identity.path==='string'&&identity.path.length<=512&&/\.(?:[cm]?[jt]s|[jt]sx)$/.test(identity.path)&&!identity.path.startsWith('/')&&!identity.path.split('/').some(p=>!p||p==='.'||p==='..')&&!/[\x00-\x1f\x7f\\]/.test(identity.path));
 need(identity.sha256===hash(bytes)&&identity.blobSha===hash(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]),'sha1'),'source byte or Git blob mismatch');
 need(ts&&typeof ts.createSourceFile==='function'&&typeof ts.forEachChild==='function'&&ts.ScriptTarget&&typeof ts.version==='string','TypeScript compiler API unavailable');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),source=ts.createSourceFile(identity.path,text,ts.ScriptTarget.Latest,true);
 need(Array.isArray(source.parseDiagnostics),'parser diagnostic interface unavailable');
 const base={schema:'butler.source-structure/v1',identity:{...identity},parserVersion:ts.version,authority:'structural-only',semanticReviewVerified:false,dependenciesResolved:false,externalActionExecuted:false};
 if(source.parseDiagnostics.length)return {...base,status:'parse_incomplete',diagnostics:source.parseDiagnostics.map(d=>({code:d.code,startUtf16:d.start??null})),symbols:[],dependencies:[]};
 const offsets=new Uint32Array(text.length+1);let offset=0;
 for(let i=0;i<text.length;){const cp=text.codePointAt(i),width=cp>0xffff?2:1;offsets[i]=offset;if(width===2)offsets[i+1]=offset;offset+=Buffer.byteLength(String.fromCodePoint(cp));i+=width;offsets[i]=offset;}
 const span=n=>{const startByte=offsets[n.getStart(source)],endByte=offsets[n.end];return {startByte,endByte,sha256:hash(bytes.subarray(startByte,endByte))};};
 const kinds=new Map(['FunctionDeclaration','FunctionExpression','ClassDeclaration','ClassExpression','InterfaceDeclaration','TypeAliasDeclaration','EnumDeclaration','MethodDeclaration','Constructor','GetAccessor','SetAccessor','VariableDeclaration','PropertyDeclaration','MethodSignature','PropertySignature'].map(k=>[ts.SyntaxKind[k],k]));
 const symbols=[],dependencies=[],stack=[source];let seen=0;
 while(stack.length){const n=stack.pop();need(++seen<=50000,'AST node bound');const kind=kinds.get(n.kind);
  if(kind){const name=n.name&&(ts.isIdentifier(n.name)||ts.isStringLiteral(n.name))?n.name.text:kind==='Constructor'?'constructor':null;symbols.push({kind,name,...span(n)});}
  let specifier=null,depKind=null;
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)){specifier=n.moduleSpecifier;depKind=ts.isImportDeclaration(n)?'import':'export';}
  else if(ts.isCallExpression(n)&&n.arguments.length===1){if(n.expression.kind===ts.SyntaxKind.ImportKeyword){specifier=n.arguments[0];depKind='dynamic-import';}else if(ts.isIdentifier(n.expression)&&n.expression.text==='require'){specifier=n.arguments[0];depKind='syntactic-require';}}
  if(depKind&&specifier){dependencies.push({kind:depKind,specifier:ts.isStringLiteral(specifier)?specifier.text:null,...span(specifier)});}
  ts.forEachChild(n,c=>{stack.push(c);});
 }
 const cmp=(a,b)=>a.startByte-b.startByte||a.endByte-b.endByte;
 return {...base,status:'parsed',diagnostics:[],symbols:symbols.sort(cmp),dependencies:dependencies.sort(cmp)};
}
