#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE=dirname(fileURLToPath(import.meta.url));
const ROOT=resolve(HERE,'../../..');
const SOURCE='4f487d9a242838c0e751f418ee360b3b0d35b8da';
const git=(...args)=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8'}).trim();
if(git('rev-parse','HEAD')!==SOURCE || git('cat-file','-t',SOURCE)!=='commit') throw Error(`required immutable source unavailable at HEAD: ${SOURCE}`);
const dirs=(await readdir(join(ROOT,'pets'),{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name).sort();
if(dirs.length!==34) throw Error(`expected 34 pets, found ${dirs.length}`);

function blob(path){return git('rev-parse',`${SOURCE}:${path}`);}
function functions(source){return [...source.matchAll(/^export function\s+([A-Za-z0-9_]+)/gm)].map(x=>x[1]);}

for(const slug of dirs){
  const petPath=`pets/${slug}/pet.json`;
  const pet=JSON.parse(await readFile(join(ROOT,petPath),'utf8'));
  const top=(await readdir(join(ROOT,'pets',slug))).filter(name=>name.endsWith('.mjs')&&!name.includes('mutation'));
  const implementation=slug==='aiven'?'pets/aiven/modules/router.mjs':`${`pets/${slug}`}/${top[0]}`;
  const source=await readFile(join(ROOT,implementation),'utf8');
  const operations=functions(source).map(id=>({id,mode:'pure-offline-analysis',effects:false}));
  const pluginBase=`plugins/junction-${slug}`;
  const generatedManifest=JSON.parse(await readFile(join(ROOT,pluginBase,'assets/source-manifest.json'),'utf8'));
  const paths=[petPath,`pets/${slug}/AGENTS.md`,`pets/${slug}/evals.json`,implementation,
    `schemas/pet.schema.json`,`${pluginBase}/plugin.json`,`${pluginBase}/assets/source-manifest.json`,`${pluginBase}/skills/${generatedManifest.skillName}/SKILL.md`];
  const ir={
    schemaVersion:'junction.factory.agent-ir-candidate/1.0.0',
    contractStatus:'intermediate-contract-factory-product-ir-unavailable-in-repository',
    unit:{id:pet.id,slug,version:pet.version,sourceCommit:SOURCE},
    sources:paths.map(path=>({path,gitBlobSha:blob(path)})),
    behaviorPreconditions:{input:'bounded plain JSON data or JSON text as named by the baseline operation',maxInputBytes:65536,fictionalOrUserSupplied:true,noSecrets:true},
    stateAndData:{persistentState:'none',reads:['request input','embedded public package metadata'],writes:[],retention:'none'},
    operations:operations.length?operations:[{id:'selectModules',mode:'pure-offline-routing',effects:false}],
    outputs:{kind:'deterministic offline assessment envelope',sourceClaims:'unverified unless cited by package',executionReceipt:false},
    failures:{malformedInput:'reject or bounded invalid result',unknownOperation:'reject',providerUnavailable:'not applicable'},
    authorityBoundaries:{companyEndorsed:false,providerExecution:false,credentials:false,network:false,filesystemWrites:false,hostGrant:false},
    dependencies:{runtime:['Node.js >=22'],packages:[],generatedExports:[`${pluginBase}/plugin.json`,`${pluginBase}/assets/source-manifest.json`]},
    algorithmControlFlow:['validate IR version and operation','canonicalize and bound plain input','hash input deterministically','emit effect-free assessment with explicit authority denial'],
    executableBaseline:{modulePath:implementation,exports:operations.map(x=>x.id),sourceCommit:SOURCE,gitBlobSha:blob(implementation)},
  };
  await mkdir(join(HERE,'candidates'),{recursive:true});
  await writeFile(join(HERE,'candidates',`${slug}.agent-ir.json`),JSON.stringify(ir,null,2)+'\n');
}
console.log(JSON.stringify({sourceCommit:SOURCE,candidates:dirs.length},null,2));
