// Executable reference only: regenerates the frozen vectors from the immutable Junction source.
import {writeFileSync} from 'node:fs';
import {analyze,canonicalURL,clean} from '../../../../solutions/hostinger-manipulation-radar/public/detector.mjs';
import {development} from '../../../../solutions/hostinger-manipulation-radar/public/scenarios.mjs';
const cases=development.map(({id,events})=>({id,input:events,output:analyze(events)}));
const invalid=[{name:'not-array',input:{},error:'Events must be an array.'},{name:'duplicate',input:[development[0].events[0],development[0].events[0]],error:'Invalid or duplicate event 2.'}];
writeFileSync(new URL('./fixtures/original-vectors.json',import.meta.url),JSON.stringify({sourceCommit:'4f487d9a242838c0e751f418ee360b3b0d35b8da',cases,invalid,utilities:{canonicalURL:canonicalURL('https://Example.invalid/a?secret=x#hash'),clean:clean('x\u202ey')}},null,2)+'\n');
